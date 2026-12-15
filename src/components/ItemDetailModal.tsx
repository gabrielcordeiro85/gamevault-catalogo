"use client";

import React, { useState } from "react";
import {
  ExternalLink,
  Heart,
  Loader2,
  MessageSquareQuote,
  Plus,
  RefreshCw,
  Star,
  Trash2,
  X,
} from "lucide-react";
import {
  CATEGORY_OPTIONS,
  EXTRA_LINK_KIND_LABELS,
  LINK_HEALTH_LABELS,
  PLATFORM_OPTIONS,
  SOURCE_META,
  STATUS_COLORS,
  STATUS_LABELS,
  type CatalogItem,
  type ExtraLink,
  type ExtraLinkKind,
  type ItemStatus,
  type LinkHealthStatus,
} from "@/lib/types";
import { isMessyGameTitle } from "@/lib/url-utils";

interface ItemDetailModalProps {
  item: CatalogItem | null;
  canEdit: boolean;
  onClose: () => void;
  onUpdated: (item: CatalogItem) => void;
  onDeleted: (id: string) => void;
}

export default function ItemDetailModal({
  item,
  canEdit,
  onClose,
  onUpdated,
  onDeleted,
}: ItemDetailModalProps) {
  const [title, setTitle] = useState(item?.title ?? "");
  const [url, setUrl] = useState(item?.url ?? "");
  const [description, setDescription] = useState(item?.description ?? "");
  const [imageUrl, setImageUrl] = useState(item?.image_url ?? "");
  const [category, setCategory] = useState(item?.category ?? "Outro");
  const [platform, setPlatform] = useState(item?.platform ?? "Multiplataforma");
  const [tagsText, setTagsText] = useState(item?.tags.join(", ") ?? "");
  const [status, setStatus] = useState<ItemStatus>(item?.status ?? "backlog");
  const [linkStatus, setLinkStatus] = useState<LinkHealthStatus>(
    item?.link_status ?? "unknown"
  );
  const [rating, setRating] = useState<number>(item?.rating ?? 0);
  const [isFavorite, setIsFavorite] = useState<boolean>(
    item?.is_favorite ?? false
  );
  const [notes, setNotes] = useState(item?.notes ?? "");
  const [priceInfo, setPriceInfo] = useState(item?.price_info ?? "");
  const [titleId, setTitleId] = useState(item?.title_id ?? "");
  const [fileSize, setFileSize] = useState(item?.file_size ?? "");
  const [extraLinks, setExtraLinks] = useState<ExtraLink[]>(
    item?.extra_links ?? []
  );

  const [isFetchingMeta, setIsFetchingMeta] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!item) return null;

  const sourceMeta = SOURCE_META[item.source_type] ?? SOURCE_META.other;

  const handleRefreshMetadata = async () => {
    setErrorMsg(null);
    setIsFetchingMeta(true);
    try {
      const res = await fetch("/api/metadata", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: url.trim() || item.url,
          original_message: item.original_message ?? undefined,
          title: title.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        metadata?: {
          title: string;
          description: string;
          image_url: string | null;
          price_info: string | null;
          tags: string[];
          title_id: string | null;
          file_size: string | null;
        };
        error?: string;
      };
      if (!res.ok || !data.metadata) {
        throw new Error(data.error || "Falha ao atualizar metadados.");
      }

      const m = data.metadata;
      if (
        m.title &&
        !m.title.endsWith("— Link") &&
        !isMessyGameTitle(m.title) &&
        (!title.trim() || isMessyGameTitle(title))
      ) {
        setTitle(m.title);
      }
      if (m.description) setDescription(m.description);
      if (m.image_url) setImageUrl(m.image_url);
      if (m.price_info) setPriceInfo(m.price_info);
      if (m.title_id && !titleId) setTitleId(m.title_id);
      if (m.file_size && !fileSize) setFileSize(m.file_size);
      if (m.tags?.length) {
        const merged = Array.from(
          new Set([
            ...tagsText
              .split(",")
              .map((t) => t.trim().toLowerCase())
              .filter(Boolean),
            ...m.tags,
          ])
        );
        setTagsText(merged.join(", "));
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Erro ao buscar metadados."
      );
    } finally {
      setIsFetchingMeta(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsSaving(true);
    try {
      const nextUrl = url.trim();
      const urlChanged = Boolean(nextUrl && nextUrl !== item.url);
      const res = await fetch(`/api/items/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(urlChanged ? { url: nextUrl } : {}),
          title: title.trim() || item.title,
          description: description.trim(),
          image_url: imageUrl.trim() || null,
          category,
          platform,
          tags: tagsText,
          status,
          ...(!urlChanged ? { link_status: linkStatus } : {}),
          rating,
          is_favorite: isFavorite,
          notes,
          price_info: priceInfo.trim() || null,
          title_id: titleId.trim() || null,
          file_size: fileSize.trim() || null,
          extra_links: extraLinks
            .filter((l) => l.url.trim())
            .map((l) => ({
              ...l,
              label: l.label.trim() || "Link adicional",
              url: l.url.trim(),
            })),
          metadata_status: "manual",
        }),
      });
      const data = (await res.json()) as {
        item?: CatalogItem;
        error?: string;
      };
      if (!res.ok || !data.item) {
        throw new Error(data.error || "Erro ao salvar alterações.");
      }
      onUpdated(data.item);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Erro ao salvar alterações."
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    setIsSaving(true);
    try {
      const res = await fetch(`/api/items/${item.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Não foi possível excluir o item.");
      onDeleted(item.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Erro ao excluir.");
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-[#101521] shadow-2xl">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-6 py-4">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${sourceMeta.badgeClass}`}
            >
              {item.site_name}
            </span>
            <h2 className="truncate text-base font-bold text-slate-100">
              {item.title}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            {canEdit ? (
              <button
                type="button"
                onClick={() => setIsFavorite((v) => !v)}
                className={`rounded-lg border p-2 transition ${
                  isFavorite
                    ? "border-rose-500/40 bg-rose-500/15 text-rose-400"
                    : "border-slate-700 bg-slate-800/60 text-slate-400 hover:text-rose-300"
                }`}
                title="Favoritar"
              >
                <Heart
                  className={`h-4 w-4 ${isFavorite ? "fill-current" : ""}`}
                />
              </button>
            ) : null}
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              Abrir Link
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {!canEdit ? (
          <div className="flex-1 space-y-5 overflow-y-auto p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
              <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-slate-800 bg-[#0A0E16] sm:w-64 sm:shrink-0">
                {item.image_url ? (
                  <img
                    src={item.image_url}
                    alt={item.title}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div
                    className={`flex h-full w-full items-center justify-center bg-gradient-to-br ${sourceMeta.gradientClass} text-xs font-semibold text-slate-300`}
                  >
                    {item.site_name}
                  </div>
                )}
              </div>

              <div className="flex-1 space-y-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${STATUS_COLORS[item.status]}`}
                  >
                    {STATUS_LABELS[item.status]}
                  </span>
                  <span className="rounded-md border border-slate-700 bg-slate-800/70 px-2 py-0.5 text-xs text-slate-300">
                    {item.category} • {item.platform}
                  </span>
                  {item.title_id ? (
                    <span className="rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-xs text-cyan-300">
                      {item.title_id}
                    </span>
                  ) : null}
                  {item.file_size ? (
                    <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-300">
                      {item.file_size}
                    </span>
                  ) : null}
                  {item.price_info ? (
                    <span className="rounded-md border border-amber-500/30 bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-300">
                      {item.price_info}
                    </span>
                  ) : null}
                </div>

                {item.rating > 0 ? (
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <Star
                        key={s}
                        className={`h-4 w-4 ${
                          s <= item.rating
                            ? "fill-amber-400 text-amber-400"
                            : "text-slate-700"
                        }`}
                      />
                    ))}
                  </div>
                ) : null}

                <div className="break-all rounded-xl border border-slate-800 bg-[#0A0E16] px-3 py-2 font-mono text-xs text-slate-300">
                  {item.url}
                </div>
              </div>
            </div>

            {item.description ? (
              <div className="space-y-1">
                <div className="text-xs font-semibold text-slate-400">
                  Descrição
                </div>
                <p className="text-sm leading-relaxed text-slate-200">
                  {item.description}
                </p>
              </div>
            ) : null}

            {item.tags.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {item.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-md border border-slate-700/80 bg-slate-800/60 px-2 py-0.5 text-xs text-slate-300"
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            ) : null}

            {item.original_message || item.sender ? (
              <div className="rounded-xl border border-emerald-500/25 bg-[#0B1D17] p-4">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
                    <MessageSquareQuote className="h-4 w-4" />
                    {item.sender || "Mensagem do grupo"}
                  </span>
                  {item.sent_at ? (
                    <span className="text-emerald-200/60">
                      {new Date(item.sent_at).toLocaleString("pt-BR")}
                    </span>
                  ) : null}
                </div>
                {item.original_message ? (
                  <pre className="mt-2 whitespace-pre-wrap break-words font-sans text-xs leading-relaxed text-slate-200">
                    {item.original_message}
                  </pre>
                ) : null}
              </div>
            ) : null}

            {item.notes ? (
              <div className="rounded-xl border border-slate-800 bg-[#0A0E16] p-4">
                <div className="text-xs font-semibold text-slate-400">
                  Observações
                </div>
                <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-slate-200">
                  {item.notes}
                </p>
              </div>
            ) : null}

            <div className="flex justify-end gap-2 border-t border-slate-800 pt-4">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800"
              >
                Fechar
              </button>
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-500"
              >
                Abrir Link
                <ExternalLink className="h-4 w-4" />
              </a>
            </div>
          </div>
        ) : (
          <form
            onSubmit={handleSave}
            className="flex-1 space-y-5 overflow-y-auto p-6"
          >
          {errorMsg ? (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-200">
              {errorMsg}
            </div>
          ) : null}

          {/* Cover & Refresh Metadata */}
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-slate-800 bg-[#0A0E16] sm:w-64 sm:shrink-0">
              {imageUrl ? (
                <img
                  src={imageUrl}
                  alt={title}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div
                  className={`flex h-full w-full items-center justify-center bg-gradient-to-br ${sourceMeta.gradientClass} text-xs font-semibold text-slate-300`}
                >
                  Sem capa cadastrada
                </div>
              )}
            </div>

            <div className="flex-1 space-y-3">
              <div className="break-all rounded-xl border border-slate-800 bg-[#0A0E16] px-3 py-2 font-mono text-xs text-slate-300">
                {item.url}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleRefreshMetadata}
                  disabled={isFetchingMeta}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-500/40 bg-indigo-500/15 px-3 py-2 text-xs font-semibold text-indigo-200 transition hover:bg-indigo-500/25 disabled:opacity-50"
                >
                  {isFetchingMeta ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  Atualizar capa e metadados
                </button>

                <div className="flex items-center gap-1">
                  <span className="mr-1 text-xs text-slate-400">Nota:</span>
                  {[1, 2, 3, 4, 5].map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setRating(rating === s ? 0 : s)}
                      className="p-0.5 text-slate-600 hover:text-amber-400"
                    >
                      <Star
                        className={`h-4 w-4 ${
                          s <= rating ? "fill-amber-400 text-amber-400" : ""
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* WhatsApp Original Message Card */}
          {item.original_message || item.sender ? (
            <div className="rounded-xl border border-emerald-500/25 bg-[#0B1D17] p-4">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
                  <MessageSquareQuote className="h-4 w-4" />
                  {item.sender || "Mensagem do grupo"}
                </span>
                {item.sent_at ? (
                  <span className="text-emerald-200/60">
                    {new Date(item.sent_at).toLocaleString("pt-BR")}
                  </span>
                ) : null}
              </div>
              {item.original_message ? (
                <pre className="mt-2 whitespace-pre-wrap break-words font-sans text-xs leading-relaxed text-slate-200">
                  {item.original_message}
                </pre>
              ) : null}
            </div>
          ) : null}

          {/* Editable fields */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                Título
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-[#0A0E16] px-3.5 py-2 text-sm text-slate-100 outline-none focus:border-indigo-500"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                URL do link (substitua aqui caso o link tenha quebrado)
              </label>
              <input
                type="url"
                required
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-[#0A0E16] px-3.5 py-2 font-mono text-xs text-slate-100 outline-none focus:border-indigo-500"
              />
              <p className="mt-1 text-[11px] text-slate-400">
                Ao trocar para um novo link, o status de link quebrado e os
                avisos serão zerados automaticamente.
              </p>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                Disponibilidade do link
              </label>
              <select
                value={linkStatus}
                onChange={(e) =>
                  setLinkStatus(e.target.value as LinkHealthStatus)
                }
                className="w-full rounded-xl border border-slate-700 bg-[#0A0E16] px-3 py-2 text-sm text-slate-100 outline-none focus:border-indigo-500"
              >
                {(Object.keys(LINK_HEALTH_LABELS) as LinkHealthStatus[]).map(
                  (lh) => (
                    <option key={lh} value={lh}>
                      {LINK_HEALTH_LABELS[lh]}
                    </option>
                  )
                )}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ItemStatus)}
                className="w-full rounded-xl border border-slate-700 bg-[#0A0E16] px-3 py-2 text-sm text-slate-100 outline-none focus:border-indigo-500"
              >
                {(Object.keys(STATUS_LABELS) as ItemStatus[]).map((st) => (
                  <option key={st} value={st}>
                    {STATUS_LABELS[st]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                Categoria
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-[#0A0E16] px-3 py-2 text-sm text-slate-100 outline-none focus:border-indigo-500"
              >
                {CATEGORY_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                Plataforma
              </label>
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-[#0A0E16] px-3 py-2 text-sm text-slate-100 outline-none focus:border-indigo-500"
              >
                {PLATFORM_OPTIONS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                Title ID / Tamanho / Preço
              </label>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  value={titleId}
                  onChange={(e) => setTitleId(e.target.value)}
                  placeholder="Title ID"
                  className="rounded-xl border border-slate-700 bg-[#0A0E16] px-2.5 py-2 font-mono text-xs text-slate-100 outline-none focus:border-indigo-500"
                />
                <input
                  type="text"
                  value={fileSize}
                  onChange={(e) => setFileSize(e.target.value)}
                  placeholder="Tamanho"
                  className="rounded-xl border border-slate-700 bg-[#0A0E16] px-2.5 py-2 text-xs text-slate-100 outline-none focus:border-indigo-500"
                />
                <input
                  type="text"
                  value={priceInfo}
                  onChange={(e) => setPriceInfo(e.target.value)}
                  placeholder="Preço"
                  className="rounded-xl border border-slate-700 bg-[#0A0E16] px-2.5 py-2 text-xs text-slate-100 outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                URL da imagem de capa
              </label>
              <input
                type="url"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-[#0A0E16] px-3.5 py-2 text-sm text-slate-100 outline-none focus:border-indigo-500"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                Tags (separadas por vírgula)
              </label>
              <input
                type="text"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-[#0A0E16] px-3.5 py-2 text-sm text-slate-100 outline-none focus:border-indigo-500"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                Descrição
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-[#0A0E16] px-3.5 py-2 text-sm text-slate-100 outline-none focus:border-indigo-500"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                Anotações pessoais (senha do zip, dicas, feedback...)
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-[#0A0E16] px-3.5 py-2 text-sm text-slate-100 outline-none focus:border-indigo-500"
              />
            </div>

            <div className="sm:col-span-2 space-y-2.5 rounded-xl border border-slate-800 bg-[#0A0E16] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-200">
                  Links adicionais (DLC, Update, Patch, Backport, Partes)
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setExtraLinks((prev) => [
                      ...prev,
                      { label: "DLC", url: "", kind: "dlc" },
                    ])
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-2.5 py-1 text-[11px] font-semibold text-indigo-200 hover:bg-indigo-500/25"
                >
                  <Plus className="h-3 w-3" />
                  Adicionar DLC / Update / Parte
                </button>
              </div>

              {extraLinks.length === 0 ? (
                <p className="text-[11px] text-slate-500">
                  Nenhum link complementar vinculado a este jogo.
                </p>
              ) : (
                <div className="space-y-2">
                  {extraLinks.map((extra, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-1 gap-2 rounded-lg border border-slate-800 bg-[#101521] p-2 sm:grid-cols-12"
                    >
                      <select
                        value={extra.kind ?? "part"}
                        onChange={(e) =>
                          setExtraLinks((prev) =>
                            prev.map((row, rIdx) =>
                              rIdx === idx
                                ? { ...row, kind: e.target.value as ExtraLinkKind }
                                : row
                            )
                          )
                        }
                        className="rounded-lg border border-slate-700 bg-[#0A0E16] px-2 py-1.5 text-xs text-slate-200 outline-none focus:border-indigo-500 sm:col-span-3"
                      >
                        {(
                          Object.keys(EXTRA_LINK_KIND_LABELS) as ExtraLinkKind[]
                        ).map((k) => (
                          <option key={k} value={k}>
                            {EXTRA_LINK_KIND_LABELS[k]}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={extra.label}
                        placeholder="Nome (ex: DLC — TEKKEN 8)"
                        onChange={(e) =>
                          setExtraLinks((prev) =>
                            prev.map((row, rIdx) =>
                              rIdx === idx
                                ? { ...row, label: e.target.value }
                                : row
                            )
                          )
                        }
                        className="rounded-lg border border-slate-700 bg-[#0A0E16] px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-indigo-500 sm:col-span-4"
                      />
                      <input
                        type="url"
                        value={extra.url}
                        placeholder="https://..."
                        onChange={(e) =>
                          setExtraLinks((prev) =>
                            prev.map((row, rIdx) =>
                              rIdx === idx
                                ? { ...row, url: e.target.value }
                                : row
                            )
                          )
                        }
                        className="rounded-lg border border-slate-700 bg-[#0A0E16] px-2.5 py-1.5 font-mono text-xs text-slate-100 outline-none focus:border-indigo-500 sm:col-span-4"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setExtraLinks((prev) =>
                            prev.filter((_, rIdx) => rIdx !== idx)
                          )
                        }
                        title="Remover link adicional"
                        className="inline-flex items-center justify-center rounded-lg border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20 sm:col-span-1"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-4">
            {confirmDelete ? (
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-rose-300">
                  Confirmar exclusão?
                </span>
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={isSaving}
                  className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500"
                >
                  Sim, excluir
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300"
                >
                  Cancelar
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/20"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Excluir
              </button>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800"
              >
                Fechar
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Salvar alterações
              </button>
            </div>
          </div>
        </form>
        )}
      </div>
    </div>
  );
}
