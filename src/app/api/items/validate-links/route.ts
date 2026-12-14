import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { getDb, type UpdateCatalogItemInput } from "@/lib/db";
import { checkItemLinks } from "@/lib/link-checker";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const denied = await requireAdmin(request);
    if (denied) return denied;

    const body = (await request.json().catch(() => ({}))) as {
      mode?: "unchecked" | "stale" | "broken" | "all";
      ids?: string[];
      limit?: number;
      olderThanIso?: string;
    };

    const mode =
      body.mode === "stale" ||
      body.mode === "broken" ||
      body.mode === "all" ||
      body.mode === "unchecked"
        ? body.mode
        : "unchecked";

    const limit = Math.min(Math.max(1, Number(body.limit ?? 8)), 10);
    const db = getDb();

    const { items, remainingCount } = await db.getItemsForLinkCheck({
      mode,
      ids: Array.isArray(body.ids) ? body.ids : undefined,
      limit,
      olderThanIso:
        typeof body.olderThanIso === "string" && body.olderThanIso
          ? body.olderThanIso
          : undefined,
    });

    if (items.length === 0) {
      return NextResponse.json({
        checkedCount: 0,
        okInBatch: 0,
        brokenInBatch: 0,
        warningInBatch: 0,
        updatedItems: [],
        remainingCount: 0,
      });
    }

    const checks = await Promise.allSettled(
      items.map(async (item) => {
        const patch = await checkItemLinks(item, {
          checkExtraLinks: false,
          timeoutMs: 7000,
          clearReportsOnOk: true,
        });
        return { id: item.id, patch };
      })
    );

    const updates: Array<{ id: string; patch: UpdateCatalogItemInput }> = [];
    let okInBatch = 0;
    let brokenInBatch = 0;
    let warningInBatch = 0;

    for (const res of checks) {
      if (res.status === "fulfilled") {
        updates.push(res.value);
        if (res.value.patch.link_status === "ok") okInBatch++;
        else if (res.value.patch.link_status === "broken") brokenInBatch++;
        else if (res.value.patch.link_status === "warning") warningInBatch++;
      }
    }

    const updatedItems = await db.bulkUpdateItems(updates);

    return NextResponse.json({
      checkedCount: updatedItems.length,
      okInBatch,
      brokenInBatch,
      warningInBatch,
      updatedItems,
      remainingCount,
    });
  } catch (err) {
    console.error("POST /api/items/validate-links error:", err);
    return NextResponse.json(
      { error: "Erro ao validar links em lote." },
      { status: 500 }
    );
  }
}
