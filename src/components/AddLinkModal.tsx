"use client";

import React, { useState } from "react";
import { Loader2, Sparkles, X } from "lucide-react";
import {
  CATEGORY_OPTIONS,
  PLATFORM_OPTIONS,
  STATUS_LABELS,
  type CatalogItem,
  type ItemStatus,
} from "@/lib/types";

interface AddLinkModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (item: CatalogItem) => void;
}

export default function AddLinkModal({
  isOpen,
  onClose,
  onCreated,
}: AddLinkModalProps) {
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [category, setCategory] = useState<string>("Jogo");
  const [platform, setPlatform] = useState<string>("PC");
  const [tagsText, setTagsText] = useState("");
  const [status, setStatus] = useState<ItemStatus>("backlog");
  const [sender, setSender] = useState("");
  const [originalMessage, setOriginalMessage] = useState("");
  const [priceInfo, setPriceInfo] = useState("");
  const [titleId, setTitleId] = useState("");
  const [fileSize, setFileSize] = useState("");

  const [isFetchingMeta, setIsFetchingMeta] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const resetForm = () => {
    setUrl("");
    setTitle("");
    setDescription("");
    setImageUrl("");
    setCategory("Jogo");
    setPlatform("PC");
    setTagsText("");
    setStatus("backlog");
    setSender("");
    setOriginalMessage("");
    setPriceInfo("");
    setTitleId("");
    setFileSize("");
    setErrorMsg(null);
  };

  const handleFetchMetadata = async (targetUrl?: string) => {
    const cleanUrl = (targetUrl ?? url).trim();
    if (!cleanUrl) return;
    setErrorMsg(null);
    setIsFetchingMeta(true);
    try {
      const res = await fetch("/api/metadata", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: cleanUrl,
          original_message: originalMessage || undefined,
        }),
      });
      const data = (await res.json()) as {
        metadata?: {
          title: string;
          description: string;
          image_url: string | null;
          category: string;
          platform: string;
          tags: string[];
          price_info: string | null;
          title_id: string | null;
          file_size: string | null;
        };
        error?: string;
      };
      if (!res.ok || !data.metadata) {
        throw new Error(data.error || "Não foi possível buscar dados.");
      }

      const m = data.metadata;
      if (m.title) setTitle(m.title);
      if (m.description) setDescription(m.description);
      if (m.image_url) setImageUrl(m.image_url);
      if (m.category) setCategory(m.category);
      if (m.platform) setPlatform(m.platform);
      if (m.tags?.length) setTagsText(m.tags.join(", "));
      if (m.price_info) setPriceInfo(m.price_info);
      if (m.title_id) setTitleId(m.title_id);
      if (m.file_size) setFileSize(m.file_size);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Erro ao buscar metadados."
      );
    } finally {
      setIsFetchingMeta(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) {
      setErrorMsg("Informe a URL do jogo ou link.");
      return;
    }

    setErrorMsg(null);
    setIsSaving(true);
    try {
      const res = await fetch("/api/items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: url.trim(),
          title: title.trim() || undefined,
          description: description.trim(),
          image_url: imageUrl.trim() || null,
          category,
          platform,
          tags: tagsText,
          status,
          sender: sender.trim() || null,
          original_message: originalMessage.trim() || null,
          price_info: priceInfo.trim() || null,
          title_id: titleId.trim() || null,
          file_size: fileSize.trim() || null,
          autoFetchMetadata: !title.trim() && !imageUrl.trim(),
        }),
      });
      const data = (await res.json()) as {
        item?: CatalogItem;
        error?: string;
      };
      if (!res.ok || !data.item) {
        throw new Error(data.error || "Erro ao salvar o link.");
      }

      resetForm();
      onCreated(data.item);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Erro ao salvar.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-[#101521] shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <h2 className="text-lg font-bold text-slate-100">
            Adicionar Novo Link / Jogo
          </h2>
          <button
            type="button"
            onClick={() => {
              resetForm();
              onClose();
            }}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex-1 space-y-4 overflow-y-auto p-6"
        >
          {errorMsg ? (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-200">
              {errorMsg}
            </div>
          ) : null}

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-300">
              URL do jogo ou link *
            </label>
            <div className="flex gap-2">
              <input
                type="url"
                required
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                onPaste={(e) => {
                  const pasted = e.clipboardData.getData("text").trim();
                  if (pasted.startsWith("http")) {
                    setTimeout(() => void handleFetchMetadata(pasted), 50);
                  }
                }}
                placeholder="https://store.steampowered.com/app/..."
                className="flex-1 rounded-xl border border-slate-700 bg-[#0A0E16] px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-indigo-500"
              />
              <button
                type="button"
                onClick={() => void handleFetchMetadata()}
                disabled={isFetchingMeta || !url.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-500/40 bg-indigo-500/15 px-3.5 py-2.5 text-xs font-semibold text-indigo-200 transition hover:bg-indigo-500/25 disabled:opacity-50"
              >
                {isFetchingMeta ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                Buscar dados
              </button>
            </div>
          </div>

          {imageUrl ? (
            <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#0A0E16]">
              <img
                src={imageUrl}
                alt="Prévia da capa"
                className="h-40 w-full object-cover"
              />
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                Título
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Preenchido automaticamente ou personalize"
                className="w-full rounded-xl border border-slate-700 bg-[#0A0E16] px-3.5 py-2 text-sm text-slate-100 outline-none focus:border-indigo-500"
              />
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
                Enviado por (no grupo)
              </label>
              <input
                type="text"
                value={sender}
                onChange={(e) => setSender(e.target.value)}
                placeholder="Ex: Henrique, João..."
                className="w-full rounded-xl border border-slate-700 bg-[#0A0E16] px-3.5 py-2 text-sm text-slate-100 outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                Title ID (opcional)
              </label>
              <input
                type="text"
                value={titleId}
                onChange={(e) => setTitleId(e.target.value)}
                placeholder="Ex: PPSA99201"
                className="w-full rounded-xl border border-slate-700 bg-[#0A0E16] px-3.5 py-2 font-mono text-sm text-slate-100 outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                Tamanho / Preço (opcional)
              </label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={fileSize}
                  onChange={(e) => setFileSize(e.target.value)}
                  placeholder="Ex: 5.13 GB"
                  className="w-full rounded-xl border border-slate-700 bg-[#0A0E16] px-3 py-2 text-sm text-slate-100 outline-none focus:border-indigo-500"
                />
                <input
                  type="text"
                  value={priceInfo}
                  onChange={(e) => setPriceInfo(e.target.value)}
                  placeholder="Ex: Gratuito"
                  className="w-full rounded-xl border border-slate-700 bg-[#0A0E16] px-3 py-2 text-sm text-slate-100 outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                URL da imagem de capa (opcional)
              </label>
              <input
                type="url"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="https://..."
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
                placeholder="ps5, pkg, pt-br, coop"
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
                Mensagem original / Observações
              </label>
              <textarea
                rows={2}
                value={originalMessage}
                onChange={(e) => setOriginalMessage(e.target.value)}
                placeholder="Cole aqui o contexto enviado no grupo"
                className="w-full rounded-xl border border-slate-700 bg-[#0A0E16] px-3.5 py-2 text-sm text-slate-100 outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 border-t border-slate-800 pt-4">
            <button
              type="button"
              onClick={() => {
                resetForm();
                onClose();
              }}
              className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
            >
              {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Salvar no Catálogo
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
