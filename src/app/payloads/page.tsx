import React from "react";
import type { Metadata } from "next";
import PayloadsPage from "@/components/PayloadsPage";
import { getDb } from "@/lib/db";
import {
  extractGitHubRepoFromUrl,
  fetchAllValidatedPayloads,
  type PayloadProjectSeed,
} from "@/lib/payload-projects";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Payloads & Apps GitHub — GameVault",
  description:
    "Projetos oficiais de payloads, exploits e aplicativos homebrew PS5/PS4 com validação automática da última versão no GitHub.",
};

export default async function PayloadsRoutePage() {
  const extraSeeds: PayloadProjectSeed[] = [];
  try {
    const catalogMods = await getDb().listItems({
      category: "Mod / Ferramenta",
      page: 1,
      limit: 100,
    });
    for (const item of catalogMods.items) {
      const repo = extractGitHubRepoFromUrl(item.url);
      if (!repo) continue;
      const pLower = item.platform.toLowerCase();
      const platform = pLower.includes("ps4")
        ? "PS4"
        : pLower.includes("ps5")
          ? "PS5"
          : "PS5 / PS4";
      extraSeeds.push({
        id: `cat-${item.id}`,
        name: item.title,
        repo,
        platform,
        kind: /payload|hen|loader|srv/i.test(item.title)
          ? "Payload"
          : "Aplicativo",
        description: item.description || "Projeto adicionado pelo catálogo.",
      });
    }
  } catch {
    // ignore DB errors
  }

  const projects = await fetchAllValidatedPayloads({ extraSeeds });

  return (
    <PayloadsPage
      initialProjects={projects}
      initialValidatedAt={new Date().toISOString()}
    />
  );
}
