"use client";

import React, { memo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Calendar,
  Check,
  Download,
  ExternalLink,
  Flag,
  Flame,
  Gamepad2,
  Heart,
  Link2,
  MessageSquareText,
  MonitorPlay,
  Pencil,
  Star,
  Tag,
} from "lucide-react";
import {
  SOURCE_META,
  STATUS_COLORS,
  STATUS_LABELS,
  type CatalogItem,
  type ItemStatus,
  type SourceType,
} from "@/lib/types";

interface GameCardProps {
  item: CatalogItem;
  viewMode: "grid" | "list";
  canEdit: boolean;
  isSelected?: boolean;
  onToggleSelect?: (item: CatalogItem) => void;
  onOpenDetail: (item: CatalogItem) => void;
  onToggleFavorite: (item: CatalogItem) => void;
  onUpdateStatus: (item: CatalogItem, status: ItemStatus) => void;
  onUpdateRating: (item: CatalogItem, rating: number) => void;
  onSelectTag: (tag: string) => void;
}

function SourceIcon({
  sourceType,
  className = "w-7 h-7",
}: {
  sourceType: SourceType;
  className?: string;
}) {
  switch (sourceType) {
    case "download":
      return <Download className={className} />;
    case "video":
      return <MonitorPlay className={className} />;
    case "promo":
      return <Tag className={className} />;
    case "nuuvem":
      return <Flame className={className} />;
    case "other":
      return <Link2 className={className} />;
    default:
      return <Gamepad2 className={className} />;
  }
}

function formatShortDate(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
  });
}

function getInitials(sender: string | null): string {
  if (!sender) return "?";
  const cleaned = sender.replace(/^\+/, "").trim();
  if (/^\d/.test(cleaned)) {
    return cleaned.slice(-2);
  }
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

function summarizeExtraLinks(extraLinks: CatalogItem["extra_links"]) {
  let parts = 0;
  let dlc = 0;
  let updates = 0;
  let backport = 0;
  let dub = 0;
  let mirrors = 0;

  for (const l of extraLinks ?? []) {
    switch (l.kind) {
      case "dlc":
        dlc++;
        break;
      case "update":
      case "patch":
        updates++;
        break;
      case "backport":
        backport++;
        break;
      case "dub":
        dub++;
        break;
      case "mirror":
        mirrors++;
        break;
      default:
        parts++;
        break;
    }
  }

  return { parts, dlc, updates, backport, dub, mirrors };
}

function CoverMedia({
  imageUrl,
  title,
  sourceType,
  siteName,
  compact = false,
}: {
  imageUrl: string | null;
  title: string;
  sourceType: SourceType;
  siteName: string;
  compact?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const meta = SOURCE_META[sourceType] ?? SOURCE_META.other;

  if (imageUrl && !failed) {
    return (
      <img
        src={imageUrl}
        alt={title}
        loading="lazy"
        onError={() => setFailed(true)}
        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
      />
    );
  }

  return (
    <div
      className={`flex h-full w-full flex-col items-center justify-center bg-gradient-to-br ${meta.gradientClass} p-3 text-center`}
    >
      <div className="rounded-xl border border-white/10 bg-black/25 p-2.5 text-slate-200/90 shadow-inner">
        <SourceIcon
          sourceType={sourceType}
          className={compact ? "h-5 w-5" : "h-7 w-7"}
        />
      </div>
      {!compact ? (
        <span className="mt-2 max-w-[90%] truncate text-[11px] font-semibold tracking-wide text-slate-300/80 uppercase">
          {siteName}
        </span>
      ) : null}
    </div>
  );
}

const GameCard = memo(function GameCard({
  item,
  viewMode,
  canEdit,
  isSelected = false,
  onToggleSelect,
  onOpenDetail,
  onToggleFavorite,
  onUpdateStatus,
  onUpdateRating,
  onSelectTag,
}: GameCardProps) {
  const sourceMeta = SOURCE_META[item.source_type] ?? SOURCE_META.other;
  const dateLabel = formatShortDate(item.sent_at || item.created_at);
  const isBroken = item.link_status === "broken";
  const extraSummary = summarizeExtraLinks(item.extra_links);

  if (viewMode === "list") {
    return (
      <article
        className={`group flex flex-col gap-3 rounded-xl border bg-[#121722] p-3 transition-colors sm:flex-row sm:items-center ${
          isSelected
            ? "border-rose-400 ring-2 ring-rose-500/40"
            : isBroken
              ? "border-rose-500/45 hover:border-rose-400/70 hover:bg-[#181420]"
              : "border-slate-800/80 hover:border-indigo-500/40 hover:bg-[#151C2A]"
        }`}
      >
        {canEdit && onToggleSelect ? (
          <button
            type="button"
            onClick={() => onToggleSelect(item)}
            aria-label={isSelected ? "Desmarcar item" : "Selecionar item para exclusão"}
            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
              isSelected
                ? "border-rose-400 bg-rose-600 text-white"
                : "border-slate-600 bg-[#0A0E16] text-transparent hover:border-slate-400"
            }`}
          >
            <Check className="h-3.5 w-3.5" />
          </button>
        ) : null}

        <Link
          href={`/jogo/${item.id}`}
          className="relative h-24 w-full shrink-0 overflow-hidden rounded-lg border border-slate-800 sm:h-20 sm:w-36"
        >
          <CoverMedia
            key={item.image_url ?? "fallback"}
            imageUrl={item.image_url}
            title={item.title}
            sourceType={item.source_type}
            siteName={item.site_name}
            compact
          />
        </Link>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${sourceMeta.badgeClass}`}
            >
              {item.site_name}
            </span>
            <span className="rounded-md border border-slate-700/70 bg-slate-800/70 px-2 py-0.5 text-[11px] text-slate-300">
              {item.platform}
            </span>
            {item.title_id ? (
              <span className="rounded-md border border-cyan-500/30 bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[11px] text-cyan-300">
                {item.title_id}
              </span>
            ) : null}
            {item.file_size ? (
              <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[11px] font-medium text-emerald-300">
                {item.file_size}
              </span>
            ) : null}
            {extraSummary.dlc > 0 ? (
              <span className="rounded-md border border-purple-400/40 bg-purple-500/20 px-1.5 py-0.5 text-[11px] font-semibold text-purple-200">
                +{extraSummary.dlc > 1 ? `${extraSummary.dlc} DLCs` : "DLC"}
              </span>
            ) : null}
            {extraSummary.updates > 0 ? (
              <span className="rounded-md border border-cyan-400/40 bg-cyan-500/20 px-1.5 py-0.5 text-[11px] font-semibold text-cyan-200">
                +{extraSummary.updates > 1 ? `${extraSummary.updates} Updates` : "Update"}
              </span>
            ) : null}
            {extraSummary.backport > 0 ? (
              <span className="rounded-md border border-amber-400/40 bg-amber-500/20 px-1.5 py-0.5 text-[11px] font-semibold text-amber-200">
                +Backport
              </span>
            ) : null}
            {extraSummary.mirrors > 0 ? (
            <span className="inline-flex items-center rounded-md border border-emerald-400/45 bg-emerald-950/85 px-2 py-0.5 text-[11px] font-semibold text-emerald-200 backdrop-blur-md">
              {extraSummary.mirrors + 1} fontes
            </span>
          ) : null}
          {extraSummary.dub > 0 ? (
              <span className="rounded-md border border-teal-400/40 bg-teal-500/20 px-1.5 py-0.5 text-[11px] font-semibold text-teal-200">
                +Dublagem
              </span>
            ) : null}
            {extraSummary.mirrors > 0 ? (
              <span className="rounded-md border border-emerald-400/40 bg-emerald-500/20 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-200">
                {extraSummary.mirrors + 1} fontes
              </span>
            ) : null}
            {extraSummary.parts > 0 ? (
              <span className="rounded-md border border-indigo-500/30 bg-indigo-500/10 px-1.5 py-0.5 text-[11px] font-medium text-indigo-300">
                +{extraSummary.parts} partes
              </span>
            ) : null}
            {item.price_info ? (
              <span className="rounded-md border border-amber-500/30 bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-amber-300">
                {item.price_info}
              </span>
            ) : null}
            {isBroken ? (
              <span className="inline-flex items-center gap-1 rounded-md border border-rose-500/45 bg-rose-500/20 px-1.5 py-0.5 text-[11px] font-semibold text-rose-200">
                <AlertTriangle className="h-3 w-3" />
                Link quebrado
              </span>
            ) : canEdit && item.broken_reports > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-amber-200">
                <Flag className="h-3 w-3" />
                Reportado ({item.broken_reports})
              </span>
            ) : null}
          </div>

          <Link
            href={`/jogo/${item.id}`}
            className="mt-1.5 block w-full text-left"
          >
            <h3 className="truncate text-sm font-bold text-slate-100 transition-colors group-hover:text-indigo-300">
              {item.title}
            </h3>
          </Link>

          <p className="mt-0.5 line-clamp-1 text-xs text-slate-400">
            {item.description || item.original_message || item.url}
          </p>

          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-400">
            {item.sender ? (
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-emerald-500/20 text-[9px] font-bold text-emerald-300">
                  {getInitials(item.sender)}
                </span>
                <span className="max-w-[150px] truncate">{item.sender}</span>
              </span>
            ) : null}
            {dateLabel ? (
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3 w-3" />
                {dateLabel}
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
          {canEdit ? (
            <select
              aria-label="Status do item"
              value={item.status}
              onChange={(e) =>
                onUpdateStatus(item, e.target.value as ItemStatus)
              }
              className={`rounded-lg border px-2 py-1 text-xs font-medium outline-none transition ${STATUS_COLORS[item.status]} bg-[#0F141F]`}
            >
              {(Object.keys(STATUS_LABELS) as ItemStatus[]).map((st) => (
                <option key={st} value={st} className="bg-[#121722] text-slate-100">
                  {STATUS_LABELS[st]}
                </option>
              ))}
            </select>
          ) : (
            <span
              className={`rounded-lg border px-2 py-1 text-xs font-medium ${STATUS_COLORS[item.status]}`}
            >
              {STATUS_LABELS[item.status]}
            </span>
          )}

          {canEdit ? (
            <button
              type="button"
              aria-label={
                item.is_favorite ? "Remover dos favoritos" : "Favoritar"
              }
              onClick={() => onToggleFavorite(item)}
              className={`rounded-lg border p-1.5 transition ${
                item.is_favorite
                  ? "border-rose-500/40 bg-rose-500/15 text-rose-400"
                  : "border-slate-700/80 bg-slate-800/50 text-slate-400 hover:text-rose-300"
              }`}
            >
              <Heart
                className={`h-4 w-4 ${item.is_favorite ? "fill-current" : ""}`}
              />
            </button>
          ) : item.is_favorite ? (
            <span
              title="Favorito"
              className="rounded-lg border border-rose-500/40 bg-rose-500/15 p-1.5 text-rose-400"
            >
              <Heart className="h-4 w-4 fill-current" />
            </span>
          ) : null}

          <Link
            href={`/jogo/${item.id}`}
            title="Abrir página do link e mensagem original"
            className="rounded-lg border border-slate-700/80 bg-slate-800/50 p-1.5 text-slate-300 transition hover:border-indigo-500/40 hover:text-indigo-300"
          >
            <MessageSquareText className="h-4 w-4" />
          </Link>

          {canEdit ? (
            <button
              type="button"
              onClick={() => onOpenDetail(item)}
              title="Edição rápida"
              className="rounded-lg border border-slate-700/80 bg-slate-800/50 p-1.5 text-slate-300 transition hover:border-indigo-500/40 hover:text-indigo-300"
            >
              <Pencil className="h-4 w-4" />
            </button>
          ) : null}

          {isBroken ? (
            <Link
              href={`/jogo/${item.id}`}
              className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/20 px-2.5 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/30"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              Indisponível
            </Link>
          ) : (
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500"
            >
              Abrir
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      </article>
    );
  }

  return (
    <article
      className={`group flex flex-col overflow-hidden rounded-2xl border bg-[#121722] shadow-lg shadow-black/20 transition-all duration-200 hover:-translate-y-0.5 ${
        isSelected
          ? "border-rose-400 ring-2 ring-rose-500/50"
          : isBroken
            ? "border-rose-500/45 hover:border-rose-400/70 hover:shadow-rose-950/30"
            : "border-slate-800/90 hover:border-indigo-500/40 hover:shadow-indigo-950/30"
      }`}
    >
      {/* 16:9 Cover */}
      <div className="relative aspect-video w-full overflow-hidden border-b border-slate-800/80 bg-[#0D1119]">
        <Link
          href={`/jogo/${item.id}`}
          className="block h-full w-full text-left"
        >
          <CoverMedia
            key={item.image_url ?? "fallback"}
            imageUrl={item.image_url}
            title={item.title}
            sourceType={item.source_type}
            siteName={item.site_name}
          />
        </Link>

        {/* Top badges */}
        <div className="pointer-events-none absolute top-2.5 left-2.5 right-12 flex flex-wrap items-center gap-1.5">
          {canEdit && onToggleSelect ? (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onToggleSelect(item);
              }}
              aria-label={isSelected ? "Desmarcar item" : "Selecionar item para exclusão"}
              className={`pointer-events-auto flex h-5 w-5 items-center justify-center rounded-md border backdrop-blur-md transition ${
                isSelected
                  ? "border-rose-400 bg-rose-600 text-white"
                  : "border-slate-500/80 bg-black/60 text-transparent hover:border-white"
              }`}
            >
              <Check className="h-3.5 w-3.5" />
            </button>
          ) : null}
          <span
            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold backdrop-blur-md ${sourceMeta.badgeClass}`}
          >
            {item.site_name}
          </span>
          {item.price_info ? (
            <span className="inline-flex items-center rounded-md border border-amber-400/40 bg-amber-500/20 px-2 py-0.5 text-[11px] font-bold text-amber-200 backdrop-blur-md">
              {item.price_info}
            </span>
          ) : null}
          {item.file_size ? (
            <span className="inline-flex items-center rounded-md border border-emerald-400/30 bg-emerald-950/75 px-2 py-0.5 text-[11px] font-semibold text-emerald-300 backdrop-blur-md">
              {item.file_size}
            </span>
          ) : null}
          {extraSummary.dlc > 0 ? (
            <span className="inline-flex items-center rounded-md border border-purple-400/45 bg-purple-950/85 px-2 py-0.5 text-[11px] font-semibold text-purple-200 backdrop-blur-md">
              +{extraSummary.dlc > 1 ? `${extraSummary.dlc} DLCs` : "DLC"}
            </span>
          ) : null}
          {extraSummary.updates > 0 ? (
            <span className="inline-flex items-center rounded-md border border-cyan-400/45 bg-cyan-950/85 px-2 py-0.5 text-[11px] font-semibold text-cyan-200 backdrop-blur-md">
              +{extraSummary.updates > 1 ? `${extraSummary.updates} Updates` : "Update"}
            </span>
          ) : null}
          {extraSummary.backport > 0 ? (
            <span className="inline-flex items-center rounded-md border border-amber-400/45 bg-amber-950/85 px-2 py-0.5 text-[11px] font-semibold text-amber-200 backdrop-blur-md">
              +Backport
            </span>
          ) : null}
          {extraSummary.mirrors > 0 ? (
            <span className="inline-flex items-center rounded-md border border-emerald-400/45 bg-emerald-950/85 px-2 py-0.5 text-[11px] font-semibold text-emerald-200 backdrop-blur-md">
              {extraSummary.mirrors + 1} fontes
            </span>
          ) : null}
          {extraSummary.dub > 0 ? (
            <span className="inline-flex items-center rounded-md border border-teal-400/45 bg-teal-950/85 px-2 py-0.5 text-[11px] font-semibold text-teal-200 backdrop-blur-md">
              +Dublagem
            </span>
          ) : null}
          {extraSummary.parts > 0 ? (
            <span className="inline-flex items-center rounded-md border border-indigo-400/35 bg-indigo-950/80 px-2 py-0.5 text-[11px] font-semibold text-indigo-200 backdrop-blur-md">
              +{extraSummary.parts} partes
            </span>
          ) : null}
          {isBroken ? (
            <span className="inline-flex items-center gap-1 rounded-md border border-rose-400/50 bg-rose-950/85 px-2 py-0.5 text-[11px] font-bold text-rose-200 backdrop-blur-md">
              <AlertTriangle className="h-3 w-3" />
              Link quebrado
            </span>
          ) : canEdit && item.broken_reports > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-md border border-amber-400/50 bg-amber-950/85 px-2 py-0.5 text-[11px] font-semibold text-amber-200 backdrop-blur-md">
              <Flag className="h-3 w-3" />
              Reportado ({item.broken_reports})
            </span>
          ) : null}
        </div>

        {/* Favorite button */}
        {canEdit ? (
          <button
            type="button"
            aria-label={item.is_favorite ? "Remover dos favoritos" : "Favoritar"}
            onClick={() => onToggleFavorite(item)}
            className={`absolute top-2.5 right-2.5 rounded-full border p-1.5 backdrop-blur-md transition ${
              item.is_favorite
                ? "border-rose-400/50 bg-rose-500/25 text-rose-300"
                : "border-white/15 bg-black/45 text-slate-200 hover:border-rose-400/40 hover:text-rose-300"
            }`}
          >
            <Heart
              className={`h-4 w-4 ${item.is_favorite ? "fill-current" : ""}`}
            />
          </button>
        ) : item.is_favorite ? (
          <span
            title="Favorito"
            className="pointer-events-none absolute top-2.5 right-2.5 rounded-full border border-rose-400/50 bg-rose-500/25 p-1.5 text-rose-300 backdrop-blur-md"
          >
            <Heart className="h-4 w-4 fill-current" />
          </span>
        ) : null}

        {item.title_id ? (
          <span className="pointer-events-none absolute bottom-2 left-2.5 rounded border border-cyan-400/30 bg-slate-950/80 px-1.5 py-0.5 font-mono text-[10px] font-medium text-cyan-300 backdrop-blur-sm">
            {item.title_id}
          </span>
        ) : null}
      </div>

      {/* Body */}
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-[11px] font-medium text-indigo-300/90">
            {item.category} • {item.platform}
          </span>
          {/* 5-star rating */}
          {canEdit ? (
            <div className="flex items-center gap-0.5" title="Avaliação">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  aria-label={`Avaliar com ${star} estrelas`}
                  onClick={() =>
                    onUpdateRating(item, item.rating === star ? 0 : star)
                  }
                  className="p-0.5 text-slate-600 transition hover:scale-110 hover:text-amber-400"
                >
                  <Star
                    className={`h-3.5 w-3.5 ${
                      star <= item.rating
                        ? "fill-amber-400 text-amber-400"
                        : ""
                    }`}
                  />
                </button>
              ))}
            </div>
          ) : item.rating > 0 ? (
            <div className="flex items-center gap-0.5" title="Avaliação">
              {[1, 2, 3, 4, 5].map((star) => (
                <Star
                  key={star}
                  className={`h-3.5 w-3.5 ${
                    star <= item.rating
                      ? "fill-amber-400 text-amber-400"
                      : "text-slate-700"
                  }`}
                />
              ))}
            </div>
          ) : null}
        </div>

        <Link
          href={`/jogo/${item.id}`}
          className="mt-1.5 block text-left"
        >
          <h3 className="line-clamp-2 text-[15px] font-bold leading-snug text-slate-100 transition-colors group-hover:text-indigo-300">
            {item.title}
          </h3>
        </Link>

        <p className="mt-1.5 line-clamp-2 flex-1 text-xs leading-relaxed text-slate-400">
          {item.description || item.original_message || item.url}
        </p>

        {/* Tags + Status */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {canEdit ? (
            <select
              aria-label="Status"
              value={item.status}
              onChange={(e) =>
                onUpdateStatus(item, e.target.value as ItemStatus)
              }
              className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold outline-none transition ${STATUS_COLORS[item.status]} bg-[#0F141F]`}
            >
              {(Object.keys(STATUS_LABELS) as ItemStatus[]).map((st) => (
                <option key={st} value={st} className="bg-[#121722] text-slate-100">
                  {STATUS_LABELS[st]}
                </option>
              ))}
            </select>
          ) : (
            <span
              className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${STATUS_COLORS[item.status]}`}
            >
              {STATUS_LABELS[item.status]}
            </span>
          )}

          {item.tags.slice(0, 3).map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => onSelectTag(tag)}
              className="rounded-md border border-slate-700/70 bg-slate-800/60 px-2 py-0.5 text-[11px] text-slate-300 transition hover:border-indigo-500/40 hover:text-indigo-300"
            >
              #{tag}
            </button>
          ))}
        </div>

        {/* Footer: Sender, Date, Detail, External Link */}
        <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-slate-800/80 pt-3">
          <Link
            href={`/jogo/${item.id}`}
            className="flex min-w-0 items-center gap-2 text-left text-xs text-slate-400 hover:text-slate-200"
            title="Abrir página do link e mensagem original"
          >
            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-emerald-500/30 bg-emerald-500/15 text-[10px] font-bold text-emerald-300">
              {getInitials(item.sender)}
            </span>
            <div className="min-w-0">
              <div className="truncate font-medium text-slate-300">
                {item.sender || "Adicionado manualmente"}
              </div>
              {dateLabel ? (
                <div className="text-[10px] text-slate-500">{dateLabel}</div>
              ) : null}
            </div>
          </Link>

          <div className="flex shrink-0 items-center gap-1.5">
            <Link
              href={`/jogo/${item.id}`}
              title="Abrir página dedicada e mensagem do WhatsApp"
              className="rounded-lg border border-slate-700/80 bg-slate-800/60 p-1.5 text-slate-300 transition hover:border-indigo-500/40 hover:text-indigo-300"
            >
              <MessageSquareText className="h-3.5 w-3.5" />
            </Link>
            {canEdit ? (
              <button
                type="button"
                onClick={() => onOpenDetail(item)}
                title="Edição rápida"
                className="rounded-lg border border-slate-700/80 bg-slate-800/60 p-1.5 text-slate-300 transition hover:border-indigo-500/40 hover:text-indigo-300"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            ) : null}
            {isBroken ? (
              <Link
                href={`/jogo/${item.id}`}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/20 px-2.5 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/30"
              >
                <AlertTriangle className="h-3 w-3" />
                Indisponível
              </Link>
            ) : (
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500"
              >
                Abrir
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
        </div>
      </div>
    </article>
  );
});

export default GameCard;
