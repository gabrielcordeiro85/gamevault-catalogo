import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { getDb } from "@/lib/db";
import { inferGameGenre } from "@/lib/genre-classifier";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const denied = await requireAdmin(request);
    if (denied) return denied;

    const db = getDb();
    let page = 1;
    let totalScanned = 0;
    const toUpdate: Array<{ id: string; genre: string }> = [];
    const breakdown: Record<string, number> = {};

    while (true) {
      const res = await db.listItems({ page, limit: 100 });
      for (const item of res.items) {
        totalScanned++;
        const genre = inferGameGenre({
          title: item.title,
          description: item.description,
          tags: item.tags,
          currentCategory: item.category,
        });
        if (genre && genre !== item.category) {
          toUpdate.push({ id: item.id, genre });
          breakdown[genre] = (breakdown[genre] ?? 0) + 1;
        }
      }
      if (!res.hasMore || res.items.length === 0) break;
      page++;
    }

    const BATCH = 25;
    let updatedCount = 0;
    for (let i = 0; i < toUpdate.length; i += BATCH) {
      const slice = toUpdate.slice(i, i + BATCH);
      const results = await Promise.allSettled(
        slice.map((u) => db.updateItem(u.id, { category: u.genre }))
      );
      updatedCount += results.filter(
        (r) => r.status === "fulfilled" && r.value !== null
      ).length;
    }

    return NextResponse.json({
      totalScanned,
      updatedCount,
      breakdown,
    });
  } catch (err) {
    console.error("POST /api/items/categorize error:", err);
    return NextResponse.json(
      { error: "Erro ao categorizar gêneros dos jogos." },
      { status: 500 }
    );
  }
}
