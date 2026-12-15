import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import {
  extractGameMetadataWithAI,
  isAiEnrichmentConfigured,
} from "@/lib/ai-title-extractor";
import { findAndStoreGameCover } from "@/lib/cover-finder";
import { getDb } from "@/lib/db";
import { GAME_GENRE_CATEGORIES, inferGameGenre } from "@/lib/genre-classifier";
import { fetchUrlMetadata } from "@/lib/metadata";
import { lookupPlayStationTitleById } from "@/lib/title-id-lookup";
import type { CatalogItem } from "@/lib/types";
import {
  cleanGameTitle,
  extractContextMetadata,
  isGenericHosterTitle,
  isMessyGameTitle,
  isTitleIdOnlyTitle,
  looksLikeRawFilename,
  scoreTitleQuality,
} from "@/lib/url-utils";

export const dynamic = "force-dynamic";

function isBadCachedCover(
  url: string | null | undefined,
  title?: string
): boolean {
  if (!url) return true;
  if (
    /(?:vekoma|mk1101|\/apps\/518699\/|\/apps\/2807960\/header\.jpg|akirabox\.(?:com|to)\/.*opengraph-image)/i.test(
      url
    )
  ) {
    return true;
  }
  if (title && /^hades$/i.test(title.trim()) && /\/apps\/1145350\//i.test(url)) {
    return true;
  }
  if (title && /^black$/i.test(title.trim()) && /\/apps\/362890\//i.test(url)) {
    return true;
  }
  return false;
}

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

  if (isMessyGameTitle(item.title)) {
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
            isBadCachedCover(it.image_url, it.title) ||
            isMessyGameTitle(it.title) ||
            (it.description && isGenericHosterTitle(it.description)) ||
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
        const itemNeedsTitleFix = isMessyGameTitle(item.title);

        const meta = await fetchUrlMetadata(
          item.url,
          item.original_message ?? undefined
        );

        const resolvedTitleId = item.title_id || meta.title_id || null;
        let psDbTitle: string | null = null;
        if (itemNeedsTitleFix && resolvedTitleId) {
          psDbTitle = await lookupPlayStationTitleById(resolvedTitleId);
        }

        let aiFallback: Awaited<ReturnType<typeof extractGameMetadataWithAI>> =
          null;
        if (isAiEnrichmentConfigured() && itemNeedsTitleFix && !psDbTitle) {
          aiFallback = await extractGameMetadataWithAI({
            url: item.url,
            siteName: item.site_name,
            currentTitle: item.title,
            titleId: resolvedTitleId,
            originalMessage: item.original_message,
            pageTitle: meta.title,
            pageDescription: meta.description,
          });
        }

        const cleanedMetaTitle =
          meta.metadata_status === "fetched" && meta.title
            ? cleanGameTitle(meta.title)
            : "";
        const cleanedCurrentTitle = itemNeedsTitleFix
          ? cleanGameTitle(item.title)
          : "";

        let candidateTitle =
          psDbTitle ||
          aiFallback?.title ||
          (cleanedMetaTitle && !isMessyGameTitle(cleanedMetaTitle)
            ? cleanedMetaTitle
            : "") ||
          (cleanedCurrentTitle && !isMessyGameTitle(cleanedCurrentTitle)
            ? cleanedCurrentTitle
            : "");

        const partMatch = item.title.match(/\.part(\d+)$/i);
        if (candidateTitle && partMatch?.[1] && !/\bpart/i.test(candidateTitle)) {
          candidateTitle = `${candidateTitle} (Parte ${partMatch[1]})`;
        }

        const nextTitle =
          candidateTitle && !shouldKeepExistingTitle(item, candidateTitle)
            ? candidateTitle
            : item.title;

        const titleCtx = extractContextMetadata(
          `${item.title}\n${item.original_message ?? ""}`,
          item.url
        );

        const mergedTags = Array.from(
          new Set([
            ...item.tags,
            ...meta.tags,
            ...titleCtx.detectedTags,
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

        let nextImageUrl = isBadCachedCover(item.image_url, item.title)
          ? meta.image_url
          : item.image_url;
        if (!nextImageUrl || isBadCachedCover(nextImageUrl, nextTitle)) {
          nextImageUrl = await findAndStoreGameCover(nextTitle, item.id);
        }

        const cleanExistingDesc =
          item.description && !isGenericHosterTitle(item.description)
            ? item.description
            : "";
        const cleanMetaDesc =
          meta.description && !isGenericHosterTitle(meta.description)
            ? meta.description
            : "";

        const inferredCategory =
          (GAME_GENRE_CATEGORIES.has(item.category) ? item.category : null) ??
          aiFallback?.category ??
          (GAME_GENRE_CATEGORIES.has(meta.category) ? meta.category : null) ??
          inferGameGenre({
            title: nextTitle,
            description: cleanExistingDesc || cleanMetaDesc,
            tags: mergedTags,
            currentCategory: item.category,
          }) ??
          item.category;

        const updated = await db.updateItem(item.id, {
          title: nextTitle,
          category: inferredCategory,
          description: cleanExistingDesc || cleanMetaDesc,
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
