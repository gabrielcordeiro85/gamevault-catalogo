import { GAME_GENRE_CATEGORIES } from "./genre-classifier";
import {
  cleanGameTitle,
  isGenericHosterTitle,
  isNoiseOrConversationalLine,
  isTitleIdOnlyTitle,
} from "./url-utils";

export interface AiLinkAnalysisInput {
  url: string;
  siteName?: string;
  currentTitle?: string;
  titleId?: string | null;
  originalMessage?: string | null;
  pageTitle?: string | null;
  pageDescription?: string | null;
  domSnippet?: string | null;
}

export interface AiLinkAnalysisResult {
  title: string | null;
  platform: string | null;
  title_id: string | null;
  category: string | null;
  tags: string[];
}

const VALID_PLATFORMS = new Set([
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
]);

export function isAiEnrichmentConfigured(): boolean {
  return Boolean(
    process.env.GEMINI_API_KEY?.trim() ||
      process.env.OPENAI_API_KEY?.trim() ||
      process.env.AI_GATEWAY_API_KEY?.trim()
  );
}

function buildPrompt(input: AiLinkAnalysisInput): string {
  const payload = {
    url: input.url,
    site_name: input.siteName ?? null,
    current_title: input.currentTitle ?? null,
    title_id: input.titleId ?? null,
    whatsapp_message: input.originalMessage?.slice(0, 600) ?? null,
    page_title: input.pageTitle?.slice(0, 200) ?? null,
    page_description: input.pageDescription?.slice(0, 350) ?? null,
    dom_snippet: input.domSnippet?.slice(0, 500) ?? null,
  };

  return [
    "Você analisa links de um catálogo de jogos compartilhados no WhatsApp.",
    "Extraia o nome limpo do jogo e metadados a partir da URL, mensagem e HTML.",
    "Regras obrigatórias:",
    "1. Retorne APENAS JSON válido no formato: {\"title\": string|null, \"platform\": string|null, \"title_id\": string|null, \"category\": string|null, \"tags\": string[]}.",
    "2. Em 'title', coloque SOMENTE o nome oficial e legível do jogo (ex.: 'Mortal Kombat 1', 'Tekken 8 Ultimate Edition', 'Street Fighter 6', 'The Legend of Zelda: Breath of the Wild'). Preserve edições relevantes (Ultimate Edition, Deluxe, GOTY, Complete Edition, Director's Cut) e indicação curta de DLC/Update/Backport/Dublagem quando aplicável.",
    "3. NUNCA retorne nomes crus de arquivo, códigos de pacote da PSN (EP0102-PPSA07570_00-...), números de versão isolados ([01.005.001]), siglas crípticas sem expandir (MK1=Mortal Kombat 1, MK11=Mortal Kombat 11, SF6=Street Fighter 6, BOTW=The Legend of Zelda: Breath of the Wild, TOTK=The Legend of Zelda: Tears of the Kingdom, OBTS=Orbitals, MTF=Mario Tennis Fever, SMO=Super Mario Odyssey), extensões (.pkg, .fpkg, .exfat, .zstd, .lz4, .rar, .zip), tamanhos (GB/MB), nomes de hoster ou códigos de release (MJL, RJF, A0100, V3).",
    "4. Se houver um Title ID de PlayStation (PPSAxxxxx, CUSAxxxxx, BLUSxxxxx, BLESxxxxx), use seu conhecimento para identificar o nome real do jogo. NUNCA retorne apenas o Title ID como 'title'.",
    "5. Se não for possível identificar o jogo com segurança, retorne \"title\": null.",
    "6. Em 'platform', use apenas um destes valores: PS5, PS4, PS3, Nintendo Switch, PC, PC / Steam, PC / Epic, Mobile, Emulador / Retrô. Se for link de download/PlayStation e não houver menção explícita a PS4, PS3, Switch ou PC, use \"PS5\".",
    "7. Em 'title_id', extraia o código PPSAxxxxx/CUSAxxxxx/BLUSxxxxx/BLESxxxxx se houver, senão null.",
    "8. Em 'category', classifique o gênero do jogo usando EXATAMENTE um destes valores (ou null se não souber): Ação, Aventura, RPG, Luta, Tiro / FPS, Terror, Esportes, Corrida, Plataforma, Estratégia, Simulação, Puzzle, Indie.",
    "9. Em 'tags', inclua a extensão/formato do arquivo se aparecer na URL, título ou mensagem (use exatamente: 'exfat', 'fpkg', 'pkg', 'zstd', 'lz4' quando aplicável).",
    `Dados: ${JSON.stringify(payload)}`,
  ].join("\n");
}

function parseJsonResponse(rawText: string): AiLinkAnalysisResult | null {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return null;

  try {
    const parsed = JSON.parse(jsonMatch[0]) as {
      title?: unknown;
      platform?: unknown;
      title_id?: unknown;
      category?: unknown;
      tags?: unknown;
    };

    let title: string | null = null;
    if (typeof parsed.title === "string") {
      const candidate = cleanGameTitle(parsed.title.trim());
      if (
        candidate.length >= 2 &&
        candidate.length <= 120 &&
        !isGenericHosterTitle(candidate) &&
        !isNoiseOrConversationalLine(candidate) &&
        !isTitleIdOnlyTitle(candidate)
      ) {
        title = candidate;
      }
    }

    const platform =
      typeof parsed.platform === "string" &&
      VALID_PLATFORMS.has(parsed.platform.trim())
        ? parsed.platform.trim()
        : null;

    const title_id =
      typeof parsed.title_id === "string" &&
      /^(?:PPSA|CUSA|BLUS|BLES|NPUB|NPEB|BCUS|BCES)\d{5}$/i.test(
        parsed.title_id.trim()
      )
        ? parsed.title_id.trim().toUpperCase()
        : null;

    const tags = Array.isArray(parsed.tags)
      ? parsed.tags
          .filter((t): t is string => typeof t === "string")
          .map((t) => t.trim().toLowerCase())
          .filter((t) => t.length >= 2 && t.length <= 24)
          .slice(0, 6)
      : [];

    const category =
      typeof parsed.category === "string" &&
      GAME_GENRE_CATEGORIES.has(parsed.category.trim())
        ? parsed.category.trim()
        : null;

    if (!title && !platform && !title_id && !category && tags.length === 0) {
      return null;
    }

    return { title, platform, title_id, category, tags };
  } catch {
    return null;
  }
}

export async function extractGameMetadataWithAI(
  input: AiLinkAnalysisInput
): Promise<AiLinkAnalysisResult | null> {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const openaiKey =
    process.env.OPENAI_API_KEY?.trim() ||
    process.env.AI_GATEWAY_API_KEY?.trim();

  if (!geminiKey && !openaiKey) {
    return null;
  }

  const prompt = buildPrompt(input);

  if (geminiKey) {
    const models = process.env.AI_MODEL?.trim()
      ? [process.env.AI_MODEL.trim()]
      : ["gemini-2.5-flash", "gemini-2.0-flash"];

    for (const model of models) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
          {
            method: "POST",
            signal: AbortSignal.timeout(6000),
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: {
                temperature: 0.1,
                responseMimeType: "application/json",
              },
            }),
          }
        );
        if (res.ok) {
          const json = (await res.json()) as {
            candidates?: Array<{
              content?: { parts?: Array<{ text?: string }> };
            }>;
          };
          const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
          if (text) {
            const parsed = parseJsonResponse(text);
            if (parsed) return parsed;
          }
        }
      } catch {
        // try next model or fall through
      }
    }
  }

  if (openaiKey) {
    try {
      const isGateway = Boolean(
        !process.env.OPENAI_API_KEY?.trim() &&
          process.env.AI_GATEWAY_API_KEY?.trim()
      );
      const baseUrl =
        process.env.AI_BASE_URL?.trim() ||
        (isGateway
          ? "https://ai-gateway.vercel.sh/v1"
          : "https://api.openai.com/v1");
      const model =
        process.env.AI_MODEL?.trim() ||
        (isGateway ? "openai/gpt-4o-mini" : "gpt-4o-mini");

      const res = await fetch(`${baseUrl.replace(/\/+$/, "")}/chat/completions`, {
        method: "POST",
        signal: AbortSignal.timeout(6000),
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.1,
          response_format: { type: "json_object" },
          messages: [{ role: "user", content: prompt }],
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const text = json.choices?.[0]?.message?.content;
        if (text) {
          return parseJsonResponse(text);
        }
      }
    } catch {
      return null;
    }
  }

  return null;
}
