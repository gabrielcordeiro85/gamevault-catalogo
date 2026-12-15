import JSZip from "jszip";
import { consolidateEntries } from "./addon-grouper";
import type { ParsedLinkEntry } from "./types";
import {
  classifyUrl,
  cleanGameTitle,
  cleanMessageText,
  deriveFallbackTitle,
  extractContextMetadata,
  extractRequestedGameFromText,
  isExcludedCatalogUrl,
  isNoiseOrConversationalLine,
  normalizeUrl,
  scoreTitleQuality,
} from "./url-utils";

const ANDROID_LINE_RE =
  /^(\d{1,2}\/\d{1,2}\/\d{2,4}),?\s+(\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AaPp][Mm])?)\s*[-–—]\s*(.+)$/;

const IOS_LINE_RE =
  /^\[(\d{1,2}\/\d{1,2}\/\d{2,4}),?\s+(\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AaPp][Mm])?)\]\s*(.+)$/;

const URL_RE = /https?:\/\/[^\s<>"'`]+/gi;

interface RawMessage {
  sender: string | null;
  sentAt: string | null;
  text: string;
}

type DateOrder = "DMY" | "MDY";

function cleanLine(line: string): string {
  return line
    .replace(/^\uFEFF/, "")
    .replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, "")
    .replace(/[\u202F\u00A0]/g, " ")
    .replace(/\r$/, "");
}

function detectDateOrder(lines: string[]): DateOrder {
  let sawFirstOver12 = false;
  let sawSecondOver12 = false;

  for (const line of lines) {
    const match = line.match(IOS_LINE_RE) || line.match(ANDROID_LINE_RE);
    if (!match) continue;
    const dateParts = match[1].split("/");
    if (dateParts.length !== 3) continue;
    const p1 = Number(dateParts[0]);
    const p2 = Number(dateParts[1]);
    if (p1 > 12) sawFirstOver12 = true;
    if (p2 > 12) sawSecondOver12 = true;
    if (sawFirstOver12 && sawSecondOver12) break;
  }

  if (sawSecondOver12 && !sawFirstOver12) {
    return "MDY";
  }
  return "DMY";
}

function parseWhatsAppDateTime(
  datePart: string,
  timePart: string,
  order: DateOrder
): string | null {
  const dateMatch = datePart.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  const timeMatch = timePart
    .trim()
    .match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*([AaPp][Mm]))?$/);

  if (!dateMatch || !timeMatch) return null;

  const p1 = Number(dateMatch[1]);
  const p2 = Number(dateMatch[2]);
  let year = Number(dateMatch[3]);
  if (year < 100) {
    year += year >= 70 ? 1900 : 2000;
  }

  let day = order === "MDY" ? p2 : p1;
  let month = order === "MDY" ? p1 : p2;

  if (month > 12 && day <= 12) {
    const tmp = day;
    day = month;
    month = tmp;
  }

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  let hours = Number(timeMatch[1]);
  const minutes = Number(timeMatch[2]);
  const seconds = timeMatch[3] ? Number(timeMatch[3]) : 0;
  const ampm = timeMatch[4]?.toUpperCase();

  if (ampm === "PM" && hours < 12) hours += 12;
  if (ampm === "AM" && hours === 12) hours = 0;

  if (hours > 23 || minutes > 59 || seconds > 59) {
    return null;
  }

  const pad = (n: number) => String(n).padStart(2, "0");
  return `${year}-${pad(month)}-${pad(day)}T${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

function splitSenderAndBody(rest: string): {
  sender: string | null;
  body: string;
  isSystem: boolean;
} {
  if (/^[-–—]\s+/.test(rest)) {
    return { sender: null, body: rest, isSystem: true };
  }

  const colonIdx = rest.indexOf(": ");
  if (colonIdx <= 0) {
    return { sender: null, body: rest, isSystem: true };
  }
  const candidateSender = rest.slice(0, colonIdx).trim();
  const body = rest.slice(colonIdx + 2);

  if (!candidateSender || candidateSender.length > 80) {
    return { sender: null, body: rest, isSystem: true };
  }

  return { sender: candidateSender, body, isSystem: false };
}

function stripTrailingPunctuation(rawUrl: string): string {
  let url = rawUrl.trim();
  while (url.length > 0) {
    const last = url[url.length - 1];
    if (".,;:!?'\"`".includes(last)) {
      url = url.slice(0, -1);
      continue;
    }
    if (last === ")" && countChar(url, ")") > countChar(url, "(")) {
      url = url.slice(0, -1);
      continue;
    }
    if (last === "]" && countChar(url, "]") > countChar(url, "[")) {
      url = url.slice(0, -1);
      continue;
    }
    if (last === "}" && countChar(url, "}") > countChar(url, "{")) {
      url = url.slice(0, -1);
      continue;
    }
    break;
  }
  return url;
}

function countChar(str: string, ch: string): number {
  let count = 0;
  for (let i = 0; i < str.length; i++) {
    if (str[i] === ch) count++;
  }
  return count;
}

function extractMessageHeader(text: string): string | undefined {
  const lines = text.split(/\n/);
  for (const line of lines) {
    if (/https?:\/\//i.test(line)) continue;
    const cleaned = cleanMessageText(line);
    if (
      cleaned.length >= 3 &&
      cleaned.length <= 90 &&
      !isNoiseOrConversationalLine(cleaned)
    ) {
      return cleaned;
    }
  }
  for (const line of lines) {
    if (/https?:\/\//i.test(line)) continue;
    const requested = extractRequestedGameFromText(line);
    if (requested) return requested;
  }
  return undefined;
}

function extractTextHintCandidate(text: string): string | undefined {
  const lines = text.split(/\n/);
  for (const line of lines) {
    if (/https?:\/\//i.test(line)) continue;
    const cleaned = cleanMessageText(line);
    if (
      cleaned.length >= 3 &&
      cleaned.length <= 90 &&
      !isNoiseOrConversationalLine(cleaned)
    ) {
      return cleaned;
    }
  }
  for (const line of lines) {
    if (/https?:\/\//i.test(line)) continue;
    const requested = extractRequestedGameFromText(line);
    if (requested) return requested;
  }
  return undefined;
}

function parseSentAtMs(sentAt: string | null): number | null {
  if (!sentAt) return null;
  const ms = Date.parse(sentAt);
  return Number.isNaN(ms) ? null : ms;
}

function isWithinTimeWindow(
  aMs: number | null,
  bMs: number | null,
  windowMs: number
): boolean {
  if (aMs === null || bMs === null) return true;
  return Math.abs(bMs - aMs) <= windowMs;
}

function getHostname(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function parseWhatsAppExport(rawText: string): {
  messagesCount: number;
  entries: ParsedLinkEntry[];
} {
  const lines = rawText.split(/\n/).map(cleanLine);
  const dateOrder = detectDateOrder(lines);
  const messages: RawMessage[] = [];
  let current: RawMessage | null = null;
  let matchedTimestampedHeaders = 0;

  for (const line of lines) {
    const iosMatch = line.match(IOS_LINE_RE);
    const androidMatch = iosMatch ? null : line.match(ANDROID_LINE_RE);
    const headerMatch = iosMatch || androidMatch;

    if (headerMatch) {
      matchedTimestampedHeaders++;
      if (current) {
        messages.push(current);
      }
      const sentAt = parseWhatsAppDateTime(
        headerMatch[1],
        headerMatch[2],
        dateOrder
      );
      const { sender, body, isSystem } = splitSenderAndBody(headerMatch[3]);
      current = isSystem
        ? null
        : {
            sender,
            sentAt,
            text: body,
          };
    } else if (current) {
      current.text = current.text ? `${current.text}\n${line}` : line;
    }
  }

  if (current) {
    messages.push(current);
  }

  if (matchedTimestampedHeaders === 0) {
    const fallbackMessages: RawMessage[] = lines
      .filter((l) => l.trim().length > 0)
      .map((l) => ({
        sender: null,
        sentAt: null,
        text: l.trim(),
      }));
    return buildEntriesFromMessages(fallbackMessages);
  }

  return buildEntriesFromMessages(messages);
}

function isUnlabeledPartBlock(localBlock: string): boolean {
  const cleaned = cleanMessageText(localBlock);
  if (!cleaned) return true;
  return /^(?:part(?:e)?\s*\d+|p\d+|\d+)$/i.test(cleaned);
}

function buildEntriesFromMessages(messages: RawMessage[]): {
  messagesCount: number;
  entries: ParsedLinkEntry[];
} {
  const entryByNormalized = new Map<string, ParsedLinkEntry>();
  const entries: ParsedLinkEntry[] = [];
  const lastTextMsgBySender = new Map<
    string,
    { text: string; rawText: string; sentAtMs: number | null }
  >();
  let lastTextMsgGlobal: {
    sender: string | null;
    text: string;
    rawText: string;
    sentAtMs: number | null;
  } | null = null;

  for (let msgIdx = 0; msgIdx < messages.length; msgIdx++) {
    const msg = messages[msgIdx];
    const urlMatches = Array.from(msg.text.matchAll(URL_RE));

    if (urlMatches.length === 0) {
      const hint = extractTextHintCandidate(msg.text);
      if (hint) {
        const sentAtMs = parseSentAtMs(msg.sentAt);
        lastTextMsgGlobal = {
          sender: msg.sender,
          text: hint,
          rawText: msg.text,
          sentAtMs,
        };
        if (msg.sender) {
          lastTextMsgBySender.set(msg.sender, {
            text: hint,
            rawText: msg.text,
            sentAtMs,
          });
        }
      }
      continue;
    }

    const curMs = parseSentAtMs(msg.sentAt);
    let prevMessageHint: string | undefined;
    let prevHintRawText: string | undefined;

    if (msg.sender) {
      const prevSameSender = lastTextMsgBySender.get(msg.sender);
      if (prevSameSender && isWithinTimeWindow(prevSameSender.sentAtMs, curMs, 180_000)) {
        prevMessageHint = prevSameSender.text;
        prevHintRawText = prevSameSender.rawText;
      }
    }

    if (
      !prevMessageHint &&
      lastTextMsgGlobal &&
      isWithinTimeWindow(lastTextMsgGlobal.sentAtMs, curMs, 120_000)
    ) {
      prevMessageHint = lastTextMsgGlobal.text;
      prevHintRawText = lastTextMsgGlobal.rawText;
    }

    let lookaheadHint: string | undefined;
    let lookaheadRawText: string | undefined;
    if (msg.sender) {
      const nextMsg = messages[msgIdx + 1];
      if (
        nextMsg &&
        nextMsg.sender === msg.sender &&
        !URL_RE.test(nextMsg.text) &&
        isWithinTimeWindow(curMs, parseSentAtMs(nextMsg.sentAt), 60_000)
      ) {
        const nextHint = extractTextHintCandidate(nextMsg.text);
        if (nextHint) {
          lookaheadHint = nextHint;
          lookaheadRawText = nextMsg.text;
        }
      }
      URL_RE.lastIndex = 0;
    }

    const messageHeader = extractMessageHeader(msg.text);
    const fullTrimmed = msg.text.trim();
    let lastMessageEntry: ParsedLinkEntry | null = null;

    for (let i = 0; i < urlMatches.length; i++) {
      const match = urlMatches[i];
      const rawMatch = match[0];
      const matchStart = match.index ?? 0;
      const prevEnd =
        i === 0
          ? 0
          : (urlMatches[i - 1].index ?? 0) + urlMatches[i - 1][0].length;

      // Strict localBlock before this URL only (never fall back to trailing text after URL)
      const localBlock = msg.text.slice(prevEnd, matchStart).trim();
      const cleanedUrl = stripTrailingPunctuation(rawMatch);

      if (isExcludedCatalogUrl(cleanedUrl)) {
        continue;
      }

      let normalized: string;
      try {
        normalized = normalizeUrl(cleanedUrl);
      } catch {
        continue;
      }

      // Group consecutive unlabeled part links to the same host into extra_links
      if (
        i > 0 &&
        lastMessageEntry &&
        isUnlabeledPartBlock(localBlock) &&
        getHostname(cleanedUrl) === getHostname(lastMessageEntry.url)
      ) {
        if (
          cleanedUrl !== lastMessageEntry.url &&
          !lastMessageEntry.extra_links.some((l) => l.url === cleanedUrl)
        ) {
          lastMessageEntry.extra_links.push({
            label: `Parte ${lastMessageEntry.extra_links.length + 2}`,
            url: cleanedUrl,
          });
        }
        continue;
      }

      const classified = classifyUrl(cleanedUrl);
      if (classified.category === "Notícia / Guia") {
        continue;
      }
      const ctx = extractContextMetadata(localBlock, cleanedUrl);
      const headerCtx =
        !ctx.detectedPlatform && messageHeader
          ? extractContextMetadata(messageHeader, cleanedUrl)
          : null;

      let title = deriveFallbackTitle(
        cleanedUrl,
        localBlock,
        messageHeader,
        ctx.hashHint,
        prevMessageHint
      );

      let usedLookahead = false;
      if (
        lookaheadHint &&
        scoreTitleQuality(title, classified.site_name) <= 35
      ) {
        const cleanedLookahead = cleanGameTitle(lookaheadHint);
        title = cleanedLookahead.length > 100
          ? `${cleanedLookahead.slice(0, 97).trim()}...`
          : cleanedLookahead;
        usedLookahead = true;
      }

      const contextSourceText = usedLookahead ? lookaheadRawText : prevHintRawText;
      const extraCtx =
        contextSourceText &&
        (!ctx.detectedPlatform || !ctx.titleId)
          ? extractContextMetadata(contextSourceText, cleanedUrl)
          : null;

      const mergedTags = Array.from(
        new Set([
          ...classified.suggestedTags,
          ...ctx.detectedTags,
          ...(extraCtx?.detectedTags ?? []),
        ])
      );

      const originalSnippet =
        fullTrimmed.length <= 2000
          ? fullTrimmed
          : `${localBlock ? `${localBlock}\n` : ""}${cleanedUrl}`.slice(0, 2000);

      const candidateEntry: ParsedLinkEntry = {
        url: cleanedUrl,
        normalized_url: normalized,
        title,
        site_name: classified.site_name,
        source_type: classified.source_type,
        category: classified.category,
        platform:
          ctx.detectedPlatform ??
          headerCtx?.detectedPlatform ??
          extraCtx?.detectedPlatform ??
          classified.platform,
        tags: mergedTags,
        extra_links: [],
        sender: msg.sender,
        sent_at: msg.sentAt,
        original_message: originalSnippet,
        title_id: ctx.titleId ?? extraCtx?.titleId ?? null,
        file_size: ctx.fileSize ?? extraCtx?.fileSize ?? null,
      };

      const existing = entryByNormalized.get(normalized);
      if (existing) {
        const existingScore = scoreTitleQuality(
          existing.title,
          existing.site_name
        );
        const newScore = scoreTitleQuality(
          candidateEntry.title,
          candidateEntry.site_name
        );
        if (newScore > existingScore + 10) {
          existing.title = candidateEntry.title;
          existing.platform = candidateEntry.platform;
          existing.tags = Array.from(
            new Set([...existing.tags, ...candidateEntry.tags])
          );
          if (candidateEntry.title_id) existing.title_id = candidateEntry.title_id;
          if (candidateEntry.file_size) {
            existing.file_size = candidateEntry.file_size;
          }
          existing.original_message = candidateEntry.original_message;
          if (candidateEntry.sender) existing.sender = candidateEntry.sender;
          if (candidateEntry.sent_at) existing.sent_at = candidateEntry.sent_at;
        }
        lastMessageEntry = existing;
        continue;
      }

      entryByNormalized.set(normalized, candidateEntry);
      entries.push(candidateEntry);
      lastMessageEntry = candidateEntry;
    }
  }

  const consolidated = consolidateEntries(entries);
  return {
    messagesCount: messages.length,
    entries: consolidated.kept,
  };
}

export async function extractTextFromZip(buffer: ArrayBuffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const txtFiles = Object.values(zip.files).filter(
    (file) => !file.dir && file.name.toLowerCase().endsWith(".txt")
  );

  if (txtFiles.length === 0) {
    throw new Error(
      "Nenhum arquivo .txt encontrado dentro do .zip exportado pelo WhatsApp."
    );
  }

  const contents = await Promise.all(
    txtFiles.map(async (file) => {
      const text = await file.async("string");
      return { name: file.name, text };
    })
  );

  contents.sort((a, b) => b.text.length - a.text.length);
  return contents[0].text;
}
