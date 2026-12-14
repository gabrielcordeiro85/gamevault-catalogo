import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { getDb, type CreateCatalogItemInput } from "@/lib/db";
import { normalizeUrl } from "@/lib/url-utils";

export const dynamic = "force-dynamic";

const SEED_ENTRIES: Array<Omit<CreateCatalogItemInput, "normalized_url">> = [
  {
    url: "https://store.steampowered.com/app/367520/Hollow_Knight/",
    title: "Hollow Knight",
    description:
      "Forje seu caminho em Hollow Knight! Uma aventura de ação clássica em estilo 2D por um vasto mundo interligado.",
    image_url:
      "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/367520/header.jpg",
    site_name: "Steam",
    source_type: "steam",
    category: "Jogo",
    platform: "PC / Steam",
    tags: ["steam", "metroidvania", "indie"],
    status: "completed",
    rating: 5,
    is_favorite: true,
    notes: "Recomendadíssimo pelo grupo, roda liso em qualquer PC.",
    sender: "Gabriel",
    sent_at: "2026-12-10T20:15:00",
    original_message:
      "Galera, quem ainda não jogou Hollow Knight tá em promo na Steam! https://store.steampowered.com/app/367520/Hollow_Knight/",
    price_info: "R$ 46,99",
    metadata_status: "fetched",
  },
  {
    url: "https://lojacanalhenriquelouro.vercel.app/",
    title: "Loja HL Games — Catálogo PS5 / Homebrews",
    description:
      "Loja da comunidade com pacotes PKG, updates, DLCs e homebrews organizados para PS5.",
    image_url: null,
    site_name: "Loja HL Games",
    source_type: "playstation",
    category: "Loja / Catálogo",
    platform: "PS5",
    tags: ["hl-games", "loja", "ps5", "pkg"],
    status: "playing",
    rating: 5,
    is_favorite: true,
    notes: "Atualizada frequentemente com novos ports e correções.",
    sender: "Henrique Louro",
    sent_at: "2026-12-11T15:05:00",
    original_message:
      "https://lojacanalhenriquelouro.vercel.app/ LOJA DE JOGOS DO CANAL",
    metadata_status: "manual",
  },
  {
    url: "https://vikingfile.com/d/yRWNCLQ7RQ/OBTS-%20PPSA99201%20-%20MJL.pkg",
    title: "Orbitals (PKG PS5 — PT-BR)",
    description:
      "Port para PS5 com áudio e legendas em Português do Brasil, ícones DualSense e sem necessidade de Shadowmount.",
    image_url: null,
    site_name: "VikingFile",
    source_type: "download",
    category: "Download / ROM",
    platform: "PS5",
    tags: ["download", "ps5", "pkg", "pt-br"],
    status: "backlog",
    rating: 4,
    is_favorite: false,
    notes: "Importação de saves funcionando.",
    sender: "Henrique Louro",
    sent_at: "2026-12-14T14:10:00",
    original_message:
      "Game : Orbitals\nTitle ID: PPSA99201\nÁudio : Brazilian Portuguese\nLegendas : Brazilian Portuguese\nTamanho : 5.13 GB\nFormato : PKG",
    title_id: "PPSA99201",
    file_size: "5.13 GB",
    metadata_status: "manual",
  },
  {
    url: "https://itch.io/games/free",
    title: "Catálogo de Jogos Gratuitos — itch.io",
    description:
      "Seleção de jogos independentes gratuitos e experimentais para PC e navegador.",
    image_url: null,
    site_name: "itch.io",
    source_type: "itch",
    category: "Indie",
    platform: "PC",
    tags: ["indie", "itch.io", "gratuito"],
    status: "backlog",
    rating: 4,
    is_favorite: false,
    notes: "Ótima fonte para achar jogos curtos para jogar em call.",
    sender: "Lucas",
    sent_at: "2026-12-09T22:40:00",
    original_message:
      "Tem muita coisa boa grátis aqui pro fim de semana: https://itch.io/games/free",
    price_info: "Gratuito",
    metadata_status: "manual",
  },
  {
    url: "https://www.nuuvem.com/br-pt/promo",
    title: "Ofertas da Semana — Nuuvem",
    description:
      "Promoções de chaves oficiais Steam e PC em reais com cupom na Nuuvem.",
    image_url: null,
    site_name: "Nuuvem",
    source_type: "nuuvem",
    category: "Promoção",
    platform: "PC",
    tags: ["nuuvem", "promocao"],
    status: "backlog",
    rating: 4,
    is_favorite: false,
    notes: "",
    sender: "Rafael",
    sent_at: "2026-12-08T18:10:00",
    original_message:
      "Promoção relâmpago na Nuuvem galera: https://www.nuuvem.com/br-pt/promo",
    metadata_status: "manual",
  },
  {
    url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    title: "Guia de Instalação e Configuração — Homebrew",
    description:
      "Vídeo passo a passo enviado no grupo explicando configuração de arquivos e chaves.",
    image_url: null,
    site_name: "YouTube",
    source_type: "video",
    category: "Vídeo / Gameplay",
    platform: "Multiplataforma",
    tags: ["youtube", "guia"],
    status: "completed",
    rating: 5,
    is_favorite: false,
    notes: "",
    sender: "Marcos",
    sent_at: "2026-12-07T11:30:00",
    original_message:
      "Assistam esse vídeo antes de instalar: https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    metadata_status: "manual",
  },
];

export async function POST(request: NextRequest) {
  try {
    const denied = await requireAdmin(request);
    if (denied) return denied;

    const inputs: CreateCatalogItemInput[] = SEED_ENTRIES.map((entry) => ({
      ...entry,
      normalized_url: normalizeUrl(entry.url),
    }));

    const result = await getDb().bulkCreateItems(inputs);
    return NextResponse.json({
      insertedCount: result.inserted.length,
      skippedCount: result.skippedCount,
    });
  } catch (err) {
    console.error("POST /api/seed error:", err);
    return NextResponse.json(
      { error: "Erro ao carregar itens de demonstração." },
      { status: 500 }
    );
  }
}
