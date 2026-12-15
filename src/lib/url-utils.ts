import type { SourceType } from "./types";

const TRACKING_PARAMS = new Set([
  "fbclid",
  "gclid",
  "dclid",
  "msclkid",
  "mc_cid",
  "mc_eid",
  "si",
  "igsh",
  "igshid",
  "ref",
  "ref_src",
  "snr",
  "curator_clanid",
  "l",
  "cc",
  "pli",
  "usp",
]);

export interface UrlClassification {
  source_type: SourceType;
  site_name: string;
  category: string;
  platform: string;
  suggestedTags: string[];
  steamAppId?: string;
}

export interface ContextMetadata {
  titleId: string | null;
  fileSize: string | null;
  detectedPlatform: string | null;
  detectedTags: string[];
  hashHint: string | null;
}

export function extractSteamAppId(urlObj: URL): string | undefined {
  const host = urlObj.hostname.replace(/^www\./, "").toLowerCase();
  if (host === "store.steampowered.com" || host === "steamcommunity.com") {
    const match = urlObj.pathname.match(/\/app\/(\d+)/i);
    if (match) return match[1];
  }
  if (host === "s.team") {
    const match = urlObj.pathname.match(/^\/a\/(\d+)/i);
    if (match) return match[1];
  }
  return undefined;
}

export function isYouTubeUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    return (
      host === "youtu.be" ||
      host === "youtube.com" ||
      host.endsWith(".youtube.com") ||
      host === "youtube-nocookie.com" ||
      host.endsWith(".youtube-nocookie.com")
    );
  } catch {
    return /(?:youtube\.com|youtu\.be|youtube-nocookie\.com)/i.test(rawUrl);
  }
}

const TWITTER_HOSTS = new Set([
  "x.com",
  "twitter.com",
  "mobile.twitter.com",
  "t.co",
  "fxtwitter.com",
  "vxtwitter.com",
  "fixupx.com",
  "twittpr.com",
]);

const AD_OR_PROPAGANDA_HOSTS = [
  "linkvertise.com",
  "loot-link.com",
  "lootlinks.com",
  "ouo.io",
  "ouo.press",
  "adf.ly",
  "shrinkme.io",
  "exe.io",
  "bc.vc",
  "sub2unlock.com",
  "stfly.me",
  "instagram.com",
  "tiktok.com",
  "kwai.com",
  "facebook.com",
  "fb.com",
  "fb.watch",
  "threads.net",
  "mercadolivre.com.br",
  "mercadolivre.com",
  "mercadolibre.com",
  "meli.la",
  "mercadopago.com",
  "shopee.com.br",
  "s.shopee.com.br",
  "amzn.to",
  "aliexpress.com",
  "s.click.aliexpress.com",
  "nexusmods.com",
  "modrinth.com",
  "curseforge.com",
  "gamebanana.com",
  "moddb.com",
  "t.me",
  "telegram.me",
  "telegram.dog",
  "chat.whatsapp.com",
  "wa.me",
  "discord.gg",
];

const DISCORD_INVITE_RE = /^https?:\/\/(?:www\.)?discord\.com\/invite\//i;

export function isTwitterUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    return (
      TWITTER_HOSTS.has(host) ||
      host.endsWith(".twitter.com") ||
      host.endsWith(".x.com")
    );
  } catch {
    return /(?:^|\/\/)(?:www\.)?(?:x\.com|twitter\.com|t\.co|fxtwitter\.com|vxtwitter\.com)\b/i.test(
      rawUrl
    );
  }
}

export function isAdOrPropagandaUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    return AD_OR_PROPAGANDA_HOSTS.some(
      (domain) => host === domain || host.endsWith(`.${domain}`)
    );
  } catch {
    return false;
  }
}

export function isExcludedCatalogUrl(rawUrl: string): boolean {
  return (
    isYouTubeUrl(rawUrl) ||
    isTwitterUrl(rawUrl) ||
    isAdOrPropagandaUrl(rawUrl) ||
    DISCORD_INVITE_RE.test(rawUrl.trim())
  );
}

export function normalizeUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  const parsed = new URL(trimmed);

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Apenas URLs http ou https são suportadas.");
  }

  const steamAppId = extractSteamAppId(parsed);
  if (steamAppId) {
    return `https://store.steampowered.com/app/${steamAppId}`;
  }

  parsed.hostname = parsed.hostname.toLowerCase().replace(/^www\./, "");

  if (parsed.hostname === "youtu.be") {
    const videoId = parsed.pathname.replace(/^\/+/, "").split("/")[0];
    if (videoId) {
      return `https://www.youtube.com/watch?v=${videoId}`;
    }
  }
  if (parsed.hostname === "youtube.com" || parsed.hostname === "m.youtube.com") {
    const v = parsed.searchParams.get("v");
    if (v && parsed.pathname === "/watch") {
      return `https://www.youtube.com/watch?v=${v}`;
    }
  }

  const preservedHash = parsed.hash && parsed.hash !== "#" ? parsed.hash : "";
  parsed.hash = "";

  const keptParams: Array<[string, string]> = [];
  parsed.searchParams.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (lower.startsWith("utm_") || TRACKING_PARAMS.has(lower)) {
      return;
    }
    keptParams.push([key, value]);
  });

  keptParams.sort((a, b) => a[0].localeCompare(b[0]));
  parsed.search = "";
  for (const [k, v] of keptParams) {
    parsed.searchParams.append(k, v);
  }

  let result = parsed.toString();
  if (parsed.pathname !== "/" && !parsed.search && result.endsWith("/")) {
    result = result.slice(0, -1);
  }
  return `${result}${preservedHash}`;
}

export function classifyUrl(rawUrl: string): UrlClassification {
  let urlObj: URL;
  try {
    urlObj = new URL(rawUrl);
  } catch {
    return {
      source_type: "other",
      site_name: "Link",
      category: "Outro",
      platform: "Outro",
      suggestedTags: [],
    };
  }

  const host = urlObj.hostname.toLowerCase().replace(/^www\./, "");
  const path = urlObj.pathname.toLowerCase();
  const steamAppId = extractSteamAppId(urlObj);

  if (
    host === "store.steampowered.com" ||
    host === "steamcommunity.com" ||
    host === "s.team"
  ) {
    return {
      source_type: "steam",
      site_name: "Steam",
      category: "Jogo",
      platform: "PC / Steam",
      suggestedTags: ["steam"],
      steamAppId,
    };
  }

  if (host.endsWith("epicgames.com")) {
    return {
      source_type: "epic",
      site_name: "Epic Games",
      category: "Jogo",
      platform: "PC / Epic",
      suggestedTags: ["epic-games"],
    };
  }

  if (host === "itch.io" || host.endsWith(".itch.io")) {
    return {
      source_type: "itch",
      site_name: "itch.io",
      category: "Indie",
      platform: "PC",
      suggestedTags: ["indie", "itch.io"],
    };
  }

  if (host === "gog.com" || host.endsWith(".gog.com")) {
    return {
      source_type: "gog",
      site_name: "GOG",
      category: "Jogo",
      platform: "PC",
      suggestedTags: ["gog", "drm-free"],
    };
  }

  if (host === "nuuvem.com" || host.endsWith(".nuuvem.com")) {
    return {
      source_type: "nuuvem",
      site_name: "Nuuvem",
      category: "Promoção",
      platform: "PC",
      suggestedTags: ["nuuvem"],
    };
  }

  if (
    host === "lojacanalhenriquelouro.vercel.app" ||
    host === "henriquelouroyt.store"
  ) {
    return {
      source_type: "playstation",
      site_name: "Loja HL Games",
      category: "Loja / Catálogo",
      platform: "PS5",
      suggestedTags: ["hl-games", "loja"],
    };
  }

  if (host === "catalog.gfs-dlps.workers.dev") {
    return {
      source_type: "playstation",
      site_name: "Catálogo DLPS",
      category: "Loja / Catálogo",
      platform: "PS5",
      suggestedTags: ["dlps", "catalogo"],
    };
  }

  if (host === "dlpsgame.com" || host.endsWith(".dlpsgame.com")) {
    return {
      source_type: "playstation",
      site_name: "DLPSGame",
      category: "Download / ROM",
      platform: "PS5",
      suggestedTags: ["dlpsgame"],
    };
  }

  if (host === "superpsx.com" || host.endsWith(".superpsx.com")) {
    return {
      source_type: "playstation",
      site_name: "SuperPSX",
      category: "Download / ROM",
      platform: "PS4",
      suggestedTags: ["superpsx"],
    };
  }

  if (host === "pspkg.com" || host.endsWith(".pspkg.com")) {
    return {
      source_type: "playstation",
      site_name: "PSPKG",
      category: "Download / ROM",
      platform: "PS4",
      suggestedTags: ["pspkg", "pkg"],
    };
  }

  if (host === "downloadgameps3.net" || host.endsWith(".downloadgameps3.net")) {
    return {
      source_type: "playstation",
      site_name: "DownloadGamePS3",
      category: "Download / ROM",
      platform: "PS3",
      suggestedTags: ["ps3"],
    };
  }

  if (host === "pippo26442999.github.io") {
    return {
      source_type: "playstation",
      site_name: "Pippo Catalog",
      category: "Loja / Catálogo",
      platform: "PS5",
      suggestedTags: ["pippo"],
    };
  }

  if (host === "swatec.com.br" || host.endsWith(".swatec.com.br")) {
    return {
      source_type: "playstation",
      site_name: "Swatec Club",
      category: "Loja / Catálogo",
      platform: "PS5",
      suggestedTags: ["swatec", "homebrew", "catalogo"],
    };
  }

  if (host.includes("playstation.com")) {
    return {
      source_type: "playstation",
      site_name: "PlayStation",
      category: "Jogo",
      platform: "PS5",
      suggestedTags: ["playstation"],
    };
  }

  if (host === "xbox.com" || host.endsWith(".xbox.com")) {
    return {
      source_type: "xbox",
      site_name: "Xbox",
      category: "Jogo",
      platform: "Xbox",
      suggestedTags: ["xbox"],
    };
  }

  if (host === "ziperto.com" || host.endsWith(".ziperto.com")) {
    return {
      source_type: "nintendo",
      site_name: "Ziperto",
      category: "Download / ROM",
      platform: "Nintendo Switch",
      suggestedTags: ["switch", "rom"],
    };
  }

  if (host.includes("nintendo.com") || host.includes("nintendo.pt")) {
    return {
      source_type: "nintendo",
      site_name: "Nintendo",
      category: "Jogo",
      platform: "Nintendo Switch",
      suggestedTags: ["nintendo"],
    };
  }

  if (host === "romspure.cc" || host === "coolrom.com" || host.endsWith(".coolrom.com")) {
    return {
      source_type: "download",
      site_name: host.includes("romspure") ? "RomsPure" : "CoolROM",
      category: "Download / ROM",
      platform: "Emulador / Retrô",
      suggestedTags: ["rom", "emulador"],
    };
  }

  if (host === "play.google.com" || host === "apps.apple.com") {
    return {
      source_type: "other",
      site_name: host === "play.google.com" ? "Google Play" : "App Store",
      category: "Jogo",
      platform: "Mobile",
      suggestedTags: ["mobile"],
    };
  }

  const hosterMap: Array<[string, string]> = [
    ["vikingfile.com", "VikingFile"],
    ["vik1ngf1le.online", "VikingFile"],
    ["vik1ngfile.site", "VikingFile"],
    ["akirabox.to", "AkiraBox"],
    ["akirabox.com", "AkiraBox"],
    ["filecrypt.cc", "FileCrypt"],
    ["datanodes.to", "DataNodes"],
    ["datavaults.co", "DataVaults"],
    ["zeppla.online", "Zeppla"],
    ["dubsgamer.com", "DubsGamer"],
    ["rootz.so", "Rootz"],
    ["1024tera.com", "TeraBox"],
    ["terabox.com", "TeraBox"],
    ["mocha.my", "Mocha"],
    ["transfer.it", "Transfer.it"],
    ["link-vault.org", "Link-Vault"],
    ["gamedrive.org", "GameDrive"],
    ["drive.google.com", "Google Drive"],
    ["docs.google.com", "Google Docs"],
    ["mega.nz", "MEGA"],
    ["mediafire.com", "MediaFire"],
    ["1fichier.com", "1fichier"],
    ["pixeldrain.com", "Pixeldrain"],
    ["gofile.io", "GoFile"],
    ["buzzheavier.com", "Buzzheavier"],
    ["krakenfiles.com", "KrakenFiles"],
    ["archive.org", "Internet Archive"],
    ["vimm.net", "Vimm's Lair"],
    ["cdromance.org", "CDRomance"],
    ["myrient.erista.me", "Myrient"],
  ];

  const matchedHoster = hosterMap.find(
    ([domain]) => host === domain || host.endsWith(`.${domain}`)
  );
  if (
    matchedHoster ||
    host.includes("fitgirl-repacks") ||
    host.includes("dodi-repacks")
  ) {
    return {
      source_type: "download",
      site_name: matchedHoster ? matchedHoster[1] : capitalizeHost(host),
      category: "Download / ROM",
      platform: "PS5",
      suggestedTags: ["download"],
    };
  }

  if (
    host === "youtube.com" ||
    host === "m.youtube.com" ||
    host === "youtu.be" ||
    host === "twitch.tv" ||
    host === "clips.twitch.tv"
  ) {
    return {
      source_type: "video",
      site_name: host.includes("twitch") ? "Twitch" : "YouTube",
      category: "Vídeo / Gameplay",
      platform: "Multiplataforma",
      suggestedTags: [host.includes("twitch") ? "twitch" : "youtube"],
    };
  }

  if (
    host === "pelando.com.br" ||
    host === "promobit.com.br" ||
    host === "gg.deals" ||
    host === "isthereanydeal.com" ||
    host === "steamdb.info" ||
    host === "dekudeals.com"
  ) {
    const promoNames: Record<string, string> = {
      "pelando.com.br": "Pelando",
      "promobit.com.br": "Promobit",
      "gg.deals": "GG.deals",
      "isthereanydeal.com": "IsThereAnyDeal",
      "steamdb.info": "SteamDB",
      "dekudeals.com": "Deku Deals",
    };
    return {
      source_type: "promo",
      site_name: promoNames[host] ?? capitalizeHost(host),
      category: "Promoção",
      platform: host === "dekudeals.com" ? "Nintendo Switch" : "PC",
      suggestedTags: ["promocao"],
    };
  }

  if (
    host === "nexusmods.com" ||
    host === "modrinth.com" ||
    host === "curseforge.com" ||
    host === "github.com"
  ) {
    return {
      source_type: "other",
      site_name: capitalizeHost(host),
      category: "Mod / Ferramenta",
      platform: "PC",
      suggestedTags: host === "github.com" ? ["github"] : ["mods"],
    };
  }

  if (
    host === "chat.whatsapp.com" ||
    host === "t.me" ||
    host === "discord.gg" ||
    (host === "discord.com" && path.startsWith("/invite"))
  ) {
    const label =
      host === "chat.whatsapp.com"
        ? "WhatsApp"
        : host === "t.me"
          ? "Telegram"
          : "Discord";
    return {
      source_type: "other",
      site_name: label,
      category: "Grupo / Comunidade",
      platform: "Multiplataforma",
      suggestedTags: ["grupo", label.toLowerCase()],
    };
  }

  if (host === "x.com" || host === "twitter.com") {
    return {
      source_type: "other",
      site_name: "X / Twitter",
      category: "Notícia / Guia",
      platform: "Multiplataforma",
      suggestedTags: ["social"],
    };
  }

  if (path.includes("/game") || path.includes("/jogos")) {
    return {
      source_type: "other",
      site_name: capitalizeHost(host),
      category: "Jogo",
      platform: "Multiplataforma",
      suggestedTags: [],
    };
  }

  return {
    source_type: "other",
    site_name: capitalizeHost(host),
    category: "Outro",
    platform: "Multiplataforma",
    suggestedTags: [],
  };
}

function capitalizeHost(host: string): string {
  const parts = host.split(".");
  const main = parts.length >= 2 ? parts[parts.length - 2] : parts[0];
  if (!main) return host;
  return main.charAt(0).toUpperCase() + main.slice(1);
}

const TITLE_ID_RE =
  /\b(PPSA\d{5}|CUSA\d{5}|BLUS\d{5}|BLES\d{5}|NPUB\d{5}|NPEB\d{5}|BCUS\d{5}|BCES\d{5})\b/i;

export function extractContextMetadata(
  text: string,
  rawUrl: string
): ContextMetadata {
  let decodedUrl = rawUrl;
  try {
    decodedUrl = decodeURIComponent(rawUrl);
  } catch {
    // keep rawUrl if malformed percent-encoding
  }
  const combined = `${text}\n${rawUrl}\n${decodedUrl}`;

  const titleIdMatch = combined.match(TITLE_ID_RE);
  const titleId = titleIdMatch ? titleIdMatch[1].toUpperCase() : null;

  let fileSize: string | null = null;
  const labeledSize = combined.match(
    /(?:tamanho|size)\s*[:\-]\s*([\d.,]+\s*(?:GB|MB|TB))/i
  );
  if (labeledSize) {
    fileSize = labeledSize[1].replace(/\s+/g, " ").toUpperCase();
  } else {
    const bareSize = combined.match(/\b(\d+(?:[.,]\d+)?\s*(?:GB|TB))\b/i);
    if (bareSize) {
      fileSize = bareSize[1].replace(/\s+/g, " ").toUpperCase();
    }
  }

  let detectedPlatform: string | null = null;
  if (
    (titleId && titleId.startsWith("PPSA")) ||
    /\b(?:ps5|dualsense|shadowmount|etahen)\b/i.test(combined)
  ) {
    detectedPlatform = "PS5";
  } else if (
    (titleId && titleId.startsWith("CUSA")) ||
    /\bps4\b/i.test(combined)
  ) {
    detectedPlatform = "PS4";
  } else if (
    (titleId && /^(?:BLUS|BLES|NPUB|NPEB|BCUS|BCES)/.test(titleId)) ||
    /\bps3\b/i.test(combined)
  ) {
    detectedPlatform = "PS3";
  } else if (/\b(?:switch|nsp|xci)\b/i.test(combined)) {
    detectedPlatform = "Nintendo Switch";
  } else if (/\b(?:android|apk)\b/i.test(combined)) {
    detectedPlatform = "Mobile";
  }

  const tagPatterns: Array<[RegExp, string]> = [
    [/\bps5\b|PPSA\d{5}/i, "ps5"],
    [/\bps4\b|CUSA\d{5}/i, "ps4"],
    [/\bps3\b|(?:BLUS|BLES|NPUB|NPEB)\d{5}/i, "ps3"],
    [/\bswitch\b|\bnsp\b|\bxci\b/i, "switch"],
    [/\bexfat\b|\.exfat\b/i, "exfat"],
    [/\bf?fpkg\b|\.f?fpkg\b/i, "fpkg"],
    [/\bpkg\b|\.pkg\b/i, "pkg"],
    [/\bzstd\b|\.zst(?:d)?\b/i, "zstd"],
    [/\blz4\b|\.lz4\b/i, "lz4"],
    [/\.rar\b/i, "rar"],
    [/\.7z\b/i, "7z"],
    [/\.zip\b/i, "zip"],
    [/dublad[oa]|brazilian portuguese|pt[\s-]?br/i, "pt-br"],
    [/tradu[çc][ãa]o|traduzid[oa]/i, "traducao"],
    [/\bdlc[s]?\b/i, "dlc"],
    [/\bhomebrew\b/i, "homebrew"],
    [/\bbackport\b|\bbp\b/i, "backport"],
    [/\bpatch\b|\bregfix\b|\bupdate\b/i, "patch"],
  ];

  const detectedTags: string[] = [];
  for (const [re, tag] of tagPatterns) {
    if (re.test(combined) && !detectedTags.includes(tag)) {
      detectedTags.push(tag);
    }
  }

  let hashHint: string | null = null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.hash && parsed.hash.length > 1) {
      const rawHash = decodeURIComponent(parsed.hash.slice(1)).trim();
      const cleanedHash = rawHash
        .replace(/^!/, "")
        .replace(/\.(?:pkg|rar|zip|7z|iso|nsp|xci|apk)$/i, "");
      if (
        cleanedHash.length >= 2 &&
        cleanedHash.length <= 40 &&
        !/^[a-f0-9]{18,}$/i.test(cleanedHash) &&
        !/^game=/i.test(cleanedHash) &&
        !/^folder$/i.test(cleanedHash)
      ) {
        hashHint = cleanedHash;
      }
    }
  } catch {
    // ignore
  }

  return {
    titleId,
    fileSize,
    detectedPlatform,
    detectedTags,
    hashHint,
  };
}

export function cleanMessageText(text: string): string {
  return text
    .replace(/\[Encaminhada\]/gi, " ")
    .replace(
      /<(?:imagem ocultada|vídeo omitido|figurinha omitida|mídia oculta|media omitted)>/gi,
      " "
    )
    .replace(/@\u2068[^\u2069]+\u2069/g, " ")
    .replace(/@all\b/gi, " ")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]/gu, " ")
    .replace(/\uFFFD/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[-–—:•*|\s]+|[-–—:•*|\s]+$/g, "");
}

const GENERIC_PART_RE =
  /^(?:jogo|game|pkg|pkg para executar o jogo|regfix|dlc|dlcs|update|patch|dump|fpkg|link|links|baixar|download|parte\s*\d+|part\s*\d+|\d+°?\s*link(?:\s+patch(?:\s+pkg)?)?|link da vers[ãa]o.*|vers[ãa]o original|vers[ãa]o\s+ps5.*)$/i;

const BARE_LINK_WORD_RE = /^(?:link|links|baixar|download)$/i;

const GENERIC_HOSTER_NAMES = [
  "vikingfile",
  "vik1ngf1le",
  "vik1ngfile",
  "viki",
  "akirabox",
  "akia",
  "filecrypt",
  "filek",
  "datanodes",
  "data",
  "mediafire",
  "1fichier",
  "gofile",
  "pixeldrain",
  "google drive",
  "mega",
  "rootz",
  "terabox",
  "1024tera",
  "transfer.it",
  "link-vault",
  "buzzheavier",
  "krakenfiles",
  "mocha",
  "gamedrive",
  "vimm's lair",
  "cdromance",
  "myrient",
  "internet archive",
];

const GENERIC_HOSTER_PHRASES_RE =
  /^(?:download\s+file|free\s+file\s+hosting|fast\s+and\s+free\s+file\s+hosting|cloud\s+storage|upload\s+and\s+share|file\s+not\s+found|404\s+not\s+found|arquivo\s+n[ãa]o\s+encontrado|link\s+expirado|file\s+removed|error\s*\d*)$/i;

const GENERIC_HOSTER_DESC_RE =
  /(?:share\s+large\s+files\s+anonymously|unlimited\s+storage\.\s*no\s+mail\s+required|download\s+it\s+free\s+on\s+akirabox)/i;

export function isGenericHosterTitle(title: string): boolean {
  const cleaned = title.replace(/\s+/g, " ").trim().toLowerCase();
  if (!cleaned) return true;
  if (GENERIC_HOSTER_PHRASES_RE.test(cleaned)) return true;
  if (GENERIC_HOSTER_DESC_RE.test(cleaned)) return true;

  return GENERIC_HOSTER_NAMES.some((hoster) => {
    if (cleaned === hoster) return true;
    if (
      cleaned.startsWith(`${hoster} -`) ||
      cleaned.startsWith(`${hoster} |`) ||
      cleaned.startsWith(`${hoster}:`) ||
      cleaned.startsWith(`${hoster} —`)
    ) {
      return true;
    }
    if (
      cleaned.endsWith(`- ${hoster}`) ||
      cleaned.endsWith(`| ${hoster}`) ||
      cleaned.endsWith(`— ${hoster}`)
    ) {
      // Only treat "<prefix> - <hoster>" as generic if prefix is also generic/short boilerplate
      const prefix = cleaned
        .replace(new RegExp(`(?:[-|—]\\s*${hoster.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})$`), "")
        .trim();
      if (
        !prefix ||
        GENERIC_HOSTER_PHRASES_RE.test(prefix) ||
        /^(?:download|baixar|file|arquivo|share|upload|free|welcome)$/i.test(prefix)
      ) {
        return true;
      }
    }
    return false;
  });
}

const NOISE_OR_CHAT_PATTERNS: RegExp[] = [
  /^(?:lista\s+de\b|pacot[ãa]o\b|atualiza[çc][ãa]o\b|em\s+prepara[çc][ãa]o\b|em\s+breve\b|observa[çc][ãa]o\b|caso\s+seja\s+solicitada|bom\s+jogo|aproveitem|novos\s+ports|refeito\b|leia\s+o\s+modo)/i,
  /^(?:dlpsgame|superpsx|vikingfile|vik1ngf1le|akirabox|mediafire|filecrypt|datanodes|1fichier|gofile|pixeldrain|mega|google\s*drive|rootz|terabox|1024tera|pspkg|link-vault|buzzheavier|krakenfiles)(?:\.(?:com|to|cc|so|nz|org|online|io|site))?$/i,
  /^(?:title\s*id|id|tamanho|size|formato|[áa]udio|audio|legendas|idioma|icones|[íi]cones|regi[ãa]o|firmware(?:\s+necess[áa]rio)?|rede|cr[ée]ditos|senha)\s*[:\-]/i,
  /^(?:sem\s+a\s+necessidade\b|tempo\s+de\s+prepara[çc][ãa]o\b)/i,
  /^(?:a[ií]\s+irm[ãa]o|se\s+algu[eé]m\s+quiser|link\s+sem\s+an[úu]ncios|fala,?\s*galera|boa\s+tarde|bom\s+dia|boa\s+noite|obrigad[oa]|valeu|vlw|t[aá]\s+na\s+m[aã]o|segue\b|olha\b|em\s+geral\b|galera\s+baixei|ser[áa]\s+que|mano\s+n[ãa]o|quem\s+quiser|t[aá]\s+a[ií]|aqui\s+est[aá]|baixe\s+aqui|link\s+aqui|esse\s+aqui|mandei\s+a[ií]|tmj\b|show\b|top\b)/i,
  /^(?:salve\b|e\s+a[ií]\b|eae\b|opa\b|blz\b|beleza\b|suave\b|tranquilo\b|tudo\s+bem|oi\b|ol[aá]\b|agradec|muito\s+bom|brabo\b|monstro\b|mito\b|lenda\b|perfeito\b|excelente\b|massa\b|dahora\b|da\s+hora\b|sim\b|n[aã]o\b|talvez\b|acho\s+que\b|verdade\b|exato\b|isso\s+mesmo|pois\s+[eé]\b|com\s+certeza\b)/i,
  /^(?:k{2,}|h(?:a|e){2,}|r(?:s){2,})$/i,
  /^(?:algu[eé]m\s+(?:tem|sabe|consegue|pode|viu|jogou|testou|baixou|a[ií]|quer)|quem\s+(?:a[ií]|sabe|tem|quer)|(?:eu\s+)?(?:quero|queria|preciso|procuro|t[oô]\s+procurando|tava\s+procurando|achei|encontrei|testei|baixei|zerei|instalei|joguei)\b)/i,
  /^(?:(?:aqui|esse|essa|este|esta|aquele|aquela|o\s+meu|no\s+meu|pra\s+mim|para\s+mim|comigo)\s+(?:t[aá]|est[aá]|deu|funcionou|rodou|travou|n[aã]o)\b)/i,
  /^(?:(?:manda|envia|passa|posta|solta|joga|bota|coloca|sobe|upa)\s+(?:a[ií]|o\s+link|esse|essa|por\s+favor|pfv|pf)\b|por\s+favor\b|pfv\b)/i,
  /^(?:t[aá]\s+(?:a[ií]|na\s+m[aã]o|no\s+jeito|funcionando|off|offline|on|online|quebrado|caindo|lento)|link\s+(?:off|quebrado|novo|atualizado|direto|do\s+drive|do\s+mega|sem\s+an[úu]ncio))/i,
  /^(?:testa\s+a[ií]|v[eê]\s+se|confere\s+a[ií]|d[aá]\s+uma\s+olhada|consegui\b|conseguiram\b|deu\s+(?:certo|erro|ruim|bom)|n[aã]o\s+(?:sei|consegui|achei|funfa|funciona|abre|instala|baixa|tem|deu|precisa|esquece)\b)/i,
  /^(?:s[oó]\s+(?:baixar|extrair|instalar|copiar|jogar|testar|avisando|lembrando)|se\s+(?:algu[eé]m|precisar|quiser|der|tiver|puder)\b)/i,
  /^(?:(?:galera|pessoal|rapaziada|gurizada|amigos|irm[aã]o|mano|cara|parceiro|chefe|mestre|patr[aã]o)[,!\s])/i,
  /^(?:acabei\s+de|acabou\s+de|saiu\s+agora|dispon[ií]vel\s+no|postado\s+no|upado\s+no|reupado\b|senha\s+(?:[eé]|do\s+arquivo)|extra[ií]r\s+com|usar\s+o\s+winrar|descompactar\b)/i,
  /^(?:mensagem\s+apagada|esta\s+mensagem\s+foi\s+apagada|this\s+message\s+was\s+deleted|aguardando\s+mensagem)/i,
  /^(?:algu[eé]m|qual|onde|como|quando|por\s*que|pq|cad[eê]|ser[aá]|j[aá]\s+saiu|tem|funciona|pega|roda)\b.*\?\s*$/i,
  /^(?:por[eé]m|mas\s+(?:a\s+vers[ãa]o|o\s+jogo|esse|aqui)|ent[aã]o|na\s+verdade|pelo\s+menos|pior\s+que)\b/i,
  /^(?:tem\s+os\b|se\s+for\b|essa\s+vers[ãa]o\b|melhor\s+.+\s+j[aá]\s+feito|d[aá]\s+uma\s+segurada|preciso\s+testar|t[oô]\s+upando|algu[eé]m\s+lembra)\b/i,
  /^(?:testa\s+ess[ae]\b|pois\s+essa\s+[eé]\b|tem\s+steam\s+na\s+pasta|olha\s+se\s+o\s+link|a[ií],\s*amigo|s[oó]\s+falta\s+o\s+crack|t[aá]\s+bem\s+no\s+come[çc]o|s[oó]\s+usar\s+emulador)/i,
  /^(?:\[?(?:google\s+drive|google\s+docs)\]?|update|patch)$/i,
  /\b(?:tava\s+bugad[oa]|tenta\s+baixar|se\s+funciona\s+pra\s+voc[eê]|avisa\s+(?:a[ií]|aqui|n[oó]s)|pra\s+mim\s+tava|baixei\s+essa|na\s+minha\s+opn|minha\s+d[úu]vida\s+tamb[eé]m)\b/i,
  /^[-_=*~•.\s]+$/,
  /^https?:\/\//i,
];

export function isNoiseOrConversationalLine(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length < 2) return true;
  if (NOISE_OR_CHAT_PATTERNS.some((re) => re.test(trimmed))) return true;
  // Multi-word questions (ending with '?' or containing '?' with 5+ words) are chat, not game titles
  const words = trimmed.split(/\s+/).filter(Boolean);
  if (/\?\s*$/.test(trimmed) && words.length >= 3) return true;
  if (trimmed.includes("?") && words.length >= 5) return true;
  // Long Portuguese conversational sentences (8+ words with casual pronouns/verbs)
  if (
    words.length >= 8 &&
    /\b(?:eu|voc[eê]|pra|tava|baixei|tenta|avisa|funciona|bugad[oa]|por[eé]m|porque|aqui|upando|testar|vers[ãa]o)\b/i.test(
      trimmed
    )
  ) {
    return true;
  }
  return false;
}

const REQUESTED_GAME_PATTERNS: RegExp[] = [
  /(?:algu[eé]m\s+(?:tem|consegue|sabe\s+onde\s+tem|posta|manda)|tem\s+como\s+(?:mandar|postar)|preciso|procuro|t[oô]\s+procurando|tava\s+procurando|queria|quero|manda|envia|passa|posta|solta|upa)\s+(?:o\s+link\s+(?:do|da|de)|link\s+(?:do|da|de)|o\s+jogo|o|a|do|da|de)?\s*[:\-]?\s*(.+)/i,
  /(?:link\s+(?:do|da|de))\s+(.+)/i,
];

export function extractRequestedGameFromText(text: string): string | null {
  const cleaned = cleanMessageText(text);
  if (!cleaned || cleaned.length > 140) return null;

  for (const re of REQUESTED_GAME_PATTERNS) {
    const match = cleaned.match(re);
    if (!match?.[1]) continue;
    const candidate = match[1]
      .replace(/[?!.]+$/g, "")
      .replace(/\b(?:por\s+favor|pfv|pf|galera|pessoal|rapaziada|mano|irm[aã]o|algu[eé]m|a[ií]|no\s+grupo)\b/gi, " ")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^[-–—:•*|\s]+|[-–—:•*|\s]+$/g, "");

    if (
      candidate.length >= 3 &&
      candidate.length <= 80 &&
      !isNoiseOrConversationalLine(candidate) &&
      !GENERIC_PART_RE.test(candidate) &&
      !isGenericHosterTitle(candidate)
    ) {
      return candidate;
    }
  }
  return null;
}

const KEEP_PAREN_RE =
  /^(?:ps[1-5]|pc|switch|xbox|mobile|psp|psvita|usa|eur|jpn|pal|ntsc|pt[\s-]?br|dublad[oa]|legendad[oa]|multi\d*|eng|goty|game of the year|definitive edition|complete edition|deluxe edition|ultimate edition|gold edition|director'?s cut|remastered|remake|dlc|update|patch|backport|fix|pkg|fpkg|part(?:e)?\s*\d+|p\d+|v?\d+(?:\.\d+)+|\d{4}|(?:ppsa|cusa|blus|bles|npub|npeb|bcus|bces)\d{5})$/i;

const CHAT_WORDS_IN_PAREN_RE =
  /\b(?:agora|voc[eê]s|vcs|podem|brincar|galera|pessoal|mano|irm[aã]o|recomendo|funciona|testado|testei|joguei|aqui|pra|para|quem|esse|essa|est[aá]|t[aá]|saiu|cuidado|aten[çc][ãa]o|aviso|obs|nota|dica|baixe|aproveitem|divirtam|obrigad[oa]|valeu|melhor|pior)\b/i;

export function cleanGameTitle(rawTitle: string): string {
  const trimmed = rawTitle.trim();
  if (!trimmed) return "";

  let working = trimmed;
  // Convert hyphenated slug titles like "resident - evil - 7 - biohazard - ps4 - download - free" into spaces
  if ((working.match(/\s+-\s+/g) ?? []).length >= 3) {
    working = working.replace(/\s+-\s+/g, " ");
  } else if (!working.includes(" ") && (working.match(/-/g) ?? []).length >= 2) {
    working = working.replace(/-/g, " ");
  }

  const stripped = working
    .replace(/\b(?:PS[45]?JBPINAS|JBPINAS)\b/gi, " ")
    .replace(/\bMK\s*11\b/gi, "Mortal Kombat 11")
    .replace(/\bMK\s*1\b/gi, "Mortal Kombat 1")
    .replace(/\bMKONE0*\b/gi, "Mortal Kombat 1")
    .replace(/\bBOTW\b/gi, "The Legend of Zelda Breath of the Wild")
    .replace(/\bOBTS\b/gi, "Orbitals")
    .replace(/\bGTASANANDREAS\d*\b/gi, "Grand Theft Auto San Andreas")
    .replace(/\bEASPORTSFC(\d{2,4})\b/gi, "EA Sports FC $1")
    .replace(/\b(?:UP|EP)\d{4}\s*[-–—]\s*/gi, " ")
    .replace(/(?<=[A-Za-z0-9])\.(?=[A-Za-z0-9])/g, (m, offset, full) => {
      // Replace dots between words like Street.Fighter.6.PS5 -> Street Fighter 6 PS5, but keep v1.00 / 4.xx
      const before = full.slice(Math.max(0, offset - 3), offset);
      const after = full.slice(offset + 1, offset + 4);
      if (/\d$/.test(before) && /^(?:\d|xx)/i.test(after)) return m;
      return " ";
    })
    .replace(/\(([^)]+)\)/g, (full, inner: string) => {
      const text = inner.trim();
      if (!text) return " ";
      if (/^\d+(?:[.,]\d+)?\s*(?:GB|MB|TB)$/i.test(text)) return " ";
      if (/^(?:PPSA|CUSA|BLUS|BLES|NPUB|NPEB|BCUS|BCES)\d{5}$/i.test(text)) return " ";
      if (/^v?\d+(?:\.\d+)+$/i.test(text)) return " ";
      if (/^(?:DLPSGAME|SPSX|PSPKG|BP\d\.xx|exfat)/i.test(text)) return " ";
      if (KEEP_PAREN_RE.test(text)) return full;
      const words = text.split(/\s+/).filter(Boolean);
      if (words.length >= 4 || CHAT_WORDS_IN_PAREN_RE.test(text)) {
        return " ";
      }
      return full;
    })
    .replace(/\[([^\]]+)\]/g, (full, inner: string) => {
      const text = inner.trim();
      if (!text) return " ";
      if (/^(?:DLPSGAME|SPSX|PSPKG|BP\d\.xx|exfat|APR\s*-\s*EMU|Pedrost|Google\s+Drive|Google\s+Docs)/i.test(text)) return " ";
      if (/^\d{2}\.\d{3}\.\d{3}$/.test(text)) return " ";
      if (/^\d{1,2}\.\d{2}$/.test(text)) return " ";
      if (KEEP_PAREN_RE.test(text)) return full;
      const words = text.split(/\s+/).filter(Boolean);
      if (words.length >= 4 || CHAT_WORDS_IN_PAREN_RE.test(text)) {
        return " ";
      }
      return full;
    })
    .replace(/[-–—\s]*(?:PPSA|CUSA|BLUS|BLES)\d{5}(?:\s+\d{2})?/gi, " ")
    .replace(/[-–—\s]*\bv\d{1,2}\.\d{2,3}(?:\.\d{3})?\b/gi, " ")
    .replace(/[-–—\s]*\b(?:\d\.xx|BP\d\.xx)\b/gi, " ")
    .replace(/[-–—\s]*\b\d+(?:[.,]\d+)?\s*(?:GB|MB|TB)\b/gi, " ")
    .replace(/[-–—\s]*\b(?:Compressed|exfat|ffpkg|fpkg|zstd|lz4|OPOISSO893|DUPLEX|download|free)\b/gi, " ")
    .replace(/[-–—\s]+\b(?:ps4|ps5|ps3)\b(?=\s|$)/gi, " ")
    .replace(/[-–—\s]+\bGame\b(?=\s|$)/gi, " ")
    .replace(/[-–—\s]*\b[A-Z]{3,5}\d{5}\b/g, " ")
    .replace(/[-–—\s]*\bV\d+\b/gi, " ")
    .replace(/\s+\bPS5\b(?=\s*[-–—]|$)/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[-–—:•*|\s]+|[-–—:•*|\s]+$/g, "")
    .replace(/\s*[-–—]\s*$/g, "")
    .trim();

  return stripped.length >= 2 ? stripped : trimmed;
}

const ARCHIVE_EXT_RE = /\.(?:pkg|rar|zip|7z|iso|nsp|xci|apk)$/i;

export function cleanGameFilename(rawName: string): string | null {
  let decoded = rawName.trim();
  try {
    decoded = decodeURIComponent(decoded).trim();
  } catch {
    // keep rawName if malformed percent-encoding
  }

  if (!decoded) return null;

  const cleaned = decoded
    .replace(ARCHIVE_EXT_RE, "")
    .replace(/\.(?:html|htm|php)$/i, "")
    .replace(/\[(?:SPSX|PSPKG\.com|DLPSGAME|Telegram[^\]]*)\]/gi, " ")
    .replace(/\b(?:A0\d{3}|V0\d{3}|RJF|MJL|romhunter|BKP\d\.xx|EUR|USA)\b/gi, " ")
    .replace(/\(BKP[^)]*\)/gi, " ")
    .replace(/\(\s*\d+(?:[.,]\d+)?\s*(?:GB|MB|TB)\s*\)/gi, " ")
    .replace(/[_+]+/g, " ")
    .replace(/(?<=[a-zA-Z])\.(?=[a-zA-Z])/g, " ")
    .replace(/\s*-\s*/g, " - ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[-–—\s]+|[-–—\s]+$/g, "");

  if (
    cleaned.length < 3 ||
    isNoiseOrConversationalLine(cleaned) ||
    isGenericHosterTitle(cleaned)
  ) {
    return null;
  }

  const cleanedTitle = cleanGameTitle(cleaned);
  return cleanedTitle.length > 100
    ? `${cleanedTitle.slice(0, 97).trim()}...`
    : cleanedTitle;
}

export function extractFilenameTitle(rawUrl: string): string | null {
  try {
    const urlObj = new URL(rawUrl);
    const segments = urlObj.pathname
      .split("/")
      .map((s) => s.trim())
      .filter(Boolean);

    const lastSeg = segments[segments.length - 1] ?? "";
    const secondLast = segments.length >= 2 ? segments[segments.length - 2] : "";

    let candidate =
      lastSeg.toLowerCase() === "file" && secondLast ? secondLast : lastSeg;

    if (
      (!candidate || /^[A-Za-z0-9]{6,14}$/.test(candidate)) &&
      urlObj.hash.length > 2
    ) {
      const hashPart = urlObj.hash.slice(1).replace(/^!/, "");
      if (ARCHIVE_EXT_RE.test(hashPart)) {
        candidate = hashPart;
      }
    }

    if (!candidate) return null;
    const decoded = decodeURIComponent(candidate).trim();
    if (/^(?:file|download|view|edit|watch|folder|share|index|link)$/i.test(decoded)) {
      return null;
    }
    if (/^[0-9A-Fa-f]{8,}\.html?$/i.test(decoded)) {
      return null;
    }
    if (/^[A-Za-z0-9_-]{6,22}$/.test(decoded) && !ARCHIVE_EXT_RE.test(decoded)) {
      return null;
    }

    const hasArchiveExt = ARCHIVE_EXT_RE.test(decoded);
    const wordTokens = decoded
      .replace(/\.[a-z0-9]{2,5}$/i, "")
      .split(/[\s_+\-.]+/)
      .filter((t) => t.length >= 2);

    if (!hasArchiveExt && wordTokens.length < 2) {
      return null;
    }

    return cleanGameFilename(decoded);
  } catch {
    return null;
  }
}

export function isTitleIdOnlyTitle(title: string): boolean {
  const cleaned = title.trim();
  return /^(?:PPSA|CUSA|BLUS|BLES|NPUB|NPEB|BCUS|BCES)\d{5}(?:\s*\([^)]+\))?$/i.test(
    cleaned
  );
}

export function looksLikeRawFilename(title: string): boolean {
  const t = title.trim();
  return (
    /\.(?:pkg|rar|zip|7z|iso|nsp|xci|apk|exfat|ffpkg|fpkg|zstd|zst|lz4)$/i.test(t) ||
    /^(?:ffpkg|fpkg|pkg|rar|zip|exfat|zstd|lz4)$/i.test(t) ||
    /^(?:EP|UP|JP|HP)\d{4}-(?:PPSA|CUSA)\d{5}/i.test(t) ||
    /\b(?:PPSA|CUSA|BLUS|BLES)\d{5}\b/i.test(t) ||
    /\b[A-Z]{3,5}\d{5}\b/.test(t) ||
    /^\[?\d{2}\.\d{3}\.\d{3}\]?(?:\s|$)/.test(t) ||
    /\bv?\d{2}\.\d{2,3}\.\d{3}/i.test(t) ||
    /\b(?:BP\d\.xx|\d\.xx)\b/i.test(t) ||
    /[\[(](?:DLPSGAME|SPSX|PSPKG|BP\d|APR\s*-\s*EMU)/i.test(t) ||
    /\.part\d+$/i.test(t) ||
    /^\d+(?:\.\d+)?\s*-\s*Game$/i.test(t) ||
    /\b(?:PS5JBPINAS|MKONE0+|Compressed|FPKG)\b/i.test(t) ||
    /\b\d+(?:[.,]\d+)?\s*(?:GB|MB|TB)\b/i.test(t) ||
    /^[A-Z0-9]{2,5}$/.test(t) ||
    /^[A-Z]{6,}\d{2,4}$/.test(t) ||
    /\b(?:UP|EP)\d{4}\s*[-–—]\s*[A-Z0-9]{5,}/i.test(t) ||
    (t.match(/\s+-\s+/g) ?? []).length >= 3 ||
    (t.includes("_") && !t.includes(" "))
  );
}

export function isMessyGameTitle(title: string): boolean {
  const t = title.trim();
  return (
    t.toLowerCase().endsWith("— link") ||
    t.toLowerCase().startsWith("http") ||
    isGenericHosterTitle(t) ||
    isTitleIdOnlyTitle(t) ||
    looksLikeRawFilename(t) ||
    isNoiseOrConversationalLine(t) ||
    /^(?:MK\s*11|MK\s*1|SF\s*6)$/i.test(t) ||
    /n[ãa]o\s+sei/i.test(t)
  );
}

export function scoreTitleQuality(title: string, siteName: string): number {
  const t = title.trim();
  if (t.length < 3) return 5;
  if (t === `${siteName} — Link` || t.toLowerCase() === siteName.toLowerCase()) {
    return 10;
  }
  if (isNoiseOrConversationalLine(t)) return 15;
  if (isTitleIdOnlyTitle(t)) return 20;
  if (looksLikeRawFilename(t)) return 25;
  if (t.length > 90) return 30;
  if (GENERIC_PART_RE.test(t)) return 35;
  return 80 + (/[A-Za-zÀ-ÿ]{3,}/.test(t) ? 10 : 0);
}

export function deriveFallbackTitle(
  rawUrl: string,
  localBlock?: string,
  messageHeader?: string,
  hashHint?: string | null,
  prevMessageHint?: string
): string {
  const classified = classifyUrl(rawUrl);
  const filenameTitle = extractFilenameTitle(rawUrl);

  if (localBlock) {
    const gameMatches = Array.from(
      localBlock.matchAll(/(?:^|\n)[^A-Za-z0-9\n]*(?:Game|Jogo)\s*:\s*(.+)/gi)
    );
    const lastGameMatch = gameMatches[gameMatches.length - 1];
    if (lastGameMatch && lastGameMatch[1]) {
      const candidate = cleanMessageText(lastGameMatch[1]);
      if (candidate.length >= 2 && !isNoiseOrConversationalLine(candidate)) {
        return candidate.slice(0, 100);
      }
    }

    const validLines = localBlock
      .split(/\n/)
      .map((l) => cleanMessageText(l))
      .filter((l) => !isNoiseOrConversationalLine(l));

    const closestLine = validLines[validLines.length - 1];
    if (closestLine) {
      if (GENERIC_PART_RE.test(closestLine)) {
        if (filenameTitle) {
          return filenameTitle;
        }
        if (messageHeader && !isNoiseOrConversationalLine(messageHeader)) {
          if (BARE_LINK_WORD_RE.test(closestLine)) {
            return messageHeader.length > 100
              ? `${messageHeader.slice(0, 97).trim()}...`
              : messageHeader;
          }
          const merged = `${messageHeader} — ${closestLine}`;
          return merged.length > 100 ? `${merged.slice(0, 97).trim()}...` : merged;
        }
      } else {
        const strippedGamePrefix = closestLine.replace(/^(?:Game|Jogo)\s*:\s*/i, "").trim();
        const finalLine = cleanGameTitle(strippedGamePrefix || closestLine);
        return finalLine.length > 100
          ? `${finalLine.slice(0, 97).trim()}...`
          : finalLine;
      }
    }
  }

  if (filenameTitle) {
    return filenameTitle;
  }

  if (hashHint && hashHint.length >= 3) {
    if (
      messageHeader &&
      !isNoiseOrConversationalLine(messageHeader) &&
      !messageHeader.toLowerCase().includes(hashHint.toLowerCase())
    ) {
      return `${cleanGameTitle(messageHeader)} (${hashHint})`.slice(0, 100);
    }
    return `${hashHint} (${classified.site_name})`;
  }

  if (messageHeader && !isNoiseOrConversationalLine(messageHeader)) {
    const cleanedHeader = cleanGameTitle(messageHeader);
    return cleanedHeader.length > 100
      ? `${cleanedHeader.slice(0, 97).trim()}...`
      : cleanedHeader;
  }

  if (prevMessageHint && !isNoiseOrConversationalLine(prevMessageHint)) {
    const cleanedPrev = cleanGameTitle(prevMessageHint);
    return cleanedPrev.length > 100
      ? `${cleanedPrev.slice(0, 97).trim()}...`
      : cleanedPrev;
  }

  try {
    const urlObj = new URL(rawUrl);
    const segments = urlObj.pathname
      .split("/")
      .map((s) => s.trim())
      .filter(Boolean);

    const steamSlugIdx = segments.findIndex((s) => /^\d+$/.test(s));
    if (
      classified.source_type === "steam" &&
      steamSlugIdx >= 0 &&
      segments[steamSlugIdx + 1]
    ) {
      return humanizeSlug(segments[steamSlugIdx + 1]);
    }

    const lastMeaningful = [...segments]
      .reverse()
      .find(
        (s) =>
          s.length > 2 &&
          !/^(view|edit|download|watch|file|folder|share|mobile|p|s|f|d|c|category|post)$/i.test(
            s
          ) &&
          !/^[A-Za-z0-9_-]{6,}(?:\.html?)?$/i.test(s)
      );

    if (lastMeaningful) {
      const humanized = humanizeSlug(lastMeaningful);
      if (humanized.length >= 3 && !isNoiseOrConversationalLine(humanized)) {
        return `${humanized} (${classified.site_name})`;
      }
    }
  } catch {
    // ignore URL parsing errors
  }

  return `${classified.site_name} — Link`;
}

function humanizeSlug(slug: string): string {
  try {
    return decodeURIComponent(slug)
      .replace(/\.(html|htm|php|zip|rar|7z|exe|apk|pkg)$/i, "")
      .replace(/[_-]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  } catch {
    return slug.replace(/[_-]+/g, " ").trim();
  }
}

export function isSafePublicUrl(rawUrl: string): boolean {
  let urlObj: URL;
  try {
    urlObj = new URL(rawUrl);
  } catch {
    return false;
  }

  if (urlObj.protocol !== "http:" && urlObj.protocol !== "https:") {
    return false;
  }

  const host = urlObj.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host || host === "localhost" || host.endsWith(".local")) {
    return false;
  }

  if (
    host === "::1" ||
    host === "::" ||
    host.startsWith("fc") ||
    host.startsWith("fd") ||
    host.startsWith("fe80")
  ) {
    return false;
  }

  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const octets = ipv4Match.slice(1).map(Number);
    if (octets.some((o) => o < 0 || o > 255)) return false;
    const [a, b] = octets;
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return false;
    }
  }

  return true;
}
