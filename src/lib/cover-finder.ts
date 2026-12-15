import { put } from "@vercel/blob";
import { isGenericHosterTitle, isNoiseOrConversationalLine, isTitleIdOnlyTitle } from "./url-utils";

function cleanSearchTitle(title: string): string {
  return title
    .replace(/\b(?:DLC|Update|Patch|Backport|BackPork|Dublagem|PT-BR|PS5|PS4|PS3|Switch|PC|FPKG|PKG|Edition|Ultimate|Deluxe|GOTY|Complete|Definitive|Vers[ãa]o\s*\d+|MJL|RJF)\b/gi, " ")
    .replace(/\s*[-–—|:]\s*$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function titleTokensMatch(query: string, candidate: string): boolean {
  const qWords = query
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  const cLower = candidate.toLowerCase().replace(/[^a-z0-9\s]/g, " ");
  if (qWords.length === 0) return false;
  const matched = qWords.filter((w) => cLower.includes(w));
  return matched.length >= Math.max(1, Math.ceil(qWords.length * 0.6));
}

async function searchSteamCover(query: string): Promise<string | null> {
  try {
    const url = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(query)}&l=brazilian&cc=br`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(5000),
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36",
      },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      items?: Array<{ id?: number; name?: string; tiny_image?: string }>;
    };
    const match = (data.items ?? []).find(
      (item) => item.id && item.name && titleTokensMatch(query, item.name)
    );
    if (!match?.id) return null;
    return `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${match.id}/header.jpg`;
  } catch {
    return null;
  }
}

async function searchWikipediaCover(query: string): Promise<string | null> {
  try {
    const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(`${query} video game`)}&srlimit=3&format=json`;
    const res = await fetch(searchUrl, {
      signal: AbortSignal.timeout(5000),
      headers: { "User-Agent": "GameVaultCatalog/1.0" },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      query?: { search?: Array<{ title?: string }> };
    };
    const pageTitle = json.query?.search?.[0]?.title;
    if (!pageTitle || !titleTokensMatch(query, pageTitle)) return null;

    const imgUrl = `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(pageTitle)}&prop=pageimages&pithumbsize=600&format=json`;
    const imgRes = await fetch(imgUrl, {
      signal: AbortSignal.timeout(5000),
      headers: { "User-Agent": "GameVaultCatalog/1.0" },
    });
    if (!imgRes.ok) return null;
    const imgJson = (await imgRes.json()) as {
      query?: {
        pages?: Record<string, { thumbnail?: { source?: string } }>;
      };
    };
    const pages = Object.values(imgJson.query?.pages ?? {});
    return pages[0]?.thumbnail?.source ?? null;
  } catch {
    return null;
  }
}

async function persistCoverToBlob(
  imageUrl: string,
  itemKey: string
): Promise<string | null> {
  const token = process.env.BLOB_READ_WRITE_TOKEN?.trim();
  if (!token) return null;

  try {
    const res = await fetch(imageUrl, {
      signal: AbortSignal.timeout(6000),
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36",
      },
    });
    if (!res.ok) return null;
    const contentType = res.headers.get("content-type")?.toLowerCase() ?? "";
    if (!contentType.startsWith("image/")) return null;

    const buffer = await res.arrayBuffer();
    if (buffer.byteLength < 1024 || buffer.byteLength > 4 * 1024 * 1024) {
      return null;
    }

    const ext = contentType.includes("png")
      ? "png"
      : contentType.includes("webp")
        ? "webp"
        : "jpg";
    const safeKey = itemKey.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64);

    const blob = await put(`covers/${safeKey}.${ext}`, buffer, {
      access: "public",
      addRandomSuffix: true,
      contentType,
      token,
    });
    return blob.url;
  } catch {
    return null;
  }
}

export async function findAndStoreGameCover(
  rawTitle: string,
  itemKey?: string
): Promise<string | null> {
  const trimmed = rawTitle.trim();
  if (
    !trimmed ||
    trimmed.length < 3 ||
    isGenericHosterTitle(trimmed) ||
    isNoiseOrConversationalLine(trimmed) ||
    isTitleIdOnlyTitle(trimmed) ||
    trimmed.toLowerCase().endsWith("— link")
  ) {
    return null;
  }

  const query = cleanSearchTitle(trimmed);
  if (query.length < 3) return null;

  const remoteUrl =
    (await searchSteamCover(query)) ?? (await searchWikipediaCover(query));
  if (!remoteUrl) return null;

  if (itemKey) {
    const storedUrl = await persistCoverToBlob(remoteUrl, itemKey);
    if (storedUrl) return storedUrl;
  }

  return remoteUrl;
}
