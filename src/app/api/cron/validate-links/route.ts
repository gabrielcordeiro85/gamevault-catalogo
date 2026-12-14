import { NextRequest, NextResponse } from "next/server";
import { isAdminSession } from "@/lib/admin-auth";
import { getDb, type UpdateCatalogItemInput } from "@/lib/db";
import { checkItemLinks } from "@/lib/link-checker";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const cronSecret = process.env.CRON_SECRET?.trim();
    const authHeader = request.headers.get("authorization") || "";
    const bearerOk =
      Boolean(cronSecret) && authHeader === `Bearer ${cronSecret}`;
    const adminOk = await isAdminSession();

    if (!bearerOk && !adminOk) {
      return NextResponse.json(
        { error: "Não autorizado." },
        { status: 401 }
      );
    }

    const olderThanIso = new Date(
      Date.now() - 24 * 60 * 60 * 1000
    ).toISOString();
    const db = getDb();

    const { items, remainingCount } = await db.getItemsForLinkCheck({
      mode: "stale",
      olderThanIso,
      limit: 24,
    });

    if (items.length === 0) {
      return NextResponse.json({
        checkedCount: 0,
        okCount: 0,
        brokenCount: 0,
        warningCount: 0,
        remainingCount: 0,
      });
    }

    const updates: Array<{ id: string; patch: UpdateCatalogItemInput }> = [];
    let okCount = 0;
    let brokenCount = 0;
    let warningCount = 0;

    for (let i = 0; i < items.length; i += 6) {
      const chunk = items.slice(i, i + 6);
      const settled = await Promise.allSettled(
        chunk.map(async (item) => {
          const patch = await checkItemLinks(item, {
            checkExtraLinks: false,
            timeoutMs: 6500,
            clearReportsOnOk: true,
          });
          return { id: item.id, patch };
        })
      );
      for (const r of settled) {
        if (r.status === "fulfilled") {
          updates.push(r.value);
          if (r.value.patch.link_status === "ok") okCount++;
          else if (r.value.patch.link_status === "broken") brokenCount++;
          else if (r.value.patch.link_status === "warning") warningCount++;
        }
      }
    }

    await db.bulkUpdateItems(updates);

    return NextResponse.json({
      checkedCount: updates.length,
      okCount,
      brokenCount,
      warningCount,
      remainingCount,
    });
  } catch (err) {
    console.error("GET /api/cron/validate-links error:", err);
    return NextResponse.json(
      { error: "Erro na rotina de validação de links." },
      { status: 500 }
    );
  }
}
