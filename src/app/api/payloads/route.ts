import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import {
  extractGitHubRepoFromUrl,
  fetchAllValidatedPayloads,
  type PayloadProjectSeed,
} from "@/lib/payload-projects";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const bypassCache = request.nextUrl.searchParams.get("refresh") === "1";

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
      // ignore catalog merge errors if DB is unavailable
    }

    const projects = await fetchAllValidatedPayloads({
      bypassCache,
      extraSeeds,
    });

    return NextResponse.json({
      projects,
      validatedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error("GET /api/payloads error:", err);
    return NextResponse.json(
      { error: "Erro ao validar projetos de payloads no GitHub." },
      { status: 500 }
    );
  }
}
