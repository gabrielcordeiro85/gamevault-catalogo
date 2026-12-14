import * as cheerio from "cheerio";
import type { SourceType } from "./types";
import {
  classifyUrl,
  deriveFallbackTitle,
  extractContextMetadata,
  isSafePublicUrl,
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

          return {
            ...baseResult,
            title: cleanText(data.name) || baseResult.title,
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
      return baseResult;
    }

    const contentType = res.headers.get("content-type")?.toLowerCase() ?? "";
    if (
      !contentType.includes("text/html") &&
      !contentType.includes("application/xhtml+xml")
    ) {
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

    const validTitle =
      rawTitle && !isBlockedTitle(rawTitle) ? rawTitle.slice(0, 140) : "";

    const imageUrl = resolveImageUrl(rawImage, finalUrl);
    const hasUsefulData = Boolean(validTitle || rawDescription || imageUrl);

    return {
      ...baseResult,
      title: validTitle || baseResult.title,
      description: rawDescription.slice(0, 500),
      image_url: imageUrl,
      site_name: ogSiteName || baseResult.site_name,
      metadata_status: hasUsefulData ? "fetched" : "failed",
    };
  } catch {
    return baseResult;
  }
}
