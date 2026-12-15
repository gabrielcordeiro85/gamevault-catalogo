import crypto from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { BlobNotFoundError, get as blobGet, put as blobPut } from "@vercel/blob";
import { Pool } from "pg";
import type {
  CatalogFacets,
  CatalogItem,
  CatalogQueryParams,
  ExtraLink,
  ExtraLinkKind,
  ItemStatus,
  LinkHealthStatus,
  ListItemsResult,
  MetadataStatus,
  SourceType,
} from "./types";
import { isExcludedCatalogUrl } from "./url-utils";

const CATALOG_EXCLUDE_SQL = [
  "LOWER(url) NOT LIKE '%youtube.com%'",
  "LOWER(url) NOT LIKE '%youtu.be%'",
  "LOWER(url) NOT LIKE '%youtube-nocookie.com%'",
  "LOWER(url) NOT LIKE '%twitter.com%'",
  "LOWER(url) NOT LIKE '%://x.com%'",
  "LOWER(url) NOT LIKE '%://t.co/%'",
  "LOWER(url) NOT LIKE '%fxtwitter.com%'",
  "LOWER(url) NOT LIKE '%vxtwitter.com%'",
  "LOWER(url) NOT LIKE '%linkvertise.com%'",
  "LOWER(url) NOT LIKE '%loot-link.com%'",
  "LOWER(url) NOT LIKE '%lootlinks.com%'",
  "LOWER(url) NOT LIKE '%ouo.io%'",
  "LOWER(url) NOT LIKE '%ouo.press%'",
  "LOWER(url) NOT LIKE '%adf.ly%'",
  "LOWER(url) NOT LIKE '%shrinkme.io%'",
  "LOWER(url) NOT LIKE '%instagram.com%'",
  "LOWER(url) NOT LIKE '%tiktok.com%'",
  "LOWER(url) NOT LIKE '%kwai.com%'",
  "LOWER(url) NOT LIKE '%facebook.com%'",
  "LOWER(url) NOT LIKE '%fb.watch%'",
  "LOWER(url) NOT LIKE '%mercadolivre.com%'",
  "LOWER(url) NOT LIKE '%mercadolibre.com%'",
  "LOWER(url) NOT LIKE '%meli.la%'",
  "LOWER(url) NOT LIKE '%shopee.com%'",
  "LOWER(url) NOT LIKE '%amzn.to%'",
  "LOWER(url) NOT LIKE '%nexusmods.com%'",
  "LOWER(url) NOT LIKE '%modrinth.com%'",
  "LOWER(url) NOT LIKE '%curseforge.com%'",
  "LOWER(url) NOT LIKE '%gamebanana.com%'",
  "LOWER(url) NOT LIKE '%moddb.com%'",
  "LOWER(url) NOT LIKE '%://t.me/%'",
  "LOWER(url) NOT LIKE '%telegram.me%'",
  "LOWER(url) NOT LIKE '%telegram.dog%'",
  "LOWER(url) NOT LIKE '%chat.whatsapp.com%'",
  "LOWER(url) NOT LIKE '%://wa.me/%'",
  "LOWER(url) NOT LIKE '%discord.gg%'",
  "LOWER(url) NOT LIKE '%discord.com/invite/%'",
  "LOWER(COALESCE(site_name, '')) NOT IN ('youtube', 'x / twitter', 'twitter', 'x', 'nexusmods', 'modrinth', 'curseforge', 'telegram', 'whatsapp', 'discord')",
  "LOWER(COALESCE(category, '')) NOT IN ('notícia / guia', 'grupo / comunidade')",
  "NOT (LOWER(COALESCE(category, '')) = 'mod / ferramenta' AND LOWER(COALESCE(platform, '')) = 'pc')",
].join(" AND ")
  .replace(/^/, "(")
  .concat(")");

function isHiddenCatalogItem(
  item: Pick<CatalogItem, "url" | "site_name" | "category" | "platform">
): boolean {
  const site = item.site_name.trim().toLowerCase();
  const category = (item.category ?? "").trim().toLowerCase();
  const platform = (item.platform ?? "").trim().toLowerCase();
  return (
    isExcludedCatalogUrl(item.url) ||
    category === "notícia / guia" ||
    category === "grupo / comunidade" ||
    (category === "mod / ferramenta" && platform === "pc") ||
    site === "youtube" ||
    site === "x / twitter" ||
    site === "twitter" ||
    site === "x" ||
    site === "nexusmods" ||
    site === "modrinth" ||
    site === "curseforge" ||
    site === "telegram" ||
    site === "whatsapp" ||
    site === "discord"
  );
}

const require = createRequire(import.meta.url);

export interface CreateCatalogItemInput {
  url: string;
  normalized_url: string;
  title: string;
  description?: string;
  image_url?: string | null;
  site_name?: string;
  source_type?: SourceType;
  category?: string;
  platform?: string;
  tags?: string[];
  extra_links?: ExtraLink[];
  status?: ItemStatus;
  rating?: number;
  is_favorite?: boolean;
  notes?: string;
  sender?: string | null;
  sent_at?: string | null;
  original_message?: string | null;
  price_info?: string | null;
  title_id?: string | null;
  file_size?: string | null;
  metadata_status?: MetadataStatus;
  link_status?: LinkHealthStatus;
  link_http_status?: number | null;
  link_error?: string | null;
  link_checked_at?: string | null;
  broken_reports?: number;
}

export interface UpdateCatalogItemInput {
  url?: string;
  normalized_url?: string;
  title?: string;
  description?: string;
  image_url?: string | null;
  site_name?: string;
  source_type?: SourceType;
  category?: string;
  platform?: string;
  tags?: string[];
  extra_links?: ExtraLink[];
  status?: ItemStatus;
  rating?: number;
  is_favorite?: boolean;
  notes?: string;
  sender?: string | null;
  sent_at?: string | null;
  original_message?: string | null;
  price_info?: string | null;
  title_id?: string | null;
  file_size?: string | null;
  metadata_status?: MetadataStatus;
  link_status?: LinkHealthStatus;
  link_http_status?: number | null;
  link_error?: string | null;
  link_checked_at?: string | null;
  broken_reports?: number;
}

export interface LinkCheckQueryOptions {
  mode: "unchecked" | "stale" | "broken" | "all";
  ids?: string[];
  limit?: number;
  olderThanIso?: string;
}

interface SqliteStatement {
  all: (...params: unknown[]) => unknown[];
  get: (...params: unknown[]) => unknown;
  run: (...params: unknown[]) => { changes?: number };
}

interface SqliteDb {
  exec: (sql: string) => void;
  prepare: (sql: string) => SqliteStatement;
}

export interface CatalogRepository {
  listItems(params: CatalogQueryParams): Promise<ListItemsResult>;
  listAllItems(): Promise<CatalogItem[]>;
  getItemById(id: string): Promise<CatalogItem | null>;
  getExistingNormalizedUrls(urls: string[]): Promise<Set<string>>;
  createItem(input: CreateCatalogItemInput): Promise<CatalogItem>;
  bulkCreateItems(
    inputs: CreateCatalogItemInput[]
  ): Promise<{ inserted: CatalogItem[]; skippedCount: number }>;
  updateItem(
    id: string,
    patch: UpdateCatalogItemInput
  ): Promise<CatalogItem | null>;
  bulkUpdateItems(
    updates: Array<{ id: string; patch: UpdateCatalogItemInput }>
  ): Promise<CatalogItem[]>;
  deleteItem(id: string): Promise<boolean>;
  bulkDeleteItems(ids: string[]): Promise<number>;
  clearAllItems(): Promise<void>;
  getRelatedItems(item: CatalogItem, limit?: number): Promise<CatalogItem[]>;
  getPendingMetadataItems(
    ids?: string[],
    limit?: number
  ): Promise<CatalogItem[]>;
  getItemsForLinkCheck(
    options: LinkCheckQueryOptions
  ): Promise<{ items: CatalogItem[]; remainingCount: number }>;
}

const VALID_STATUSES = new Set<ItemStatus>([
  "backlog",
  "playing",
  "completed",
  "dropped",
]);

const VALID_LINK_STATUSES = new Set<LinkHealthStatus>([
  "unknown",
  "ok",
  "broken",
  "warning",
]);

const VALID_EXTRA_LINK_KINDS = new Set<ExtraLinkKind>([
  "part",
  "dlc",
  "update",
  "patch",
  "backport",
  "dub",
  "other",
]);

function parseTags(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((t) => String(t).trim()).filter(Boolean);
  }
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((t) => String(t).trim()).filter(Boolean);
      }
    } catch {
      return raw
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
    }
  }
  return [];
}

function parseExtraLinks(raw: unknown): ExtraLink[] {
  let list: unknown[] = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      return [];
    }
  }
  const out: ExtraLink[] = [];
  for (const entry of list) {
    if (entry && typeof entry === "object") {
      const obj = entry as {
        label?: unknown;
        url?: unknown;
        kind?: unknown;
        link_status?: unknown;
        link_error?: unknown;
        link_checked_at?: unknown;
      };
      if (typeof obj.url === "string" && obj.url.trim()) {
        const extra: ExtraLink = {
          label:
            typeof obj.label === "string" && obj.label.trim()
              ? obj.label.trim()
              : "Link adicional",
          url: obj.url.trim(),
        };
        if (
          typeof obj.kind === "string" &&
          VALID_EXTRA_LINK_KINDS.has(obj.kind as ExtraLinkKind)
        ) {
          extra.kind = obj.kind as ExtraLinkKind;
        }
        if (
          typeof obj.link_status === "string" &&
          VALID_LINK_STATUSES.has(obj.link_status as LinkHealthStatus)
        ) {
          extra.link_status = obj.link_status as LinkHealthStatus;
        }
        if (obj.link_error === null || typeof obj.link_error === "string") {
          extra.link_error = obj.link_error;
        }
        if (
          obj.link_checked_at === null ||
          typeof obj.link_checked_at === "string"
        ) {
          extra.link_checked_at = obj.link_checked_at;
        }
        out.push(extra);
      }
    }
  }
  return out;
}

function mapRowToItem(row: Record<string, unknown>): CatalogItem {
  const statusVal = String(row.status ?? "backlog") as ItemStatus;
  const linkStatusVal = String(
    row.link_status ?? "unknown"
  ) as LinkHealthStatus;
  const httpStatusRaw = row.link_http_status;
  const httpStatus =
    httpStatusRaw !== null &&
    httpStatusRaw !== undefined &&
    Number.isFinite(Number(httpStatusRaw))
      ? Number(httpStatusRaw)
      : null;
  return {
    id: String(row.id),
    url: String(row.url),
    normalized_url: String(row.normalized_url),
    title: String(row.title ?? ""),
    description: String(row.description ?? ""),
    image_url: row.image_url ? String(row.image_url) : null,
    site_name: String(row.site_name ?? "Link"),
    source_type: String(row.source_type ?? "other") as SourceType,
    category: String(row.category ?? "Outro"),
    platform: String(row.platform ?? "Multiplataforma"),
    tags: parseTags(row.tags),
    extra_links: parseExtraLinks(row.extra_links),
    status: VALID_STATUSES.has(statusVal) ? statusVal : "backlog",
    rating: Number(row.rating ?? 0),
    is_favorite: Boolean(
      row.is_favorite === true || row.is_favorite === 1 || row.is_favorite === "1"
    ),
    notes: String(row.notes ?? ""),
    sender: row.sender ? String(row.sender) : null,
    sent_at: row.sent_at ? String(row.sent_at) : null,
    original_message: row.original_message
      ? String(row.original_message)
      : null,
    price_info: row.price_info ? String(row.price_info) : null,
    title_id: row.title_id ? String(row.title_id) : null,
    file_size: row.file_size ? String(row.file_size) : null,
    metadata_status: String(
      row.metadata_status ?? "pending"
    ) as MetadataStatus,
    link_status: VALID_LINK_STATUSES.has(linkStatusVal)
      ? linkStatusVal
      : "unknown",
    link_http_status: httpStatus,
    link_error: row.link_error ? String(row.link_error) : null,
    link_checked_at: row.link_checked_at ? String(row.link_checked_at) : null,
    broken_reports: Math.max(0, Number(row.broken_reports ?? 0) || 0),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function buildFacetsFromLightRows(
  rows: Array<Record<string, unknown>>
): CatalogFacets {
  const statusCounts: Record<ItemStatus, number> = {
    backlog: 0,
    playing: 0,
    completed: 0,
    dropped: 0,
  };
  const linkHealthCounts: Record<LinkHealthStatus, number> = {
    unknown: 0,
    ok: 0,
    broken: 0,
    warning: 0,
  };
  const categoryMap = new Map<string, number>();
  const platformMap = new Map<string, number>();
  const senderMap = new Map<string, number>();
  const tagMap = new Map<string, number>();
  const sourceMap = new Map<SourceType, number>();

  let favoritesCount = 0;
  let pendingMetadataCount = 0;
  let reportedLinksCount = 0;

  for (const row of rows) {
    const status = String(row.status ?? "backlog") as ItemStatus;
    if (status in statusCounts) {
      statusCounts[status]++;
    }
    const linkStatusRaw = String(
      row.link_status ?? "unknown"
    ) as LinkHealthStatus;
    const linkStatus = VALID_LINK_STATUSES.has(linkStatusRaw)
      ? linkStatusRaw
      : "unknown";
    linkHealthCounts[linkStatus]++;

    const brokenReports = Math.max(0, Number(row.broken_reports ?? 0) || 0);
    if (linkStatus === "broken" || brokenReports > 0) {
      reportedLinksCount++;
    }
    if (
      row.is_favorite === true ||
      row.is_favorite === 1 ||
      row.is_favorite === "1"
    ) {
      favoritesCount++;
    }
    if (row.metadata_status === "pending") {
      pendingMetadataCount++;
    }

    const cat = String(row.category ?? "").trim();
    if (cat) categoryMap.set(cat, (categoryMap.get(cat) ?? 0) + 1);

    const plat = String(row.platform ?? "").trim();
    if (plat) platformMap.set(plat, (platformMap.get(plat) ?? 0) + 1);

    const snd = row.sender ? String(row.sender).trim() : "";
    if (snd) senderMap.set(snd, (senderMap.get(snd) ?? 0) + 1);

    const src = String(row.source_type ?? "other") as SourceType;
    sourceMap.set(src, (sourceMap.get(src) ?? 0) + 1);

    for (const tag of parseTags(row.tags)) {
      tagMap.set(tag, (tagMap.get(tag) ?? 0) + 1);
    }
  }

  const toSorted = <T extends string>(map: Map<T, number>, limit = 50) =>
    Array.from(map.entries())
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value))
      .slice(0, limit);

  return {
    totalCount: rows.length,
    favoritesCount,
    pendingMetadataCount,
    statusCounts,
    linkHealthCounts,
    reportedLinksCount,
    categories: toSorted(categoryMap),
    platforms: toSorted(platformMap),
    senders: toSorted(senderMap, 80),
    tags: toSorted(tagMap, 60),
    sources: toSorted(sourceMap),
  };
}

function getOrderByClause(sort: CatalogQueryParams["sort"]): string {
  switch (sort) {
    case "sent_asc":
      return "COALESCE(sent_at, created_at) ASC, created_at ASC";
    case "created_desc":
      return "created_at DESC";
    case "rating_desc":
      return "rating DESC, is_favorite DESC, COALESCE(sent_at, created_at) DESC";
    case "title_asc":
      return "LOWER(title) ASC";
    case "sent_desc":
    default:
      return "COALESCE(sent_at, created_at) DESC, created_at DESC";
  }
}

function prepareCreateValues(input: CreateCatalogItemInput) {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    url: input.url,
    normalized_url: input.normalized_url,
    title: input.title,
    description: input.description ?? "",
    image_url: input.image_url ?? null,
    site_name: input.site_name ?? "Link",
    source_type: input.source_type ?? "other",
    category: input.category ?? "Outro",
    platform: input.platform ?? "Multiplataforma",
    tags: JSON.stringify(input.tags ?? []),
    extra_links: JSON.stringify(input.extra_links ?? []),
    status: input.status ?? "backlog",
    rating: Math.max(0, Math.min(5, Number(input.rating ?? 0))),
    is_favorite: input.is_favorite ? 1 : 0,
    notes: input.notes ?? "",
    sender: input.sender ?? null,
    sent_at: input.sent_at ?? null,
    original_message: input.original_message ?? null,
    price_info: input.price_info ?? null,
    title_id: input.title_id ?? null,
    file_size: input.file_size ?? null,
    metadata_status: input.metadata_status ?? "pending",
    link_status: input.link_status ?? "unknown",
    link_http_status: input.link_http_status ?? null,
    link_error: input.link_error ?? null,
    link_checked_at: input.link_checked_at ?? null,
    broken_reports: Math.max(0, Number(input.broken_reports ?? 0) || 0),
    created_at: now,
    updated_at: now,
  };
}

// ============================================================================
// SQLite Repository (Local via Node 24 built-in node:sqlite)
// ============================================================================
class SqliteCatalogRepository implements CatalogRepository {
  private db: SqliteDb;

  constructor(dbPath: string) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    const { DatabaseSync } = require("node:sqlite") as {
      DatabaseSync: new (filename: string) => SqliteDb;
    };
    this.db = new DatabaseSync(dbPath);
    this.initSchema();
  }

  private initSchema() {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS catalog_items (
        id TEXT PRIMARY KEY,
        url TEXT NOT NULL,
        normalized_url TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        image_url TEXT DEFAULT NULL,
        site_name TEXT NOT NULL DEFAULT 'Link',
        source_type TEXT NOT NULL DEFAULT 'other',
        category TEXT NOT NULL DEFAULT 'Outro',
        platform TEXT NOT NULL DEFAULT 'Multiplataforma',
        tags TEXT NOT NULL DEFAULT '[]',
        extra_links TEXT NOT NULL DEFAULT '[]',
        status TEXT NOT NULL DEFAULT 'backlog',
        rating INTEGER NOT NULL DEFAULT 0,
        is_favorite INTEGER NOT NULL DEFAULT 0,
        notes TEXT NOT NULL DEFAULT '',
        sender TEXT DEFAULT NULL,
        sent_at TEXT DEFAULT NULL,
        original_message TEXT DEFAULT NULL,
        price_info TEXT DEFAULT NULL,
        title_id TEXT DEFAULT NULL,
        file_size TEXT DEFAULT NULL,
        metadata_status TEXT NOT NULL DEFAULT 'pending',
        link_status TEXT NOT NULL DEFAULT 'unknown',
        link_http_status INTEGER DEFAULT NULL,
        link_error TEXT DEFAULT NULL,
        link_checked_at TEXT DEFAULT NULL,
        broken_reports INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_catalog_status ON catalog_items(status);
      CREATE INDEX IF NOT EXISTS idx_catalog_category ON catalog_items(category);
      CREATE INDEX IF NOT EXISTS idx_catalog_platform ON catalog_items(platform);
      CREATE INDEX IF NOT EXISTS idx_catalog_sent_at ON catalog_items(sent_at);
      CREATE INDEX IF NOT EXISTS idx_catalog_meta ON catalog_items(metadata_status);
    `);

    // Safe additive column migration for existing DBs
    const migrations = [
      "ALTER TABLE catalog_items ADD COLUMN title_id TEXT DEFAULT NULL",
      "ALTER TABLE catalog_items ADD COLUMN file_size TEXT DEFAULT NULL",
      "ALTER TABLE catalog_items ADD COLUMN extra_links TEXT NOT NULL DEFAULT '[]'",
      "ALTER TABLE catalog_items ADD COLUMN link_status TEXT NOT NULL DEFAULT 'unknown'",
      "ALTER TABLE catalog_items ADD COLUMN link_http_status INTEGER DEFAULT NULL",
      "ALTER TABLE catalog_items ADD COLUMN link_error TEXT DEFAULT NULL",
      "ALTER TABLE catalog_items ADD COLUMN link_checked_at TEXT DEFAULT NULL",
      "ALTER TABLE catalog_items ADD COLUMN broken_reports INTEGER NOT NULL DEFAULT 0",
    ];
    for (const sql of migrations) {
      try {
        this.db.exec(sql);
      } catch {
        // column already exists
      }
    }
    try {
      this.db.exec(
        "CREATE INDEX IF NOT EXISTS idx_catalog_link_status ON catalog_items(link_status)"
      );
    } catch {
      // ignore
    }
  }

  async listItems(params: CatalogQueryParams): Promise<ListItemsResult> {
    const where: string[] = [CATALOG_EXCLUDE_SQL];
    const args: unknown[] = [];

    if (params.q && params.q.trim()) {
      const like = `%${params.q.trim().toLowerCase()}%`;
      where.push(
        `(LOWER(title) LIKE ? OR LOWER(description) LIKE ? OR LOWER(url) LIKE ? OR LOWER(COALESCE(sender, '')) LIKE ? OR LOWER(COALESCE(original_message, '')) LIKE ? OR LOWER(COALESCE(title_id, '')) LIKE ? OR LOWER(tags) LIKE ? OR LOWER(extra_links) LIKE ?)`
      );
      args.push(like, like, like, like, like, like, like, like);
    }
    if (params.category && params.category !== "all") {
      where.push("category = ?");
      args.push(params.category);
    }
    if (params.platform && params.platform !== "all") {
      where.push("platform = ?");
      args.push(params.platform);
    }
    if (params.status && params.status !== "all") {
      where.push("status = ?");
      args.push(params.status);
    }
    if (params.link_status && params.link_status !== "all") {
      if (params.link_status === "reported") {
        where.push("(link_status = 'broken' OR broken_reports > 0)");
      } else if (
        VALID_LINK_STATUSES.has(params.link_status as LinkHealthStatus)
      ) {
        where.push("link_status = ?");
        args.push(params.link_status);
      }
    }
    if (params.sender && params.sender !== "all") {
      where.push("sender = ?");
      args.push(params.sender);
    }
    if (params.source_type && params.source_type !== "all") {
      where.push("source_type = ?");
      args.push(params.source_type);
    }
    if (params.favorite) {
      where.push("is_favorite = 1");
    }
    if (params.tag && params.tag !== "all") {
      where.push("LOWER(tags) LIKE ?");
      args.push(`%"${params.tag.trim().toLowerCase()}"%`);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
    const orderSql = getOrderByClause(params.sort);
    const page = Math.max(1, Number(params.page ?? 1));
    const limit = Math.min(Math.max(1, Number(params.limit ?? 48)), 500);
    const offset = (page - 1) * limit;

    const countRow = this.db
      .prepare(`SELECT COUNT(*) AS cnt FROM catalog_items ${whereSql}`)
      .get(...args) as { cnt: number };
    const totalFiltered = Number(countRow?.cnt ?? 0);

    const rows = this.db
      .prepare(
        `SELECT * FROM catalog_items ${whereSql} ORDER BY ${orderSql} LIMIT ? OFFSET ?`
      )
      .all(...args, limit, offset) as Array<Record<string, unknown>>;

    const lightRows = this.db
      .prepare(
        `SELECT status, is_favorite, metadata_status, link_status, broken_reports, category, platform, sender, source_type, tags FROM catalog_items WHERE ${CATALOG_EXCLUDE_SQL}`
      )
      .all() as Array<Record<string, unknown>>;

    return {
      items: rows.map(mapRowToItem),
      totalFiltered,
      page,
      limit,
      hasMore: offset + rows.length < totalFiltered,
      facets: buildFacetsFromLightRows(lightRows),
    };
  }

  async listAllItems(): Promise<CatalogItem[]> {
    const rows = this.db
      .prepare(
        `SELECT * FROM catalog_items ORDER BY COALESCE(sent_at, created_at) DESC, created_at DESC`
      )
      .all() as Array<Record<string, unknown>>;
    return rows.map(mapRowToItem);
  }

  async getItemById(id: string): Promise<CatalogItem | null> {
    const row = this.db
      .prepare("SELECT * FROM catalog_items WHERE id = ?")
      .get(id) as Record<string, unknown> | undefined;
    return row ? mapRowToItem(row) : null;
  }

  async getExistingNormalizedUrls(urls: string[]): Promise<Set<string>> {
    const found = new Set<string>();
    if (urls.length === 0) return found;

    const chunkSize = 400;
    for (let i = 0; i < urls.length; i += chunkSize) {
      const chunk = urls.slice(i, i + chunkSize);
      const placeholders = chunk.map(() => "?").join(",");
      const rows = this.db
        .prepare(
          `SELECT normalized_url FROM catalog_items WHERE normalized_url IN (${placeholders})`
        )
        .all(...chunk) as Array<{ normalized_url: string }>;
      for (const r of rows) {
        found.add(r.normalized_url);
      }
    }
    return found;
  }

  async createItem(input: CreateCatalogItemInput): Promise<CatalogItem> {
    const v = prepareCreateValues(input);
    this.db
      .prepare(
        `INSERT INTO catalog_items (
          id, url, normalized_url, title, description, image_url, site_name,
          source_type, category, platform, tags, extra_links, status, rating, is_favorite,
          notes, sender, sent_at, original_message, price_info, title_id,
          file_size, metadata_status, link_status, link_http_status, link_error, link_checked_at, broken_reports,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        v.id,
        v.url,
        v.normalized_url,
        v.title,
        v.description,
        v.image_url,
        v.site_name,
        v.source_type,
        v.category,
        v.platform,
        v.tags,
        v.extra_links,
        v.status,
        v.rating,
        v.is_favorite,
        v.notes,
        v.sender,
        v.sent_at,
        v.original_message,
        v.price_info,
        v.title_id,
        v.file_size,
        v.metadata_status,
        v.link_status,
        v.link_http_status,
        v.link_error,
        v.link_checked_at,
        v.broken_reports,
        v.created_at,
        v.updated_at
      );

    return (await this.getItemById(v.id)) as CatalogItem;
  }

  async bulkCreateItems(
    inputs: CreateCatalogItemInput[]
  ): Promise<{ inserted: CatalogItem[]; skippedCount: number }> {
    if (inputs.length === 0) {
      return { inserted: [], skippedCount: 0 };
    }

    const existing = await this.getExistingNormalizedUrls(
      inputs.map((i) => i.normalized_url)
    );
    const inserted: CatalogItem[] = [];
    let skippedCount = 0;

    const stmt = this.db.prepare(
      `INSERT OR IGNORE INTO catalog_items (
        id, url, normalized_url, title, description, image_url, site_name,
        source_type, category, platform, tags, extra_links, status, rating, is_favorite,
        notes, sender, sent_at, original_message, price_info, title_id,
        file_size, metadata_status, link_status, link_http_status, link_error, link_checked_at, broken_reports,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    this.db.exec("BEGIN");
    try {
      for (const input of inputs) {
        if (existing.has(input.normalized_url)) {
          skippedCount++;
          continue;
        }
        existing.add(input.normalized_url);
        const v = prepareCreateValues(input);
        const res = stmt.run(
          v.id,
          v.url,
          v.normalized_url,
          v.title,
          v.description,
          v.image_url,
          v.site_name,
          v.source_type,
          v.category,
          v.platform,
          v.tags,
          v.extra_links,
          v.status,
          v.rating,
          v.is_favorite,
          v.notes,
          v.sender,
          v.sent_at,
          v.original_message,
          v.price_info,
          v.title_id,
          v.file_size,
          v.metadata_status,
          v.link_status,
          v.link_http_status,
          v.link_error,
          v.link_checked_at,
          v.broken_reports,
          v.created_at,
          v.updated_at
        );
        if ((res.changes ?? 0) > 0) {
          inserted.push(
            mapRowToItem({
              ...v,
              tags: input.tags ?? [],
              extra_links: input.extra_links ?? [],
            })
          );
        } else {
          skippedCount++;
        }
      }
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }

    return { inserted, skippedCount };
  }

  private buildUpdateEntries(
    patch: UpdateCatalogItemInput
  ): Array<[string, unknown]> {
    const entries: Array<[string, unknown]> = [];
    if (patch.url !== undefined) entries.push(["url", patch.url]);
    if (patch.normalized_url !== undefined) {
      entries.push(["normalized_url", patch.normalized_url]);
    }
    if (patch.title !== undefined) entries.push(["title", patch.title]);
    if (patch.description !== undefined) {
      entries.push(["description", patch.description]);
    }
    if (patch.image_url !== undefined) entries.push(["image_url", patch.image_url]);
    if (patch.site_name !== undefined) entries.push(["site_name", patch.site_name]);
    if (patch.source_type !== undefined) {
      entries.push(["source_type", patch.source_type]);
    }
    if (patch.category !== undefined) entries.push(["category", patch.category]);
    if (patch.platform !== undefined) entries.push(["platform", patch.platform]);
    if (patch.tags !== undefined) {
      entries.push(["tags", JSON.stringify(patch.tags)]);
    }
    if (patch.extra_links !== undefined) {
      entries.push(["extra_links", JSON.stringify(patch.extra_links)]);
    }
    if (patch.status !== undefined) entries.push(["status", patch.status]);
    if (patch.rating !== undefined) {
      entries.push(["rating", Math.max(0, Math.min(5, Number(patch.rating)))]);
    }
    if (patch.is_favorite !== undefined) {
      entries.push(["is_favorite", patch.is_favorite ? 1 : 0]);
    }
    if (patch.notes !== undefined) entries.push(["notes", patch.notes]);
    if (patch.sender !== undefined) entries.push(["sender", patch.sender]);
    if (patch.sent_at !== undefined) entries.push(["sent_at", patch.sent_at]);
    if (patch.original_message !== undefined) {
      entries.push(["original_message", patch.original_message]);
    }
    if (patch.price_info !== undefined) entries.push(["price_info", patch.price_info]);
    if (patch.title_id !== undefined) entries.push(["title_id", patch.title_id]);
    if (patch.file_size !== undefined) entries.push(["file_size", patch.file_size]);
    if (patch.metadata_status !== undefined) {
      entries.push(["metadata_status", patch.metadata_status]);
    }
    if (patch.link_status !== undefined) {
      entries.push(["link_status", patch.link_status]);
    }
    if (patch.link_http_status !== undefined) {
      entries.push(["link_http_status", patch.link_http_status]);
    }
    if (patch.link_error !== undefined) {
      entries.push(["link_error", patch.link_error]);
    }
    if (patch.link_checked_at !== undefined) {
      entries.push(["link_checked_at", patch.link_checked_at]);
    }
    if (patch.broken_reports !== undefined) {
      entries.push([
        "broken_reports",
        Math.max(0, Number(patch.broken_reports) || 0),
      ]);
    }
    return entries;
  }

  async updateItem(
    id: string,
    patch: UpdateCatalogItemInput
  ): Promise<CatalogItem | null> {
    const entries = this.buildUpdateEntries(patch);
    if (entries.length === 0) {
      return this.getItemById(id);
    }

    entries.push(["updated_at", new Date().toISOString()]);
    const sets = entries.map(([col]) => `${col} = ?`);
    const args = entries.map(([, val]) => val);
    args.push(id);

    this.db
      .prepare(`UPDATE catalog_items SET ${sets.join(", ")} WHERE id = ?`)
      .run(...args);

    return this.getItemById(id);
  }

  async bulkUpdateItems(
    updates: Array<{ id: string; patch: UpdateCatalogItemInput }>
  ): Promise<CatalogItem[]> {
    if (updates.length === 0) return [];
    const now = new Date().toISOString();
    const updatedIds: string[] = [];

    this.db.exec("BEGIN");
    try {
      for (const { id, patch } of updates) {
        const entries = this.buildUpdateEntries(patch);
        if (entries.length === 0) continue;
        entries.push(["updated_at", now]);
        const sets = entries.map(([col]) => `${col} = ?`);
        const args = entries.map(([, val]) => val);
        args.push(id);
        const res = this.db
          .prepare(`UPDATE catalog_items SET ${sets.join(", ")} WHERE id = ?`)
          .run(...args);
        if ((res.changes ?? 0) > 0) {
          updatedIds.push(id);
        }
      }
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }

    if (updatedIds.length === 0) return [];
    const placeholders = updatedIds.map(() => "?").join(",");
    const rows = this.db
      .prepare(`SELECT * FROM catalog_items WHERE id IN (${placeholders})`)
      .all(...updatedIds) as Array<Record<string, unknown>>;
    return rows.map(mapRowToItem);
  }

  async deleteItem(id: string): Promise<boolean> {
    const res = this.db
      .prepare("DELETE FROM catalog_items WHERE id = ?")
      .run(id);
    return (res.changes ?? 0) > 0;
  }

  async bulkDeleteItems(ids: string[]): Promise<number> {
    if (ids.length === 0) return 0;
    let deleted = 0;
    this.db.exec("BEGIN");
    try {
      const chunkSize = 400;
      for (let i = 0; i < ids.length; i += chunkSize) {
        const chunk = ids.slice(i, i + chunkSize);
        const placeholders = chunk.map(() => "?").join(",");
        const res = this.db
          .prepare(`DELETE FROM catalog_items WHERE id IN (${placeholders})`)
          .run(...chunk);
        deleted += Number(res.changes ?? 0);
      }
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
    return deleted;
  }

  async clearAllItems(): Promise<void> {
    this.db.exec("DELETE FROM catalog_items");
  }

  async getRelatedItems(item: CatalogItem, limit = 6): Promise<CatalogItem[]> {
    const safeLimit = Math.min(Math.max(1, limit), 20);
    const clauses: string[] = [];
    const args: unknown[] = [item.id];

    if (item.sender && item.sent_at) {
      clauses.push("(sender = ? AND sent_at = ?)");
      args.push(item.sender, item.sent_at);
    }
    if (item.title_id) {
      clauses.push("title_id = ?");
      args.push(item.title_id);
    }
    if (clauses.length === 0) return [];

    const rows = this.db
      .prepare(
        `SELECT * FROM catalog_items WHERE id != ? AND ${CATALOG_EXCLUDE_SQL} AND (${clauses.join(" OR ")}) ORDER BY LOWER(title) ASC LIMIT ?`
      )
      .all(...args, safeLimit) as Array<Record<string, unknown>>;
    return rows.map(mapRowToItem);
  }

  async getPendingMetadataItems(
    ids?: string[],
    limit = 6
  ): Promise<CatalogItem[]> {
    const safeLimit = Math.min(Math.max(1, limit), 20);
    if (ids && ids.length > 0) {
      const placeholders = ids.map(() => "?").join(",");
      const rows = this.db
        .prepare(
          `SELECT * FROM catalog_items WHERE id IN (${placeholders}) AND metadata_status = 'pending' LIMIT ?`
        )
        .all(...ids, safeLimit) as Array<Record<string, unknown>>;
      return rows.map(mapRowToItem);
    }

    const rows = this.db
      .prepare(
        `SELECT * FROM catalog_items WHERE metadata_status = 'pending' ORDER BY COALESCE(sent_at, created_at) DESC LIMIT ?`
      )
      .all(safeLimit) as Array<Record<string, unknown>>;
    return rows.map(mapRowToItem);
  }

  async getItemsForLinkCheck(
    options: LinkCheckQueryOptions
  ): Promise<{ items: CatalogItem[]; remainingCount: number }> {
    const safeLimit = Math.min(Math.max(1, Number(options.limit ?? 8)), 50);

    if (options.ids && options.ids.length > 0) {
      const placeholders = options.ids.map(() => "?").join(",");
      const rows = this.db
        .prepare(
          `SELECT * FROM catalog_items WHERE id IN (${placeholders}) LIMIT ?`
        )
        .all(...options.ids, safeLimit) as Array<Record<string, unknown>>;
      return {
        items: rows.map(mapRowToItem),
        remainingCount: Math.max(0, options.ids.length - rows.length),
      };
    }

    const where: string[] = [];
    const args: unknown[] = [];

    if (options.mode === "unchecked") {
      where.push("link_status = 'unknown'");
    } else if (options.mode === "broken") {
      where.push("(link_status IN ('broken', 'warning') OR broken_reports > 0)");
    } else if (options.olderThanIso) {
      where.push("(link_checked_at IS NULL OR link_checked_at < ?)");
      args.push(options.olderThanIso);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
    const countRow = this.db
      .prepare(`SELECT COUNT(*) AS cnt FROM catalog_items ${whereSql}`)
      .get(...args) as { cnt: number };
    const total = Number(countRow?.cnt ?? 0);

    const rows = this.db
      .prepare(
        `SELECT * FROM catalog_items ${whereSql} ORDER BY COALESCE(link_checked_at, '') ASC, COALESCE(sent_at, created_at) DESC LIMIT ?`
      )
      .all(...args, safeLimit) as Array<Record<string, unknown>>;

    return {
      items: rows.map(mapRowToItem),
      remainingCount: Math.max(0, total - rows.length),
    };
  }
}

// ============================================================================
// PostgreSQL Repository (Cloud hosting via DATABASE_URL)
// ============================================================================
class PostgresCatalogRepository implements CatalogRepository {
  private pool: Pool;
  private initialized = false;
  private initPromise: Promise<void> | null = null;

  constructor(connectionString: string) {
    this.pool = new Pool({
      connectionString,
      ssl:
        connectionString.includes("localhost") ||
        connectionString.includes("127.0.0.1")
          ? undefined
          : { rejectUnauthorized: false },
    });
  }

  private async ensureInit(): Promise<void> {
    if (this.initialized) return;
    if (!this.initPromise) {
      this.initPromise = (async () => {
        await this.pool.query(`
          CREATE TABLE IF NOT EXISTS catalog_items (
            id TEXT PRIMARY KEY,
            url TEXT NOT NULL,
            normalized_url TEXT NOT NULL UNIQUE,
            title TEXT NOT NULL,
            description TEXT NOT NULL DEFAULT '',
            image_url TEXT DEFAULT NULL,
            site_name TEXT NOT NULL DEFAULT 'Link',
            source_type TEXT NOT NULL DEFAULT 'other',
            category TEXT NOT NULL DEFAULT 'Outro',
            platform TEXT NOT NULL DEFAULT 'Multiplataforma',
            tags TEXT NOT NULL DEFAULT '[]',
            extra_links TEXT NOT NULL DEFAULT '[]',
            status TEXT NOT NULL DEFAULT 'backlog',
            rating INTEGER NOT NULL DEFAULT 0,
            is_favorite BOOLEAN NOT NULL DEFAULT FALSE,
            notes TEXT NOT NULL DEFAULT '',
            sender TEXT DEFAULT NULL,
            sent_at TEXT DEFAULT NULL,
            original_message TEXT DEFAULT NULL,
            price_info TEXT DEFAULT NULL,
            title_id TEXT DEFAULT NULL,
            file_size TEXT DEFAULT NULL,
            metadata_status TEXT NOT NULL DEFAULT 'pending',
            link_status TEXT NOT NULL DEFAULT 'unknown',
            link_http_status INTEGER DEFAULT NULL,
            link_error TEXT DEFAULT NULL,
            link_checked_at TEXT DEFAULT NULL,
            broken_reports INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );
          ALTER TABLE catalog_items ADD COLUMN IF NOT EXISTS link_status TEXT NOT NULL DEFAULT 'unknown';
          ALTER TABLE catalog_items ADD COLUMN IF NOT EXISTS link_http_status INTEGER DEFAULT NULL;
          ALTER TABLE catalog_items ADD COLUMN IF NOT EXISTS link_error TEXT DEFAULT NULL;
          ALTER TABLE catalog_items ADD COLUMN IF NOT EXISTS link_checked_at TEXT DEFAULT NULL;
          ALTER TABLE catalog_items ADD COLUMN IF NOT EXISTS broken_reports INTEGER NOT NULL DEFAULT 0;
          CREATE INDEX IF NOT EXISTS idx_pg_catalog_status ON catalog_items(status);
          CREATE INDEX IF NOT EXISTS idx_pg_catalog_category ON catalog_items(category);
          CREATE INDEX IF NOT EXISTS idx_pg_catalog_platform ON catalog_items(platform);
          CREATE INDEX IF NOT EXISTS idx_pg_catalog_meta ON catalog_items(metadata_status);
          CREATE INDEX IF NOT EXISTS idx_pg_catalog_link_status ON catalog_items(link_status);
        `);
        this.initialized = true;
      })();
    }
    await this.initPromise;
  }

  async listItems(params: CatalogQueryParams): Promise<ListItemsResult> {
    await this.ensureInit();
    const where: string[] = [CATALOG_EXCLUDE_SQL];
    const args: unknown[] = [];
    let idx = 1;

    if (params.q && params.q.trim()) {
      const like = `%${params.q.trim().toLowerCase()}%`;
      where.push(
        `(LOWER(title) LIKE $${idx} OR LOWER(description) LIKE $${idx} OR LOWER(url) LIKE $${idx} OR LOWER(COALESCE(sender, '')) LIKE $${idx} OR LOWER(COALESCE(original_message, '')) LIKE $${idx} OR LOWER(COALESCE(title_id, '')) LIKE $${idx} OR LOWER(tags) LIKE $${idx} OR LOWER(extra_links) LIKE $${idx})`
      );
      args.push(like);
      idx++;
    }
    if (params.category && params.category !== "all") {
      where.push(`category = $${idx++}`);
      args.push(params.category);
    }
    if (params.platform && params.platform !== "all") {
      where.push(`platform = $${idx++}`);
      args.push(params.platform);
    }
    if (params.status && params.status !== "all") {
      where.push(`status = $${idx++}`);
      args.push(params.status);
    }
    if (params.link_status && params.link_status !== "all") {
      if (params.link_status === "reported") {
        where.push("(link_status = 'broken' OR broken_reports > 0)");
      } else if (
        VALID_LINK_STATUSES.has(params.link_status as LinkHealthStatus)
      ) {
        where.push(`link_status = $${idx++}`);
        args.push(params.link_status);
      }
    }
    if (params.sender && params.sender !== "all") {
      where.push(`sender = $${idx++}`);
      args.push(params.sender);
    }
    if (params.source_type && params.source_type !== "all") {
      where.push(`source_type = $${idx++}`);
      args.push(params.source_type);
    }
    if (params.favorite) {
      where.push("is_favorite = TRUE");
    }
    if (params.tag && params.tag !== "all") {
      where.push(`LOWER(tags) LIKE $${idx++}`);
      args.push(`%"${params.tag.trim().toLowerCase()}"%`);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
    const orderSql = getOrderByClause(params.sort);
    const page = Math.max(1, Number(params.page ?? 1));
    const limit = Math.min(Math.max(1, Number(params.limit ?? 48)), 500);
    const offset = (page - 1) * limit;

    const [countRes, rowsRes, lightRes] = await Promise.all([
      this.pool.query(
        `SELECT COUNT(*)::int AS cnt FROM catalog_items ${whereSql}`,
        args
      ),
      this.pool.query(
        `SELECT * FROM catalog_items ${whereSql} ORDER BY ${orderSql} LIMIT $${idx++} OFFSET $${idx++}`,
        [...args, limit, offset]
      ),
      this.pool.query(
        `SELECT status, is_favorite, metadata_status, link_status, broken_reports, category, platform, sender, source_type, tags FROM catalog_items WHERE ${CATALOG_EXCLUDE_SQL}`
      ),
    ]);

    const totalFiltered = Number(countRes.rows[0]?.cnt ?? 0);
    return {
      items: rowsRes.rows.map(mapRowToItem),
      totalFiltered,
      page,
      limit,
      hasMore: offset + rowsRes.rows.length < totalFiltered,
      facets: buildFacetsFromLightRows(lightRes.rows),
    };
  }

  async listAllItems(): Promise<CatalogItem[]> {
    await this.ensureInit();
    const res = await this.pool.query(
      `SELECT * FROM catalog_items ORDER BY COALESCE(sent_at, created_at) DESC, created_at DESC`
    );
    return res.rows.map(mapRowToItem);
  }

  async getItemById(id: string): Promise<CatalogItem | null> {
    await this.ensureInit();
    const res = await this.pool.query(
      "SELECT * FROM catalog_items WHERE id = $1",
      [id]
    );
    return res.rows[0] ? mapRowToItem(res.rows[0]) : null;
  }

  async getExistingNormalizedUrls(urls: string[]): Promise<Set<string>> {
    await this.ensureInit();
    const found = new Set<string>();
    if (urls.length === 0) return found;

    const res = await this.pool.query(
      "SELECT normalized_url FROM catalog_items WHERE normalized_url = ANY($1::text[])",
      [urls]
    );
    for (const r of res.rows) {
      found.add(String(r.normalized_url));
    }
    return found;
  }

  async createItem(input: CreateCatalogItemInput): Promise<CatalogItem> {
    await this.ensureInit();
    const v = prepareCreateValues(input);
    const res = await this.pool.query(
      `INSERT INTO catalog_items (
        id, url, normalized_url, title, description, image_url, site_name,
        source_type, category, platform, tags, extra_links, status, rating, is_favorite,
        notes, sender, sent_at, original_message, price_info, title_id,
        file_size, metadata_status, link_status, link_http_status, link_error, link_checked_at, broken_reports,
        created_at, updated_at
      ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30
      ) RETURNING *`,
      [
        v.id,
        v.url,
        v.normalized_url,
        v.title,
        v.description,
        v.image_url,
        v.site_name,
        v.source_type,
        v.category,
        v.platform,
        v.tags,
        v.extra_links,
        v.status,
        v.rating,
        Boolean(v.is_favorite),
        v.notes,
        v.sender,
        v.sent_at,
        v.original_message,
        v.price_info,
        v.title_id,
        v.file_size,
        v.metadata_status,
        v.link_status,
        v.link_http_status,
        v.link_error,
        v.link_checked_at,
        v.broken_reports,
        v.created_at,
        v.updated_at,
      ]
    );
    return mapRowToItem(res.rows[0]);
  }

  async bulkCreateItems(
    inputs: CreateCatalogItemInput[]
  ): Promise<{ inserted: CatalogItem[]; skippedCount: number }> {
    await this.ensureInit();
    if (inputs.length === 0) return { inserted: [], skippedCount: 0 };

    const client = await this.pool.connect();
    const inserted: CatalogItem[] = [];
    let skippedCount = 0;

    try {
      await client.query("BEGIN");
      for (const input of inputs) {
        const v = prepareCreateValues(input);
        const res = await client.query(
          `INSERT INTO catalog_items (
            id, url, normalized_url, title, description, image_url, site_name,
            source_type, category, platform, tags, extra_links, status, rating, is_favorite,
            notes, sender, sent_at, original_message, price_info, title_id,
            file_size, metadata_status, link_status, link_http_status, link_error, link_checked_at, broken_reports,
            created_at, updated_at
          ) VALUES (
            $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30
          ) ON CONFLICT (normalized_url) DO NOTHING RETURNING *`,
          [
            v.id,
            v.url,
            v.normalized_url,
            v.title,
            v.description,
            v.image_url,
            v.site_name,
            v.source_type,
            v.category,
            v.platform,
            v.tags,
            v.extra_links,
            v.status,
            v.rating,
            Boolean(v.is_favorite),
            v.notes,
            v.sender,
            v.sent_at,
            v.original_message,
            v.price_info,
            v.title_id,
            v.file_size,
            v.metadata_status,
            v.link_status,
            v.link_http_status,
            v.link_error,
            v.link_checked_at,
            v.broken_reports,
            v.created_at,
            v.updated_at,
          ]
        );
        if (res.rows[0]) {
          inserted.push(mapRowToItem(res.rows[0]));
        } else {
          skippedCount++;
        }
      }
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }

    return { inserted, skippedCount };
  }

  private buildPgUpdateEntries(
    patch: UpdateCatalogItemInput
  ): Array<[string, unknown]> {
    const entries: Array<[string, unknown]> = [];
    if (patch.url !== undefined) entries.push(["url", patch.url]);
    if (patch.normalized_url !== undefined) {
      entries.push(["normalized_url", patch.normalized_url]);
    }
    if (patch.title !== undefined) entries.push(["title", patch.title]);
    if (patch.description !== undefined) {
      entries.push(["description", patch.description]);
    }
    if (patch.image_url !== undefined) entries.push(["image_url", patch.image_url]);
    if (patch.site_name !== undefined) entries.push(["site_name", patch.site_name]);
    if (patch.source_type !== undefined) {
      entries.push(["source_type", patch.source_type]);
    }
    if (patch.category !== undefined) entries.push(["category", patch.category]);
    if (patch.platform !== undefined) entries.push(["platform", patch.platform]);
    if (patch.tags !== undefined) {
      entries.push(["tags", JSON.stringify(patch.tags)]);
    }
    if (patch.extra_links !== undefined) {
      entries.push(["extra_links", JSON.stringify(patch.extra_links)]);
    }
    if (patch.status !== undefined) entries.push(["status", patch.status]);
    if (patch.rating !== undefined) {
      entries.push(["rating", Math.max(0, Math.min(5, Number(patch.rating)))]);
    }
    if (patch.is_favorite !== undefined) {
      entries.push(["is_favorite", Boolean(patch.is_favorite)]);
    }
    if (patch.notes !== undefined) entries.push(["notes", patch.notes]);
    if (patch.sender !== undefined) entries.push(["sender", patch.sender]);
    if (patch.sent_at !== undefined) entries.push(["sent_at", patch.sent_at]);
    if (patch.original_message !== undefined) {
      entries.push(["original_message", patch.original_message]);
    }
    if (patch.price_info !== undefined) entries.push(["price_info", patch.price_info]);
    if (patch.title_id !== undefined) entries.push(["title_id", patch.title_id]);
    if (patch.file_size !== undefined) entries.push(["file_size", patch.file_size]);
    if (patch.metadata_status !== undefined) {
      entries.push(["metadata_status", patch.metadata_status]);
    }
    if (patch.link_status !== undefined) {
      entries.push(["link_status", patch.link_status]);
    }
    if (patch.link_http_status !== undefined) {
      entries.push(["link_http_status", patch.link_http_status]);
    }
    if (patch.link_error !== undefined) {
      entries.push(["link_error", patch.link_error]);
    }
    if (patch.link_checked_at !== undefined) {
      entries.push(["link_checked_at", patch.link_checked_at]);
    }
    if (patch.broken_reports !== undefined) {
      entries.push([
        "broken_reports",
        Math.max(0, Number(patch.broken_reports) || 0),
      ]);
    }
    return entries;
  }

  async updateItem(
    id: string,
    patch: UpdateCatalogItemInput
  ): Promise<CatalogItem | null> {
    await this.ensureInit();
    const entries = this.buildPgUpdateEntries(patch);
    if (entries.length === 0) return this.getItemById(id);

    entries.push(["updated_at", new Date().toISOString()]);
    const sets = entries.map(([col], i) => `${col} = $${i + 1}`);
    const args = entries.map(([, val]) => val);
    args.push(id);

    const res = await this.pool.query(
      `UPDATE catalog_items SET ${sets.join(", ")} WHERE id = $${args.length} RETURNING *`,
      args
    );
    return res.rows[0] ? mapRowToItem(res.rows[0]) : null;
  }

  async bulkUpdateItems(
    updates: Array<{ id: string; patch: UpdateCatalogItemInput }>
  ): Promise<CatalogItem[]> {
    await this.ensureInit();
    if (updates.length === 0) return [];

    const client = await this.pool.connect();
    const updated: CatalogItem[] = [];
    const now = new Date().toISOString();

    try {
      await client.query("BEGIN");
      for (const { id, patch } of updates) {
        const entries = this.buildPgUpdateEntries(patch);
        if (entries.length === 0) continue;
        entries.push(["updated_at", now]);
        const sets = entries.map(([col], i) => `${col} = $${i + 1}`);
        const args = entries.map(([, val]) => val);
        args.push(id);
        const res = await client.query(
          `UPDATE catalog_items SET ${sets.join(", ")} WHERE id = $${args.length} RETURNING *`,
          args
        );
        if (res.rows[0]) {
          updated.push(mapRowToItem(res.rows[0]));
        }
      }
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }

    return updated;
  }

  async deleteItem(id: string): Promise<boolean> {
    await this.ensureInit();
    const res = await this.pool.query(
      "DELETE FROM catalog_items WHERE id = $1",
      [id]
    );
    return (res.rowCount ?? 0) > 0;
  }

  async bulkDeleteItems(ids: string[]): Promise<number> {
    await this.ensureInit();
    if (ids.length === 0) return 0;
    const res = await this.pool.query(
      "DELETE FROM catalog_items WHERE id = ANY($1::text[])",
      [ids]
    );
    return Number(res.rowCount ?? 0);
  }

  async clearAllItems(): Promise<void> {
    await this.ensureInit();
    await this.pool.query("DELETE FROM catalog_items");
  }

  async getRelatedItems(item: CatalogItem, limit = 6): Promise<CatalogItem[]> {
    await this.ensureInit();
    const safeLimit = Math.min(Math.max(1, limit), 20);
    const clauses: string[] = [];
    const args: unknown[] = [item.id];
    let idx = 2;

    if (item.sender && item.sent_at) {
      clauses.push(`(sender = $${idx++} AND sent_at = $${idx++})`);
      args.push(item.sender, item.sent_at);
    }
    if (item.title_id) {
      clauses.push(`title_id = $${idx++}`);
      args.push(item.title_id);
    }
    if (clauses.length === 0) return [];

    const res = await this.pool.query(
      `SELECT * FROM catalog_items WHERE id != $1 AND ${CATALOG_EXCLUDE_SQL} AND (${clauses.join(" OR ")}) ORDER BY LOWER(title) ASC LIMIT $${idx}`,
      [...args, safeLimit]
    );
    return res.rows.map(mapRowToItem);
  }

  async getPendingMetadataItems(
    ids?: string[],
    limit = 6
  ): Promise<CatalogItem[]> {
    await this.ensureInit();
    const safeLimit = Math.min(Math.max(1, limit), 20);
    if (ids && ids.length > 0) {
      const res = await this.pool.query(
        `SELECT * FROM catalog_items WHERE id = ANY($1::text[]) AND metadata_status = 'pending' LIMIT $2`,
        [ids, safeLimit]
      );
      return res.rows.map(mapRowToItem);
    }
    const res = await this.pool.query(
      `SELECT * FROM catalog_items WHERE metadata_status = 'pending' ORDER BY COALESCE(sent_at, created_at) DESC LIMIT $1`,
      [safeLimit]
    );
    return res.rows.map(mapRowToItem);
  }

  async getItemsForLinkCheck(
    options: LinkCheckQueryOptions
  ): Promise<{ items: CatalogItem[]; remainingCount: number }> {
    await this.ensureInit();
    const safeLimit = Math.min(Math.max(1, Number(options.limit ?? 8)), 50);

    if (options.ids && options.ids.length > 0) {
      const res = await this.pool.query(
        `SELECT * FROM catalog_items WHERE id = ANY($1::text[]) LIMIT $2`,
        [options.ids, safeLimit]
      );
      return {
        items: res.rows.map(mapRowToItem),
        remainingCount: Math.max(0, options.ids.length - res.rows.length),
      };
    }

    const where: string[] = [];
    const args: unknown[] = [];
    let idx = 1;

    if (options.mode === "unchecked") {
      where.push("link_status = 'unknown'");
    } else if (options.mode === "broken") {
      where.push("(link_status IN ('broken', 'warning') OR broken_reports > 0)");
    } else if (options.olderThanIso) {
      where.push(`(link_checked_at IS NULL OR link_checked_at < $${idx++})`);
      args.push(options.olderThanIso);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
    const [countRes, rowsRes] = await Promise.all([
      this.pool.query(
        `SELECT COUNT(*)::int AS cnt FROM catalog_items ${whereSql}`,
        args
      ),
      this.pool.query(
        `SELECT * FROM catalog_items ${whereSql} ORDER BY COALESCE(link_checked_at, '') ASC, COALESCE(sent_at, created_at) DESC LIMIT $${idx}`,
        [...args, safeLimit]
      ),
    ]);

    const total = Number(countRes.rows[0]?.cnt ?? 0);
    return {
      items: rowsRes.rows.map(mapRowToItem),
      remainingCount: Math.max(0, total - rowsRes.rows.length),
    };
  }
}

// ============================================================================
// Vercel Blob Repository (Private JSON store via BLOB_READ_WRITE_TOKEN)
// ============================================================================
const BLOB_PATHNAME = "catalog/items.json";
const BLOB_CACHE_TTL_MS = 3000;

class BlobCatalogRepository implements CatalogRepository {
  private cachedItems: CatalogItem[] | null = null;
  private cachedAt = 0;
  private writeQueue: Promise<void> = Promise.resolve();

  private runSerialized<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.writeQueue.then(fn, fn);
    this.writeQueue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  private async loadAll(forceFresh = false): Promise<CatalogItem[]> {
    if (
      !forceFresh &&
      this.cachedItems !== null &&
      Date.now() - this.cachedAt < BLOB_CACHE_TTL_MS
    ) {
      return this.cachedItems;
    }

    try {
      const result = await blobGet(BLOB_PATHNAME, {
        access: "private",
        useCache: false,
      });

      if (!result || result.statusCode !== 200 || !result.stream) {
        this.cachedItems = [];
        this.cachedAt = Date.now();
        return [];
      }

      const raw = await new Response(result.stream).text();
      const parsed = JSON.parse(raw);
      const items: CatalogItem[] = Array.isArray(parsed)
        ? parsed.map((row) => mapRowToItem(row as Record<string, unknown>))
        : [];
      this.cachedItems = items;
      this.cachedAt = Date.now();
      return items;
    } catch (err) {
      if (err instanceof BlobNotFoundError) {
        this.cachedItems = [];
        this.cachedAt = Date.now();
        return [];
      }
      throw err;
    }
  }

  private async saveAll(items: CatalogItem[]): Promise<void> {
    await blobPut(BLOB_PATHNAME, JSON.stringify(items), {
      access: "private",
      allowOverwrite: true,
      addRandomSuffix: false,
      contentType: "application/json",
    });
    this.cachedItems = items;
    this.cachedAt = Date.now();
  }

  private sortItems(
    items: CatalogItem[],
    sort: CatalogQueryParams["sort"]
  ): CatalogItem[] {
    const copy = [...items];
    copy.sort((a, b) => {
      const aDate = a.sent_at || a.created_at;
      const bDate = b.sent_at || b.created_at;
      switch (sort) {
        case "sent_asc":
          return aDate.localeCompare(bDate) || a.created_at.localeCompare(b.created_at);
        case "created_desc":
          return b.created_at.localeCompare(a.created_at);
        case "rating_desc":
          return (
            b.rating - a.rating ||
            (b.is_favorite ? 1 : 0) - (a.is_favorite ? 1 : 0) ||
            bDate.localeCompare(aDate)
          );
        case "title_asc":
          return a.title.toLowerCase().localeCompare(b.title.toLowerCase());
        case "sent_desc":
        default:
          return bDate.localeCompare(aDate) || b.created_at.localeCompare(a.created_at);
      }
    });
    return copy;
  }

  async listItems(params: CatalogQueryParams): Promise<ListItemsResult> {
    const all = await this.loadAll();
    const visibleAll = all.filter((item) => !isHiddenCatalogItem(item));
    const q = params.q?.trim().toLowerCase() ?? "";
    const tagTarget = params.tag?.trim().toLowerCase() ?? "";

    const filtered = visibleAll.filter((item) => {
      if (q) {
        const hay = [
          item.title,
          item.description,
          item.url,
          item.sender ?? "",
          item.original_message ?? "",
          item.title_id ?? "",
          item.tags.join(" "),
          item.extra_links.map((l) => `${l.label} ${l.url}`).join(" "),
        ]
          .join("\n")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (params.category && params.category !== "all" && item.category !== params.category) {
        return false;
      }
      if (params.platform && params.platform !== "all" && item.platform !== params.platform) {
        return false;
      }
      if (params.status && params.status !== "all" && item.status !== params.status) {
        return false;
      }
      if (params.link_status && params.link_status !== "all") {
        if (params.link_status === "reported") {
          if (item.link_status !== "broken" && item.broken_reports <= 0) {
            return false;
          }
        } else if (item.link_status !== params.link_status) {
          return false;
        }
      }
      if (params.sender && params.sender !== "all" && item.sender !== params.sender) {
        return false;
      }
      if (params.source_type && params.source_type !== "all" && item.source_type !== params.source_type) {
        return false;
      }
      if (params.favorite && !item.is_favorite) {
        return false;
      }
      if (tagTarget && tagTarget !== "all") {
        if (!item.tags.some((t) => t.toLowerCase() === tagTarget)) {
          return false;
        }
      }
      return true;
    });

    const sorted = this.sortItems(filtered, params.sort);
    const page = Math.max(1, Number(params.page ?? 1));
    const limit = Math.min(Math.max(1, Number(params.limit ?? 48)), 500);
    const offset = (page - 1) * limit;
    const paged = sorted.slice(offset, offset + limit);

    return {
      items: paged,
      totalFiltered: sorted.length,
      page,
      limit,
      hasMore: offset + paged.length < sorted.length,
      facets: buildFacetsFromLightRows(
        visibleAll as unknown as Array<Record<string, unknown>>
      ),
    };
  }

  async listAllItems(): Promise<CatalogItem[]> {
    const all = await this.loadAll();
    return this.sortItems(all, "sent_desc");
  }

  async getItemById(id: string): Promise<CatalogItem | null> {
    const all = await this.loadAll();
    return all.find((item) => item.id === id) ?? null;
  }

  async getExistingNormalizedUrls(urls: string[]): Promise<Set<string>> {
    const all = await this.loadAll();
    const existingSet = new Set(all.map((i) => i.normalized_url));
    const found = new Set<string>();
    for (const u of urls) {
      if (existingSet.has(u)) found.add(u);
    }
    return found;
  }

  async createItem(input: CreateCatalogItemInput): Promise<CatalogItem> {
    return this.runSerialized(async () => {
      const all = await this.loadAll(true);
      const v = prepareCreateValues(input);
      const created = mapRowToItem({
        ...v,
        tags: input.tags ?? [],
        extra_links: input.extra_links ?? [],
      });
      await this.saveAll([created, ...all]);
      return created;
    });
  }

  async bulkCreateItems(
    inputs: CreateCatalogItemInput[]
  ): Promise<{ inserted: CatalogItem[]; skippedCount: number }> {
    if (inputs.length === 0) return { inserted: [], skippedCount: 0 };

    return this.runSerialized(async () => {
      const all = await this.loadAll(true);
      const existing = new Set(all.map((i) => i.normalized_url));
      const inserted: CatalogItem[] = [];
      let skippedCount = 0;

      for (const input of inputs) {
        if (existing.has(input.normalized_url)) {
          skippedCount++;
          continue;
        }
        existing.add(input.normalized_url);
        const v = prepareCreateValues(input);
        inserted.push(
          mapRowToItem({
            ...v,
            tags: input.tags ?? [],
            extra_links: input.extra_links ?? [],
          })
        );
      }

      if (inserted.length > 0) {
        await this.saveAll([...inserted, ...all]);
      }

      return { inserted, skippedCount };
    });
  }

  private applyPatch(
    current: CatalogItem,
    patch: UpdateCatalogItemInput,
    now: string
  ): CatalogItem {
    return {
      ...current,
      ...(patch.url !== undefined ? { url: patch.url } : {}),
      ...(patch.normalized_url !== undefined
        ? { normalized_url: patch.normalized_url }
        : {}),
      ...(patch.title !== undefined ? { title: patch.title } : {}),
      ...(patch.description !== undefined
        ? { description: patch.description }
        : {}),
      ...(patch.image_url !== undefined ? { image_url: patch.image_url } : {}),
      ...(patch.site_name !== undefined ? { site_name: patch.site_name } : {}),
      ...(patch.source_type !== undefined
        ? { source_type: patch.source_type }
        : {}),
      ...(patch.category !== undefined ? { category: patch.category } : {}),
      ...(patch.platform !== undefined ? { platform: patch.platform } : {}),
      ...(patch.tags !== undefined ? { tags: patch.tags } : {}),
      ...(patch.extra_links !== undefined
        ? { extra_links: patch.extra_links }
        : {}),
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.rating !== undefined
        ? { rating: Math.max(0, Math.min(5, Number(patch.rating))) }
        : {}),
      ...(patch.is_favorite !== undefined
        ? { is_favorite: Boolean(patch.is_favorite) }
        : {}),
      ...(patch.notes !== undefined ? { notes: patch.notes } : {}),
      ...(patch.sender !== undefined ? { sender: patch.sender } : {}),
      ...(patch.sent_at !== undefined ? { sent_at: patch.sent_at } : {}),
      ...(patch.original_message !== undefined
        ? { original_message: patch.original_message }
        : {}),
      ...(patch.price_info !== undefined
        ? { price_info: patch.price_info }
        : {}),
      ...(patch.title_id !== undefined ? { title_id: patch.title_id } : {}),
      ...(patch.file_size !== undefined ? { file_size: patch.file_size } : {}),
      ...(patch.metadata_status !== undefined
        ? { metadata_status: patch.metadata_status }
        : {}),
      ...(patch.link_status !== undefined
        ? { link_status: patch.link_status }
        : {}),
      ...(patch.link_http_status !== undefined
        ? { link_http_status: patch.link_http_status }
        : {}),
      ...(patch.link_error !== undefined
        ? { link_error: patch.link_error }
        : {}),
      ...(patch.link_checked_at !== undefined
        ? { link_checked_at: patch.link_checked_at }
        : {}),
      ...(patch.broken_reports !== undefined
        ? { broken_reports: Math.max(0, Number(patch.broken_reports) || 0) }
        : {}),
      updated_at: now,
    };
  }

  async updateItem(
    id: string,
    patch: UpdateCatalogItemInput
  ): Promise<CatalogItem | null> {
    return this.runSerialized(async () => {
      const all = await this.loadAll(true);
      const idx = all.findIndex((i) => i.id === id);
      if (idx === -1) return null;

      if (
        patch.normalized_url &&
        all.some(
          (other, otherIdx) =>
            otherIdx !== idx && other.normalized_url === patch.normalized_url
        )
      ) {
        const err = new Error("Já existe outro item com esta URL no catálogo.");
        (err as Error & { code?: string }).code = "DUPLICATE_URL";
        throw err;
      }

      const updated = this.applyPatch(
        all[idx],
        patch,
        new Date().toISOString()
      );
      const nextAll = [...all];
      nextAll[idx] = updated;
      await this.saveAll(nextAll);
      return updated;
    });
  }

  async bulkUpdateItems(
    updates: Array<{ id: string; patch: UpdateCatalogItemInput }>
  ): Promise<CatalogItem[]> {
    if (updates.length === 0) return [];
    return this.runSerialized(async () => {
      const all = await this.loadAll(true);
      const updateMap = new Map(updates.map((u) => [u.id, u.patch]));
      const now = new Date().toISOString();
      const updatedItems: CatalogItem[] = [];

      const nextAll = all.map((item) => {
        const patch = updateMap.get(item.id);
        if (!patch) return item;
        const next = this.applyPatch(item, patch, now);
        updatedItems.push(next);
        return next;
      });

      if (updatedItems.length > 0) {
        await this.saveAll(nextAll);
      }
      return updatedItems;
    });
  }

  async deleteItem(id: string): Promise<boolean> {
    return this.runSerialized(async () => {
      const all = await this.loadAll(true);
      const nextAll = all.filter((i) => i.id !== id);
      if (nextAll.length === all.length) return false;
      await this.saveAll(nextAll);
      return true;
    });
  }

  async bulkDeleteItems(ids: string[]): Promise<number> {
    if (ids.length === 0) return 0;
    return this.runSerialized(async () => {
      const idSet = new Set(ids);
      const all = await this.loadAll(true);
      const nextAll = all.filter((i) => !idSet.has(i.id));
      const deletedCount = all.length - nextAll.length;
      if (deletedCount > 0) {
        await this.saveAll(nextAll);
      }
      return deletedCount;
    });
  }

  async clearAllItems(): Promise<void> {
    await this.runSerialized(async () => {
      await this.saveAll([]);
    });
  }

  async getRelatedItems(item: CatalogItem, limit = 6): Promise<CatalogItem[]> {
    const all = await this.loadAll();
    const safeLimit = Math.min(Math.max(1, limit), 20);
    return all
      .filter((other) => {
        if (other.id === item.id || isHiddenCatalogItem(other)) return false;
        const sameMessage =
          Boolean(item.sender && item.sent_at) &&
          other.sender === item.sender &&
          other.sent_at === item.sent_at;
        const sameTitleId =
          Boolean(item.title_id) && other.title_id === item.title_id;
        return sameMessage || sameTitleId;
      })
      .sort((a, b) => a.title.toLowerCase().localeCompare(b.title.toLowerCase()))
      .slice(0, safeLimit);
  }

  async getPendingMetadataItems(
    ids?: string[],
    limit = 6
  ): Promise<CatalogItem[]> {
    const all = await this.loadAll();
    const safeLimit = Math.min(Math.max(1, limit), 20);
    const idSet = ids && ids.length > 0 ? new Set(ids) : null;
    const pending = all.filter(
      (i) => i.metadata_status === "pending" && (!idSet || idSet.has(i.id))
    );
    return this.sortItems(pending, "sent_desc").slice(0, safeLimit);
  }

  async getItemsForLinkCheck(
    options: LinkCheckQueryOptions
  ): Promise<{ items: CatalogItem[]; remainingCount: number }> {
    const all = await this.loadAll();
    const safeLimit = Math.min(Math.max(1, Number(options.limit ?? 8)), 50);

    if (options.ids && options.ids.length > 0) {
      const idSet = new Set(options.ids);
      const matched = all.filter((i) => idSet.has(i.id));
      const items = matched.slice(0, safeLimit);
      return {
        items,
        remainingCount: Math.max(0, matched.length - items.length),
      };
    }

    const matched = all.filter((item) => {
      if (options.mode === "unchecked") {
        return item.link_status === "unknown";
      }
      if (options.mode === "broken") {
        return (
          item.link_status === "broken" ||
          item.link_status === "warning" ||
          item.broken_reports > 0
        );
      }
      if (options.olderThanIso) {
        return !item.link_checked_at || item.link_checked_at < options.olderThanIso;
      }
      return true;
    });

    matched.sort((a, b) => {
      const aChecked = a.link_checked_at ?? "";
      const bChecked = b.link_checked_at ?? "";
      if (aChecked !== bChecked) return aChecked.localeCompare(bChecked);
      return (b.sent_at || b.created_at).localeCompare(a.sent_at || a.created_at);
    });

    const items = matched.slice(0, safeLimit);
    return {
      items,
      remainingCount: Math.max(0, matched.length - items.length),
    };
  }
}

let cachedRepo: CatalogRepository | null = null;

export function getDb(): CatalogRepository {
  if (cachedRepo) return cachedRepo;

  const pgUrl = process.env.DATABASE_URL?.trim();
  if (
    pgUrl &&
    (pgUrl.startsWith("postgres://") || pgUrl.startsWith("postgresql://"))
  ) {
    cachedRepo = new PostgresCatalogRepository(pgUrl);
  } else if (process.env.BLOB_READ_WRITE_TOKEN?.trim()) {
    cachedRepo = new BlobCatalogRepository();
  } else {
    const sqlitePath =
      process.env.SQLITE_PATH?.trim() ||
      path.join(process.cwd(), "data", "catalog.db");
    cachedRepo = new SqliteCatalogRepository(sqlitePath);
  }
  return cachedRepo;
}
