import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const denied = await requireAdmin(request);
    if (denied) return denied;

    const body = (await request.json().catch(() => ({}))) as {
      ids?: unknown;
      link_status?: unknown;
    };

    const db = getDb();
    let targetIds: string[] = [];

    if (Array.isArray(body.ids)) {
      targetIds = body.ids
        .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
        .map((id) => id.trim());
    } else if (body.link_status === "broken" || body.link_status === "reported") {
      let page = 1;
      while (true) {
        const res = await db.listItems({
          link_status: body.link_status,
          page,
          limit: 100,
        });
        for (const item of res.items) {
          targetIds.push(item.id);
        }
        if (!res.hasMore || res.items.length === 0) break;
        page++;
      }
    } else {
      return NextResponse.json(
        { error: "Informe ids ou link_status ('broken' | 'reported') para exclusão em lote." },
        { status: 400 }
      );
    }

    const uniqueIds = Array.from(new Set(targetIds));
    if (uniqueIds.length === 0) {
      return NextResponse.json({ deletedCount: 0 });
    }

    const deletedCount = await db.bulkDeleteItems(uniqueIds);
    return NextResponse.json({ deletedCount });
  } catch (err) {
    console.error("POST /api/items/bulk-delete error:", err);
    return NextResponse.json(
      { error: "Erro ao excluir itens em lote." },
      { status: 500 }
    );
  }
}
