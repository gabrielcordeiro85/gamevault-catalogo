import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { getDb } from "@/lib/db";
import { checkItemLinks } from "@/lib/link-checker";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requireAdmin(request);
    if (denied) return denied;

    const { id } = await context.params;
    const db = getDb();
    const item = await db.getItemById(id);

    if (!item) {
      return NextResponse.json(
        { error: "Item não encontrado." },
        { status: 404 }
      );
    }

    const patch = await checkItemLinks(item, {
      checkExtraLinks: true,
      timeoutMs: 8000,
      clearReportsOnOk: true,
    });

    const updated = await db.updateItem(item.id, patch);
    return NextResponse.json({ item: updated });
  } catch (err) {
    console.error("POST /api/items/[id]/check-link error:", err);
    return NextResponse.json(
      { error: "Erro ao validar este link." },
      { status: 500 }
    );
  }
}
