"use client";

import React, {
  useCallback,
  useDeferredValue,
  useEffect,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Download,
  FileSpreadsheet,
  Flag,
  Gamepad2,
  Grid2x2,
  Heart,
  Layers,
  Link2Off,
  List,
  Loader2,
  Lock,
  LogOut,
  MessageSquarePlus,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import AddLinkModal from "./AddLinkModal";
import AdminLoginModal from "./AdminLoginModal";
import GameCard from "./GameCard";
import ImportWhatsAppModal from "./ImportWhatsAppModal";
import ItemDetailModal from "./ItemDetailModal";
import {
  STATUS_LABELS,
  type CatalogFacets,
  type CatalogItem,
  type ItemStatus,
  type ListItemsResult,
  type SortOption,
} from "@/lib/types";

interface CatalogAppProps {
  initialData: ListItemsResult;
  initialIsAdmin: boolean;
  authEnabled: boolean;
  initialFilters?: {
    q: string;
    tag: string;
    platform: string;
    category: string;
    status: string;
    link_status?: string;
    sender: string;
  };
}

export default function CatalogApp({
  initialData,
  initialIsAdmin,
  authEnabled,
  initialFilters,
}: CatalogAppProps) {
  const [isAdmin, setIsAdmin] = useState(initialIsAdmin);
  const [isLoginOpen, setIsLoginOpen] = useState(false);
  const [items, setItems] = useState<CatalogItem[]>(initialData.items);
  const [facets, setFacets] = useState<CatalogFacets>(initialData.facets);
  const [totalFiltered, setTotalFiltered] = useState<number>(
    initialData.totalFiltered
  );
  const [page, setPage] = useState<number>(initialData.page);
  const [hasMore, setHasMore] = useState<boolean>(initialData.hasMore);

  // Filters
  const [searchInput, setSearchInput] = useState(initialFilters?.q ?? "");
  const deferredSearch = useDeferredValue(searchInput);
  const [statusFilter, setStatusFilter] = useState<string>(
    initialFilters?.status ?? "all"
  );
  const [linkStatusFilter, setLinkStatusFilter] = useState<string>(
    initialFilters?.link_status ?? "all"
  );
  const [favoriteOnly, setFavoriteOnly] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState(
    initialFilters?.category ?? "all"
  );
  const [platformFilter, setPlatformFilter] = useState(
    initialFilters?.platform ?? "all"
  );
  const [senderFilter, setSenderFilter] = useState(
    initialFilters?.sender ?? "all"
  );
  const [tagFilter, setTagFilter] = useState(initialFilters?.tag ?? "all");
  const [sortBy, setSortBy] = useState<SortOption>("sent_desc");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");

  // UI states
  const [isLoadingList, setIsLoadingList] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState<CatalogItem | null>(null);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [isSeeding, setIsSeeding] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Metadata enrichment loop
  const [isEnriching, setIsEnriching] = useState(false);
  const enrichStopRef = useRef(false);
  const isFirstMountRef = useRef(true);

  // Link health validation loop
  const [isValidatingLinks, setIsValidatingLinks] = useState(false);
  const [validateProgress, setValidateProgress] = useState({
    checked: 0,
    broken: 0,
    ok: 0,
    warning: 0,
  });
  const validateStopRef = useRef(false);
  const [isConsolidating, setIsConsolidating] = useState(false);
  const [isCategorizing, setIsCategorizing] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 4500);
  }, []);

  const buildQueryString = useCallback(
    (targetPage: number) => {
      const sp = new URLSearchParams();
      if (deferredSearch.trim()) sp.set("q", deferredSearch.trim());
      if (statusFilter !== "all") sp.set("status", statusFilter);
      if (linkStatusFilter !== "all") sp.set("link_status", linkStatusFilter);
      if (favoriteOnly) sp.set("favorite", "true");
      if (categoryFilter !== "all") sp.set("category", categoryFilter);
      if (platformFilter !== "all") sp.set("platform", platformFilter);
      if (senderFilter !== "all") sp.set("sender", senderFilter);
      if (tagFilter !== "all") sp.set("tag", tagFilter);
      sp.set("sort", sortBy);
      sp.set("page", String(targetPage));
      sp.set("limit", "20");
      return sp.toString();
    },
    [
      deferredSearch,
      statusFilter,
      linkStatusFilter,
      favoriteOnly,
      categoryFilter,
      platformFilter,
      senderFilter,
      tagFilter,
      sortBy,
    ]
  );

  const fetchItems = useCallback(
    async (targetPage = 1, append = false) => {
      if (append) setIsLoadingMore(true);
      else setIsLoadingList(true);

      try {
        const res = await fetch(`/api/items?${buildQueryString(targetPage)}`);
        if (!res.ok) return;
        const data = (await res.json()) as ListItemsResult;
        setItems((prev) => (append ? [...prev, ...data.items] : data.items));
        setFacets(data.facets);
        setTotalFiltered(data.totalFiltered);
        setPage(data.page);
        setHasMore(data.hasMore);
      } finally {
        setIsLoadingList(false);
        setIsLoadingMore(false);
      }
    },
    [buildQueryString]
  );

  useEffect(() => {
    if (isFirstMountRef.current) {
      isFirstMountRef.current = false;
      return;
    }
    void fetchItems(1, false);
  }, [fetchItems]);

  const runEnrichmentLoop = useCallback(
    async (mode: "pending" | "missing_covers" = "pending") => {
      if (isEnriching) return;
      enrichStopRef.current = false;
      setIsEnriching(true);
      let totalUpdated = 0;
      const processedIds: string[] = [];

      try {
        while (!enrichStopRef.current) {
          const res = await fetch("/api/items/enrich", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              limit: 6,
              mode,
              excludeIds: mode === "missing_covers" ? processedIds : undefined,
            }),
          });
          if (!res.ok) break;
          const data = (await res.json()) as {
            enrichedCount: number;
            updatedItems: CatalogItem[];
            remainingPendingCount: number;
          };

          for (const it of data.updatedItems) {
            processedIds.push(it.id);
          }

          if (data.updatedItems.length > 0) {
            totalUpdated += data.updatedItems.length;
            const updatedMap = new Map(
              data.updatedItems.map((it) => [it.id, it])
            );
            setItems((prev) =>
              prev.map((it) => updatedMap.get(it.id) ?? it)
            );
            if (mode === "pending") {
              setFacets((prev) => ({
                ...prev,
                pendingMetadataCount: Math.max(
                  0,
                  prev.pendingMetadataCount - data.updatedItems.length
                ),
              }));
            }
          }

          if (data.remainingPendingCount === 0 || data.enrichedCount === 0) {
            if (totalUpdated > 0) {
              await fetch("/api/items/consolidate-addons", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ dryRun: false }),
              }).catch(() => null);
            }
            await fetchItems(1, false);
            break;
          }
        }
        if (mode === "missing_covers") {
          showToast(
            totalUpdated > 0
              ? `Análise com IA concluída: ${totalUpdated} item(ns) processado(s).`
              : "Todos os itens já possuem nome e capa."
          );
        }
      } finally {
        setIsEnriching(false);
      }
    },
    [isEnriching, fetchItems, showToast]
  );

  const handlePauseEnrich = () => {
    enrichStopRef.current = true;
    setIsEnriching(false);
  };

  const runLinkValidationLoop = useCallback(
    async (mode: "unchecked" | "stale" | "broken") => {
      if (isValidatingLinks) return;
      validateStopRef.current = false;
      setIsValidatingLinks(true);
      setValidateProgress({ checked: 0, broken: 0, ok: 0, warning: 0 });
      const startedAtIso = mode === "stale" ? new Date().toISOString() : undefined;

      let totalChecked = 0;
      let totalBroken = 0;
      let totalOk = 0;
      let totalWarning = 0;

      try {
        while (!validateStopRef.current) {
          const res = await fetch("/api/items/validate-links", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              mode,
              limit: 8,
              olderThanIso: startedAtIso,
            }),
          });
          if (!res.ok) break;

          const data = (await res.json()) as {
            checkedCount: number;
            okInBatch: number;
            brokenInBatch: number;
            warningInBatch: number;
            updatedItems: CatalogItem[];
            remainingCount: number;
          };

          totalChecked += data.checkedCount;
          totalBroken += data.brokenInBatch;
          totalOk += data.okInBatch;
          totalWarning += data.warningInBatch;
          setValidateProgress({
            checked: totalChecked,
            broken: totalBroken,
            ok: totalOk,
            warning: totalWarning,
          });

          if (data.updatedItems.length > 0) {
            const updatedMap = new Map(
              data.updatedItems.map((it) => [it.id, it])
            );
            setItems((prev) =>
              prev.map((it) => updatedMap.get(it.id) ?? it)
            );
          }

          if (data.remainingCount === 0 || data.checkedCount === 0) {
            break;
          }
        }
        await fetchItems(1, false);
        if (totalChecked > 0) {
          showToast(
            `Validação concluída: ${totalChecked} verificado(s) • ${totalOk} online • ${totalBroken} quebrado(s) • ${totalWarning} aviso(s).`
          );
        }
      } finally {
        setIsValidatingLinks(false);
      }
    },
    [isValidatingLinks, fetchItems, showToast]
  );

  const handlePauseLinkValidation = () => {
    validateStopRef.current = true;
    setIsValidatingLinks(false);
  };

  const toggleSelectItem = useCallback((item: CatalogItem) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(item.id)) {
        next.delete(item.id);
      } else {
        next.add(item.id);
      }
      return next;
    });
  }, []);

  const handleSelectAllVisible = () => {
    setSelectedIds(new Set(items.map((item) => item.id)));
  };

  const handleClearSelection = () => {
    setSelectedIds(new Set());
  };

  const handleBulkDeleteBroken = async () => {
    const brokenCount = facets.linkHealthCounts?.broken ?? 0;
    if (isBulkDeleting || brokenCount === 0) return;
    const confirmed = window.confirm(
      `Excluir permanentemente todos os ${brokenCount} item(ns) marcados com link quebrado?`
    );
    if (!confirmed) return;

    setIsBulkDeleting(true);
    try {
      const res = await fetch("/api/items/bulk-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ link_status: "broken" }),
      });
      const data = (await res.json()) as {
        deletedCount?: number;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || "Falha ao excluir links quebrados.");
      }
      setSelectedIds(new Set());
      if (linkStatusFilter === "broken") {
        setLinkStatusFilter("all");
      }
      await fetchItems(1, false);
      showToast(
        `${data.deletedCount ?? 0} item(ns) com link quebrado excluído(s).`
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Erro ao excluir links quebrados."
      );
    } finally {
      setIsBulkDeleting(false);
    }
  };

  const handleBulkDeleteSelected = async () => {
    if (isBulkDeleting || selectedIds.size === 0) return;
    const count = selectedIds.size;
    const confirmed = window.confirm(
      `Excluir permanentemente ${count} item(ns) selecionado(s)?`
    );
    if (!confirmed) return;

    setIsBulkDeleting(true);
    try {
      const res = await fetch("/api/items/bulk-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: Array.from(selectedIds) }),
      });
      const data = (await res.json()) as {
        deletedCount?: number;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || "Falha ao excluir itens selecionados.");
      }
      setSelectedIds(new Set());
      await fetchItems(1, false);
      showToast(`${data.deletedCount ?? 0} item(ns) excluído(s) em lote.`);
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : "Erro ao excluir itens selecionados."
      );
    } finally {
      setIsBulkDeleting(false);
    }
  };

  const handleConsolidateAddons = async () => {
    if (isConsolidating) return;
    setIsConsolidating(true);
    try {
      const res = await fetch("/api/items/consolidate-addons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dryRun: false }),
      });
      const data = (await res.json()) as {
        mergedCount?: number;
        updatedParentsCount?: number;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || "Falha ao agrupar DLCs e Updates.");
      }
      await fetchItems(1, false);
      if ((data.mergedCount ?? 0) > 0) {
        showToast(
          `${data.mergedCount} DLC(s)/Update(s) agrupados em ${data.updatedParentsCount} jogo(s)!`
        );
      } else {
        showToast("Todas as DLCs e Updates compatíveis já estão agrupados.");
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Erro ao agrupar DLCs e Updates."
      );
    } finally {
      setIsConsolidating(false);
    }
  };

  const handleCategorizeGenres = async () => {
    if (isCategorizing) return;
    setIsCategorizing(true);
    try {
      const res = await fetch("/api/items/categorize", { method: "POST" });
      const data = (await res.json()) as {
        updatedCount?: number;
        totalScanned?: number;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || "Falha ao organizar gêneros.");
      }
      await fetchItems(1, false);
      showToast(
        (data.updatedCount ?? 0) > 0
          ? `${data.updatedCount} jogo(s) organizados em gêneros (Ação, Aventura, RPG, Luta...).`
          : "Todos os jogos compatíveis já estão com gênero definido."
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Erro ao organizar gêneros."
      );
    } finally {
      setIsCategorizing(false);
    }
  };

  const handleToggleFavorite = useCallback(async (item: CatalogItem) => {
    const nextFav = !item.is_favorite;
    setItems((prev) =>
      prev.map((it) =>
        it.id === item.id ? { ...it, is_favorite: nextFav } : it
      )
    );
    setFacets((prev) => ({
      ...prev,
      favoritesCount: prev.favoritesCount + (nextFav ? 1 : -1),
    }));

    await fetch(`/api/items/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_favorite: nextFav }),
    });
  }, []);

  const handleUpdateStatus = useCallback(
    async (item: CatalogItem, status: ItemStatus) => {
      const oldStatus = item.status;
      if (oldStatus === status) return;
      setItems((prev) =>
        prev.map((it) => (it.id === item.id ? { ...it, status } : it))
      );
      setFacets((prev) => ({
        ...prev,
        statusCounts: {
          ...prev.statusCounts,
          [oldStatus]: Math.max(0, prev.statusCounts[oldStatus] - 1),
          [status]: prev.statusCounts[status] + 1,
        },
      }));

      await fetch(`/api/items/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
    },
    []
  );

  const handleUpdateRating = useCallback(
    async (item: CatalogItem, rating: number) => {
      setItems((prev) =>
        prev.map((it) => (it.id === item.id ? { ...it, rating } : it))
      );
      await fetch(`/api/items/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating }),
      });
    },
    []
  );

  const handleSeedDemo = async () => {
    setIsSeeding(true);
    try {
      const res = await fetch("/api/seed", { method: "POST" });
      if (res.ok) {
        const data = (await res.json()) as { insertedCount: number };
        await fetchItems(1, false);
        showToast(
          `${data.insertedCount} itens de demonstração carregados no catálogo!`
        );
      }
    } finally {
      setIsSeeding(false);
    }
  };

  const clearAllFilters = () => {
    setSearchInput("");
    setStatusFilter("all");
    setLinkStatusFilter("all");
    setFavoriteOnly(false);
    setCategoryFilter("all");
    setPlatformFilter("all");
    setSenderFilter("all");
    setTagFilter("all");
  };

  const hasActiveFilters = Boolean(
    searchInput.trim() ||
      statusFilter !== "all" ||
      linkStatusFilter !== "all" ||
      favoriteOnly ||
      categoryFilter !== "all" ||
      platformFilter !== "all" ||
      senderFilter !== "all" ||
      tagFilter !== "all"
  );

  return (
    <div className="min-h-screen bg-[#090C12] text-slate-100">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#090C12]/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-500/25">
              <Gamepad2 className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-extrabold tracking-tight text-white">
                  GameVault
                </h1>
                <span className="rounded-full border border-indigo-500/30 bg-indigo-500/15 px-2 py-0.5 text-[11px] font-semibold text-indigo-300">
                  {facets.totalCount.toLocaleString("pt-BR")} links
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Catálogo de jogos &amp; links do grupo do WhatsApp
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/payloads"
              className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3.5 py-2 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/25 sm:text-sm"
            >
              <Cpu className="h-4 w-4" />
              Payloads &amp; Apps
            </Link>

            {isAdmin ? (
              <>
                <button
                  type="button"
                  onClick={() => setIsImportOpen(true)}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-indigo-600/25 transition hover:bg-indigo-500 sm:text-sm"
                >
                  <Upload className="h-4 w-4" />
                  Importar WhatsApp
                </button>

                <button
                  type="button"
                  onClick={() => setIsAddOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#121722] px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-indigo-500/50 hover:bg-[#171E2C] sm:text-sm"
                >
                  <Plus className="h-4 w-4" />
                  Novo Link
                </button>
              </>
            ) : null}

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowExportMenu((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#121722] px-3 py-2 text-xs font-semibold text-slate-300 transition hover:border-slate-600 hover:text-white sm:text-sm"
              >
                <Download className="h-4 w-4" />
                Exportar
              </button>
              {showExportMenu ? (
                <div className="absolute right-0 mt-2 w-44 overflow-hidden rounded-xl border border-slate-700 bg-[#121722] shadow-xl">
                  <a
                    href="/api/export?format=csv"
                    onClick={() => setShowExportMenu(false)}
                    className="flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
                  >
                    <FileSpreadsheet className="h-4 w-4 text-emerald-400" />
                    Planilha CSV (Excel)
                  </a>
                  <a
                    href="/api/export?format=json"
                    onClick={() => setShowExportMenu(false)}
                    className="flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
                  >
                    <Download className="h-4 w-4 text-indigo-400" />
                    Backup JSON
                  </a>
                </div>
              ) : null}
            </div>

            {authEnabled ? (
              isAdmin ? (
                <button
                  type="button"
                  onClick={async () => {
                    await fetch("/api/auth/logout", { method: "POST" });
                    setIsAdmin(false);
                    setIsImportOpen(false);
                    setIsAddOpen(false);
                    showToast("Sessão de administrador encerrada.");
                  }}
                  title="Sair do modo administrador"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/20 sm:text-sm"
                >
                  <ShieldCheck className="h-4 w-4" />
                  <span className="hidden sm:inline">Admin</span>
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsLoginOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#121722] px-3 py-2 text-xs font-semibold text-slate-300 transition hover:border-indigo-500/50 hover:text-white sm:text-sm"
                >
                  <Lock className="h-3.5 w-3.5" />
                  Admin
                </button>
              )
            ) : null}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6">
        {/* Toast notification */}
        {toastMsg ? (
          <div className="flex items-center justify-between rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-3 text-sm text-emerald-200">
            <span>{toastMsg}</span>
            <button
              type="button"
              onClick={() => setToastMsg(null)}
              className="text-emerald-300 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : null}

        {/* Admin Link Health Validator Banner */}
        {isAdmin && facets.totalCount > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-700/80 bg-[#101521] px-4 py-3">
            <div className="flex items-center gap-3">
              <div
                className={`rounded-lg p-2 ${
                  (facets.linkHealthCounts?.broken ?? 0) > 0
                    ? "bg-rose-500/20 text-rose-300"
                    : "bg-emerald-500/15 text-emerald-300"
                }`}
              >
                {isValidatingLinks ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (facets.linkHealthCounts?.broken ?? 0) > 0 ? (
                  <Link2Off className="h-4 w-4" />
                ) : (
                  <ShieldCheck className="h-4 w-4" />
                )}
              </div>
              <div>
                <div className="text-sm font-semibold text-slate-100">
                  {isValidatingLinks
                    ? `Validando links em lote... (${validateProgress.checked} verificados • ${validateProgress.broken} quebrados)`
                    : "Validador de Links Quebrados"}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-2.5 text-xs text-slate-400">
                  <span className="text-emerald-300">
                    Online: {facets.linkHealthCounts?.ok ?? 0}
                  </span>
                  <span className="text-rose-300">
                    Quebrados: {facets.linkHealthCounts?.broken ?? 0}
                  </span>
                  <span className="text-amber-300">
                    Verificar: {facets.linkHealthCounts?.warning ?? 0}
                  </span>
                  <span>
                    Não verificados: {facets.linkHealthCounts?.unknown ?? 0}
                  </span>
                  {(facets.reportedLinksCount ?? 0) > 0 ? (
                    <span className="font-semibold text-amber-200">
                      • Reportados: {facets.reportedLinksCount}
                    </span>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isValidatingLinks ? (
                <button
                  type="button"
                  onClick={handlePauseLinkValidation}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/40 bg-rose-500/20 px-3.5 py-2 text-xs font-semibold text-rose-100 hover:bg-rose-500/30"
                >
                  <Pause className="h-3.5 w-3.5" />
                  Pausar validação
                </button>
              ) : (
                <>
                  {(facets.linkHealthCounts?.unknown ?? 0) > 0 ? (
                    <button
                      type="button"
                      onClick={() => void runLinkValidationLoop("unchecked")}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
                    >
                      <Play className="h-3.5 w-3.5" />
                      Validar pendentes ({facets.linkHealthCounts?.unknown ?? 0})
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void runLinkValidationLoop("stale")}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#161D2C] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-emerald-500/40"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Revalidar todos
                    </button>
                  )}

                  {(facets.linkHealthCounts?.broken ?? 0) +
                    (facets.linkHealthCounts?.warning ?? 0) +
                    (facets.reportedLinksCount ?? 0) >
                  0 ? (
                    <button
                      type="button"
                      onClick={() => void runLinkValidationLoop("broken")}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Revalidar quebrados
                    </button>
                  ) : null}

                  {(facets.linkHealthCounts?.broken ?? 0) > 0 ? (
                    <button
                      type="button"
                      onClick={() => void handleBulkDeleteBroken()}
                      disabled={isBulkDeleting}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/50 bg-rose-600/20 px-3.5 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-600/35 disabled:opacity-50"
                    >
                      {isBulkDeleting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                      Excluir quebrados ({facets.linkHealthCounts?.broken ?? 0})
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => void handleConsolidateAddons()}
                    disabled={isConsolidating}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-purple-500/40 bg-purple-500/15 px-3.5 py-2 text-xs font-semibold text-purple-200 hover:bg-purple-500/25 disabled:opacity-50"
                  >
                    {isConsolidating ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Layers className="h-3.5 w-3.5" />
                    )}
                    Agrupar DLCs / Updates
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleCategorizeGenres()}
                    disabled={isCategorizing}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3.5 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50"
                  >
                    {isCategorizing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Tag className="h-3.5 w-3.5" />
                    )}
                    Organizar gêneros
                  </button>

                  {isEnriching ? (
                    <button
                      type="button"
                      onClick={handlePauseEnrich}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-400/40 bg-indigo-500/25 px-3.5 py-2 text-xs font-semibold text-indigo-100 hover:bg-indigo-500/35"
                    >
                      <Pause className="h-3.5 w-3.5" />
                      Pausar IA & Capas
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void runEnrichmentLoop("missing_covers")}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-500/40 bg-indigo-500/15 px-3.5 py-2 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/25"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Analisar nomes e capas (IA)
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        ) : null}

        {/* Metadata Enrichment Banner */}
        {isAdmin && facets.pendingMetadataCount > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-500/30 bg-indigo-950/30 px-4 py-3">
            <div className="flex items-center gap-3">
              <div className="rounded-lg bg-indigo-500/20 p-2 text-indigo-300">
                {isEnriching ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
              </div>
              <div>
                <div className="text-sm font-semibold text-indigo-100">
                  {isEnriching
                    ? "Buscando capas, títulos e descrições..."
                    : `${facets.pendingMetadataCount.toLocaleString("pt-BR")} link(s) aguardando busca automática de capa e metadados`}
                </div>
                <div className="text-xs text-indigo-300/75">
                  Funciona para Steam, YouTube, lojas de jogos e links com
                  OpenGraph
                </div>
              </div>
            </div>

            {isEnriching ? (
              <button
                type="button"
                onClick={handlePauseEnrich}
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-400/40 bg-indigo-500/20 px-3.5 py-2 text-xs font-semibold text-indigo-100 hover:bg-indigo-500/30"
              >
                <Pause className="h-3.5 w-3.5" />
                Pausar busca
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void runEnrichmentLoop()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                <Play className="h-3.5 w-3.5" />
                Buscar capas agora
              </button>
            )}
          </div>
        ) : null}

        {/* Empty State */}
        {facets.totalCount === 0 && !hasActiveFilters ? (
          <section className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-slate-800 bg-[#0E131E] px-6 py-16 text-center">
            <div className="rounded-2xl border border-indigo-500/30 bg-indigo-500/10 p-4 text-indigo-300">
              <MessageSquarePlus className="h-10 w-10" />
            </div>
            <h2 className="mt-5 text-xl font-bold text-white">
              Seu catálogo ainda está vazio
            </h2>
            <p className="mt-2 max-w-lg text-sm text-slate-400">
              {isAdmin
                ? "Importe o arquivo .txt ou .zip exportado do seu grupo do WhatsApp para organizar todos os links, capas, plataformas e quem enviou cada jogo."
                : "Nenhum link cadastrado ainda. O administrador pode importar o histórico do grupo para começar."}
            </p>
            {isAdmin ? (
              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setIsImportOpen(true)}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500"
                >
                  <Upload className="h-4 w-4" />
                  Importar conversa (.txt / .zip)
                </button>
                <button
                  type="button"
                  onClick={() => setIsAddOpen(true)}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-[#121722] px-5 py-2.5 text-sm font-semibold text-slate-200 hover:bg-[#192030]"
                >
                  <Plus className="h-4 w-4" />
                  Adicionar link manualmente
                </button>
                <button
                  type="button"
                  onClick={handleSeedDemo}
                  disabled={isSeeding}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-700/80 px-4 py-2.5 text-sm font-medium text-slate-400 hover:text-slate-200"
                >
                  {isSeeding ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                  Carregar exemplos
                </button>
              </div>
            ) : null}
          </section>
        ) : (
          <>
            {/* Filter & Search Toolbar */}
            <section className="space-y-3 rounded-2xl border border-slate-800/90 bg-[#101521] p-4">
              {/* Status tabs + Favorites */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter("all");
                      setFavoriteOnly(false);
                    }}
                    className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                      statusFilter === "all" && !favoriteOnly
                        ? "bg-indigo-600 text-white"
                        : "bg-[#161D2C] text-slate-300 hover:bg-[#1E273B]"
                    }`}
                  >
                    Todos ({facets.totalCount})
                  </button>

                  {(Object.keys(STATUS_LABELS) as ItemStatus[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => {
                        setFavoriteOnly(false);
                        setStatusFilter((prev) => (prev === st ? "all" : st));
                      }}
                      className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                        statusFilter === st && !favoriteOnly
                          ? "bg-indigo-600 text-white"
                          : "bg-[#161D2C] text-slate-300 hover:bg-[#1E273B]"
                      }`}
                    >
                      {STATUS_LABELS[st]} ({facets.statusCounts[st] ?? 0})
                    </button>
                  ))}

                  <button
                    type="button"
                    onClick={() => setFavoriteOnly((v) => !v)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                      favoriteOnly
                        ? "bg-rose-600 text-white"
                        : "bg-[#161D2C] text-slate-300 hover:bg-[#1E273B]"
                    }`}
                  >
                    <Heart
                      className={`h-3.5 w-3.5 ${favoriteOnly ? "fill-current" : ""}`}
                    />
                    Favoritos ({facets.favoritesCount})
                  </button>

                  {(facets.linkHealthCounts?.broken ?? 0) > 0 || isAdmin ? (
                    <button
                      type="button"
                      onClick={() =>
                        setLinkStatusFilter((prev) =>
                          prev === "broken" ? "all" : "broken"
                        )
                      }
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                        linkStatusFilter === "broken"
                          ? "border-rose-400 bg-rose-600 text-white"
                          : "border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                      }`}
                    >
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Links quebrados ({facets.linkHealthCounts?.broken ?? 0})
                    </button>
                  ) : null}

                  {isAdmin && (facets.reportedLinksCount ?? 0) > 0 ? (
                    <button
                      type="button"
                      onClick={() =>
                        setLinkStatusFilter((prev) =>
                          prev === "reported" ? "all" : "reported"
                        )
                      }
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                        linkStatusFilter === "reported"
                          ? "border-amber-400 bg-amber-600 text-white"
                          : "border-amber-500/30 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20"
                      }`}
                    >
                      <Flag className="h-3.5 w-3.5" />
                      Reportados ({facets.reportedLinksCount})
                    </button>
                  ) : null}
                </div>

                {/* View Mode Toggle */}
                <div className="inline-flex rounded-xl border border-slate-800 bg-[#0A0E16] p-1">
                  <button
                    type="button"
                    aria-label="Visualização em grade"
                    onClick={() => setViewMode("grid")}
                    className={`rounded-lg p-1.5 transition ${
                      viewMode === "grid"
                        ? "bg-indigo-600 text-white"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    <Grid2x2 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Visualização em lista"
                    onClick={() => setViewMode("list")}
                    className={`rounded-lg p-1.5 transition ${
                      viewMode === "list"
                        ? "bg-indigo-600 text-white"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    <List className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Search + Facet Dropdowns */}
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-12">
                <div className="relative md:col-span-4">
                  <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <input
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Buscar jogo, Title ID, link, remetente..."
                    className="w-full rounded-xl border border-slate-700/80 bg-[#0A0E16] py-2 pr-8 pl-10 text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-indigo-500"
                  />
                  {searchInput ? (
                    <button
                      type="button"
                      onClick={() => setSearchInput("")}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-500 hover:text-slate-200"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>

                <select
                  aria-label="Filtrar por categoria"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="rounded-xl border border-slate-700/80 bg-[#0A0E16] px-3 py-2 text-xs text-slate-200 outline-none focus:border-indigo-500 md:col-span-2"
                >
                  <option value="all">Todos os gêneros</option>
                  {facets.categories.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.value} ({c.count})
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filtrar por plataforma"
                  value={platformFilter}
                  onChange={(e) => setPlatformFilter(e.target.value)}
                  className="rounded-xl border border-slate-700/80 bg-[#0A0E16] px-3 py-2 text-xs text-slate-200 outline-none focus:border-indigo-500 md:col-span-2"
                >
                  <option value="all">Todas plataformas</option>
                  {facets.platforms.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.value} ({p.count})
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filtrar por remetente"
                  value={senderFilter}
                  onChange={(e) => setSenderFilter(e.target.value)}
                  className="rounded-xl border border-slate-700/80 bg-[#0A0E16] px-3 py-2 text-xs text-slate-200 outline-none focus:border-indigo-500 md:col-span-2"
                >
                  <option value="all">Quem enviou (todos)</option>
                  {facets.senders.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.value} ({s.count})
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Ordenar por"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  className="rounded-xl border border-slate-700/80 bg-[#0A0E16] px-3 py-2 text-xs text-slate-200 outline-none focus:border-indigo-500 md:col-span-2"
                >
                  <option value="sent_desc">Mais recentes no grupo</option>
                  <option value="sent_asc">Mais antigos primeiro</option>
                  <option value="created_desc">Adicionados por último</option>
                  <option value="rating_desc">Melhor avaliados</option>
                  <option value="title_asc">Ordem alfabética (A–Z)</option>
                </select>
              </div>

              {/* Active Filters & Result Count */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-slate-400">
                <div className="flex flex-wrap items-center gap-2">
                  <span>
                    Mostrando{" "}
                    <strong className="text-slate-200">{items.length}</strong> de{" "}
                    <strong className="text-slate-200">
                      {totalFiltered.toLocaleString("pt-BR")}
                    </strong>{" "}
                    resultado(s)
                  </span>

                  {tagFilter !== "all" ? (
                    <button
                      type="button"
                      onClick={() => setTagFilter("all")}
                      className="inline-flex items-center gap-1 rounded-md border border-indigo-500/40 bg-indigo-500/15 px-2 py-0.5 text-indigo-200"
                    >
                      #{tagFilter}
                      <X className="h-3 w-3" />
                    </button>
                  ) : null}

                  {hasActiveFilters ? (
                    <button
                      type="button"
                      onClick={clearAllFilters}
                      className="text-indigo-400 underline-offset-2 hover:underline"
                    >
                      Limpar filtros
                    </button>
                  ) : null}
                </div>

                {facets.tags.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1">
                    {facets.tags.slice(0, 8).map((t) => (
                      <button
                        key={t.value}
                        type="button"
                        onClick={() =>
                          setTagFilter((prev) =>
                            prev === t.value ? "all" : t.value
                          )
                        }
                        className={`rounded-md border px-2 py-0.5 text-[11px] transition ${
                          tagFilter === t.value
                            ? "border-indigo-500 bg-indigo-600 text-white"
                            : "border-slate-800 bg-[#0A0E16] text-slate-400 hover:border-slate-700 hover:text-slate-200"
                        }`}
                      >
                        #{t.value}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            </section>

            {/* Bulk Selection Action Bar */}
            {isAdmin &&
            (selectedIds.size > 0 ||
              (linkStatusFilter === "broken" && items.length > 0)) ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-500/40 bg-rose-950/25 px-4 py-2.5">
                <div className="flex items-center gap-2 text-xs font-medium text-rose-100">
                  <CheckSquare className="h-4 w-4 text-rose-300" />
                  {selectedIds.size > 0 ? (
                    <span>
                      <strong>{selectedIds.size}</strong> item(ns) selecionado(s)
                    </span>
                  ) : (
                    <span>
                      Selecione os cards que deseja excluir ou exclua todos os links quebrados.
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {items.length > 0 && selectedIds.size < items.length ? (
                    <button
                      type="button"
                      onClick={handleSelectAllVisible}
                      className="rounded-xl border border-slate-700 bg-[#161D2C] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-slate-500"
                    >
                      Selecionar visíveis ({items.length})
                    </button>
                  ) : null}
                  {selectedIds.size > 0 ? (
                    <>
                      <button
                        type="button"
                        onClick={handleClearSelection}
                        className="rounded-xl border border-slate-700 bg-[#161D2C] px-3 py-1.5 text-xs font-semibold text-slate-300 hover:border-slate-500"
                      >
                        Limpar seleção
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleBulkDeleteSelected()}
                        disabled={isBulkDeleting}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
                      >
                        {isBulkDeleting ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                        Excluir selecionados ({selectedIds.size})
                      </button>
                    </>
                  ) : null}
                </div>
              </div>
            ) : null}

            {/* Items Grid or List */}
            {isLoadingList ? (
              <div className="flex items-center justify-center py-20 text-slate-400">
                <Loader2 className="mr-2 h-5 w-5 animate-spin text-indigo-400" />
                Carregando catálogo...
              </div>
            ) : items.length === 0 ? (
              <div className="rounded-2xl border border-slate-800 bg-[#101521] py-16 text-center">
                <p className="text-sm font-medium text-slate-300">
                  Nenhum jogo ou link encontrado com os filtros selecionados.
                </p>
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="mt-3 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
                >
                  Limpar filtros
                </button>
              </div>
            ) : (
              <>
                <section
                  className={
                    viewMode === "grid"
                      ? "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
                      : "space-y-3"
                  }
                >
                  {items.map((item) => (
                    <GameCard
                      key={item.id}
                      item={item}
                      viewMode={viewMode}
                      canEdit={isAdmin}
                      isSelected={selectedIds.has(item.id)}
                      onToggleSelect={toggleSelectItem}
                      onOpenDetail={setSelectedItem}
                      onToggleFavorite={handleToggleFavorite}
                      onUpdateStatus={handleUpdateStatus}
                      onUpdateRating={handleUpdateRating}
                      onSelectTag={(tag) =>
                        setTagFilter((prev) => (prev === tag ? "all" : tag))
                      }
                    />
                  ))}
                </section>

                {totalFiltered > 20 ? (
                  <nav
                    aria-label="Paginação do catálogo"
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800/90 bg-[#101521] px-4 py-3"
                  >
                    <span className="text-xs text-slate-400">
                      Página <strong className="text-slate-200">{page}</strong> de{" "}
                      <strong className="text-slate-200">
                        {Math.max(1, Math.ceil(totalFiltered / 20))}
                      </strong>{" "}
                      • 20 itens por página
                    </span>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={page <= 1 || isLoadingList}
                        onClick={() => {
                          void fetchItems(page - 1, false);
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-[#121722] px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-indigo-500/50 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                        Anterior
                      </button>

                      {(() => {
                        const totalPages = Math.max(1, Math.ceil(totalFiltered / 20));
                        const pages: Array<number | "ellipsis"> = [];
                        for (let p = 1; p <= totalPages; p++) {
                          if (
                            p === 1 ||
                            p === totalPages ||
                            Math.abs(p - page) <= 1
                          ) {
                            pages.push(p);
                          } else if (pages[pages.length - 1] !== "ellipsis") {
                            pages.push("ellipsis");
                          }
                        }
                        return pages.map((p, idx) =>
                          p === "ellipsis" ? (
                            <span
                              key={`e-${idx}`}
                              className="px-1.5 text-xs text-slate-500"
                            >
                              …
                            </span>
                          ) : (
                            <button
                              key={p}
                              type="button"
                              disabled={isLoadingList}
                              onClick={() => {
                                if (p === page) return;
                                void fetchItems(p, false);
                                window.scrollTo({ top: 0, behavior: "smooth" });
                              }}
                              className={`min-w-[32px] rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
                                p === page
                                  ? "border-indigo-400 bg-indigo-600 text-white"
                                  : "border-slate-700 bg-[#121722] text-slate-300 hover:border-indigo-500/50 hover:text-white"
                              }`}
                            >
                              {p}
                            </button>
                          )
                        );
                      })()}

                      <button
                        type="button"
                        disabled={
                          page >= Math.max(1, Math.ceil(totalFiltered / 20)) ||
                          isLoadingList
                        }
                        onClick={() => {
                          void fetchItems(page + 1, false);
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-[#121722] px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-indigo-500/50 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Próxima
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </nav>
                ) : null}
              </>
            )}
          </>
        )}
      </main>

      {/* Modals */}
      <ImportWhatsAppModal
        isOpen={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        onImported={async ({ insertedCount, autoEnrich }) => {
          setIsImportOpen(false);
          await fetchItems(1, false);
          showToast(
            `${insertedCount} link(s) importado(s) para o catálogo com sucesso!`
          );
          if (autoEnrich && insertedCount > 0) {
            void runEnrichmentLoop();
          }
        }}
      />

      <AddLinkModal
        isOpen={isAddOpen}
        onClose={() => setIsAddOpen(false)}
        onCreated={async (created) => {
          setIsAddOpen(false);
          await fetchItems(1, false);
          showToast(`"${created.title}" adicionado ao catálogo!`);
        }}
      />

      <ItemDetailModal
        key={selectedItem?.id ?? "closed"}
        item={selectedItem}
        canEdit={isAdmin}
        onClose={() => setSelectedItem(null)}
        onUpdated={(updated) => {
          setItems((prev) =>
            prev.map((it) => (it.id === updated.id ? updated : it))
          );
          setSelectedItem(null);
          void fetchItems(1, false);
          showToast("Alterações salvas!");
        }}
        onDeleted={(deletedId) => {
          setItems((prev) => prev.filter((it) => it.id !== deletedId));
          setSelectedItem(null);
          void fetchItems(1, false);
          showToast("Item removido do catálogo.");
        }}
      />

      <AdminLoginModal
        isOpen={isLoginOpen}
        onClose={() => setIsLoginOpen(false)}
        onSuccess={() => {
          setIsLoginOpen(false);
          setIsAdmin(true);
          showToast("Modo administrador ativado!");
        }}
      />
    </div>
  );
}
