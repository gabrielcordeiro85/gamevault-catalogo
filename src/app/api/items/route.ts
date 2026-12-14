import { NextRequest, NextResponse } from "next/server";
import { consolidateEntries, detectAddonInfo } from "@/lib/addon-grouper";
import { requireAdmin } from "@/lib/admin-auth";
import { type CreateCatalogItemInput, getDb } from "@/lib/db";
import { fetchUrlMetadata } from "@/lib/metadata";
import type { ItemStatus, SortOption } from "@/lib/types";
import {
  classifyUrl,
  deriveFallbackTitle,
  extractContextMetadata,
  normalizeUrl,
} from "@/lib/url-utils";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const sortParam = (sp.get("sort") || "sent_desc") as SortOption;
    const result = await getDb().listItems({
      q: sp.get("q") || undefined,
      category: sp.get("category") || undefined,
      platform: sp.get("platform") || undefined,
      status: sp.get("status") || undefined,
      link_status: sp.get("link_status") || undefined,
      sender: sp.get("sender") || undefined,
      tag: sp.get("tag") || undefined,
      source_type: sp.get("source_type") || undefined,
      favorite: sp.get("favorite") === "true",
      sort: sortParam,
      page: Number(sp.get("page") || "1"),
      limit: Number(sp.get("limit") || "48"),
    });

    return NextResponse.json(result);
  } catch (err) {
    console.error("GET /api/items error:", err);
    return NextResponse.json(
      { error: "Erro ao carregar os itens do catálogo." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const denied = await requireAdmin(request);
    if (denied) return denied;

    const body = (await request.json()) as {
      url?: string;
      title?: string;
      description?: string;
      image_url?: string | null;
      site_name?: string;
      category?: string;
      platform?: string;
      tags?: string[] | string;
      status?: ItemStatus;
      rating?: number;
      is_favorite?: boolean;
      notes?: string;
      sender?: string | null;
      sent_at?: string | null;
      original_message?: string | null;
      price_info?: string | null;
      title_id?: string | null;
      file_size?: string | null;
      autoFetchMetadata?: boolean;
    };

    const rawUrl = body.url?.trim();
    if (!rawUrl) {
      return NextResponse.json(
        { error: "A URL é obrigatória." },
        { status: 400 }
      );
    }

    let normalizedUrl: string;
    try {
      normalizedUrl = normalizeUrl(rawUrl);
    } catch {
      return NextResponse.json(
        { error: "URL inválida. Informe uma URL completa com http:// ou https://." },
        { status: 400 }
      );
    }

    const db = getDb();
    const existing = await db.getExistingNormalizedUrls([normalizedUrl]);
    if (existing.has(normalizedUrl)) {
      return NextResponse.json(
        { error: "Este link já está cadastrado no catálogo." },
        { status: 409 }
      );
    }

    const classified = classifyUrl(rawUrl);
    const ctx = extractContextMetadata(
      body.original_message || body.notes || "",
      rawUrl
    );

    let meta = null;
    if (body.autoFetchMetadata) {
      meta = await fetchUrlMetadata(rawUrl, body.original_message ?? undefined);
    }

    const parsedTags = Array.isArray(body.tags)
      ? body.tags.map((t) => t.trim().toLowerCase()).filter(Boolean)
      : typeof body.tags === "string"
        ? body.tags
            .split(",")
            .map((t) => t.trim().toLowerCase())
            .filter(Boolean)
        : [];

    const mergedTags = Array.from(
      new Set([
        ...parsedTags,
        ...(meta?.tags ?? classified.suggestedTags),
        ...ctx.detectedTags,
      ])
    );

    const title =
      body.title?.trim() ||
      meta?.title ||
      deriveFallbackTitle(
        rawUrl,
        body.original_message ?? undefined,
        undefined,
        ctx.hashHint
      );

    const candidateInput: CreateCatalogItemInput = {
      url: rawUrl,
      normalized_url: normalizedUrl,
      title,
      description: body.description?.trim() ?? meta?.description ?? "",
      image_url:
        body.image_url !== undefined ? body.image_url : meta?.image_url ?? null,
      site_name: body.site_name?.trim() || meta?.site_name || classified.site_name,
      source_type: meta?.source_type ?? classified.source_type,
      category: body.category?.trim() || meta?.category || classified.category,
      platform:
        body.platform?.trim() ||
        ctx.detectedPlatform ||
        meta?.platform ||
        classified.platform,
      tags: mergedTags,
      status: body.status ?? "backlog",
      rating: Number(body.rating ?? 0),
      is_favorite: Boolean(body.is_favorite),
      notes: body.notes?.trim() ?? "",
      sender: body.sender?.trim() || null,
      sent_at: body.sent_at || new Date().toISOString(),
      original_message: body.original_message?.trim() || null,
      price_info: body.price_info?.trim() || meta?.price_info || null,
      title_id: body.title_id?.trim() || ctx.titleId || meta?.title_id || null,
      file_size: body.file_size?.trim() || ctx.fileSize || meta?.file_size || null,
      metadata_status: body.autoFetchMetadata
        ? meta?.metadata_status ?? "failed"
        : body.image_url || body.description
          ? "manual"
          : "pending",
    };

    if (detectAddonInfo(title)) {
      const existingItems = await db.listAllItems();
      const pendingId = "__pending_addon__";
      const result = consolidateEntries([
        ...existingItems,
        {
          id: pendingId,
          url: candidateInput.url,
          normalized_url: candidateInput.normalized_url,
          title: candidateInput.title,
          platform: candidateInput.platform ?? "Multiplataforma",
          tags: candidateInput.tags ?? [],
          extra_links: [],
          sender: candidateInput.sender ?? null,
          sent_at: candidateInput.sent_at ?? null,
          title_id: candidateInput.title_id ?? null,
          file_size: candidateInput.file_size,
        },
      ]);

      if (result.absorbedIds.includes(pendingId) && result.changedParents.length > 0) {
        const parent = result.changedParents[0];
        if (parent.id) {
          const updatedParent = await db.updateItem(parent.id, {
            title: parent.title,
            platform: parent.platform,
            title_id: parent.title_id,
            tags: parent.tags,
            extra_links: parent.extra_links,
          });
          if (updatedParent) {
            return NextResponse.json(
              { item: updatedParent, mergedIntoParent: true },
              { status: 201 }
            );
          }
        }
      }
    }

    const item = await db.createItem(candidateInput);

    return NextResponse.json({ item }, { status: 201 });
  } catch (err) {
    console.error("POST /api/items error:", err);
    return NextResponse.json(
      { error: "Erro ao salvar o item no catálogo." },
      { status: 500 }
    );
  }
}
