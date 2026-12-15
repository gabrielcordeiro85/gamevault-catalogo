import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import {
  extractGameMetadataWithAI,
  isAiEnrichmentConfigured,
} from "@/lib/ai-title-extractor";
import { getDb } from "@/lib/db";
import { fetchUrlMetadata } from "@/lib/metadata";
import type { CatalogItem } from "@/lib/types";
import { isGenericHosterTitle, scoreTitleQuality } from "@/lib/url-utils";

export const dynamic = "force-dynamic";

function shouldKeepExistingTitle(item: CatalogItem, fetchedTitle: string): boolean {
  const trimmedFetched = fetchedTitle.trim();
  if (!trimmedFetched || isGenericHosterTitle(trimmedFetched)) {
    return true;
  }

  const currentLower = item.title.toLowerCase();
  const currentIsGeneric =
    currentLower.endsWith("— link") ||
    currentLower.startsWith("http") ||
    isGenericHosterTitle(item.title);

  if (currentIsGeneric) {
    return false;
  }

  if (item.source_type === "download" && item.original_message) {
    const existingScore = scoreTitleQuality(item.title, item.site_name);
    const fetchedScore = scoreTitleQuality(trimmedFetched, item.site_name);
    if (fetchedScore <= existingScore + 15) {
      return true;
    }
  }

  return false;
}

export async function POST(request: NextRequest) {
  try {
    const denied = await requireAdmin(request);
    if (denied) return denied;

    const body = (await request.json().catch(() => ({}))) as {
      ids?: string[];
      limit?: number;
    };

    const db = getDb();
    const limit = Math.min(Math.max(1, Number(body.limit ?? 6)), 10);
    const pending = await db.getPendingMetadataItems(body.ids, limit);

    if (pending.length === 0) {
      return NextResponse.json({
        enrichedCount: 0,
        updatedItems: [],
        remainingPendingCount: 0,
      });
    }

    const results = await Promise.allSettled(
      pending.map(async (item) => {
        const meta = await fetchUrlMetadata(
          item.url,
          item.original_message ?? undefined
        );

        let aiFallback: Awaited<ReturnType<typeof extractGameMetadataWithAI>> =
          null;
        if (
          isAiEnrichmentConfigured() &&
          (meta.metadata_status === "failed" ||
            isGenericHosterTitle(meta.title)) &&
          (isGenericHosterTitle(item.title) ||
            item.title.toLowerCase().endsWith("— link") ||
            Boolean(item.original_message))
        ) {
          aiFallback = await extractGameMetadataWithAI({
            url: item.url,
            siteName: item.site_name,
            currentTitle: item.title,
            originalMessage: item.original_message,
          });
        }

        const candidateTitle =
          aiFallback?.title ??
          (meta.metadata_status === "fetched" ? meta.title : "");

        const nextTitle =
          candidateTitle && !shouldKeepExistingTitle(item, candidateTitle)
            ? candidateTitle
            : item.title;

        const mergedTags = Array.from(
          new Set([
            ...item.tags,
            ...meta.tags,
            ...(aiFallback?.tags ?? []),
          ])
        );

        const resolvedPlatform =
          meta.platform !== "Multiplataforma" && meta.platform !== "Outro"
            ? meta.platform
            : aiFallback?.platform ?? meta.platform;

        const nextPlatform =
          (item.platform === "Multiplataforma" || item.platform === "Outro") &&
          resolvedPlatform !== "Multiplataforma" &&
          resolvedPlatform !== "Outro"
            ? resolvedPlatform
            : item.platform;

        const updated = await db.updateItem(item.id, {
          title: nextTitle,
          description: item.description || meta.description,
          image_url: item.image_url || meta.image_url,
          site_name: meta.site_name || item.site_name,
          platform: nextPlatform,
          price_info: item.price_info || meta.price_info,
          title_id: item.title_id || meta.title_id || aiFallback?.title_id || null,
          file_size: item.file_size || meta.file_size,
          tags: mergedTags,
          metadata_status:
            aiFallback?.title ? "fetched" : meta.metadata_status,
        });

        return updated;
      })
    );

    const updatedItems = results
      .filter(
        (r): r is PromiseFulfilledResult<CatalogItem | null> =>
          r.status === "fulfilled" && r.value !== null
      )
      .map((r) => r.value as CatalogItem);

    const remaining = await db.getPendingMetadataItems(undefined, 1);

    return NextResponse.json({
      enrichedCount: updatedItems.length,
      updatedItems,
      remainingPendingCount: remaining.length > 0 ? 1 : 0,
    });
  } catch (err) {
    console.error("POST /api/items/enrich error:", err);
    return NextResponse.json(
      { error: "Erro ao atualizar metadados em lote." },
      { status: 500 }
    );
  }
}
