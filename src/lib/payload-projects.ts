export type PayloadPlatform = "PS5" | "PS4" | "PS5 / PS4";
export type PayloadKind = "Payload" | "Aplicativo" | "Exploit" | "SDK";

export interface PayloadProjectSeed {
  id: string;
  name: string;
  repo: string;
  platform: PayloadPlatform;
  kind: PayloadKind;
  description: string;
}

export interface PayloadAsset {
  name: string;
  downloadUrl: string;
  sizeBytes: number;
}

export interface ValidatedPayloadProject extends PayloadProjectSeed {
  projectUrl: string;
  releaseUrl: string;
  latestVersion: string;
  releaseTitle: string | null;
  publishedAt: string | null;
  stars: number;
  assets: PayloadAsset[];
  isPrerelease: boolean;
  source: "curated" | "catalog";
}

export const CURATED_PAYLOAD_PROJECTS: PayloadProjectSeed[] = [
  {
    id: "etahen",
    name: "etaHEN",
    repo: "etaHEN/etaHEN",
    platform: "PS5",
    kind: "Payload",
    description:
      "Homebrew Enabler All-in-One para PS5: Debug Settings, plugins, cheats, FTP/Klog, toolbox e gerenciamento de jogos.",
  },
  {
    id: "kstuff",
    name: "kstuff",
    repo: "EchoStretch/kstuff",
    platform: "PS5",
    kind: "Payload",
    description:
      "Patches de kernel essenciais para habilitar execução de fPKGs e homebrews no PS5.",
  },
  {
    id: "elfldr",
    name: "elfldr (PS5 ELF Loader)",
    repo: "ps5-payload-dev/elfldr",
    platform: "PS5",
    kind: "Payload",
    description:
      "Carregador ELF leve (porta 9020/9021) para enviar e executar outros payloads na rede local.",
  },
  {
    id: "websrv",
    name: "websrv",
    repo: "ps5-payload-dev/websrv",
    platform: "PS5",
    kind: "Payload",
    description:
      "Servidor HTTP embutido no PS5 (porta 8080) para navegar arquivos e lançar homebrews pelo navegador.",
  },
  {
    id: "ftpsrv",
    name: "ftpsrv",
    repo: "ps5-payload-dev/ftpsrv",
    platform: "PS5",
    kind: "Payload",
    description:
      "Servidor FTP de alta velocidade para transferência de jogos, backups e arquivos no PS5.",
  },
  {
    id: "shsrv",
    name: "shsrv",
    repo: "ps5-payload-dev/shsrv",
    platform: "PS5",
    kind: "Payload",
    description:
      "Servidor de shell remoto para depuração e administração do PS5 via terminal.",
  },
  {
    id: "ps5-payload-sdk",
    name: "ps5-payload-sdk",
    repo: "ps5-payload-dev/sdk",
    platform: "PS5",
    kind: "SDK",
    description:
      "SDK oficial da comunidade para compilação e desenvolvimento de payloads ELF para PS5.",
  },
  {
    id: "itemzflow",
    name: "Itemzflow",
    repo: "LightningMods/Itemzflow",
    platform: "PS5 / PS4",
    kind: "Aplicativo",
    description:
      "Gerenciador open-source de jogos, backups, patches e lançador de homebrews para PS5 e PS4.",
  },
  {
    id: "homebrew-store",
    name: "Homebrew Store (PKG-Zone)",
    repo: "LightningMods/PS4-Store",
    platform: "PS5 / PS4",
    kind: "Aplicativo",
    description:
      "Loja de aplicativos homebrew para baixar e instalar utilitários e apps direto no console.",
  },
  {
    id: "ps5-jar-loader",
    name: "PS5 JAR Loader (BD-JB)",
    repo: "hammer-83/ps5-jar-loader",
    platform: "PS5",
    kind: "Exploit",
    description:
      "Carregador Java via disco Blu-ray (BD-J) para executar payloads ELF no PS5.",
  },
  {
    id: "umtx2",
    name: "UMTX2",
    repo: "idlesauce/umtx2",
    platform: "PS5",
    kind: "Exploit",
    description:
      "Exploit WebKit/kernel UMTX2 para PS5 com suporte a carregamento de payloads.",
  },
  {
    id: "remote-lua-loader",
    name: "Remote Lua Loader",
    repo: "n0llptr/remote_lua_loader",
    platform: "PS5",
    kind: "Exploit",
    description:
      "Carregador remoto via Lua para disparo de exploits e envio de payloads no PS5.",
  },
  {
    id: "goldhen",
    name: "GoldHEN",
    repo: "GoldHEN/GoldHEN",
    platform: "PS4",
    kind: "Payload",
    description:
      "Homebrew Enabler principal para PS4: suporte a fPKGs, FTP, BinLoader, cheats, plugins e Debug Settings.",
  },
  {
    id: "pppwn",
    name: "PPPwn",
    repo: "TheOfficialFloW/PPPwn",
    platform: "PS4",
    kind: "Exploit",
    description:
      "Exploit de kernel via PPPoE (cabo de rede) para PS4 até o firmware 11.00.",
  },
  {
    id: "apollo-ps4",
    name: "Apollo Save Tool",
    repo: "bucanero/apollo-ps4",
    platform: "PS4",
    kind: "Aplicativo",
    description:
      "Utilitário completo para backup, desbloqueio, edição, resign e ativação de saves no PS4.",
  },
];

interface GitHubRepoResponse {
  full_name: string;
  html_url: string;
  description: string | null;
  stargazers_count: number;
  archived: boolean;
  disabled?: boolean;
  pushed_at: string;
}

interface GitHubReleaseResponse {
  tag_name: string;
  name: string | null;
  html_url: string;
  published_at: string;
  prerelease: boolean;
  draft: boolean;
  assets: Array<{
    name: string;
    browser_download_url: string;
    size: number;
  }>;
}

function getGitHubHeaders(): HeadersInit {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "GameVault-Catalog/1.0",
  };
  const ghToken = process.env.GITHUB_TOKEN?.trim();
  if (ghToken) {
    headers.Authorization = `Bearer ${ghToken}`;
  }
  return headers;
}

export async function validateGitHubPayloadProject(
  seed: PayloadProjectSeed,
  options?: { bypassCache?: boolean; source?: "curated" | "catalog" }
): Promise<ValidatedPayloadProject | null> {
  const fetchOpts: RequestInit & { next?: { revalidate: number } } =
    options?.bypassCache
      ? { cache: "no-store", signal: AbortSignal.timeout(6000), headers: getGitHubHeaders() }
      : {
          next: { revalidate: 1800 },
          signal: AbortSignal.timeout(6000),
          headers: getGitHubHeaders(),
        };

  try {
    const [repoRes, relRes] = await Promise.all([
      fetch(`https://api.github.com/repos/${seed.repo}`, fetchOpts),
      fetch(
        `https://api.github.com/repos/${seed.repo}/releases?per_page=3`,
        fetchOpts
      ),
    ]);

    if (!repoRes.ok) return null;
    const repo = (await repoRes.json()) as GitHubRepoResponse;
    if (repo.archived || repo.disabled) return null;

    let latestRelease: GitHubReleaseResponse | null = null;
    if (relRes.ok) {
      const releases = (await relRes.json()) as GitHubReleaseResponse[];
      latestRelease =
        releases.find((r) => !r.draft && !r.prerelease) ??
        releases.find((r) => !r.draft) ??
        null;
    }

    const assets: PayloadAsset[] = (latestRelease?.assets ?? [])
      .slice(0, 4)
      .map((a) => ({
        name: a.name,
        downloadUrl: a.browser_download_url,
        sizeBytes: a.size,
      }));

    return {
      ...seed,
      description: seed.description || repo.description || "Projeto homebrew no GitHub.",
      projectUrl: repo.html_url,
      releaseUrl: latestRelease?.html_url ?? repo.html_url,
      latestVersion: latestRelease?.tag_name ?? "Último commit",
      releaseTitle: latestRelease?.name ?? null,
      publishedAt: latestRelease?.published_at ?? repo.pushed_at ?? null,
      stars: repo.stargazers_count ?? 0,
      assets,
      isPrerelease: Boolean(latestRelease?.prerelease),
      source: options?.source ?? "curated",
    };
  } catch {
    return null;
  }
}

export function extractGitHubRepoFromUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    if (host !== "github.com") return null;
    const parts = parsed.pathname.split("/").filter(Boolean);
    if (parts.length < 2) return null;
    const owner = parts[0];
    const repo = parts[1].replace(/\.git$/i, "");
    if (!owner || !repo) return null;
    return `${owner}/${repo}`;
  } catch {
    return null;
  }
}

export async function fetchAllValidatedPayloads(options?: {
  bypassCache?: boolean;
  extraSeeds?: PayloadProjectSeed[];
}): Promise<ValidatedPayloadProject[]> {
  const seenRepos = new Set(
    CURATED_PAYLOAD_PROJECTS.map((p) => p.repo.toLowerCase())
  );
  const allSeeds: Array<{ seed: PayloadProjectSeed; source: "curated" | "catalog" }> =
    CURATED_PAYLOAD_PROJECTS.map((seed) => ({ seed, source: "curated" as const }));

  for (const extra of options?.extraSeeds ?? []) {
    if (!seenRepos.has(extra.repo.toLowerCase())) {
      seenRepos.add(extra.repo.toLowerCase());
      allSeeds.push({ seed: extra, source: "catalog" });
    }
  }

  const results = await Promise.all(
    allSeeds.map(({ seed, source }) =>
      validateGitHubPayloadProject(seed, {
        bypassCache: options?.bypassCache,
        source,
      })
    )
  );

  return results.filter((p): p is ValidatedPayloadProject => p !== null);
}
