import { isGenericHosterTitle, isNoiseOrConversationalLine, isTitleIdOnlyTitle } from "./url-utils";

const ABBREVIATION_MAP: Array<[RegExp, string]> = [
  [/\bMK\s*11\b/gi, "Mortal Kombat 11"],
  [/\bMK\s*1\b/gi, "Mortal Kombat 1"],
  [/\bSF\s*6\b/gi, "Street Fighter 6"],
  [/\bRE\s*4\b/gi, "Resident Evil 4"],
  [/\bRE\s*2\b/gi, "Resident Evil 2"],
  [/\bRE\s*3\b/gi, "Resident Evil 3"],
  [/\bTLOU\s*2\b/gi, "The Last of Us Part II"],
  [/\bTLOU\b/gi, "The Last of Us"],
  [/\bGOW\b/gi, "God of War"],
  [/\bBOTW\b/gi, "The Legend of Zelda Breath of the Wild"],
  [/\bTOTK\b/gi, "The Legend of Zelda Tears of the Kingdom"],
  [/\bOBTS\b/gi, "Orbitals"],
  [/\bMTF\b/gi, "Mario Tennis Fever"],
  [/\bSMO\b/gi, "Super Mario Odyssey"],
  [/\beFootball\s+PES\s+2021(?:\s+SEASON)?(?:\s+UPDATE)?\b/gi, "eFootball PES 2021 Season Update"],
];

function cleanSearchTitle(title: string): string {
  let result = title;
  for (const [re, full] of ABBREVIATION_MAP) {
    result = result.replace(re, full);
  }
  return result
    .replace(/\([^)]*\)/g, " ")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\b(?:DLC|Update|Patch|Backport|BackPork|Dublagem|PT-BR|PS5|PS4|PS3|PS2|Switch|PC|FPKG|PKG|Edition|Ultimate|Deluxe|Gold|Standard|GOTY|Complete|Definitive|Remastered|Remake|Digital|Director'?s\s+Cut|Game\s+of\s+the\s+Year|Vers[ãa]o\s*\d+|MJL|RJF)\b/gi, " ")
    .replace(/\s*[-–—|:]\s*$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const SEQUEL_TOKEN_RE = /^(?:[2-9]|1\d|ii|iii|iv|v|vi|vii|viii|ix|x)$/i;

function titleTokensMatch(query: string, candidate: string): boolean {
  const qWords = query
    .toLowerCase()
    .replace(/[\u00A0\s]+/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2 || /^\d+$/.test(w));
  const cWords = candidate
    .toLowerCase()
    .replace(/[\u00A0\s]+/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  const cNorm = ` ${cWords.join(" ")} `;
  if (qWords.length === 0) return false;

  // All numeric tokens in query (e.g. 1, 6, 8, 11) must match exact word boundaries
  const numWords = qWords.filter((w) => /^\d+$/.test(w));
  for (const num of numWords) {
    if (!cNorm.includes(` ${num} `)) {
      return false;
    }
  }

  // Reject candidates that introduce a sequel number/roman numeral not present in query (e.g., Hades vs Hades II)
  const qSet = new Set(qWords);
  for (const cw of cWords) {
    if (SEQUEL_TOKEN_RE.test(cw) && !qSet.has(cw)) {
      return false;
    }
  }

  // For single-word queries (e.g. "Black", "Hades", "Doom"), require exact title match (ignoring "(video game)" etc.)
  if (qWords.length === 1) {
    const coreWords = cWords.filter(
      (w) => !/^(?:video|game|ps[2345]|pc|edition)$/i.test(w) && !/^\d{4}$/.test(w)
    );
    return coreWords.length === 1 && coreWords[0] === qWords[0];
  }

  const matched = qWords.filter((w) => {
    if (cNorm.includes(` ${w} `)) return true;
    if (w.length >= 5 && w.endsWith("s") && cNorm.includes(` ${w.slice(0, -1)} `)) {
      return true;
    }
    return false;
  });
  return matched.length >= Math.max(1, Math.ceil(qWords.length * 0.8));
}

async function searchSteamCover(query: string): Promise<string | null> {
  try {
    const url = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(query)}&l=english&cc=us`;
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
    const qLower = query.toLowerCase().trim();
    const candidates = (data.items ?? []).filter(
      (item) =>
        item.id &&
        item.name &&
        (!item.tiny_image || item.tiny_image.includes("/apps/")) &&
        (!/\b(?:soundtrack|ost|demo|artbook|emotes)\b/i.test(item.name) ||
          /\b(?:soundtrack|ost|demo|artbook|emotes)\b/i.test(qLower)) &&
        titleTokensMatch(query, item.name)
    );
    candidates.sort((a, b) => {
      const aExact = (a.name ?? "").toLowerCase().trim() === qLower ? 0 : 1;
      const bExact = (b.name ?? "").toLowerCase().trim() === qLower ? 0 : 1;
      if (aExact !== bExact) return aExact - bExact;
      return (
        Math.abs((a.name ?? "").length - query.length) -
        Math.abs((b.name ?? "").length - query.length)
      );
    });
    const match = candidates[0];
    if (!match?.id) return null;

    // Fetch exact hashed header_image from Steam appdetails (newer games return a 1.4KB blank placeholder on unhashed header.jpg)
    try {
      const detailsRes = await fetch(
        `https://store.steampowered.com/api/appdetails?appids=${match.id}`,
        {
          signal: AbortSignal.timeout(4500),
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36",
          },
        }
      );
      if (detailsRes.ok) {
        const detailsJson = (await detailsRes.json()) as Record<
          string,
          { success?: boolean; data?: { header_image?: string } }
        >;
        const headerImg = detailsJson[String(match.id)]?.data?.header_image;
        if (headerImg) return headerImg;
      }
    } catch {
      // fall through to unhashed header check
    }

    const headerUrl = `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${match.id}/header.jpg`;
    try {
      const headRes = await fetch(headerUrl, {
        method: "HEAD",
        signal: AbortSignal.timeout(4000),
      });
      const len = Number(headRes.headers.get("content-length") ?? "0");
      if (headRes.ok && (len === 0 || len > 5000)) return headerUrl;
    } catch {
      // fall back to tiny_image below
    }

    return match.tiny_image ?? null;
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

    const imgUrl = `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(pageTitle)}&prop=pageimages|description&pithumbsize=600&format=json`;
    const imgRes = await fetch(imgUrl, {
      signal: AbortSignal.timeout(5000),
      headers: { "User-Agent": "GameVaultCatalog/1.0" },
    });
    if (!imgRes.ok) return null;
    const imgJson = (await imgRes.json()) as {
      query?: {
        pages?: Record<
          string,
          { description?: string; thumbnail?: { source?: string } }
        >;
      };
    };
    const page = Object.values(imgJson.query?.pages ?? {})[0];
    if (!page) return null;

    const desc = (page.description ?? "").toLowerCase();
    if (
      desc &&
      !/(?:video game|game|playstation|nintendo|xbox|fighting|rpg|action|adventure|shooter|platformer|simulator)/i.test(
        desc
      )
    ) {
      return null;
    }

    if (page.thumbnail?.source) {
      return page.thumbnail.source;
    }

    // Fallback: Wikipedia's pageimages API omits fair-use box art, but the article's og:image has it
    const slug = encodeURIComponent(pageTitle.replace(/ /g, "_"));
    const htmlRes = await fetch(`https://en.wikipedia.org/wiki/${slug}`, {
      signal: AbortSignal.timeout(5000),
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36",
      },
    });
    if (!htmlRes.ok) return null;
    const html = await htmlRes.text();
    const ogMatch = html.match(
      /<meta\s+property=["']og:image["']\s+content=["']([^"']+)["']/i
    );
    if (!ogMatch?.[1]) return null;
    const ogUrl = ogMatch[1]
      .replace(/&amp;/g, "&")
      .replace(/\?utm_source=.*$/i, "");
    if (/wikipedia|wikimedia-button|no_free_image/i.test(ogUrl) && !/upload\.wikimedia\.org\/wikipedia\/en\//i.test(ogUrl)) {
      return null;
    }
    return ogUrl;
  } catch {
    return null;
  }
}

export async function findAndStoreGameCover(
  rawTitle: string,
  _itemKey?: string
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

  return (await searchSteamCover(query)) ?? (await searchWikipediaCover(query));
}
