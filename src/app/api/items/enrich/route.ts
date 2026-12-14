import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { getDb } from "@/lib/db";
import { fetchUrlMetadata } from "@/lib/metadata";
import type { CatalogItem } from "@/lib/types";

export const dynamic = "force-dynamic";

const GENERIC_HOSTER_TITLES = [
  "vikingfile",
  "akirabox",
  "filecrypt",
  "datanodes",
  "mediafire",
  "1fichier",
  "gofile",
  "pixeldrain",
  "google drive",
  "mega",
  "rootz",
  "terabox",
  "transfer.it",
  "link-vault",
];

function shouldKeepExistingTitle(item: CatalogItem, fetchedTitle: string): boolean {
  const currentLower = item.title.toLowerCase();
  const fetchedLower = fetchedTitle.toLowerCase();

  const currentIsGeneric =
    currentLower.endsWith("— link") || currentLower.startsWith("http");

  const fetchedIsHosterHome = GENERIC_HOSTER_TITLES.some(
    (h) => fetchedLower === h || fetchedLower.startsWith(`${h} -`) || fetchedLower.startsWith(`${h} |`)
  );

  if (fetchedIsHosterHome && !currentIsGeneric) {
    return true;
  }

  if (item.source_type === "download" && !currentIsGeneric && item.original_message) {
    return true;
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

        const nextTitle =
          meta.metadata_status === "fetched" &&
          meta.title &&
          !shouldKeepExistingTitle(item, meta.title)
            ? meta.title
            : item.title;

        const mergedTags = Array.from(
          new Set([...item.tags, ...meta.tags])
        );

        const updated = await db.updateItem(item.id, {
          title: nextTitle,
          description: item.description || meta.description,
          image_url: item.image_url || meta.image_url,
          site_name: meta.site_name || item.site_name,
          price_info: item.price_info || meta.price_info,
          title_id: item.title_id || meta.title_id,
          file_size: item.file_size || meta.file_size,
          tags: mergedTags,
          metadata_status: meta.metadata_status,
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
