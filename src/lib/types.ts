export type SourceType =
  | "steam"
  | "epic"
  | "itch"
  | "gog"
  | "playstation"
  | "xbox"
  | "nintendo"
  | "nuuvem"
  | "download"
  | "video"
  | "promo"
  | "other";

export type ItemStatus = "backlog" | "playing" | "completed" | "dropped";

export type MetadataStatus = "pending" | "fetched" | "failed" | "manual";

export type LinkHealthStatus = "unknown" | "ok" | "broken" | "warning";

export type ExtraLinkKind =
  | "part"
  | "dlc"
  | "update"
  | "patch"
  | "backport"
  | "dub"
  | "mirror"
  | "other";

export type SortOption =
  | "sent_desc"
  | "sent_asc"
  | "created_desc"
  | "rating_desc"
  | "title_asc";

export interface ExtraLink {
  label: string;
  url: string;
  kind?: ExtraLinkKind;
  link_status?: LinkHealthStatus;
  link_error?: string | null;
  link_checked_at?: string | null;
}

export interface CatalogItem {
  id: string;
  url: string;
  normalized_url: string;
  title: string;
  description: string;
  image_url: string | null;
  site_name: string;
  source_type: SourceType;
  category: string;
  platform: string;
  tags: string[];
  extra_links: ExtraLink[];
  status: ItemStatus;
  rating: number;
  is_favorite: boolean;
  notes: string;
  sender: string | null;
  sent_at: string | null;
  original_message: string | null;
  price_info: string | null;
  title_id: string | null;
  file_size: string | null;
  metadata_status: MetadataStatus;
  link_status: LinkHealthStatus;
  link_http_status: number | null;
  link_error: string | null;
  link_checked_at: string | null;
  broken_reports: number;
  created_at: string;
  updated_at: string;
}

export interface ParsedLinkEntry {
  url: string;
  normalized_url: string;
  title: string;
  site_name: string;
  source_type: SourceType;
  category: string;
  platform: string;
  tags: string[];
  extra_links: ExtraLink[];
  sender: string | null;
  sent_at: string | null;
  original_message: string;
  title_id: string | null;
  file_size: string | null;
  alreadyExists?: boolean;
}

export interface CatalogFacets {
  totalCount: number;
  favoritesCount: number;
  pendingMetadataCount: number;
  statusCounts: Record<ItemStatus, number>;
  linkHealthCounts: Record<LinkHealthStatus, number>;
  reportedLinksCount: number;
  categories: Array<{ value: string; count: number }>;
  platforms: Array<{ value: string; count: number }>;
  senders: Array<{ value: string; count: number }>;
  tags: Array<{ value: string; count: number }>;
  sources: Array<{ value: SourceType; count: number }>;
}

export interface CatalogQueryParams {
  q?: string;
  category?: string;
  platform?: string;
  status?: string;
  link_status?: string;
  sender?: string;
  tag?: string;
  source_type?: string;
  favorite?: boolean;
  sort?: SortOption;
  page?: number;
  limit?: number;
}

export interface ListItemsResult {
  items: CatalogItem[];
  totalFiltered: number;
  page: number;
  limit: number;
  hasMore: boolean;
  facets: CatalogFacets;
}

export const STATUS_LABELS: Record<ItemStatus, string> = {
  backlog: "Quero jogar",
  playing: "Jogando",
  completed: "Zerado",
  dropped: "Abandonado",
};

export const STATUS_COLORS: Record<ItemStatus, string> = {
  backlog: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
  playing: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  completed: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  dropped: "bg-slate-500/15 text-slate-300 border-slate-500/30",
};

export const LINK_HEALTH_LABELS: Record<LinkHealthStatus, string> = {
  unknown: "Não verificado",
  ok: "Online",
  broken: "Link quebrado",
  warning: "Verificar manualmente",
};

export const LINK_HEALTH_COLORS: Record<LinkHealthStatus, string> = {
  unknown: "bg-slate-500/15 text-slate-300 border-slate-500/30",
  ok: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  broken: "bg-rose-500/20 text-rose-300 border-rose-500/40",
  warning: "bg-amber-500/15 text-amber-300 border-amber-500/35",
};

export const EXTRA_LINK_KIND_LABELS: Record<ExtraLinkKind, string> = {
  part: "Parte",
  dlc: "DLC",
  update: "Update",
  patch: "Patch",
  backport: "Backport",
  dub: "Dublagem",
  mirror: "Outra fonte",
  other: "Link extra",
};

export const EXTRA_LINK_KIND_COLORS: Record<ExtraLinkKind, string> = {
  part: "bg-indigo-500/15 text-indigo-300 border-indigo-500/35",
  dlc: "bg-purple-500/20 text-purple-200 border-purple-400/40",
  update: "bg-cyan-500/20 text-cyan-200 border-cyan-400/40",
  patch: "bg-sky-500/20 text-sky-200 border-sky-400/40",
  backport: "bg-amber-500/20 text-amber-200 border-amber-400/40",
  dub: "bg-teal-500/20 text-teal-200 border-teal-400/40",
  mirror: "bg-emerald-500/20 text-emerald-200 border-emerald-400/40",
  other: "bg-slate-500/15 text-slate-300 border-slate-500/30",
};

export const CATEGORY_OPTIONS = [
  "Ação",
  "Aventura",
  "RPG",
  "Luta",
  "Tiro / FPS",
  "Terror",
  "Esportes",
  "Corrida",
  "Plataforma",
  "Estratégia",
  "Simulação",
  "Puzzle",
  "Indie",
  "Jogo",
  "Download / ROM",
  "Loja / Catálogo",
  "Mod / Ferramenta",
  "Promoção",
  "Vídeo / Gameplay",
  "Outro",
] as const;

export const PLATFORM_OPTIONS = [
  "PS5",
  "PS4",
  "PS3",
  "Nintendo Switch",
  "PC",
  "PC / Steam",
  "PC / Epic",
  "Mobile",
  "Emulador / Retrô",
  "Multiplataforma",
  "Outro",
] as const;

export const SOURCE_META: Record<
  SourceType,
  { label: string; badgeClass: string; gradientClass: string }
> = {
  steam: {
    label: "Steam",
    badgeClass: "bg-sky-500/20 text-sky-300 border-sky-400/30",
    gradientClass: "from-sky-900/90 via-slate-900 to-indigo-950",
  },
  epic: {
    label: "Epic Games",
    badgeClass: "bg-zinc-500/25 text-zinc-200 border-zinc-400/30",
    gradientClass: "from-zinc-800 via-neutral-900 to-slate-950",
  },
  itch: {
    label: "itch.io",
    badgeClass: "bg-rose-500/20 text-rose-300 border-rose-400/30",
    gradientClass: "from-rose-950 via-slate-900 to-pink-950",
  },
  gog: {
    label: "GOG",
    badgeClass: "bg-purple-500/20 text-purple-300 border-purple-400/30",
    gradientClass: "from-purple-950 via-slate-900 to-fuchsia-950",
  },
  playstation: {
    label: "PlayStation",
    badgeClass: "bg-blue-500/20 text-blue-300 border-blue-400/30",
    gradientClass: "from-blue-950 via-slate-900 to-indigo-950",
  },
  xbox: {
    label: "Xbox",
    badgeClass: "bg-green-500/20 text-green-300 border-green-400/30",
    gradientClass: "from-green-950 via-slate-900 to-emerald-950",
  },
  nintendo: {
    label: "Nintendo",
    badgeClass: "bg-red-500/20 text-red-300 border-red-400/30",
    gradientClass: "from-red-950 via-slate-900 to-rose-950",
  },
  nuuvem: {
    label: "Nuuvem",
    badgeClass: "bg-cyan-500/20 text-cyan-300 border-cyan-400/30",
    gradientClass: "from-cyan-950 via-slate-900 to-sky-950",
  },
  download: {
    label: "Download",
    badgeClass: "bg-emerald-500/20 text-emerald-300 border-emerald-400/30",
    gradientClass: "from-emerald-950 via-slate-900 to-teal-950",
  },
  video: {
    label: "Vídeo",
    badgeClass: "bg-red-500/20 text-red-300 border-red-400/30",
    gradientClass: "from-red-950 via-zinc-900 to-orange-950",
  },
  promo: {
    label: "Promoção",
    badgeClass: "bg-amber-500/20 text-amber-300 border-amber-400/30",
    gradientClass: "from-amber-950 via-slate-900 to-orange-950",
  },
  other: {
    label: "Link",
    badgeClass: "bg-violet-500/20 text-violet-300 border-violet-400/30",
    gradientClass: "from-indigo-950 via-slate-900 to-violet-950",
  },
};
