"use client";

import React, { useMemo, useState } from "react";
import {
  CheckSquare,
  ChevronDown,
  ChevronUp,
  FileArchive,
  Loader2,
  Search,
  Sparkles,
  Square,
  Upload,
  X,
} from "lucide-react";
import { SOURCE_META, type ParsedLinkEntry } from "@/lib/types";

interface ImportWhatsAppModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImported: (result: { insertedCount: number; autoEnrich: boolean }) => void;
}

interface ParseStats {
  messagesCount: number;
  totalFound: number;
  newCount: number;
  existingCount: number;
}

export default function ImportWhatsAppModal({
  isOpen,
  onClose,
  onImported,
}: ImportWhatsAppModalProps) {
  const [inputMode, setInputMode] = useState<"file" | "paste">("file");
  const [pastedText, setPastedText] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [showGuide, setShowGuide] = useState(false);

  const [isParsing, setIsParsing] = useState(false);
  const [isCommitting, setIsCommitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [entries, setEntries] = useState<ParsedLinkEntry[] | null>(null);
  const [stats, setStats] = useState<ParseStats | null>(null);
  const [selectedUrls, setSelectedUrls] = useState<Set<string>>(new Set());

  const [hideExisting, setHideExisting] = useState(true);
  const [hideGroupInvites, setHideGroupInvites] = useState(true);
  const [previewSearch, setPreviewSearch] = useState("");
  const [autoEnrich, setAutoEnrich] = useState(true);

  const visibleEntries = useMemo(() => {
    if (!entries) return [];
    const q = previewSearch.trim().toLowerCase();
    return entries.filter((entry) => {
      if (hideExisting && entry.alreadyExists) return false;
      if (hideGroupInvites && entry.category === "Grupo / Comunidade") {
        return false;
      }
      if (q) {
        const hay =
          `${entry.title} ${entry.url} ${entry.sender ?? ""} ${entry.site_name} ${entry.title_id ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [entries, hideExisting, hideGroupInvites, previewSearch]);

  if (!isOpen) return null;

  const resetAll = () => {
    setEntries(null);
    setStats(null);
    setSelectedUrls(new Set());
    setErrorMsg(null);
    setPreviewSearch("");
  };

  const handleClose = () => {
    if (isParsing || isCommitting) return;
    resetAll();
    onClose();
  };

  const handleParse = async (fileOverride?: File) => {
    setErrorMsg(null);
    setIsParsing(true);
    try {
      let res: Response;
      const targetFile = fileOverride ?? selectedFile;
      if (inputMode === "file") {
        if (!targetFile) {
          setErrorMsg("Selecione um arquivo .txt ou .zip exportado do WhatsApp.");
          setIsParsing(false);
          return;
        }
        const fd = new FormData();
        fd.append("file", targetFile);
        res = await fetch("/api/import/parse", { method: "POST", body: fd });
      } else {
        if (!pastedText.trim()) {
          setErrorMsg("Cole o texto da conversa ou uma lista de links.");
          setIsParsing(false);
          return;
        }
        res = await fetch("/api/import/parse", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: pastedText }),
        });
      }

      const data = (await res.json()) as {
        entries?: ParsedLinkEntry[];
        stats?: ParseStats;
        error?: string;
      };

      if (!res.ok || !data.entries) {
        throw new Error(data.error || "Não foi possível analisar o arquivo.");
      }

      setEntries(data.entries);
      setStats(data.stats ?? null);

      const initialSelected = new Set<string>();
      for (const e of data.entries) {
        if (!e.alreadyExists && e.category !== "Grupo / Comunidade") {
          initialSelected.add(e.normalized_url);
        }
      }
      setSelectedUrls(initialSelected);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Erro ao processar o histórico."
      );
    } finally {
      setIsParsing(false);
    }
  };

  const toggleUrl = (normalizedUrl: string) => {
    setSelectedUrls((prev) => {
      const next = new Set(prev);
      if (next.has(normalizedUrl)) next.delete(normalizedUrl);
      else next.add(normalizedUrl);
      return next;
    });
  };

  const selectAllVisible = () => {
    setSelectedUrls((prev) => {
      const next = new Set(prev);
      for (const e of visibleEntries) {
        if (!e.alreadyExists) next.add(e.normalized_url);
      }
      return next;
    });
  };

  const deselectAllVisible = () => {
    setSelectedUrls((prev) => {
      const next = new Set(prev);
      for (const e of visibleEntries) {
        next.delete(e.normalized_url);
      }
      return next;
    });
  };

  const handleCommit = async () => {
    if (!entries) return;
    const toImport = entries.filter((e) => selectedUrls.has(e.normalized_url));
    if (toImport.length === 0) {
      setErrorMsg("Selecione pelo menos um link para importar.");
      return;
    }

    setErrorMsg(null);
    setIsCommitting(true);
    try {
      const res = await fetch("/api/import/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entries: toImport }),
      });
      const data = (await res.json()) as {
        insertedCount?: number;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || "Erro ao salvar links importados.");
      }
      const insertedCount = data.insertedCount ?? toImport.length;
      resetAll();
      onImported({ insertedCount, autoEnrich });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Erro ao importar links."
      );
    } finally {
      setIsCommitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-[#101521] shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <div>
            <h2 className="text-lg font-bold text-slate-100">
              Importar Histórico do WhatsApp
            </h2>
            <p className="text-xs text-slate-400">
              Extraia jogos, links, remetentes e datas de conversas exportadas
              (.txt ou .zip)
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {errorMsg ? (
            <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
              {errorMsg}
            </div>
          ) : null}

          {!entries ? (
            <div className="space-y-5">
              <div className="inline-flex rounded-xl border border-slate-800 bg-[#0A0E16] p-1">
                <button
                  type="button"
                  onClick={() => setInputMode("file")}
                  className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
                    inputMode === "file"
                      ? "bg-indigo-600 text-white"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Arquivo (.txt ou .zip)
                </button>
                <button
                  type="button"
                  onClick={() => setInputMode("paste")}
                  className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
                    inputMode === "paste"
                      ? "bg-indigo-600 text-white"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Colar mensagens ou links
                </button>
              </div>

              {inputMode === "file" ? (
                <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-700 bg-[#0B0F18] px-6 py-12 text-center transition hover:border-indigo-500/60 hover:bg-[#0E1420]">
                  <div className="rounded-2xl border border-indigo-500/30 bg-indigo-500/10 p-4 text-indigo-300">
                    {selectedFile ? (
                      <FileArchive className="h-8 w-8" />
                    ) : (
                      <Upload className="h-8 w-8" />
                    )}
                  </div>
                  <p className="mt-4 text-sm font-semibold text-slate-200">
                    {selectedFile
                      ? selectedFile.name
                      : "Clique para escolher o .txt ou .zip do WhatsApp"}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    {selectedFile
                      ? `${(selectedFile.size / 1024).toFixed(1)} KB • Clique em Analisar links abaixo`
                      : "Compatível com exportação do Android e iPhone (sem mídia é bem mais leve)"}
                  </p>
                  <input
                    type="file"
                    accept=".txt,.zip"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0] ?? null;
                      setSelectedFile(file);
                      if (file) {
                        void handleParse(file);
                      }
                    }}
                  />
                </label>
              ) : (
                <div>
                  <textarea
                    rows={9}
                    value={pastedText}
                    onChange={(e) => setPastedText(e.target.value)}
                    placeholder={`Cole aqui trechos da conversa do WhatsApp ou vários links...\n\nExemplo:\n[12/14/26, 2:10 PM] Henrique: Olha esse jogo https://store.steampowered.com/app/367520/\n14/12/2026 15:30 - Gabriel: https://itch.io/games/free`}
                    className="w-full rounded-xl border border-slate-700/80 bg-[#0B0F18] p-4 font-mono text-xs text-slate-200 placeholder-slate-500 outline-none focus:border-indigo-500"
                  />
                </div>
              )}

              <div className="rounded-xl border border-slate-800 bg-[#0C111C]">
                <button
                  type="button"
                  onClick={() => setShowGuide((v) => !v)}
                  className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-slate-300"
                >
                  <span>Como exportar a conversa do WhatsApp (Android e iPhone)</span>
                  {showGuide ? (
                    <ChevronUp className="h-4 w-4 text-slate-400" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-slate-400" />
                  )}
                </button>
                {showGuide ? (
                  <div className="space-y-2 border-t border-slate-800 px-4 py-3 text-xs leading-relaxed text-slate-400">
                    <p>
                      <strong className="text-slate-200">Android:</strong> Abra o
                      grupo → menu <strong>⋮</strong> → <strong>Mais</strong> →{" "}
                      <strong>Exportar conversa</strong> → escolha{" "}
                      <strong>Sem mídia</strong> (gera um arquivo <code>.txt</code>{" "}
                      ou <code>.zip</code>).
                    </p>
                    <p>
                      <strong className="text-slate-200">iPhone (iOS):</strong>{" "}
                      Abra o grupo → toque no nome do grupo no topo →{" "}
                      <strong>Exportar conversa</strong> →{" "}
                      <strong>Sem mídia</strong> (gera um arquivo <code>.zip</code>{" "}
                      com <code>_chat.txt</code> dentro).
                    </p>
                  </div>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {stats ? (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-xl border border-slate-800 bg-[#0B0F18] p-3">
                    <div className="text-[11px] text-slate-400">Mensagens lidas</div>
                    <div className="mt-0.5 text-lg font-bold text-slate-100">
                      {stats.messagesCount.toLocaleString("pt-BR")}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-[#0B0F18] p-3">
                    <div className="text-[11px] text-slate-400">Links únicos</div>
                    <div className="mt-0.5 text-lg font-bold text-indigo-300">
                      {stats.totalFound.toLocaleString("pt-BR")}
                    </div>
                  </div>
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3">
                    <div className="text-[11px] text-emerald-300">Novos</div>
                    <div className="mt-0.5 text-lg font-bold text-emerald-200">
                      {stats.newCount.toLocaleString("pt-BR")}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-[#0B0F18] p-3">
                    <div className="text-[11px] text-slate-400">Já no catálogo</div>
                    <div className="mt-0.5 text-lg font-bold text-slate-400">
                      {stats.existingCount.toLocaleString("pt-BR")}
                    </div>
                  </div>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0B0F18] p-3">
                <div className="relative min-w-[200px] flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <input
                    type="text"
                    value={previewSearch}
                    onChange={(e) => setPreviewSearch(e.target.value)}
                    placeholder="Filtrar links encontrados..."
                    className="w-full rounded-lg border border-slate-700/80 bg-[#121722] py-1.5 pr-3 pl-9 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-indigo-500"
                  />
                </div>

                <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={hideExisting}
                    onChange={(e) => setHideExisting(e.target.checked)}
                    className="rounded border-slate-600 bg-slate-800 text-indigo-500"
                  />
                  Ocultar já importados
                </label>

                <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={hideGroupInvites}
                    onChange={(e) => setHideGroupInvites(e.target.checked)}
                    className="rounded border-slate-600 bg-slate-800 text-indigo-500"
                  />
                  Ocultar convites de grupos
                </label>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={selectAllVisible}
                    className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-800"
                  >
                    Marcar visíveis
                  </button>
                  <button
                    type="button"
                    onClick={deselectAllVisible}
                    className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-400 hover:bg-slate-800"
                  >
                    Desmarcar
                  </button>
                </div>
              </div>

              <div className="max-h-[360px] space-y-2 overflow-y-auto pr-1">
                {visibleEntries.slice(0, 300).map((entry) => {
                  const isChecked = selectedUrls.has(entry.normalized_url);
                  const meta =
                    SOURCE_META[entry.source_type] ?? SOURCE_META.other;
                  return (
                    <div
                      key={entry.normalized_url}
                      onClick={() => {
                        if (!entry.alreadyExists) toggleUrl(entry.normalized_url);
                      }}
                      className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition ${
                        entry.alreadyExists
                          ? "cursor-not-allowed border-slate-800/60 bg-slate-900/40 opacity-55"
                          : isChecked
                            ? "border-indigo-500/50 bg-indigo-500/10"
                            : "border-slate-800 bg-[#0C111C] hover:border-slate-700"
                      }`}
                    >
                      <div className="mt-0.5 text-indigo-400">
                        {isChecked ? (
                          <CheckSquare className="h-4 w-4" />
                        ) : (
                          <Square className="h-4 w-4 text-slate-500" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}
                          >
                            {entry.site_name}
                          </span>
                          <span className="rounded border border-slate-700 bg-slate-800/70 px-1.5 py-0.5 text-[10px] text-slate-300">
                            {entry.platform}
                          </span>
                          {entry.title_id ? (
                            <span className="rounded border border-cyan-500/30 bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[10px] text-cyan-300">
                              {entry.title_id}
                            </span>
                          ) : null}
                          {entry.file_size ? (
                            <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-300">
                              {entry.file_size}
                            </span>
                          ) : null}
                          {entry.alreadyExists ? (
                            <span className="rounded bg-slate-700 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                              Já importado
                            </span>
                          ) : null}
                        </div>

                        <div className="mt-1 truncate text-sm font-semibold text-slate-100">
                          {entry.title}
                        </div>
                        <div className="truncate font-mono text-[11px] text-slate-400">
                          {entry.url}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                          {entry.sender ? <span>Por: {entry.sender}</span> : null}
                          {entry.sent_at ? (
                            <span>
                              •{" "}
                              {new Date(entry.sent_at).toLocaleDateString(
                                "pt-BR"
                              )}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  );
                })}

                {visibleEntries.length > 300 ? (
                  <p className="py-2 text-center text-xs text-slate-400">
                    Exibindo os primeiros 300 itens na prévia (todos os{" "}
                    {selectedUrls.size} selecionados serão importados).
                  </p>
                ) : null}

                {visibleEntries.length === 0 ? (
                  <p className="py-8 text-center text-sm text-slate-400">
                    Nenhum link corresponde aos filtros atuais da prévia.
                  </p>
                ) : null}
              </div>

              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-4 py-2.5 text-xs text-indigo-200">
                <input
                  type="checkbox"
                  checked={autoEnrich}
                  onChange={(e) => setAutoEnrich(e.target.checked)}
                  className="rounded border-indigo-400 bg-slate-900 text-indigo-500"
                />
                <Sparkles className="h-4 w-4 text-indigo-300" />
                <span>
                  Buscar capas, títulos oficiais e descrições automaticamente
                  após importar
                </span>
              </label>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 bg-[#0B0F18] px-6 py-4">
          {entries ? (
            <>
              <button
                type="button"
                onClick={resetAll}
                disabled={isCommitting}
                className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-medium text-slate-300 transition hover:bg-slate-800"
              >
                Voltar
              </button>
              <button
                type="button"
                onClick={handleCommit}
                disabled={isCommitting || selectedUrls.size === 0}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
              >
                {isCommitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : null}
                Importar {selectedUrls.size} link(s) selecionado(s)
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleClose}
                className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-medium text-slate-300 transition hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => handleParse()}
                disabled={isParsing}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
              >
                {isParsing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : null}
                Analisar links
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
