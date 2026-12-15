"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Cpu,
  Download,
  ExternalLink,
  GitBranch,
  Loader2,
  RefreshCw,
  Search,
  Star,
} from "lucide-react";
import type {
  PayloadKind,
  PayloadPlatform,
  ValidatedPayloadProject,
} from "@/lib/payload-projects";

interface PayloadsPageProps {
  initialProjects: ValidatedPayloadProject[];
  initialValidatedAt: string;
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function formatSize(bytes: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

const KIND_BADGES: Record<PayloadKind, string> = {
  Payload: "border-cyan-500/40 bg-cyan-500/15 text-cyan-200",
  Aplicativo: "border-purple-500/40 bg-purple-500/15 text-purple-200",
  Exploit: "border-amber-500/40 bg-amber-500/15 text-amber-200",
  SDK: "border-slate-600/60 bg-slate-700/40 text-slate-200",
};

const PLATFORM_BADGES: Record<PayloadPlatform, string> = {
  PS5: "border-indigo-500/40 bg-indigo-500/15 text-indigo-200",
  PS4: "border-sky-500/40 bg-sky-500/15 text-sky-200",
  "PS5 / PS4": "border-emerald-500/40 bg-emerald-500/15 text-emerald-200",
};

export default function PayloadsPage({
  initialProjects,
  initialValidatedAt,
}: PayloadsPageProps) {
  const [projects, setProjects] = useState<ValidatedPayloadProject[]>(initialProjects);
  const [validatedAt, setValidatedAt] = useState<string>(initialValidatedAt);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [platformFilter, setPlatformFilter] = useState<"all" | PayloadPlatform>("all");
  const [kindFilter, setKindFilter] = useState<"all" | PayloadKind>("all");
  const [search, setSearch] = useState("");

  const handleRefresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      const res = await fetch("/api/payloads?refresh=1");
      if (res.ok) {
        const data = (await res.json()) as {
          projects: ValidatedPayloadProject[];
          validatedAt: string;
        };
        setProjects(data.projects);
        setValidatedAt(data.validatedAt);
      }
    } finally {
      setIsRefreshing(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      if (platformFilter !== "all" && p.platform !== platformFilter) {
        if (!(platformFilter === "PS5" && p.platform === "PS5 / PS4") &&
            !(platformFilter === "PS4" && p.platform === "PS5 / PS4")) {
          return false;
        }
      }
      if (kindFilter !== "all" && p.kind !== kindFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.repo.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.latestVersion.toLowerCase().includes(q)
      );
    });
  }, [projects, platformFilter, kindFilter, search]);

  return (
    <div className="min-h-screen bg-[#080B12] text-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#0A0E16]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#121722] px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-indigo-500/50 hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" />
              Catálogo
            </Link>

            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500 to-indigo-600 shadow-lg shadow-cyan-500/20">
                <Cpu className="h-4 w-4 text-white" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-base font-extrabold tracking-tight text-white sm:text-lg">
                    Payloads &amp; Apps GitHub
                  </h1>
                  <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                    {projects.length} validados
                  </span>
                </div>
                <p className="text-xs text-slate-400">
                  Apenas versões mais recentes e repositórios ativos verificados no GitHub
                </p>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={isRefreshing}
            className="inline-flex items-center gap-2 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3.5 py-2 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/25 disabled:opacity-50"
          >
            {isRefreshing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
            Validar versões agora
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6">
        {/* Filter bar */}
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800/90 bg-[#101521] p-4">
          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar payload, app ou repositório (ex: etaHEN, kstuff, GoldHEN)..."
              className="w-full rounded-xl border border-slate-700/80 bg-[#0A0E16] py-2 pr-3 pl-9 text-sm text-slate-100 placeholder:text-slate-500 outline-none focus:border-cyan-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(["all", "PS5", "PS4"] as const).map((plat) => (
              <button
                key={plat}
                type="button"
                onClick={() => setPlatformFilter(plat)}
                className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  platformFilter === plat
                    ? "border-indigo-400 bg-indigo-600 text-white"
                    : "border-slate-700 bg-[#0A0E16] text-slate-300 hover:border-slate-500"
                }`}
              >
                {plat === "all" ? "Todas plataformas" : plat}
              </button>
            ))}

            <select
              aria-label="Filtrar por tipo"
              value={kindFilter}
              onChange={(e) =>
                setKindFilter(e.target.value as "all" | PayloadKind)
              }
              className="rounded-xl border border-slate-700/80 bg-[#0A0E16] px-3 py-1.5 text-xs text-slate-200 outline-none focus:border-cyan-500"
            >
              <option value="all">Todos os tipos</option>
              <option value="Payload">Payloads</option>
              <option value="Aplicativo">Aplicativos</option>
              <option value="Exploit">Exploits</option>
              <option value="SDK">SDKs</option>
            </select>
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <span>
            Mostrando <strong className="text-slate-200">{filtered.length}</strong>{" "}
            projeto(s) com versão validada
          </span>
          <span>
            Última validação: {formatDate(validatedAt)}
          </span>
        </div>

        {/* Projects grid */}
        <section className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((project) => (
            <article
              key={project.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-800/90 bg-[#121722] p-4 shadow-lg shadow-black/20 transition hover:border-cyan-500/40"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${PLATFORM_BADGES[project.platform]}`}
                    >
                      {project.platform}
                    </span>
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${KIND_BADGES[project.kind]}`}
                    >
                      {project.kind}
                    </span>
                  </div>

                  <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-300">
                    <CheckCircle2 className="h-3 w-3" />
                    {project.latestVersion}
                  </span>
                </div>

                <h2 className="mt-3 text-base font-bold text-white">
                  {project.name}
                </h2>
                <div className="mt-0.5 flex flex-wrap items-center gap-3 text-xs text-slate-400">
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-400">
                    <GitBranch className="h-3 w-3 text-cyan-400" />
                    {project.repo}
                  </span>
                  {project.stars > 0 ? (
                    <span className="inline-flex items-center gap-1 text-[11px] text-amber-300">
                      <Star className="h-3 w-3 fill-current" />
                      {project.stars.toLocaleString("pt-BR")}
                    </span>
                  ) : null}
                  {project.publishedAt ? (
                    <span className="text-[11px]">
                      Atualizado em {formatDate(project.publishedAt)}
                    </span>
                  ) : null}
                </div>

                <p className="mt-2.5 text-xs leading-relaxed text-slate-300">
                  {project.description}
                </p>

                {project.assets.length > 0 ? (
                  <div className="mt-3 space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-400">
                      Downloads da versão atual ({project.latestVersion}):
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {project.assets.map((asset) => (
                        <a
                          key={asset.downloadUrl}
                          href={asset.downloadUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#0A0E16] px-2.5 py-1 text-[11px] font-medium text-cyan-200 transition hover:border-cyan-500/60 hover:bg-cyan-500/10"
                        >
                          <Download className="h-3 w-3" />
                          <span className="max-w-[160px] truncate">
                            {asset.name}
                          </span>
                          {asset.sizeBytes > 0 ? (
                            <span className="text-slate-400">
                              ({formatSize(asset.sizeBytes)})
                            </span>
                          ) : null}
                        </a>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-800/80 pt-3">
                <a
                  href={project.projectUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-[#0A0E16] px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-indigo-500/50 hover:text-white"
                >
                  Página do Projeto
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>

                {project.releaseUrl !== project.projectUrl ? (
                  <a
                    href={project.releaseUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500"
                  >
                    Release
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                ) : null}
              </div>
            </article>
          ))}
        </section>
      </main>
    </div>
  );
}
