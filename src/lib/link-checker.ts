import type { CatalogItem, ExtraLink, LinkHealthStatus } from "./types";
import { isSafePublicUrl } from "./url-utils";

export interface LinkCheckResult {
  link_status: LinkHealthStatus;
  link_http_status: number | null;
  link_error: string | null;
  link_checked_at: string;
}

export interface ItemLinkCheckPatch {
  link_status: LinkHealthStatus;
  link_http_status: number | null;
  link_error: string | null;
  link_checked_at: string;
  broken_reports?: number;
  extra_links?: ExtraLink[];
}

const DEAD_PATH_RE = /(?:^|\/)(?:404|not-found|deleted|expired)(?:\/|$)/i;
const DEAD_QUERY_RE = /[?&]error=(?:not_found|deleted|expired|404)\b/i;

const DEAD_TITLE_RE =
  /\b(404|not found|file not found|page not found|p[aá]gina n[aã]o encontrada|arquivo n[aã]o encontrado|file deleted|file removed|link expired)\b/i;

const DEAD_BODY_PHRASES = [
  "file not found",
  "file was not found",
  "file has been removed",
  "file has been deleted",
  "file was deleted",
  "this file no longer exists",
  "file does not exist",
  "the file you requested does not exist",
  "no such file",
  "link has expired",
  "this link has expired",
  "download link expired",
  "arquivo não encontrado",
  "arquivo removido",
  "arquivo excluído",
  "link expirado",
  "este link não existe",
  "folder is empty",
  "invalid or deleted file",
  "dangerous file blocked",
  "file blocked for violation",
  "removed due to a copyright",
  "this video isn't available anymore",
  "video unavailable",
  "sorry, the file you have requested does not exist",
  "container not found",
  "unknown container",
  "404 - file not found",
];

const ANTIBOT_PHRASES = [
  "just a moment",
  "checking your browser",
  "cf-browser-verification",
  "ddos-guard",
  "attention required! | cloudflare",
];

const BINARY_CONTENT_PREFIXES = [
  "application/octet-stream",
  "application/zip",
  "application/x-rar",
  "application/x-7z",
  "application/pdf",
  "image/",
  "video/",
  "audio/",
];

const BROWSER_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
  Accept:
    "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
};

function extractVisibleHtmlInfo(htmlSnippet: string): {
  title: string;
  bodyText: string;
  lowerRaw: string;
} {
  const titleMatch = htmlSnippet.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? titleMatch[1].replace(/\s+/g, " ").trim() : "";

  const withoutScripts = htmlSnippet
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ");
  const bodyText = withoutScripts
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

  return {
    title,
    bodyText,
    lowerRaw: htmlSnippet.toLowerCase(),
  };
}

function isBinaryContentType(contentType: string): boolean {
  const ct = contentType.toLowerCase();
  return BINARY_CONTENT_PREFIXES.some((prefix) => ct.includes(prefix));
}

export function classifyHttpResponse(params: {
  statusCode: number;
  finalUrl: string;
  contentType: string;
  htmlSnippet: string;
  headers?: Record<string, string>;
}): {
  link_status: LinkHealthStatus;
  link_http_status: number;
  link_error: string | null;
} {
  const { statusCode, finalUrl, contentType, htmlSnippet, headers } = params;

  try {
    const parsedFinal = new URL(finalUrl);
    if (
      DEAD_PATH_RE.test(parsedFinal.pathname) ||
      DEAD_QUERY_RE.test(parsedFinal.search)
    ) {
      return {
        link_status: "broken",
        link_http_status: statusCode,
        link_error: "Redirecionado para página de erro ou arquivo removido",
      };
    }
  } catch {
    // ignore malformed finalUrl
  }

  if (statusCode === 404) {
    return {
      link_status: "broken",
      link_http_status: statusCode,
      link_error: "Erro HTTP 404 — Link não encontrado",
    };
  }
  if (statusCode === 410) {
    return {
      link_status: "broken",
      link_http_status: statusCode,
      link_error: "Erro HTTP 410 — Conteúdo removido",
    };
  }
  if (statusCode === 451) {
    return {
      link_status: "broken",
      link_http_status: statusCode,
      link_error: "Erro HTTP 451 — Indisponível por motivos legais",
    };
  }
  if (statusCode === 400) {
    return {
      link_status: "broken",
      link_http_status: statusCode,
      link_error: "Erro HTTP 400 — Endereço inválido",
    };
  }

  const ctLower = contentType.toLowerCase();
  const isHtml =
    ctLower.includes("text/html") ||
    ctLower.includes("application/xhtml+xml") ||
    (!ctLower && htmlSnippet.trim().length > 0);

  if (isHtml && (statusCode < 300 || statusCode === 403) && htmlSnippet) {
    const { title, bodyText, lowerRaw } = extractVisibleHtmlInfo(htmlSnippet);
    if (
      DEAD_TITLE_RE.test(title) ||
      DEAD_BODY_PHRASES.some((phrase) => bodyText.includes(phrase))
    ) {
      return {
        link_status: "broken",
        link_http_status: statusCode,
        link_error: "Arquivo removido ou não encontrado no servidor",
      };
    }

    if (
      headers?.["cf-mitigated"]?.toLowerCase() === "challenge" ||
      ANTIBOT_PHRASES.some(
        (phrase) => lowerRaw.includes(phrase) || bodyText.includes(phrase)
      )
    ) {
      return {
        link_status: "warning",
        link_http_status: statusCode,
        link_error: `Proteção anti-bot ou acesso restrito (HTTP ${statusCode} — verificar manualmente)`,
      };
    }
  } else if (headers?.["cf-mitigated"]?.toLowerCase() === "challenge") {
    return {
      link_status: "warning",
      link_http_status: statusCode,
      link_error: `Proteção anti-bot ou acesso restrito (HTTP ${statusCode} — verificar manualmente)`,
    };
  }

  if (
    statusCode === 401 ||
    statusCode === 403 ||
    statusCode === 429 ||
    statusCode === 503
  ) {
    return {
      link_status: "warning",
      link_http_status: statusCode,
      link_error: `Proteção anti-bot ou acesso restrito (HTTP ${statusCode} — verificar manualmente)`,
    };
  }

  if (statusCode >= 500) {
    return {
      link_status: "warning",
      link_http_status: statusCode,
      link_error: `Erro temporário no servidor (HTTP ${statusCode})`,
    };
  }

  if (statusCode >= 200 && statusCode < 400) {
    if (isBinaryContentType(ctLower)) {
      return {
        link_status: "ok",
        link_http_status: statusCode,
        link_error: null,
      };
    }
    return {
      link_status: "ok",
      link_http_status: statusCode,
      link_error: null,
    };
  }

  return {
    link_status: "warning",
    link_http_status: statusCode,
    link_error: `Resposta inesperada do servidor (HTTP ${statusCode})`,
  };
}

async function readSnippetLimited(
  res: Response,
  maxBytes: number
): Promise<string> {
  if (!res.body) {
    const text = await res.text();
    return text.slice(0, maxBytes);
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
          // ignore stream cancel errors
        }
        break;
      }
    }
  }

  const merged = new Uint8Array(Math.min(total, maxBytes));
  let offset = 0;
  for (const chunk of chunks) {
    const remaining = merged.length - offset;
    if (remaining <= 0) break;
    const slice =
      chunk.byteLength > remaining ? chunk.subarray(0, remaining) : chunk;
    merged.set(slice, offset);
    offset += slice.byteLength;
  }

  return new TextDecoder("utf-8", { fatal: false }).decode(merged);
}

function classifyNetworkError(err: unknown): {
  link_status: LinkHealthStatus;
  link_error: string;
} {
  const e = err as { name?: string; code?: string; message?: string; cause?: { code?: string } };
  const code = String(e?.code || e?.cause?.code || "").toUpperCase();
  const name = String(e?.name || "");
  const msg = String(e?.message || "").toLowerCase();

  if (
    name === "TimeoutError" ||
    name === "AbortError" ||
    code === "UND_ERR_CONNECT_TIMEOUT" ||
    msg.includes("timeout") ||
    msg.includes("aborted")
  ) {
    return {
      link_status: "warning",
      link_error: "Tempo limite excedido ao conectar ao servidor",
    };
  }

  const deadCodes = new Set([
    "ENOTFOUND",
    "EAI_AGAIN",
    "ECONNREFUSED",
    "ERR_NAME_NOT_RESOLVED",
    "ERR_TLS_CERT_ALTNAME_INVALID",
    "DEPTH_ZERO_SELF_SIGNED_CERT",
    "CERT_HAS_EXPIRED",
  ]);

  if (
    deadCodes.has(code) ||
    msg.includes("enotfound") ||
    msg.includes("econnrefused") ||
    msg.includes("getaddrinfo")
  ) {
    return {
      link_status: "broken",
      link_error: "Domínio não encontrado ou servidor fora do ar",
    };
  }

  return {
    link_status: "warning",
    link_error: "Falha temporária de conexão ao validar o link",
  };
}

export async function checkUrlHealth(
  rawUrl: string,
  timeoutMs = 8000
): Promise<LinkCheckResult> {
  const checkedAt = new Date().toISOString();

  if (!isSafePublicUrl(rawUrl)) {
    return {
      link_status: "broken",
      link_http_status: null,
      link_error: "URL inválida ou bloqueada",
      link_checked_at: checkedAt,
    };
  }

  let currentUrl = rawUrl;

  try {
    for (let hop = 0; hop <= 5; hop++) {
      const res = await fetch(currentUrl, {
        method: "GET",
        redirect: "manual",
        signal: AbortSignal.timeout(timeoutMs),
        headers: BROWSER_HEADERS,
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get("location");
        try {
          await res.body?.cancel();
        } catch {
          // ignore
        }

        if (!location) {
          const classified = classifyHttpResponse({
            statusCode: res.status,
            finalUrl: currentUrl,
            contentType: res.headers.get("content-type") ?? "",
            htmlSnippet: "",
          });
          return { ...classified, link_checked_at: checkedAt };
        }

        const nextUrl = new URL(location, currentUrl).toString();
        if (!isSafePublicUrl(nextUrl)) {
          return {
            link_status: "broken",
            link_http_status: res.status,
            link_error: "Redirecionamento inválido ou bloqueado",
            link_checked_at: checkedAt,
          };
        }
        currentUrl = nextUrl;
        continue;
      }

      const contentType = res.headers.get("content-type") ?? "";
      const headerMap: Record<string, string> = {};
      const cfMitigated = res.headers.get("cf-mitigated");
      if (cfMitigated) headerMap["cf-mitigated"] = cfMitigated;

      let htmlSnippet = "";
      if (isBinaryContentType(contentType)) {
        try {
          await res.body?.cancel();
        } catch {
          // ignore
        }
      } else {
        htmlSnippet = await readSnippetLimited(res, 48 * 1024);
      }

      const classified = classifyHttpResponse({
        statusCode: res.status,
        finalUrl: currentUrl,
        contentType,
        htmlSnippet,
        headers: headerMap,
      });

      return {
        ...classified,
        link_checked_at: checkedAt,
      };
    }

    return {
      link_status: "warning",
      link_http_status: null,
      link_error: "Muitos redirecionamentos seguidos ao acessar o link",
      link_checked_at: checkedAt,
    };
  } catch (err) {
    const net = classifyNetworkError(err);
    return {
      link_status: net.link_status,
      link_http_status: null,
      link_error: net.link_error,
      link_checked_at: checkedAt,
    };
  }
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;

  async function runWorker() {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx], idx);
    }
  }

  const runners = Array.from(
    { length: Math.min(concurrency, items.length) },
    () => runWorker()
  );
  await Promise.all(runners);
  return results;
}

export async function checkItemLinks(
  item: CatalogItem,
  options?: {
    checkExtraLinks?: boolean;
    timeoutMs?: number;
    clearReportsOnOk?: boolean;
  }
): Promise<ItemLinkCheckPatch> {
  const timeoutMs = options?.timeoutMs ?? 8000;
  const primary = await checkUrlHealth(item.url, timeoutMs);

  const patch: ItemLinkCheckPatch = {
    link_status: primary.link_status,
    link_http_status: primary.link_http_status,
    link_error: primary.link_error,
    link_checked_at: primary.link_checked_at,
  };

  if (options?.clearReportsOnOk && primary.link_status === "ok") {
    patch.broken_reports = 0;
  }

  if (options?.checkExtraLinks && item.extra_links.length > 0) {
    const toCheck = item.extra_links.slice(0, 16);
    const rest = item.extra_links.slice(16);
    const checkedExtras: ExtraLink[] = await mapWithConcurrency(
      toCheck,
      4,
      async (extra) => {
        const res = await checkUrlHealth(extra.url, timeoutMs);
        return {
          ...extra,
          link_status: res.link_status,
          link_error: res.link_error,
          link_checked_at: res.link_checked_at,
        };
      }
    );
    patch.extra_links = [...checkedExtras, ...rest];
  }

  return patch;
}
