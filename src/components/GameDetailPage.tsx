"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Flag,
  Flame,
  Gamepad2,
  Heart,
  Link2,
  Loader2,
  MessageSquareQuote,
  MonitorPlay,
  Pencil,
  RefreshCw,
  Share2,
  Star,
  Tag,
  User,
} from "lucide-react";
import ItemDetailModal from "./ItemDetailModal";
import {
  EXTRA_LINK_KIND_COLORS,
  EXTRA_LINK_KIND_LABELS,
  LINK_HEALTH_COLORS,
  LINK_HEALTH_LABELS,
  SOURCE_META,
  STATUS_COLORS,
  STATUS_LABELS,
  type CatalogItem,
  type ItemStatus,
  type SourceType,
} from "@/lib/types";

interface GameDetailPageProps {
  initialItem: CatalogItem;
  relatedItems: CatalogItem[];
  canEdit: boolean;
}

function SourceIcon({
  sourceType,
  className = "w-10 h-10",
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

function renderMessageWithLinks(message: string, currentUrl: string) {
  const parts = message.split(/(https?:\/\/[^\s<>"'`]+)/gi);
  return parts.map((part, idx) => {
    if (/^https?:\/\//i.test(part)) {
      const isCurrent = part.startsWith(currentUrl) || currentUrl.startsWith(part);
      return (
        <a
          key={idx}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          className={`break-all underline underline-offset-2 ${
            isCurrent
              ? "rounded bg-emerald-500/20 px-1 py-0.5 font-semibold text-emerald-200"
              : "text-indigo-300 hover:text-indigo-200"
          }`}
        >
          {part}
        </a>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export default function GameDetailPage({
  initialItem,
  relatedItems,
  canEdit,
}: GameDetailPageProps) {
  const router = useRouter();
  const [item, setItem] = useState<CatalogItem>(initialItem);
  const [imgFailed, setImgFailed] = useState(false);
  const [copiedPage, setCopiedPage] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedExtraIdx, setCopiedExtraIdx] = useState<number | null>(null);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isCheckingLink, setIsCheckingLink] = useState(false);
  const [isReporting, setIsReporting] = useState(false);
  const [hasReported, setHasReported] = useState(false);
  const [reportFeedback, setReportFeedback] = useState<{
    type: "ok" | "broken";
    text: string;
  } | null>(null);

  useEffect(() => {
    try {
      if (window.localStorage.getItem(`gv_reported_${item.id}`) === "1") {
        setHasReported(true);
      }
    } catch {
      // ignore storage restrictions
    }
  }, [item.id]);

  const sourceMeta = SOURCE_META[item.source_type] ?? SOURCE_META.other;
  const isBroken = item.link_status === "broken";
  const addonKinds = new Set(["dlc", "update", "patch", "backport", "dub"]);
  const addonLinks = (item.extra_links ?? []).filter(
    (e) => e.kind && addonKinds.has(e.kind)
  );
  const partLinks = (item.extra_links ?? []).filter(
    (e) => !e.kind || !addonKinds.has(e.kind)
  );
  const hasBrokenPart = Boolean(
    item.extra_links?.some((e) => e.link_status === "broken")
  );

  const handleCopyExtraUrl = async (url: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedExtraIdx(idx);
      setTimeout(
        () => setCopiedExtraIdx((prev) => (prev === idx ? null : prev)),
        2000
      );
    } catch {
      // ignore
    }
  };

  const handleCheckLinkNow = async () => {
    if (!canEdit || isCheckingLink) return;
    setIsCheckingLink(true);
    setReportFeedback(null);
    try {
      const res = await fetch(`/api/items/${item.id}/check-link`, {
        method: "POST",
      });
      const data = (await res.json()) as { item?: CatalogItem; error?: string };
      if (!res.ok || !data.item) {
        throw new Error(data.error || "Falha ao validar link.");
      }
      setItem(data.item);
      setReportFeedback({
        type: data.item.link_status === "broken" ? "broken" : "ok",
        text:
          data.item.link_status === "broken"
            ? `Validação concluída: link quebrado (${data.item.link_error || "indisponível"}).`
            : data.item.link_status === "ok"
              ? "Validação concluída: link online!"
              : `Verificação pendente: ${data.item.link_error || "verificar manualmente"}.`,
      });
    } catch (err) {
      setReportFeedback({
        type: "broken",
        text:
          err instanceof Error ? err.message : "Erro ao validar este link.",
      });
    } finally {
      setIsCheckingLink(false);
    }
  };

  const handleReportBroken = async () => {
    if (isReporting || hasReported) return;
    setIsReporting(true);
    setReportFeedback(null);
    try {
      const res = await fetch(`/api/items/${item.id}/report-broken`, {
        method: "POST",
      });
      const data = (await res.json()) as {
        item?: CatalogItem;
        confirmedBroken?: boolean;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || "Não foi possível enviar o aviso.");
      }
      if (data.item) {
        setItem(data.item);
      }
      setHasReported(true);
      try {
        window.localStorage.setItem(`gv_reported_${item.id}`, "1");
      } catch {
        // ignore
      }
      setReportFeedback({
        type: data.confirmedBroken ? "broken" : "ok",
        text:
          data.message ||
          "Aviso enviado! Nossa equipe foi informada e um novo link será disponibilizado assim que possível.",
      });
    } catch (err) {
      setReportFeedback({
        type: "broken",
        text:
          err instanceof Error
            ? err.message
            : "Erro ao informar link quebrado.",
      });
    } finally {
      setIsReporting(false);
    }
  };

  const handleCopyPageUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedPage(true);
      setTimeout(() => setCopiedPage(false), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleCopyTargetUrl = async () => {
    try {
      await navigator.clipboard.writeText(item.url);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleToggleFavorite = async () => {
    if (!canEdit) return;
    const nextFav = !item.is_favorite;
    setItem((prev) => ({ ...prev, is_favorite: nextFav }));
    await fetch(`/api/items/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_favorite: nextFav }),
    });
  };

  const handleUpdateStatus = async (status: ItemStatus) => {
    if (!canEdit) return;
    setItem((prev) => ({ ...prev, status }));
    await fetch(`/api/items/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
  };

  const handleUpdateRating = async (rating: number) => {
    if (!canEdit) return;
    const next = item.rating === rating ? 0 : rating;
    setItem((prev) => ({ ...prev, rating: next }));
    await fetch(`/api/items/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rating: next }),
    });
  };

  return (
    <div className="min-h-screen bg-[#090C12] text-slate-100">
      {/* Top Sticky Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#090C12]/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-700/80 bg-[#121722] px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-indigo-500/50 hover:text-white sm:text-sm"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar ao catálogo
          </Link>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyPageUrl}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#121722] px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-indigo-500/50 sm:text-sm"
            >
              {copiedPage ? (
                <>
                  <Check className="h-4 w-4 text-emerald-400" />
                  Link copiado!
                </>
              ) : (
                <>
                  <Share2 className="h-4 w-4" />
                  Compartilhar página
                </>
              )}
            </button>

            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition sm:text-sm ${
                isBroken
                  ? "border border-slate-700 bg-[#121722] text-slate-300 hover:border-rose-500/40 hover:text-rose-200"
                  : "bg-indigo-600 text-white shadow-md shadow-indigo-600/25 hover:bg-indigo-500"
              }`}
            >
              {isBroken ? "Tentar abrir mesmo assim" : "Abrir Link"}
              <ExternalLink className="h-4 w-4" />
            </a>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-8 px-4 py-6 sm:px-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Main Hero Column */}
          <div className="space-y-6 lg:col-span-2">
            {/* Broken Link Alert Banner */}
            {isBroken ? (
              <div
                role="alert"
                className="rounded-2xl border border-rose-500/45 bg-rose-950/40 p-5 shadow-lg shadow-rose-950/20"
              >
                <div className="flex items-start gap-3">
                  <div className="rounded-xl border border-rose-500/40 bg-rose-500/20 p-2.5 text-rose-300">
                    <AlertTriangle className="h-5 w-5" />
                  </div>
                  <div className="flex-1 space-y-2">
                    <h2 className="text-base font-bold text-rose-200">
                      Link temporariamente indisponível
                    </h2>
                    <p className="text-sm leading-relaxed text-rose-100/90">
                      Este link está quebrado ou fora do ar no momento. O
                      problema já foi informado no sistema e um novo link será
                      disponibilizado assim que possível.
                    </p>
                    {item.link_error || item.link_checked_at ? (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-rose-300/85">
                        {item.link_error ? (
                          <span>Motivo: {item.link_error}</span>
                        ) : null}
                        {item.link_checked_at ? (
                          <span>
                            • Verificado em{" "}
                            {new Date(item.link_checked_at).toLocaleString(
                              "pt-BR"
                            )}
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                    {canEdit ? (
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setIsEditOpen(true)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Substituir por novo link
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCheckLinkNow()}
                          disabled={isCheckingLink}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/40 bg-rose-500/15 px-3.5 py-2 text-xs font-semibold text-rose-100 hover:bg-rose-500/25 disabled:opacity-50"
                        >
                          {isCheckingLink ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="h-3.5 w-3.5" />
                          )}
                          Revalidar agora
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : null}

            {/* Cover */}
            <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-slate-800 bg-[#101521] shadow-xl">
              {item.image_url && !imgFailed ? (
                <img
                  src={item.image_url}
                  alt={item.title}
                  onError={() => setImgFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div
                  className={`flex h-full w-full flex-col items-center justify-center bg-gradient-to-br ${sourceMeta.gradientClass} p-6 text-center`}
                >
                  <div className="rounded-2xl border border-white/10 bg-black/30 p-4 text-slate-200 shadow-inner">
                    <SourceIcon sourceType={item.source_type} />
                  </div>
                  <span className="mt-3 text-sm font-bold tracking-wider text-slate-300/90 uppercase">
                    {item.site_name}
                  </span>
                </div>
              )}

              <div className="pointer-events-none absolute top-3.5 left-3.5 flex flex-wrap gap-2">
                <span
                  className={`rounded-lg border px-2.5 py-1 text-xs font-semibold backdrop-blur-md ${sourceMeta.badgeClass}`}
                >
                  {item.site_name}
                </span>
                {item.price_info ? (
                  <span className="rounded-lg border border-amber-400/40 bg-amber-500/25 px-2.5 py-1 text-xs font-bold text-amber-200 backdrop-blur-md">
                    {item.price_info}
                  </span>
                ) : null}
                {item.file_size ? (
                  <span className="rounded-lg border border-emerald-400/35 bg-emerald-950/80 px-2.5 py-1 text-xs font-semibold text-emerald-300 backdrop-blur-md">
                    {item.file_size}
                  </span>
                ) : null}
                {item.title_id ? (
                  <span className="rounded-lg border border-cyan-400/35 bg-slate-950/85 px-2.5 py-1 font-mono text-xs font-semibold text-cyan-300 backdrop-blur-md">
                    {item.title_id}
                  </span>
                ) : null}
              </div>
            </div>

            {/* Title & Description */}
            <div className="space-y-3 rounded-2xl border border-slate-800 bg-[#101521] p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${STATUS_COLORS[item.status]}`}
                  >
                    {STATUS_LABELS[item.status]}
                  </span>
                  <span className="rounded-lg border border-slate-700 bg-slate-800/70 px-2.5 py-1 text-xs font-medium text-slate-200">
                    {item.category} • {item.platform}
                  </span>
                </div>

                {item.rating > 0 || canEdit ? (
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((s) =>
                      canEdit ? (
                        <button
                          key={s}
                          type="button"
                          onClick={() => void handleUpdateRating(s)}
                          className="p-0.5 text-slate-600 transition hover:scale-110 hover:text-amber-400"
                        >
                          <Star
                            className={`h-4 w-4 ${
                              s <= item.rating
                                ? "fill-amber-400 text-amber-400"
                                : ""
                            }`}
                          />
                        </button>
                      ) : (
                        <Star
                          key={s}
                          className={`h-4 w-4 ${
                            s <= item.rating
                              ? "fill-amber-400 text-amber-400"
                              : "text-slate-700"
                          }`}
                        />
                      )
                    )}
                  </div>
                ) : null}
              </div>

              <h1 className="text-2xl font-extrabold leading-tight text-white sm:text-3xl">
                {item.title}
              </h1>

              {item.description ? (
                <p className="text-sm leading-relaxed text-slate-300">
                  {item.description}
                </p>
              ) : null}

              {/* Destination Link Box */}
              <div className="mt-4 space-y-3 rounded-xl border border-slate-800 bg-[#0A0E16] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                      LINK_HEALTH_COLORS[item.link_status]
                    }`}
                  >
                    {item.link_status === "ok" ? (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    ) : item.link_status === "broken" ? (
                      <AlertTriangle className="h-3.5 w-3.5" />
                    ) : (
                      <Flag className="h-3.5 w-3.5" />
                    )}
                    {item.link_status === "ok"
                      ? "Link online"
                      : LINK_HEALTH_LABELS[item.link_status]}
                  </span>

                  {!isBroken ? (
                    <button
                      type="button"
                      onClick={() => void handleReportBroken()}
                      disabled={isReporting || hasReported}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-200 transition hover:bg-amber-500/20 disabled:cursor-default disabled:opacity-65"
                    >
                      {isReporting ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Flag className="h-3 w-3" />
                      )}
                      {hasReported
                        ? "Aviso enviado"
                        : "Link quebrado? Avisar"}
                    </button>
                  ) : null}
                </div>

                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1 break-all font-mono text-xs text-slate-300">
                    {item.url}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyTargetUrl}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#121722] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                    >
                      {copiedUrl ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                          Copiada
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copiar URL
                        </>
                      )}
                    </button>
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold ${
                        isBroken
                          ? "border border-slate-700 bg-[#121722] text-slate-300 hover:border-rose-500/40"
                          : "bg-indigo-600 text-white hover:bg-indigo-500"
                      }`}
                    >
                      {isBroken ? "Tentar abrir" : "Abrir"}
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </div>

                {reportFeedback ? (
                  <div
                    className={`rounded-lg border px-3 py-2 text-xs ${
                      reportFeedback.type === "broken"
                        ? "border-rose-500/40 bg-rose-500/15 text-rose-200"
                        : "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                    }`}
                  >
                    {reportFeedback.text}
                  </div>
                ) : null}
              </div>
            </div>

            {/* Grouped DLCs, Updates, Patches, Backports, Dubbing */}
            {addonLinks.length > 0 ? (
              <section className="space-y-3 rounded-2xl border border-indigo-500/30 bg-[#101521] p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-slate-100">
                      DLCs, Updates &amp; Complementos do Jogo ({addonLinks.length})
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-400">
                      Links complementares agrupados automaticamente com este jogo
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {addonLinks.map((extra, idx) => {
                    const kind = extra.kind ?? "other";
                    const kindColor =
                      EXTRA_LINK_KIND_COLORS[kind] ?? EXTRA_LINK_KIND_COLORS.other;
                    const kindLabel =
                      EXTRA_LINK_KIND_LABELS[kind] ?? EXTRA_LINK_KIND_LABELS.other;
                    const partBroken = extra.link_status === "broken";
                    return (
                      <div
                        key={`${extra.url}-${idx}`}
                        className={`flex flex-col justify-between gap-2.5 rounded-xl border p-3.5 ${
                          partBroken
                            ? "border-rose-500/45 bg-rose-500/10"
                            : "border-slate-700/80 bg-[#0A0E16]"
                        }`}
                      >
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span
                              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase ${kindColor}`}
                            >
                              {kindLabel}
                            </span>
                            {partBroken ? (
                              <span className="rounded bg-rose-500/25 px-1.5 py-0.5 text-[10px] font-semibold text-rose-200">
                                Quebrada
                              </span>
                            ) : null}
                          </div>
                          <div className="text-xs font-bold text-slate-100">
                            {extra.label}
                          </div>
                          <div className="truncate font-mono text-[11px] text-slate-400">
                            {extra.url}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => void handleCopyExtraUrl(extra.url, idx)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#121722] px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-800"
                          >
                            {copiedExtraIdx === idx ? (
                              <>
                                <Check className="h-3 w-3 text-emerald-400" />
                                Copiada
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" />
                                Copiar
                              </>
                            )}
                          </button>
                          <a
                            href={extra.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`inline-flex flex-1 items-center justify-center gap-1 rounded-lg px-3 py-1 text-[11px] font-semibold ${
                              partBroken
                                ? "border border-rose-500/40 bg-rose-500/20 text-rose-200 hover:bg-rose-500/30"
                                : "bg-indigo-600 text-white hover:bg-indigo-500"
                            }`}
                          >
                            Abrir
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ) : null}

            {/* Extra Links / Parts */}
            {partLinks.length > 0 ? (
              <section className="space-y-3 rounded-2xl border border-slate-800 bg-[#101521] p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-slate-100">
                    Partes / Links Adicionais ({partLinks.length + 1} partes)
                  </h2>
                  {hasBrokenPart ? (
                    <span className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[11px] font-semibold text-rose-200">
                      <AlertTriangle className="h-3 w-3" />
                      Uma ou mais partes quebradas — reposição em breve
                    </span>
                  ) : null}
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition ${
                      isBroken
                        ? "border-rose-500/45 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20"
                        : "border-indigo-500/40 bg-indigo-500/10 text-indigo-200 hover:bg-indigo-500/20"
                    }`}
                  >
                    <span>Parte 1 (Principal)</span>
                    <span className="inline-flex items-center gap-1.5">
                      {isBroken ? (
                        <span className="rounded bg-rose-500/25 px-1.5 py-0.5 text-[10px] text-rose-200">
                          Quebrada
                        </span>
                      ) : null}
                      <ExternalLink className="h-3.5 w-3.5" />
                    </span>
                  </a>
                  {partLinks.map((extra, idx) => {
                    const partBroken = extra.link_status === "broken";
                    return (
                      <a
                        key={`${extra.url}-${idx}`}
                        href={extra.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition ${
                          partBroken
                            ? "border-rose-500/45 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20"
                            : "border-slate-700/80 bg-[#0A0E16] text-slate-200 hover:border-indigo-500/50 hover:text-indigo-200"
                        }`}
                      >
                        <span className="truncate">{extra.label}</span>
                        <span className="inline-flex shrink-0 items-center gap-1.5">
                          {partBroken ? (
                            <span className="rounded bg-rose-500/25 px-1.5 py-0.5 text-[10px] text-rose-200">
                              Quebrada
                            </span>
                          ) : null}
                          <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                        </span>
                      </a>
                    );
                  })}
                </div>
              </section>
            ) : null}

            {/* WhatsApp Original Message */}
            {item.original_message || item.sender ? (
              <section className="rounded-2xl border border-emerald-500/25 bg-[#0B1D17] p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-2 font-bold text-emerald-300">
                    <MessageSquareQuote className="h-4 w-4" />
                    {item.sender || "Mensagem do grupo"}
                  </span>
                  {item.sent_at ? (
                    <span className="text-emerald-200/70">
                      {new Date(item.sent_at).toLocaleString("pt-BR")}
                    </span>
                  ) : null}
                </div>
                {item.original_message ? (
                  <pre className="mt-3 whitespace-pre-wrap break-words font-sans text-sm leading-relaxed text-slate-200">
                    {renderMessageWithLinks(item.original_message, item.url)}
                  </pre>
                ) : null}
              </section>
            ) : null}
          </div>

          {/* Sidebar Column */}
          <aside className="space-y-5">
            {/* Admin Actions */}
            {canEdit ? (
              <div className="space-y-3 rounded-2xl border border-indigo-500/30 bg-[#101521] p-5">
                <div className="text-xs font-bold tracking-wider text-indigo-300 uppercase">
                  Ações de Administrador
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setIsEditOpen(true)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Editar / Trocar Capa
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleFavorite}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                      item.is_favorite
                        ? "border-rose-500/40 bg-rose-500/15 text-rose-300"
                        : "border-slate-700 bg-[#0A0E16] text-slate-300 hover:text-rose-300"
                    }`}
                  >
                    <Heart
                      className={`h-4 w-4 ${item.is_favorite ? "fill-current" : ""}`}
                    />
                  </button>
                </div>

                <select
                  aria-label="Status do item"
                  value={item.status}
                  onChange={(e) =>
                    void handleUpdateStatus(e.target.value as ItemStatus)
                  }
                  className="w-full rounded-xl border border-slate-700 bg-[#0A0E16] px-3 py-2 text-xs font-medium text-slate-200 outline-none focus:border-indigo-500"
                >
                  {(Object.keys(STATUS_LABELS) as ItemStatus[]).map((st) => (
                    <option key={st} value={st}>
                      Status: {STATUS_LABELS[st]}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => void handleCheckLinkNow()}
                  disabled={isCheckingLink}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-[#0A0E16] px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-emerald-500/40 hover:text-emerald-200 disabled:opacity-50"
                >
                  {isCheckingLink ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  Validar link agora
                </button>

                {item.broken_reports > 0 ? (
                  <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                    <strong>{item.broken_reports}</strong> aviso(s) de link
                    quebrado enviado(s) por usuários.
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* Metadata Info Card */}
            <div className="space-y-3 rounded-2xl border border-slate-800 bg-[#101521] p-5">
              <h2 className="text-xs font-bold tracking-wider text-slate-400 uppercase">
                Informações
              </h2>
              <dl className="space-y-2.5 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-400">Fonte</dt>
                  <dd className="font-semibold text-slate-200">{item.site_name}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-400">Plataforma</dt>
                  <dd className="font-semibold text-slate-200">{item.platform}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-400">Categoria</dt>
                  <dd className="font-semibold text-slate-200">{item.category}</dd>
                </div>
                {item.title_id ? (
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-400">Title ID</dt>
                    <dd className="font-mono font-semibold text-cyan-300">
                      {item.title_id}
                    </dd>
                  </div>
                ) : null}
                {item.file_size ? (
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-400">Tamanho</dt>
                    <dd className="font-semibold text-emerald-300">
                      {item.file_size}
                    </dd>
                  </div>
                ) : null}
                {item.price_info ? (
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-400">Preço</dt>
                    <dd className="font-semibold text-amber-300">
                      {item.price_info}
                    </dd>
                  </div>
                ) : null}
                {item.sender ? (
                  <div className="flex justify-between gap-2">
                    <dt className="inline-flex items-center gap-1 text-slate-400">
                      <User className="h-3.5 w-3.5" />
                      Enviado por
                    </dt>
                    <dd className="truncate font-semibold text-slate-200">
                      {item.sender}
                    </dd>
                  </div>
                ) : null}
                {item.sent_at ? (
                  <div className="flex justify-between gap-2">
                    <dt className="inline-flex items-center gap-1 text-slate-400">
                      <Calendar className="h-3.5 w-3.5" />
                      Data
                    </dt>
                    <dd className="font-semibold text-slate-200">
                      {new Date(item.sent_at).toLocaleDateString("pt-BR")}
                    </dd>
                  </div>
                ) : null}
              </dl>

              {item.tags.length > 0 ? (
                <div className="border-t border-slate-800 pt-3">
                  <div className="mb-2 text-[11px] font-semibold text-slate-400">
                    Tags
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {item.tags.map((tag) => (
                      <Link
                        key={tag}
                        href={`/?tag=${encodeURIComponent(tag)}`}
                        className="rounded-md border border-slate-700/80 bg-[#0A0E16] px-2 py-0.5 text-[11px] text-slate-300 transition hover:border-indigo-500/40 hover:text-indigo-300"
                      >
                        #{tag}
                      </Link>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>

            {item.notes ? (
              <div className="rounded-2xl border border-slate-800 bg-[#101521] p-5">
                <h2 className="text-xs font-bold tracking-wider text-slate-400 uppercase">
                  Observações
                </h2>
                <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-slate-200">
                  {item.notes}
                </p>
              </div>
            ) : null}
          </aside>
        </div>

        {/* Related Items */}
        {relatedItems.length > 0 ? (
          <section className="space-y-3 border-t border-slate-800/80 pt-6">
            <h2 className="text-base font-bold text-slate-100">
              Outros links enviados juntos ou relacionados
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {relatedItems.map((rel) => {
                const relMeta = SOURCE_META[rel.source_type] ?? SOURCE_META.other;
                return (
                  <Link
                    key={rel.id}
                    href={`/jogo/${rel.id}`}
                    className="group flex flex-col justify-between rounded-xl border border-slate-800 bg-[#101521] p-4 transition hover:border-indigo-500/40 hover:bg-[#151C2B]"
                  >
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${relMeta.badgeClass}`}
                        >
                          {rel.site_name}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {rel.platform}
                        </span>
                      </div>
                      <h3 className="mt-2 line-clamp-2 text-sm font-bold text-slate-100 group-hover:text-indigo-300">
                        {rel.title}
                      </h3>
                    </div>
                    <div className="mt-2 truncate font-mono text-[11px] text-slate-500">
                      {rel.url}
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        ) : null}
      </main>

      {canEdit && isEditOpen ? (
        <ItemDetailModal
          key={item.id}
          item={item}
          canEdit={canEdit}
          onClose={() => setIsEditOpen(false)}
          onUpdated={(updated) => {
            setItem(updated);
            setIsEditOpen(false);
          }}
          onDeleted={() => {
            router.push("/");
          }}
        />
      ) : null}
    </div>
  );
}
