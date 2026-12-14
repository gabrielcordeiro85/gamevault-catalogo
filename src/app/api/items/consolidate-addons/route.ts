import { NextRequest, NextResponse } from "next/server";
import { consolidateEntries } from "@/lib/addon-grouper";
import { requireAdmin } from "@/lib/admin-auth";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const denied = await requireAdmin(request);
    if (denied) return denied;

    const body = (await request.json().catch(() => ({}))) as {
      dryRun?: boolean;
    };
    const dryRun = Boolean(body.dryRun);

    const db = getDb();
    const allItems = await db.listAllItems();
    const result = consolidateEntries(allItems);

    if (dryRun || result.mergedCount === 0) {
      return NextResponse.json({
        dryRun,
        mergedCount: result.mergedCount,
        updatedParentsCount: result.changedParents.length,
        deletedAddonsCount: dryRun ? 0 : result.absorbedIds.length,
        remainingTotal: result.kept.length,
        details: result.details,
      });
    }

    const updates = result.changedParents.map((parent) => ({
      id: parent.id,
      patch: {
        title: parent.title,
        platform: parent.platform,
        title_id: parent.title_id,
        tags: parent.tags,
        extra_links: parent.extra_links,
      },
    }));

    await db.bulkUpdateItems(updates);
    const deletedAddonsCount = await db.bulkDeleteItems(result.absorbedIds);

    return NextResponse.json({
      dryRun: false,
      mergedCount: result.mergedCount,
      updatedParentsCount: updates.length,
      deletedAddonsCount,
      remainingTotal: result.kept.length,
      details: result.details,
    });
  } catch (err) {
    console.error("POST /api/items/consolidate-addons error:", err);
    return NextResponse.json(
      { error: "Erro ao agrupar DLCs e Updates no catálogo." },
      { status: 500 }
    );
  }
}
