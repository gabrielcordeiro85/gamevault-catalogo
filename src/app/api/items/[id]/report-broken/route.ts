import { NextRequest, NextResponse } from "next/server";
import { getDb, type UpdateCatalogItemInput } from "@/lib/db";
import { checkUrlHealth } from "@/lib/link-checker";

export const dynamic = "force-dynamic";

const THROTTLE_WINDOW_MS = 60_000;
const MAX_THROTTLE_ENTRIES = 2000;
const recentReports = new Map<string, number>();

function getClientIp(request: NextRequest): string {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) {
    const first = fwd.split(",")[0]?.trim();
    if (first) return first;
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

function isThrottled(key: string): boolean {
  const now = Date.now();
  const prev = recentReports.get(key);
  if (prev && now - prev < THROTTLE_WINDOW_MS) {
    return true;
  }
  if (recentReports.size >= MAX_THROTTLE_ENTRIES) {
    recentReports.clear();
  }
  recentReports.set(key, now);
  return false;
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const ip = getClientIp(request);

    if (isThrottled(`${ip}:${id}`)) {
      return NextResponse.json(
        {
          error:
            "Este link já recebeu um aviso seu recentemente. Aguarde um instante antes de tentar novamente.",
        },
        { status: 429 }
      );
    }

    const db = getDb();
    const item = await db.getItemById(id);
    if (!item) {
      return NextResponse.json(
        { error: "Item não encontrado." },
        { status: 404 }
      );
    }

    const check = await checkUrlHealth(item.url, 7000);
    const nextReports = (item.broken_reports ?? 0) + 1;

    const patch: UpdateCatalogItemInput = {
      broken_reports: nextReports,
    };

    if (check.link_status === "broken") {
      patch.link_status = "broken";
      patch.link_http_status = check.link_http_status;
      patch.link_error = check.link_error;
      patch.link_checked_at = check.link_checked_at;
    } else if (item.link_status === "unknown" && check.link_status === "warning") {
      patch.link_status = "warning";
      patch.link_http_status = check.link_http_status;
      patch.link_error = check.link_error;
      patch.link_checked_at = check.link_checked_at;
    }

    const updated = await db.updateItem(item.id, patch);

    const confirmedBroken =
      check.link_status === "broken" || updated?.link_status === "broken";

    return NextResponse.json({
      item: updated,
      confirmedBroken,
      message: confirmedBroken
        ? "Confirmamos que este link está quebrado! O aviso foi registrado e um novo link será disponibilizado assim que possível."
        : "Aviso enviado! Nossa equipe foi informada para verificar e disponibilizar um novo link assim que possível.",
    });
  } catch (err) {
    console.error("POST /api/items/[id]/report-broken error:", err);
    return NextResponse.json(
      { error: "Erro ao registrar aviso de link quebrado." },
      { status: 500 }
    );
  }
}
