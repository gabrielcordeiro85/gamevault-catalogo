import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { getDb, type UpdateCatalogItemInput } from "@/lib/db";
import type {
  ExtraLink,
  ExtraLinkKind,
  ItemStatus,
  LinkHealthStatus,
} from "@/lib/types";
import { classifyUrl, normalizeUrl } from "@/lib/url-utils";

export const dynamic = "force-dynamic";

const ALLOWED_STATUS = new Set<ItemStatus>([
  "backlog",
  "playing",
  "completed",
  "dropped",
]);

const ALLOWED_LINK_STATUS = new Set<LinkHealthStatus>([
  "unknown",
  "ok",
  "broken",
  "warning",
]);

const ALLOWED_EXTRA_LINK_KINDS = new Set<ExtraLinkKind>([
  "part",
  "dlc",
  "update",
  "patch",
  "backport",
  "dub",
  "mirror",
  "other",
]);

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const item = await getDb().getItemById(id);
    if (!item) {
      return NextResponse.json(
        { error: "Item não encontrado." },
        { status: 404 }
      );
    }
    return NextResponse.json({ item });
  } catch (err) {
    console.error("GET /api/items/[id] error:", err);
    return NextResponse.json(
      { error: "Erro ao buscar o item." },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requireAdmin(request);
    if (denied) return denied;

    const { id } = await context.params;
    const body = (await request.json()) as Record<string, unknown>;
    const db = getDb();
    const existing = await db.getItemById(id);
    if (!existing) {
      return NextResponse.json(
        { error: "Item não encontrado." },
        { status: 404 }
      );
    }

    const patch: UpdateCatalogItemInput = {};
    let urlChanged = false;

    if (typeof body.url === "string" && body.url.trim()) {
      const nextUrl = body.url.trim();
      let normalized: string;
      try {
        normalized = normalizeUrl(nextUrl);
      } catch {
        return NextResponse.json(
          { error: "URL inválida. Informe um endereço http:// ou https://." },
          { status: 400 }
        );
      }

      if (normalized !== existing.normalized_url || nextUrl !== existing.url) {
        urlChanged = true;
        patch.url = nextUrl;
        patch.normalized_url = normalized;

        const prevHost = (() => {
          try {
            return new URL(existing.url).hostname;
          } catch {
            return "";
          }
        })();
        const nextHost = new URL(nextUrl).hostname;
        if (nextHost !== prevHost) {
          const classified = classifyUrl(nextUrl);
          if (typeof body.site_name !== "string" || !body.site_name.trim()) {
            patch.site_name = classified.site_name;
          }
          if (typeof body.source_type !== "string") {
            patch.source_type = classified.source_type;
          }
        }

        patch.link_status = "unknown";
        patch.link_error = null;
        patch.link_http_status = null;
        patch.link_checked_at = null;
        patch.broken_reports = 0;
      }
    }

    if (typeof body.title === "string" && body.title.trim()) {
      patch.title = body.title.trim();
    }
    if (typeof body.description === "string") {
      patch.description = body.description.trim();
    }
    if (body.image_url === null || typeof body.image_url === "string") {
      patch.image_url =
        typeof body.image_url === "string"
          ? body.image_url.trim() || null
          : null;
    }
    if (typeof body.site_name === "string" && body.site_name.trim()) {
      patch.site_name = body.site_name.trim();
    }
    if (typeof body.category === "string" && body.category.trim()) {
      patch.category = body.category.trim();
    }
    if (typeof body.platform === "string" && body.platform.trim()) {
      patch.platform = body.platform.trim();
    }
    if (Array.isArray(body.tags)) {
      patch.tags = body.tags
        .map((t) => String(t).trim().toLowerCase())
        .filter(Boolean);
    } else if (typeof body.tags === "string") {
      patch.tags = body.tags
        .split(",")
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);
    }
    if (
      typeof body.status === "string" &&
      ALLOWED_STATUS.has(body.status as ItemStatus)
    ) {
      patch.status = body.status as ItemStatus;
    }
    if (typeof body.rating === "number" && Number.isFinite(body.rating)) {
      patch.rating = Math.max(0, Math.min(5, Math.round(body.rating)));
    }
    if (typeof body.is_favorite === "boolean") {
      patch.is_favorite = body.is_favorite;
    }
    if (typeof body.notes === "string") {
      patch.notes = body.notes;
    }
    if (body.sender === null || typeof body.sender === "string") {
      patch.sender =
        typeof body.sender === "string" ? body.sender.trim() || null : null;
    }
    if (body.sent_at === null || typeof body.sent_at === "string") {
      patch.sent_at =
        typeof body.sent_at === "string" ? body.sent_at.trim() || null : null;
    }
    if (
      body.original_message === null ||
      typeof body.original_message === "string"
    ) {
      patch.original_message =
        typeof body.original_message === "string"
          ? body.original_message.trim() || null
          : null;
    }
    if (body.price_info === null || typeof body.price_info === "string") {
      patch.price_info =
        typeof body.price_info === "string"
          ? body.price_info.trim() || null
          : null;
    }
    if (body.title_id === null || typeof body.title_id === "string") {
      patch.title_id =
        typeof body.title_id === "string"
          ? body.title_id.trim() || null
          : null;
    }
    if (body.file_size === null || typeof body.file_size === "string") {
      patch.file_size =
        typeof body.file_size === "string"
          ? body.file_size.trim() || null
          : null;
    }
    if (typeof body.metadata_status === "string") {
      patch.metadata_status = body.metadata_status as UpdateCatalogItemInput["metadata_status"];
    }
    if (Array.isArray(body.extra_links)) {
      const cleaned: ExtraLink[] = [];
      for (const entry of body.extra_links) {
        if (entry && typeof entry === "object") {
          const e = entry as Record<string, unknown>;
          if (typeof e.url === "string" && e.url.trim()) {
            const extra: ExtraLink = {
              label:
                typeof e.label === "string" && e.label.trim()
                  ? e.label.trim()
                  : "Link adicional",
              url: e.url.trim(),
            };
            if (
              typeof e.kind === "string" &&
              ALLOWED_EXTRA_LINK_KINDS.has(e.kind as ExtraLinkKind)
            ) {
              extra.kind = e.kind as ExtraLinkKind;
            }
            if (
              typeof e.link_status === "string" &&
              ALLOWED_LINK_STATUS.has(e.link_status as LinkHealthStatus)
            ) {
              extra.link_status = e.link_status as LinkHealthStatus;
            }
            if (e.link_error === null || typeof e.link_error === "string") {
              extra.link_error = e.link_error;
            }
            if (
              e.link_checked_at === null ||
              typeof e.link_checked_at === "string"
            ) {
              extra.link_checked_at = e.link_checked_at;
            }
            cleaned.push(extra);
          }
        }
      }
      patch.extra_links = cleaned;
    }

    if (
      typeof body.link_status === "string" &&
      ALLOWED_LINK_STATUS.has(body.link_status as LinkHealthStatus) &&
      (!urlChanged || body.link_status !== existing.link_status)
    ) {
      const nextHealth = body.link_status as LinkHealthStatus;
      patch.link_status = nextHealth;
      const now = new Date().toISOString();
      if (nextHealth === "broken") {
        patch.link_error =
          typeof body.link_error === "string" && body.link_error.trim()
            ? body.link_error.trim()
            : "Marcado como quebrado pelo administrador";
        patch.link_checked_at = now;
      } else if (nextHealth === "ok") {
        patch.link_error = null;
        patch.broken_reports = 0;
        patch.link_checked_at = now;
      } else if (nextHealth === "unknown") {
        patch.link_error = null;
        patch.link_http_status = null;
      }
    }

    if (body.link_error === null || typeof body.link_error === "string") {
      if (patch.link_status !== "ok") {
        patch.link_error =
          typeof body.link_error === "string"
            ? body.link_error.trim() || null
            : null;
      }
    }
    if (
      typeof body.broken_reports === "number" &&
      Number.isFinite(body.broken_reports)
    ) {
      patch.broken_reports = Math.max(0, Math.round(body.broken_reports));
    }

    const updated = await db.updateItem(id, patch);
    if (!updated) {
      return NextResponse.json(
        { error: "Item não encontrado." },
        { status: 404 }
      );
    }

    return NextResponse.json({ item: updated });
  } catch (err) {
    const e = err as { code?: string; message?: string };
    const msg = String(e?.message || "");
    if (
      e?.code === "DUPLICATE_URL" ||
      e?.code === "23505" ||
      msg.includes("UNIQUE constraint failed")
    ) {
      return NextResponse.json(
        { error: "Já existe outro item no catálogo com esta URL." },
        { status: 409 }
      );
    }
    console.error("PATCH /api/items/[id] error:", err);
    return NextResponse.json(
      { error: "Erro ao atualizar o item." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requireAdmin(request);
    if (denied) return denied;

    const { id } = await context.params;
    const deleted = await getDb().deleteItem(id);
    if (!deleted) {
      return NextResponse.json(
        { error: "Item não encontrado." },
        { status: 404 }
      );
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/items/[id] error:", err);
    return NextResponse.json(
      { error: "Erro ao excluir o item." },
      { status: 500 }
    );
  }
}
