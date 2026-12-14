import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { getDb, type CreateCatalogItemInput } from "@/lib/db";
import type { ParsedLinkEntry } from "@/lib/types";
import { normalizeUrl } from "@/lib/url-utils";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const denied = await requireAdmin(request);
    if (denied) return denied;

    const body = (await request.json()) as {
      entries?: ParsedLinkEntry[];
      replaceAll?: boolean;
    };
    const entries = Array.isArray(body.entries) ? body.entries : [];

    if (entries.length === 0) {
      return NextResponse.json(
        { error: "Nenhum link selecionado para importar." },
        { status: 400 }
      );
    }

    if (body.replaceAll) {
      await getDb().clearAllItems();
    }

    const inputs: CreateCatalogItemInput[] = [];
    for (const entry of entries) {
      if (!entry.url) continue;
      let normalized = entry.normalized_url;
      try {
        normalized = normalizeUrl(entry.url);
      } catch {
        continue;
      }

      inputs.push({
        url: entry.url,
        normalized_url: normalized,
        title: entry.title || entry.site_name || "Link do grupo",
        description: "",
        image_url: null,
        site_name: entry.site_name || "Link",
        source_type: entry.source_type || "other",
        category: entry.category || "Outro",
        platform: entry.platform || "Multiplataforma",
        tags: Array.isArray(entry.tags) ? entry.tags : [],
        extra_links: Array.isArray(entry.extra_links) ? entry.extra_links : [],
        status: "backlog",
        rating: 0,
        is_favorite: false,
        notes: "",
        sender: entry.sender ?? null,
        sent_at: entry.sent_at ?? null,
        original_message: entry.original_message ?? null,
        price_info: null,
        title_id: entry.title_id ?? null,
        file_size: entry.file_size ?? null,
        metadata_status: "pending",
      });
    }

    const result = await getDb().bulkCreateItems(inputs);
    return NextResponse.json({
      insertedCount: result.inserted.length,
      skippedCount: result.skippedCount,
      insertedIds: result.inserted.map((i) => i.id),
    });
  } catch (err) {
    console.error("POST /api/import/commit error:", err);
    return NextResponse.json(
      { error: "Erro ao importar links para o catálogo." },
      { status: 500 }
    );
  }
}
