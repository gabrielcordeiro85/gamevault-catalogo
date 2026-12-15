import type { ExtraLink, ExtraLinkKind, LinkHealthStatus } from "./types";

export interface AddonInfo {
  kind: ExtraLinkKind;
  addonLabel: string;
  baseNameHint: string | null;
}

export interface AddonMergeable {
  id?: string;
  url: string;
  normalized_url?: string;
  title: string;
  site_name?: string;
  image_url?: string | null;
  platform: string;
  tags: string[];
  extra_links: ExtraLink[];
  sender: string | null;
  sent_at: string | null;
  title_id: string | null;
  file_size?: string | null;
  link_status?: LinkHealthStatus;
  link_error?: string | null;
  link_checked_at?: string | null;
}

export interface ConsolidateResult<T extends AddonMergeable> {
  kept: T[];
  absorbedIds: string[];
  changedParents: T[];
  mergedCount: number;
  details: Array<{
    addonTitle: string;
    parentTitle: string;
    kind: ExtraLinkKind;
  }>;
}

const GENERIC_BASE_PREFIX_RE =
  /^(?:pkg|ps[345]\s*pkg|fpkg|dlcs?|jogo\s*base|base|game)$/i;

const GENERIC_BASE_TITLE_RE =
  /^(?:jogo\s+base(?:\s*[-–—]\s*.*)?|base|1°?\s*link\s*base:?.*|game\s*[\d.+]*|pkg|ps[345]\s*pkg)$/i;

const VERSION_OR_NOISE_REST_RE =
  /^(?:v?\d+(?:\.\d+)*|\[?fix|patch|ps[345]|pkg|fpkg|\d+\s*(?:dlcs?|x)|para\s+ativa|ativa[cç][aã]o|em\s+pkg|\(pkg\))/i;

const EXPLICIT_SUFFIX_RE =
  /^(.+?)\s*(?:—|–|-|\|)\s*(?:-\s*)?(dlcs?(?:\s+unlocker|\s+pack|\s+para\s+ativa[cç][aã]o)?|update(?:\s*v?[\d.]+.*)?|atualiza[cç][aã]o.*|patch(?:\s*v?[\d.]+.*)?|crack(?:\s*fix|\s+only)?.*|regfix.*|back\s*-?\s*por[tk].*|fix.*|dublagem.*|tradu[cç][aã]o.*)$/i;

const EXPLICIT_PREFIX_RE =
  /^(dlcs?|update(?:\s*v?[\d.]+)?|atualiza[cç][aã]o|patch(?:\s*v?[\d.]+)?|crack(?:\s*fix|\s+only)?|regfix|back\s*-?\s*por[tk](?:ing)?(?:\s*[\d.x+]+)?|fix(?:\s*[\d.x+]+)?|dublagem|tradu[cç][aã]o)\s*(?:—|–|-|:)\s*(.+)$/i;

const EMBEDDED_UNLOCKER_RE = /^(.+?)\s+(?:v?[\d.]+\s+)?(dlc\s*unlocke?r?.*)$/i;

const EMBEDDED_BACKPORT_RE =
  /^(.+?)\s+(?:\(?(?:v?[\d.]+\s+)?(back\s*-?\s*por[tk](?:ing)?(?:\s*(?:v?[\d.x+]+|ps[345]|fix))?)\)?)$/i;

const EMBEDDED_CRACK_RE =
  /^(.+?)\s+(?:\(?(?:crack(?:\s*fix|\s+only)?|regfix)\b.*)$/i;

function classifyAddonKeyword(raw: string): ExtraLinkKind {
  const lower = raw.toLowerCase();
  if (/\bdlcs?\b/.test(lower)) return "dlc";
  if (/\b(?:back\s*-?\s*por[tk](?:ing)?|fix)\b/.test(lower)) return "backport";
  if (/\b(?:dublagem|tradu[cç][aã]o|dub)\b/.test(lower)) return "dub";
  if (/\b(?:patch|crack(?:fix)?|regfix)\b/.test(lower)) return "patch";
  if (/\b(?:update|atualiza[cç][aã]o)\b/.test(lower)) return "update";
  return "other";
}

function cleanBaseHint(raw: string): string | null {
  let s = raw
    .replace(/\[[^\]]*(?:dlpsgame|superpsx|pspkg)[^\]]*\]/gi, " ")
    .replace(/^(?:pkg|ps[345]\s*pkg|fpkg)\s*[-–—:]\s*/i, "")
    .replace(/\b(?:PPSA|CUSA)\d{4,5}\b/gi, " ")
    .replace(/\s+[-–—|]+\s*$/, "")
    .replace(/\s+/g, " ")
    .trim();

  // Strip trailing region/platform tokens only when cleaning embedded unlocker hints
  if (!s || s.length < 2 || GENERIC_BASE_PREFIX_RE.test(s)) {
    return null;
  }
  return s;
}

export function isGenericBaseTitle(title: string): boolean {
  return GENERIC_BASE_TITLE_RE.test(title.trim());
}

export function detectAddonInfo(title: string): AddonInfo | null {
  const trimmed = title.trim();
  if (!trimmed) return null;

  // Exclude standalone base-game / full mod editions that happen to contain "patch" or "base"
  if (
    /\b(?:jogo\s+base|base\s*[-–—]\s*game|game\s*[-–—]\s*update)\b/i.test(trimmed) ||
    /\b(?:bomba\s+patch|monster\s+patch)\b/i.test(trimmed)
  ) {
    return null;
  }

  // Exclude full game packages that only mention "ALL DLCs" or "+ Backport" inline (unless explicitly suffixed/prefixed)
  if (
    (/\ball\s+dlcs?\b/i.test(trimmed) ||
      /(?:\+|com|with|já\s+com|ja\s+com)\s+back\s*-?\s*por[tk]\b/i.test(trimmed)) &&
    !/^(?:dlcs?|back\s*-?\s*por[tk]\b)/i.test(trimmed) &&
    !/[—–|-]\s*(?:dlcs?|back\s*-?\s*por[tk])\s*$/i.test(trimmed)
  ) {
    return null;
  }

  if (/^(?:dlcs?(?:\s+pippo|\s+pack|\s+unlocker)?)$/i.test(trimmed)) {
    return {
      kind: "dlc",
      addonLabel: trimmed,
      baseNameHint: null,
    };
  }

  // 1. Explicit suffix form: "<Game> — DLC", "<Game> - Update v1.80", "PKG - ASTRO BOT — DLC"
  const suffixMatch = trimmed.match(EXPLICIT_SUFFIX_RE);
  if (suffixMatch) {
    const rawPrefix = suffixMatch[1].trim();
    const rawSuffix = suffixMatch[2].trim();
    const kind = classifyAddonKeyword(rawSuffix);
    const cleanedHint = cleanBaseHint(rawPrefix);

    return {
      kind,
      addonLabel: cleanedHint ? `${rawSuffix} (${cleanedHint})` : trimmed,
      baseNameHint: cleanedHint,
    };
  }

  // 2. Explicit prefix form: "DLC – TEKKEN 8", "UPDATE – INJUSTICE"
  const prefixMatch = trimmed.match(EXPLICIT_PREFIX_RE);
  if (prefixMatch) {
    const rawHead = prefixMatch[1].trim();
    const rawRest = prefixMatch[2].trim();
    const kind = classifyAddonKeyword(rawHead);

    if (!VERSION_OR_NOISE_REST_RE.test(rawRest)) {
      const cleanedHint = cleanBaseHint(rawRest);
      return {
        kind,
        addonLabel: trimmed,
        baseNameHint: cleanedHint,
      };
    }

    return {
      kind,
      addonLabel: trimmed,
      baseNameHint: null,
    };
  }

  // 3. Embedded DLC Unlocker: "The King of Fighters XV 1.80 DLC Unlocker USA PS4"
  const unlockerMatch = trimmed.match(EMBEDDED_UNLOCKER_RE);
  if (unlockerMatch) {
    const cleaned = cleanBaseHint(
      unlockerMatch[1].replace(/\b(?:USA|EUR|JPN|PS4|PS5|PS3|PC)\b/gi, " ")
    );
    return {
      kind: "dlc",
      addonLabel: trimmed,
      baseNameHint: cleaned,
    };
  }

  // 4. Embedded Crack / Regfix: "Split Fiction Crack PS5 - DUPLEX"
  const crackMatch = trimmed.match(EMBEDDED_CRACK_RE);
  if (crackMatch) {
    const cleaned = cleanBaseHint(
      crackMatch[1].replace(/\b(?:USA|EUR|JPN|PS4|PS5|PS3|PC)\b/gi, " ")
    );
    return {
      kind: "patch",
      addonLabel: trimmed,
      baseNameHint: cleaned,
    };
  }

  // 3b. Embedded Backport: "Silent Hill f Backport", "Silent Hill f (BackPork)"
  const backportMatch = trimmed.match(EMBEDDED_BACKPORT_RE);
  if (backportMatch) {
    const cleaned = cleanBaseHint(
      backportMatch[1].replace(/\b(?:USA|EUR|JPN|PS4|PS5|PS3|PC)\b/gi, " ")
    );
    if (cleaned) {
      return {
        kind: "backport",
        addonLabel: trimmed,
        baseNameHint: cleaned,
      };
    }
  }

  // 4. Standalone / unnamed addon titles
  if (
    /^(?:update|atualiza[cç][aã]o|patch|2°?\s*link\s*patch|update\s+patch)\b/i.test(
      trimmed
    )
  ) {
    return {
      kind: /\bpatch\b/i.test(trimmed) && !/\bupdate\b/i.test(trimmed) ? "patch" : "update",
      addonLabel: trimmed,
      baseNameHint: null,
    };
  }

  if (/^(?:back\s*-?\s*por[tk](?:ing)?|fix)\b/i.test(trimmed)) {
    return {
      kind: "backport",
      addonLabel: trimmed,
      baseNameHint: null,
    };
  }

  if (
    /^(?:only\s+dlcs?|dlcs?(?:\s*\(pkg\)|\s+em\s+pkg|\s+para\s+ativa[cç][aã]o|\s+ativa[cç][aã]o|\s+scene)?|\d+\s+dlcs?\b|as\s+dlcs?|com\s+dlcs?|se\s+puder,?\s*testa\s+com\s+o\s+dlc)$/i.test(
      trimmed
    )
  ) {
    return {
      kind: "dlc",
      addonLabel: trimmed,
      baseNameHint: null,
    };
  }

  if (/^(?:link\s+da\s+)?(?:dublagem|tradu[cç][aã]o)\b/i.test(trimmed)) {
    return {
      kind: "dub",
      addonLabel: trimmed,
      baseNameHint: null,
    };
  }

  return null;
}

const KEY_STOPWORDS = new Set([
  "pkg",
  "fpkg",
  "ps5",
  "ps4",
  "ps3",
  "pc",
  "switch",
  "usa",
  "eur",
  "jpn",
  "pt",
  "br",
  "ptbr",
  "dublado",
  "legendado",
  "ultimate",
  "complete",
  "definitive",
  "edition",
  "edicao",
  "goty",
  "remastered",
  "remake",
  "deluxe",
  "base",
  "game",
  "jogo",
  "lets",
]);

export function normalizeGameKey(name: string): string {
  const ascii = name
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\b(?:PPSA|CUSA)\d{4,5}\b/gi, " ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

  const tokens = ascii
    .split(/\s+/)
    .filter((t) => t && !KEY_STOPWORDS.has(t));

  return tokens.join(" ");
}

function nameMatchScore(baseTitle: string, hint: string): number {
  const baseKey = normalizeGameKey(baseTitle);
  const hintKey = normalizeGameKey(hint);
  if (!baseKey || !hintKey) return 0;

  if (baseKey === hintKey) return 1.0;

  const baseTokens = baseKey.split(" ");
  const hintTokens = hintKey.split(" ");

  if (baseKey.includes(hintKey) || hintKey.includes(baseKey)) {
    const ratio =
      Math.min(baseKey.length, hintKey.length) /
      Math.max(baseKey.length, hintKey.length);
    return Math.max(0.8, 0.7 + ratio * 0.25);
  }

  const baseSet = new Set(baseTokens);
  let overlap = 0;
  for (const t of hintTokens) {
    if (baseSet.has(t)) overlap++;
  }

  if (overlap === 0) return 0;
  return overlap / Math.min(baseTokens.length, hintTokens.length);
}

function isPlatformCompatible(a: string, b: string): boolean {
  if (a === b) return true;
  return a === "Multiplataforma" || b === "Multiplataforma";
}

function isStrongStandaloneHint(hint: string): boolean {
  const key = normalizeGameKey(hint);
  if (!key) return false;
  const tokens = key.split(" ");
  if (tokens.length >= 2 && key.length >= 6) return true;
  if (tokens.length === 1 && key.length >= 8) return true;
  return false;
}

function buildExtraLinksFromAddon<T extends AddonMergeable>(
  addon: T,
  info: AddonInfo
): ExtraLink[] {
  const cleanLabel = info.addonLabel.trim() || "Complemento";
  const result: ExtraLink[] = [];

  if (addon.extra_links && addon.extra_links.length > 0) {
    result.push({
      label: `${cleanLabel} — Parte 1`,
      url: addon.url,
      kind: info.kind,
      ...(addon.link_status ? { link_status: addon.link_status } : {}),
      ...(addon.link_error !== undefined ? { link_error: addon.link_error } : {}),
      ...(addon.link_checked_at !== undefined
        ? { link_checked_at: addon.link_checked_at }
        : {}),
    });

    addon.extra_links.forEach((ext, i) => {
      result.push({
        label: ext.label.startsWith("Parte ")
          ? `${cleanLabel} — ${ext.label}`
          : ext.label || `${cleanLabel} — Parte ${i + 2}`,
        url: ext.url,
        kind: ext.kind && ext.kind !== "part" ? ext.kind : info.kind,
        ...(ext.link_status ? { link_status: ext.link_status } : {}),
        ...(ext.link_error !== undefined ? { link_error: ext.link_error } : {}),
        ...(ext.link_checked_at !== undefined
          ? { link_checked_at: ext.link_checked_at }
          : {}),
      });
    });
  } else {
    result.push({
      label: cleanLabel,
      url: addon.url,
      kind: info.kind,
      ...(addon.link_status ? { link_status: addon.link_status } : {}),
      ...(addon.link_error !== undefined ? { link_error: addon.link_error } : {}),
      ...(addon.link_checked_at !== undefined
        ? { link_checked_at: addon.link_checked_at }
        : {}),
    });
  }

  return result;
}

function dedupeKey(url: string): string {
  return url.trim().toLowerCase().replace(/\/+$/, "");
}

function getUrlHost(rawUrl: string): string {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, "");
    if (host === "akirabox.com" || host === "akirabox.to") return "akirabox";
    if (
      host === "vikingfile.com" ||
      host === "vik1ngf1le.online" ||
      host === "vik1ngfile.site"
    ) {
      return "vikingfile";
    }
    if (host === "1024tera.com" || host === "terabox.com") return "terabox";
    return host;
  } catch {
    return "";
  }
}

export function extractPartInfo(
  title: string
): { baseTitle: string; baseKey: string; partNum: number } | null {
  const trimmed = title.trim();
  const match = trimmed.match(
    /^(.*?)\s*(?:\(\s*(?:parte?|p)[.\s]*0*(\d{1,3})\s*\)|[-–—.\s]+(?:parte?|p)[.\s]*0*(\d{1,3}))\s*$/i
  );
  if (!match) return null;

  const numStr = match[2] ?? match[3];
  const partNum = Number(numStr);
  if (!Number.isFinite(partNum) || partNum < 1) return null;

  const baseTitle = (match[1] ?? "")
    .replace(/[-–—.\s]+$/, "")
    .trim();
  const baseKey = baseTitle.toLowerCase().replace(/\s+/g, " ");
  if (!baseKey) return null;

  return { baseTitle, baseKey, partNum };
}

export function consolidateEntries<T extends AddonMergeable>(
  entries: T[]
): ConsolidateResult<T> {
  const working: T[] = entries.map((e) => ({
    ...e,
    tags: [...(e.tags ?? [])],
    extra_links: [...(e.extra_links ?? [])],
  }));

  const absorbedIndices = new Set<number>();
  const changedBaseIndices = new Set<number>();
  const details: ConsolidateResult<T>["details"] = [];

  // 0. Group multi-part items (part1..partN, Part.01..Part.05, (Parte 01)..(Parte 11))
  const partGroups = new Map<
    string,
    Array<{ idx: number; baseTitle: string; partNum: number }>
  >();

  for (let i = 0; i < working.length; i++) {
    const item = working[i];
    if (detectAddonInfo(item.title)) continue;
    const partInfo = extractPartInfo(item.title);
    if (!partInfo) continue;

    const host = getUrlHost(item.url);
    const tidKey = item.title_id ? item.title_id.toUpperCase() : "";
    const groupKey = tidKey
      ? `tid:${tidKey}|base:${partInfo.baseKey}|host:${host}`
      : `base:${partInfo.baseKey}|plat:${item.platform.toLowerCase()}|host:${host}`;

    const arr = partGroups.get(groupKey) ?? [];
    arr.push({ idx: i, baseTitle: partInfo.baseTitle, partNum: partInfo.partNum });
    partGroups.set(groupKey, arr);
  }

  for (const group of partGroups.values()) {
    if (group.length === 1) {
      // Check if there is already a consolidated parent matching this baseKey (e.g. "Akia" with +2 partes + lone "Akia - Part 04")
      const lone = group[0];
      const loneItem = working[lone.idx];
      const loneHost = getUrlHost(loneItem.url);
      const loneBaseKey = lone.baseTitle.toLowerCase().replace(/\s+/g, " ");

      const existingParentIdx = working.findIndex((candidate, idx) => {
        if (idx === lone.idx || absorbedIndices.has(idx)) return false;
        if (detectAddonInfo(candidate.title) || extractPartInfo(candidate.title)) {
          return false;
        }
        const candKey = candidate.title.trim().toLowerCase().replace(/\s+/g, " ");
        if (candKey !== loneBaseKey) return false;
        if (loneItem.title_id && candidate.title_id) {
          return loneItem.title_id.toUpperCase() === candidate.title_id.toUpperCase();
        }
        return (
          candidate.platform.toLowerCase() === loneItem.platform.toLowerCase() &&
          getUrlHost(candidate.url) === loneHost
        );
      });

      if (existingParentIdx >= 0) {
        const parent = working[existingParentIdx];
        const seenUrls = new Set<string>([
          dedupeKey(parent.normalized_url || parent.url),
          ...parent.extra_links.map((l) => dedupeKey(l.url)),
        ]);
        const partUrlKey = dedupeKey(loneItem.normalized_url || loneItem.url);
        if (!seenUrls.has(partUrlKey)) {
          parent.extra_links.push({
            label: `Parte ${lone.partNum}`,
            url: loneItem.url,
            kind: "part",
            ...(loneItem.link_status ? { link_status: loneItem.link_status } : {}),
            ...(loneItem.link_error ? { link_error: loneItem.link_error } : {}),
            ...(loneItem.link_checked_at
              ? { link_checked_at: loneItem.link_checked_at }
              : {}),
          });
        }
        parent.tags = Array.from(new Set([...parent.tags, ...loneItem.tags]));
        absorbedIndices.add(lone.idx);
        changedBaseIndices.add(existingParentIdx);
        details.push({
          addonTitle: loneItem.title,
          parentTitle: parent.title,
          kind: "part",
        });
      }
      continue;
    }

    group.sort((a, b) => a.partNum - b.partNum);

    const parentEntry = group[0];
    const parent = working[parentEntry.idx];
    const seenUrls = new Set<string>([
      dedupeKey(parent.normalized_url || parent.url),
      ...parent.extra_links.map((l) => dedupeKey(l.url)),
    ]);

    if (parentEntry.baseTitle.length >= 2) {
      parent.title = parentEntry.baseTitle;
    }

    for (let k = 1; k < group.length; k++) {
      const partIdx = group[k].idx;
      const partItem = working[partIdx];
      const partUrlKey = dedupeKey(partItem.normalized_url || partItem.url);
      if (!seenUrls.has(partUrlKey)) {
        seenUrls.add(partUrlKey);
        parent.extra_links.push({
          label: `Parte ${group[k].partNum}`,
          url: partItem.url,
          kind: "part",
          ...(partItem.link_status ? { link_status: partItem.link_status } : {}),
          ...(partItem.link_error ? { link_error: partItem.link_error } : {}),
          ...(partItem.link_checked_at
            ? { link_checked_at: partItem.link_checked_at }
            : {}),
        });
      }

      for (const ext of partItem.extra_links ?? []) {
        const ek = dedupeKey(ext.url);
        if (!seenUrls.has(ek)) {
          seenUrls.add(ek);
          parent.extra_links.push(ext);
        }
      }

      parent.tags = Array.from(new Set([...parent.tags, ...partItem.tags]));
      absorbedIndices.add(partIdx);
      changedBaseIndices.add(parentEntry.idx);
      details.push({
        addonTitle: partItem.title,
        parentTitle: parent.title,
        kind: "part",
      });
    }
  }

  const addonMeta = new Map<number, AddonInfo>();
  const baseIndices: number[] = [];
  const addonIndices: number[] = [];

  for (let i = 0; i < working.length; i++) {
    if (absorbedIndices.has(i)) continue;
    const info = detectAddonInfo(working[i].title);
    if (info) {
      addonMeta.set(i, info);
      addonIndices.push(i);
    } else {
      baseIndices.push(i);
    }
  }

  // Index bases by message key for fast same-message lookup
  const basesByMsg = new Map<string, number[]>();
  for (const bi of baseIndices) {
    const b = working[bi];
    if (b.sender && b.sent_at) {
      const mk = `${b.sender}\u0000${b.sent_at}`;
      const arr = basesByMsg.get(mk) ?? [];
      arr.push(bi);
      basesByMsg.set(mk, arr);
    }
  }

  for (const ai of addonIndices) {
    const addon = working[ai];
    const info = addonMeta.get(ai)!;
    let targetBaseIdx: number | null = null;

    // 1. Same message matching (sender + sent_at)
    if (addon.sender && addon.sent_at) {
      const mk = `${addon.sender}\u0000${addon.sent_at}`;
      const msgBases = basesByMsg.get(mk) ?? [];

      if (msgBases.length > 0) {
        if (info.baseNameHint) {
          let bestIdx: number | null = null;
          let bestScore = 0;
          for (const bi of msgBases) {
            const score = nameMatchScore(working[bi].title, info.baseNameHint);
            if (score >= 0.6 && score > bestScore) {
              bestScore = score;
              bestIdx = bi;
            }
          }
          targetBaseIdx = bestIdx;
        }

        if (targetBaseIdx === null && addon.title_id) {
          const matchByTid = msgBases.find(
            (bi) => working[bi].title_id === addon.title_id
          );
          if (matchByTid !== undefined) targetBaseIdx = matchByTid;
        }

        if (targetBaseIdx === null) {
          if (
            msgBases.length === 1 &&
            (!info.baseNameHint || isGenericBaseTitle(working[msgBases[0]].title))
          ) {
            targetBaseIdx = msgBases[0];
          } else if (!info.baseNameHint && msgBases.length === 2) {
            // Sequential pairs in a non-list message: attach to closest preceding base
            const preceding = msgBases.filter((bi) => bi < ai);
            if (preceding.length > 0) {
              targetBaseIdx = preceding[preceding.length - 1];
            } else {
              targetBaseIdx = msgBases[0];
            }
          }
        }
      }
    }

    // 2. Cross-message fallback (Title ID, sender within 5 min, or strong game name)
    if (targetBaseIdx === null && addon.title_id) {
      const matchByTid = baseIndices.find(
        (bi) => working[bi].title_id === addon.title_id
      );
      if (matchByTid !== undefined) {
        targetBaseIdx = matchByTid;
      }
    }

    if (targetBaseIdx === null && addon.sent_at) {
      const addonMs = Date.parse(addon.sent_at);
      if (!Number.isNaN(addonMs)) {
        const windowMs = addon.sender ? 300_000 : 900_000;
        const nearbyBases = baseIndices.filter((bi) => {
          const b = working[bi];
          if ((b.sender ?? null) !== (addon.sender ?? null) || !b.sent_at) {
            return false;
          }
          if (!isPlatformCompatible(b.platform, addon.platform)) return false;
          const bMs = Date.parse(b.sent_at);
          return !Number.isNaN(bMs) && Math.abs(addonMs - bMs) <= windowMs;
        });

        if (info.baseNameHint && nearbyBases.length > 0) {
          let bestIdx: number | null = null;
          let bestScore = 0;
          for (const bi of nearbyBases) {
            const score = nameMatchScore(working[bi].title, info.baseNameHint);
            if (score >= 0.6 && score > bestScore) {
              bestScore = score;
              bestIdx = bi;
            }
          }
          targetBaseIdx = bestIdx;
        } else if (nearbyBases.length === 1) {
          targetBaseIdx = nearbyBases[0];
        } else if (!info.baseNameHint && nearbyBases.length > 1) {
          let bestPrecedingIdx: number | null = null;
          let bestPrecedingMs = -Infinity;
          for (const bi of nearbyBases) {
            const bMs = Date.parse(working[bi].sent_at!);
            if (bMs <= addonMs && bMs > bestPrecedingMs) {
              bestPrecedingMs = bMs;
              bestPrecedingIdx = bi;
            }
          }
          if (bestPrecedingIdx !== null) {
            targetBaseIdx = bestPrecedingIdx;
          }
        }
      }
    }

    if (
      targetBaseIdx === null &&
      info.baseNameHint &&
      isStrongStandaloneHint(info.baseNameHint)
    ) {
      let bestIdx: number | null = null;
      let bestScore = 0;
      for (const bi of baseIndices) {
        const base = working[bi];
        if (!isPlatformCompatible(base.platform, addon.platform)) continue;
        const score = nameMatchScore(base.title, info.baseNameHint);
        if (score >= 0.8 && score > bestScore) {
          bestScore = score;
          bestIdx = bi;
        }
      }
      targetBaseIdx = bestIdx;
    }

    if (targetBaseIdx === null) {
      continue;
    }

    const parent = working[targetBaseIdx];
    const parentUrlKey = dedupeKey(parent.normalized_url || parent.url);
    const seenUrls = new Set<string>([
      parentUrlKey,
      ...parent.extra_links.map((l) => dedupeKey(l.url)),
    ]);

    const additions = buildExtraLinksFromAddon(addon, info).filter((ext) => {
      const k = dedupeKey(ext.url);
      if (seenUrls.has(k)) return false;
      seenUrls.add(k);
      return true;
    });

    if (additions.length > 0) {
      parent.extra_links = [...parent.extra_links, ...additions];
    }

    const kindTag =
      info.kind === "dub"
        ? "dublado"
        : info.kind === "other"
          ? null
          : info.kind;
    parent.tags = Array.from(
      new Set([
        ...parent.tags,
        ...addon.tags,
        ...(kindTag ? [kindTag] : []),
      ])
    );

    if (!parent.title_id && addon.title_id) {
      parent.title_id = addon.title_id;
    }
    if (
      parent.platform === "Multiplataforma" &&
      addon.platform !== "Multiplataforma"
    ) {
      parent.platform = addon.platform;
    }
    if (
      isGenericBaseTitle(parent.title) &&
      info.baseNameHint &&
      info.baseNameHint.length >= 3
    ) {
      parent.title = info.baseNameHint;
    }

    absorbedIndices.add(ai);
    changedBaseIndices.add(targetBaseIdx);
    details.push({
      addonTitle: addon.title,
      parentTitle: parent.title,
      kind: info.kind,
    });
  }

  // 3. Group duplicate entries of the same game into alternative sources ("mirror")
  const normalizeDuplicateKey = (title: string): string | null => {
    const cleaned = title
      .toLowerCase()
      .replace(/\[[^\]]*\]/g, " ")
      .replace(/\([^)]*\)/g, " ")
      .replace(/\b(?:opoiss?o893|duplex|game|compressed|fpkg|pkg|v\d+(?:\.\d+)*)\b/gi, " ")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
    if (cleaned.length < 4 || /^\d+$/.test(cleaned)) return null;
    if (/^(?:link|download|arquivo|file|part\s*\d+)$/.test(cleaned)) return null;
    return cleaned;
  };

  const remainingBases = baseIndices.filter((bi) => !absorbedIndices.has(bi));
  const dupGroups = new Map<string, number[]>();

  for (const bi of remainingBases) {
    const item = working[bi];
    if (isGenericBaseTitle(item.title)) continue;
    const platKey = item.platform.toLowerCase();
    const tidKey = item.title_id ? item.title_id.trim().toUpperCase() : "";
    const titleKey = normalizeDuplicateKey(item.title);

    const groupKey = tidKey
      ? `tid:${tidKey}|plat:${platKey}`
      : titleKey
        ? `title:${titleKey}|plat:${platKey}`
        : null;

    if (!groupKey) continue;
    const arr = dupGroups.get(groupKey) ?? [];
    arr.push(bi);
    dupGroups.set(groupKey, arr);
  }

  for (const group of dupGroups.values()) {
    if (group.length < 2) continue;
    group.sort((aIdx, bIdx) => {
      const a = working[aIdx];
      const b = working[bIdx];
      const score = (x: T) =>
        (x.image_url ? 100 : 0) +
        x.extra_links.length * 10 +
        (x.link_status === "ok" ? 5 : 0) +
        (x.title_id ? 3 : 0) -
        x.title.length * 0.05;
      return score(b) - score(a);
    });

    const parentIdx = group[0];
    const parent = working[parentIdx];
    const seenUrls = new Set<string>([
      dedupeKey(parent.normalized_url || parent.url),
      ...parent.extra_links.map((l) => dedupeKey(l.url)),
    ]);

    for (let k = 1; k < group.length; k++) {
      const dupIdx = group[k];
      const dup = working[dupIdx];
      const dupUrlKey = dedupeKey(dup.normalized_url || dup.url);

      if (!seenUrls.has(dupUrlKey)) {
        seenUrls.add(dupUrlKey);
        parent.extra_links.push({
          label: dup.site_name ? `Fonte (${dup.site_name})` : "Outra fonte",
          url: dup.url,
          kind: "mirror",
          ...(dup.link_status ? { link_status: dup.link_status } : {}),
          ...(dup.link_error ? { link_error: dup.link_error } : {}),
          ...(dup.link_checked_at ? { link_checked_at: dup.link_checked_at } : {}),
        });
      }

      for (const ext of dup.extra_links ?? []) {
        const ek = dedupeKey(ext.url);
        if (!seenUrls.has(ek)) {
          seenUrls.add(ek);
          parent.extra_links.push(ext);
        }
      }

      parent.tags = Array.from(new Set([...parent.tags, ...dup.tags]));
      if (!parent.title_id && dup.title_id) {
        parent.title_id = dup.title_id;
      }

      absorbedIndices.add(dupIdx);
      changedBaseIndices.add(parentIdx);
      details.push({
        addonTitle: dup.title,
        parentTitle: parent.title,
        kind: "mirror",
      });
    }
  }

  const kept = working.filter((_, idx) => !absorbedIndices.has(idx));
  const absorbedIds = Array.from(absorbedIndices)
    .map((idx) => working[idx].id)
    .filter((id): id is string => Boolean(id));
  const changedParents = Array.from(changedBaseIndices).map((idx) => working[idx]);

  return {
    kept,
    absorbedIds,
    changedParents,
    mergedCount: absorbedIndices.size,
    details,
  };
}
