import * as cheerio from "cheerio";
import {
  extractGameMetadataWithAI,
  isAiEnrichmentConfigured,
} from "./ai-title-extractor";
import { findAndStoreGameCover } from "./cover-finder";
import { inferGameGenre, mapExternalGenreToCategory } from "./genre-classifier";
import { lookupPlayStationTitleById } from "./title-id-lookup";
import type { SourceType } from "./types";
import {
  classifyUrl,
  cleanGameFilename,
  cleanGameTitle,
  deriveFallbackTitle,
  extractContextMetadata,
  extractFilenameTitle,
  isGenericHosterTitle,
  isSafePublicUrl,
  isTitleIdOnlyTitle,
} from "./url-utils";

export interface MetadataResult {
  title: string;
  description: string;
  image_url: string | null;
  site_name: string;
  source_type: SourceType;
  category: string;
  platform: string;
  tags: string[];
  price_info: string | null;
  title_id: string | null;
  file_size: string | null;
  metadata_status: "fetched" | "failed";
}

const BOT_BLOCK_TITLES = [
  "just a moment",
  "attention required",
  "access denied",
  "403 forbidden",
  "404 not found",
  "cloudflare",
  "ddos-guard",
  "checking your browser",
  "verify you are human",
];

function isBlockedTitle(title: string): boolean {
  const lower = title.toLowerCase().trim();
  return BOT_BLOCK_TITLES.some((bad) => lower.includes(bad));
}

function cleanText(val: string | undefined | null): string {
  if (!val) return "";
  return val.replace(/\s+/g, " ").trim();
}

function extractFilenameFromContentDisposition(header: string | null): string | null {
  if (!header) return null;
  const utf8Match = header.match(/filename\*\s*=\s*(?:UTF-8''|utf-8'')([^;\r\n]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].replace(/^["']|["']$/g, "").trim());
    } catch {
      return utf8Match[1].replace(/^["']|["']$/g, "").trim();
    }
  }
  const plainMatch = header.match(/filename\s*=\s*"([^"]+)"|filename\s*=\s*([^;\r\n]+)/i);
  const raw = plainMatch?.[1] ?? plainMatch?.[2];
  return raw ? raw.trim() : null;
}

function formatBytesToSize(bytesHeader: string | null): string | null {
  if (!bytesHeader) return null;
  const bytes = Number(bytesHeader);
  if (!Number.isFinite(bytes) || bytes < 1024 * 1024) return null;
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(2)} GB`;
  const mb = bytes / (1024 * 1024);
  return `${Math.round(mb)} MB`;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeHosterCandidate(
  candidate: string | undefined | null,
  siteName: string
): string | null {
  let text = cleanText(candidate);
  if (!text) return null;

  const siteEsc = escapeRegExp(siteName);
  text = text
    .replace(new RegExp(`^${siteEsc}\\s*[-|—:]\\s*`, "i"), "")
    .replace(new RegExp(`\\s*[-|—]\\s*${siteEsc}(?:\\s*[-|—:].*)?$`, "i"), "")
    .replace(new RegExp(`\\s+(?:on|at|em|no)\\s+${siteEsc}$`, "i"), "")
    .replace(/^(?:download|baixar|free\s+download)\s+(?:file\s*[:\-]?\s*)?/i, "")
    .replace(/^(?:file|arquivo|name|nome)\s*[:\-]\s*/i, "")
    .trim();

  if (!text || text.length < 3) return null;
  if (isBlockedTitle(text) || isGenericHosterTitle(text)) return null;

  if (
    /\.(?:pkg|rar|zip|7z|iso|nsp|xci|apk)$/i.test(text) ||
    /[_+]/.test(text) ||
    /[a-zA-Z]\.[a-zA-Z]/.test(text)
  ) {
    return cleanGameFilename(text);
  }

  const cleaned = cleanGameTitle(text.replace(/\s+/g, " ").trim());
  if (cleaned.length < 3 || isGenericHosterTitle(cleaned)) return null;
  return cleaned.slice(0, 140);
}

function extractHosterMetadataFromDom(
  $: cheerio.CheerioAPI,
  rawTitle: string,
  rawDescription: string,
  siteName: string
): { title: string | null; rawCandidate: string; domFileSize: string | null } {
  const candidates: string[] = [];

  const metaFilename =
    cleanText($('meta[name="filename"]').attr("content")) ||
    cleanText($('meta[property="og:filename"]').attr("content"));
  if (metaFilename) candidates.push(metaFilename);

  const dataAttrs = [
    $("[data-filename]").first().attr("data-filename"),
    $("[data-file-name]").first().attr("data-file-name"),
    $("[data-name]").first().attr("data-name"),
  ];
  for (const attr of dataAttrs) {
    const cleaned = cleanText(attr);
    if (cleaned) candidates.push(cleaned);
  }

  const selectors = [
    "#filename",
    "#file-name",
    "#file_name",
    ".filename",
    ".file-name",
    ".file_name",
    ".file-title",
    ".download-filename",
    ".download-title",
    ".file-info h1",
    ".file-info h2",
    ".card-title",
    "h1",
    "h2",
  ];
  for (const sel of selectors) {
    $(sel)
      .slice(0, 3)
      .each((_, el) => {
        const txt = cleanText($(el).text());
        if (txt && txt.length <= 220) {
          candidates.push(txt);
        }
      });
  }

  $('script[type="application/ld+json"]')
    .slice(0, 3)
    .each((_, el) => {
      try {
        const json = JSON.parse($(el).text()) as Record<string, unknown>;
        if (typeof json.name === "string") candidates.push(json.name);
        if (typeof json.headline === "string") candidates.push(json.headline);
      } catch {
        // ignore invalid JSON-LD
      }
    });

  if (rawDescription) {
    const archiveInDesc = rawDescription.match(
      /(?:download|baixar|file|arquivo|name|nome)?\s*[:\-]?\s*([^\n|]+?\.(?:pkg|rar|zip|7z|iso|nsp|xci|apk))/i
    );
    if (archiveInDesc?.[1]) {
      candidates.push(archiveInDesc[1]);
    }
    const downloadOnDesc = rawDescription.match(
      /Download\s+(.+?)\s+(?:on|at|no|em)\s+(?:VikingFile|AkiraBox|MediaFire|GoFile|Pixeldrain|DataNodes|1fichier|MEGA|Buzzheavier|KrakenFiles)/i
    );
    if (downloadOnDesc?.[1]) {
      candidates.push(downloadOnDesc[1]);
    }
  }

  let bestTitle: string | null = null;
  let rawCandidate = "";
  for (const cand of candidates) {
    const normalized = normalizeHosterCandidate(cand, siteName);
    if (normalized) {
      bestTitle = normalized;
      rawCandidate = cand;
      break;
    }
  }

  let domFileSize: string | null = null;
  const sizeText = [
    cleanText($(".filesize, .file-size, #filesize, #file-size, .size").first().text()),
    rawDescription,
    rawTitle,
  ]
    .filter(Boolean)
    .join(" ");
  const sizeMatch = sizeText.match(/\b(\d+(?:[.,]\d+)?\s*(?:GB|MB|TB))\b/i);
  if (sizeMatch?.[1]) {
    domFileSize = sizeMatch[1].replace(/\s+/g, " ").toUpperCase();
  }

  return { title: bestTitle, rawCandidate, domFileSize };
}

function resolveImageUrl(
  candidate: string | undefined | null,
  baseUrl: string
): string | null {
  if (!candidate) return null;
  const trimmed = candidate.trim();
  if (!trimmed || trimmed.startsWith("data:")) return null;
  try {
    const resolved = new URL(trimmed, baseUrl).toString();
    if (!isSafePublicUrl(resolved)) return null;
    return resolved;
  } catch {
    return null;
  }
}

async function readTextLimited(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) {
    return await res.text();
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      total += value.byteLength;
      if (total >= maxBytes) {
        try {
          await reader.cancel();
        } catch {
          // ignore cancel errors
        }
        break;
      }
    }
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(merged);
}

export async function fetchUrlMetadata(
  rawUrl: string,
  originalMessage?: string
): Promise<MetadataResult> {
  const classified = classifyUrl(rawUrl);
  const ctx = extractContextMetadata(originalMessage ?? "", rawUrl);
  const fallbackTitle = deriveFallbackTitle(
    rawUrl,
    originalMessage,
    undefined,
    ctx.hashHint
  );

  const baseResult: MetadataResult = {
    title: fallbackTitle,
    description: "",
    image_url: null,
    site_name: classified.site_name,
    source_type: classified.source_type,
    category: classified.category,
    platform: ctx.detectedPlatform ?? classified.platform,
    tags: Array.from(
      new Set([...classified.suggestedTags, ...ctx.detectedTags])
    ),
    price_info: null,
    title_id: ctx.titleId,
    file_size: ctx.fileSize,
    metadata_status: "failed",
  };

  if (!isSafePublicUrl(rawUrl)) {
    return baseResult;
  }

  if (classified.steamAppId) {
    try {
      const apiUrl = `https://store.steampowered.com/api/appdetails?appids=${classified.steamAppId}&l=brazilian&cc=br`;
      const res = await fetch(apiUrl, {
        signal: AbortSignal.timeout(7000),
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36",
        },
      });
      if (res.ok) {
        const json = (await res.json()) as Record<
          string,
          {
            success?: boolean;
            data?: {
              name?: string;
              short_description?: string;
              header_image?: string;
              is_free?: boolean;
              price_overview?: { final_formatted?: string };
              genres?: Array<{ description?: string }>;
            };
          }
        >;
        const entry = json[classified.steamAppId];
        if (entry?.success && entry.data) {
          const data = entry.data;
          const genreTags = (data.genres ?? [])
            .map((g) => g.description?.toLowerCase().trim())
            .filter((g): g is string => Boolean(g))
            .slice(0, 4);

          const steamMappedGenre =
            genreTags.map(mapExternalGenreToCategory).find(Boolean) ?? null;
          const resolvedTitle = cleanText(data.name) || baseResult.title;

          return {
            ...baseResult,
            title: resolvedTitle,
            category:
              steamMappedGenre ??
              inferGameGenre({
                title: resolvedTitle,
                description: data.short_description,
                tags: genreTags,
                currentCategory: baseResult.category,
              }) ??
              baseResult.category,
            description: cleanText(data.short_description),
            image_url: data.header_image ?? null,
            price_info: data.is_free
              ? "Gratuito"
              : data.price_overview?.final_formatted ?? null,
            tags: Array.from(new Set([...baseResult.tags, ...genreTags])),
            metadata_status: "fetched",
          };
        }
      }
    } catch {
      // fall through to generic OpenGraph
    }
  }

  if (classified.source_type === "video" && classified.site_name === "YouTube") {
    try {
      const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(rawUrl)}&format=json`;
      const res = await fetch(oembedUrl, {
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          title?: string;
          author_name?: string;
          thumbnail_url?: string;
        };
        if (data.title) {
          return {
            ...baseResult,
            title: cleanText(data.title),
            description: data.author_name
              ? `Canal: ${cleanText(data.author_name)}`
              : "",
            image_url: resolveImageUrl(data.thumbnail_url, rawUrl),
            metadata_status: "fetched",
          };
        }
      }
    } catch {
      // fall through to generic OpenGraph
    }
  }

  try {
    const res = await fetch(rawUrl, {
      signal: AbortSignal.timeout(7000),
      redirect: "follow",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        Accept:
          "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
      },
    });

    if (!res.ok) {
      if (isAiEnrichmentConfigured()) {
        const aiMeta = await extractGameMetadataWithAI({
          url: rawUrl,
          siteName: classified.site_name,
          currentTitle: baseResult.title,
          originalMessage,
        });
        if (aiMeta?.title) {
          return {
            ...baseResult,
            title: aiMeta.title,
            platform:
              baseResult.platform === "Multiplataforma" || baseResult.platform === "Outro"
                ? aiMeta.platform ?? baseResult.platform
                : baseResult.platform,
            title_id: baseResult.title_id || aiMeta.title_id,
            tags: Array.from(new Set([...baseResult.tags, ...aiMeta.tags])),
            metadata_status: "fetched",
          };
        }
      }
      return baseResult;
    }

    const contentType = res.headers.get("content-type")?.toLowerCase() ?? "";
    const contentDispositionName = extractFilenameFromContentDisposition(
      res.headers.get("content-disposition")
    );
    const contentLengthSize = formatBytesToSize(
      res.headers.get("content-length")
    );

    if (
      !contentType.includes("text/html") &&
      !contentType.includes("application/xhtml+xml")
    ) {
      if (contentDispositionName) {
        const cleanedCdTitle = cleanGameFilename(contentDispositionName);
        const cdCtx = extractContextMetadata(contentDispositionName, res.url || rawUrl);
        if (cleanedCdTitle) {
          return {
            ...baseResult,
            title: cleanedCdTitle,
            platform:
              baseResult.platform === "Multiplataforma" || baseResult.platform === "Outro"
                ? cdCtx.detectedPlatform ?? baseResult.platform
                : baseResult.platform,
            title_id: baseResult.title_id || cdCtx.titleId,
            file_size: baseResult.file_size || cdCtx.fileSize || contentLengthSize,
            tags: Array.from(new Set([...baseResult.tags, ...cdCtx.detectedTags])),
            metadata_status: "fetched",
          };
        }
      }
      return baseResult;
    }

    const finalUrl = res.url || rawUrl;
    const html = await readTextLimited(res, 1024 * 1024);
    const $ = cheerio.load(html);

    const rawTitle =
      cleanText($('meta[property="og:title"]').attr("content")) ||
      cleanText($('meta[name="twitter:title"]').attr("content")) ||
      cleanText($("title").first().text());

    const rawDescription =
      cleanText($('meta[property="og:description"]').attr("content")) ||
      cleanText($('meta[name="twitter:description"]').attr("content")) ||
      cleanText($('meta[name="description"]').attr("content"));

    const rawImage =
      $('meta[property="og:image"]').attr("content") ||
      $('meta[property="og:image:secure_url"]').attr("content") ||
      $('meta[name="twitter:image"]').attr("content") ||
      $('link[rel="image_src"]').attr("href");

    const ogSiteName = cleanText(
      $('meta[property="og:site_name"]').attr("content")
    );

    const normalizedRawTitle = normalizeHosterCandidate(
      rawTitle,
      classified.site_name
    );

    const shouldInspectDom =
      classified.source_type === "download" || !normalizedRawTitle;

    const domMeta = shouldInspectDom
      ? extractHosterMetadataFromDom(
          $,
          rawTitle,
          rawDescription,
          classified.site_name
        )
      : { title: null, rawCandidate: "", domFileSize: null };

    const finalUrlTitle =
      finalUrl !== rawUrl ? extractFilenameTitle(finalUrl) : null;
    const cdTitle = contentDispositionName
      ? cleanGameFilename(contentDispositionName)
      : null;

    let validTitle =
      (normalizedRawTitle &&
      !isGenericHosterTitle(normalizedRawTitle) &&
      !isTitleIdOnlyTitle(normalizedRawTitle)
        ? normalizedRawTitle
        : null) ||
      domMeta.title ||
      cdTitle ||
      finalUrlTitle ||
      "";

    if (validTitle && isTitleIdOnlyTitle(validTitle)) {
      validTitle = "";
    }

    let aiMeta: Awaited<ReturnType<typeof extractGameMetadataWithAI>> = null;
    if (
      isAiEnrichmentConfigured() &&
      (!validTitle || classified.source_type === "download")
    ) {
      const domSnippet = [
        cleanText($("h1").first().text()),
        cleanText($("h2").first().text()),
        domMeta.rawCandidate,
      ]
        .filter(Boolean)
        .join(" | ");

      aiMeta = await extractGameMetadataWithAI({
        url: finalUrl,
        siteName: ogSiteName || classified.site_name,
        currentTitle: validTitle || baseResult.title,
        originalMessage,
        pageTitle: rawTitle,
        pageDescription: rawDescription,
        domSnippet,
      });

      if (aiMeta?.title && !validTitle) {
        validTitle = aiMeta.title;
      }
    }

    const pageCtx = extractContextMetadata(
      [rawTitle, domMeta.rawCandidate, contentDispositionName, rawDescription]
        .filter(Boolean)
        .join("\n"),
      finalUrl
    );

    const resolvedTitleId =
      baseResult.title_id || pageCtx.titleId || aiMeta?.title_id || null;

    let resolvedTitle = validTitle || baseResult.title;
    if (
      resolvedTitleId &&
      (!validTitle || isTitleIdOnlyTitle(validTitle) || isGenericHosterTitle(validTitle))
    ) {
      const dbTitle = await lookupPlayStationTitleById(resolvedTitleId);
      if (dbTitle) {
        resolvedTitle = dbTitle;
      }
    }

    let imageUrl = resolveImageUrl(rawImage, finalUrl);
    if (
      imageUrl &&
      (classified.source_type === "download" ||
        /akirabox|vikingfile|vik1ngf1le|mediafire|datanodes|1fichier|gofile|filecrypt|opengraph-image/i.test(
          imageUrl
        ))
    ) {
      imageUrl = null;
    }
    if (!imageUrl && resolvedTitle) {
      imageUrl = await findAndStoreGameCover(
        resolvedTitle,
        resolvedTitleId || undefined
      );
    }

    const usefulDescription =
      rawDescription && !isGenericHosterTitle(rawDescription)
        ? rawDescription.slice(0, 500)
        : "";
    const hasUsefulData = Boolean(
      (resolvedTitle && resolvedTitle !== baseResult.title) ||
        validTitle ||
        imageUrl ||
        usefulDescription
    );

    const detectedPlatform =
      baseResult.platform === "Multiplataforma" || baseResult.source_type === "download"
        ? pageCtx.detectedPlatform ?? aiMeta?.platform ?? (baseResult.source_type === "download" ? "PS5" : baseResult.platform)
        : baseResult.platform;

    const detectedGenre =
      aiMeta?.category ??
      inferGameGenre({
        title: resolvedTitle,
        description: usefulDescription,
        tags: baseResult.tags,
        currentCategory: baseResult.category,
      });

    return {
      ...baseResult,
      title: resolvedTitle,
      category: detectedGenre ?? baseResult.category,
      description: usefulDescription,
      image_url: imageUrl,
      site_name: ogSiteName || baseResult.site_name,
      platform: detectedPlatform,
      title_id: resolvedTitleId,
      file_size:
        baseResult.file_size ||
        pageCtx.fileSize ||
        domMeta.domFileSize ||
        contentLengthSize,
      tags: Array.from(
        new Set([...baseResult.tags, ...pageCtx.detectedTags, ...(aiMeta?.tags ?? [])])
      ),
      metadata_status: hasUsefulData ? "fetched" : "failed",
    };
  } catch {
    if (isAiEnrichmentConfigured()) {
      const aiMeta = await extractGameMetadataWithAI({
        url: rawUrl,
        siteName: classified.site_name,
        currentTitle: baseResult.title,
        originalMessage,
      });
      if (aiMeta?.title) {
        return {
          ...baseResult,
          title: aiMeta.title,
          platform:
            baseResult.platform === "Multiplataforma" || baseResult.platform === "Outro"
              ? aiMeta.platform ?? baseResult.platform
              : baseResult.platform,
          title_id: baseResult.title_id || aiMeta.title_id,
          tags: Array.from(new Set([...baseResult.tags, ...aiMeta.tags])),
          metadata_status: "fetched",
        };
      }
    }
    return baseResult;
  }
}
