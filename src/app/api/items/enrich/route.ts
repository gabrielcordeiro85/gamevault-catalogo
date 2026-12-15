import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import {
  extractGameMetadataWithAI,
  isAiEnrichmentConfigured,
} from "@/lib/ai-title-extractor";
import { findAndStoreGameCover } from "@/lib/cover-finder";
import { getDb } from "@/lib/db";
import { fetchUrlMetadata } from "@/lib/metadata";
import type { CatalogItem } from "@/lib/types";
import {
  isGenericHosterTitle,
  isTitleIdOnlyTitle,
  looksLikeRawFilename,
  scoreTitleQuality,
} from "@/lib/url-utils";

export const dynamic = "force-dynamic";

function shouldKeepExistingTitle(item: CatalogItem, fetchedTitle: string): boolean {
  const trimmedFetched = fetchedTitle.trim();
  if (
    !trimmedFetched ||
    isGenericHosterTitle(trimmedFetched) ||
    isTitleIdOnlyTitle(trimmedFetched) ||
    looksLikeRawFilename(trimmedFetched)
  ) {
    return true;
  }

  const currentLower = item.title.toLowerCase();
  const currentNeedsFix =
    currentLower.endsWith("— link") ||
    currentLower.startsWith("http") ||
    isGenericHosterTitle(item.title) ||
    isTitleIdOnlyTitle(item.title) ||
    looksLikeRawFilename(item.title);

  if (currentNeedsFix) {
    return false;
  }

  // Existing title is already a clean human-readable game name:
  // never overwrite it with a scraped/AI title unless the existing score is low.
  const existingScore = scoreTitleQuality(item.title, item.site_name);
  if (existingScore >= 80) {
    return true;
  }

  const fetchedScore = scoreTitleQuality(trimmedFetched, item.site_name);
  return fetchedScore <= existingScore + 15;
}

export async function POST(request: NextRequest) {
  try {
    const denied = await requireAdmin(request);
    if (denied) return denied;

    const body = (await request.json().catch(() => ({}))) as {
      ids?: string[];
      limit?: number;
      mode?: "pending" | "missing_covers";
      excludeIds?: string[];
    };

    const db = getDb();
    const limit = Math.min(Math.max(1, Number(body.limit ?? 6)), 10);
    const excludeSet = new Set(body.excludeIds ?? []);

    let targets: CatalogItem[] = [];
    let hasMoreTargets = false;

    if (body.mode === "missing_covers") {
      let page = 1;
      const candidates: CatalogItem[] = [];
      while (candidates.length <= limit) {
        const res = await db.listItems({ page, limit: 48 });
        for (const it of res.items) {
          if (excludeSet.has(it.id)) continue;
          const needsAttention =
            !it.image_url ||
            isTitleIdOnlyTitle(it.title) ||
            isGenericHosterTitle(it.title) ||
            it.title.toLowerCase().endsWith("— link") ||
            (it.source_type === "download" && it.platform === "Multiplataforma");
          if (needsAttention) {
            candidates.push(it);
          }
        }
        if (!res.hasMore || res.items.length === 0) break;
        page++;
      }
      targets = candidates.slice(0, limit);
      hasMoreTargets = candidates.length > limit;
    } else {
      targets = await db.getPendingMetadataItems(body.ids, limit);
    }

    if (targets.length === 0) {
      return NextResponse.json({
        enrichedCount: 0,
        updatedItems: [],
        remainingPendingCount: 0,
      });
    }

    const results = await Promise.allSettled(
      targets.map(async (item) => {
        const itemNeedsTitleFix =
          isGenericHosterTitle(item.title) ||
          isTitleIdOnlyTitle(item.title) ||
          looksLikeRawFilename(item.title) ||
          item.title.toLowerCase().endsWith("— link");

        const meta = await fetchUrlMetadata(
          item.url,
          item.original_message ?? undefined
        );

        let aiFallback: Awaited<ReturnType<typeof extractGameMetadataWithAI>> =
          null;
        if (
          isAiEnrichmentConfigured() &&
          itemNeedsTitleFix &&
          (meta.metadata_status === "failed" ||
            isGenericHosterTitle(meta.title) ||
            isTitleIdOnlyTitle(meta.title) ||
            looksLikeRawFilename(meta.title) ||
            isTitleIdOnlyTitle(item.title))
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

        let nextPlatform =
          (item.platform === "Multiplataforma" || item.platform === "Outro") &&
          resolvedPlatform !== "Multiplataforma" &&
          resolvedPlatform !== "Outro"
            ? resolvedPlatform
            : item.platform;

        if (
          item.source_type === "download" &&
          (nextPlatform === "Multiplataforma" || nextPlatform === "Outro")
        ) {
          nextPlatform = "PS5";
        }

        let nextImageUrl = item.image_url || meta.image_url;
        if (!nextImageUrl) {
          nextImageUrl = await findAndStoreGameCover(nextTitle, item.id);
        }

        const updated = await db.updateItem(item.id, {
          title: nextTitle,
          description: item.description || meta.description,
          image_url: nextImageUrl,
          site_name: meta.site_name || item.site_name,
          platform: nextPlatform,
          price_info: item.price_info || meta.price_info,
          title_id: item.title_id || meta.title_id || aiFallback?.title_id || null,
          file_size: item.file_size || meta.file_size,
          tags: mergedTags,
          metadata_status:
            aiFallback?.title || nextImageUrl ? "fetched" : meta.metadata_status,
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

    const remainingPendingCount =
      body.mode === "missing_covers"
        ? hasMoreTargets
          ? 1
          : 0
        : (await db.getPendingMetadataItems(undefined, 1)).length > 0
          ? 1
          : 0;

    return NextResponse.json({
      enrichedCount: updatedItems.length,
      updatedItems,
      remainingPendingCount,
    });
  } catch (err) {
    console.error("POST /api/items/enrich error:", err);
    return NextResponse.json(
      { error: "Erro ao atualizar metadados em lote." },
      { status: 500 }
    );
  }
}
