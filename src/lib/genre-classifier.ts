export type GameGenreCategory =
  | "Ação"
  | "Aventura"
  | "RPG"
  | "Luta"
  | "Tiro / FPS"
  | "Terror"
  | "Esportes"
  | "Corrida"
  | "Plataforma"
  | "Estratégia"
  | "Simulação"
  | "Puzzle"
  | "Indie";

export const GAME_GENRE_CATEGORIES = new Set<string>([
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
]);

const GENRE_RULES: Array<{ category: GameGenreCategory; pattern: RegExp }> = [
  {
    category: "Luta",
    pattern:
      /\b(?:mortal\s+kombat|tekken|street\s+fighter|king\s+of\s+fighters|kof\b|wwe\b|ufc\b|dragon\s+ball\s+(?:fighterz|xenoverse|sparking)|guilty\s+gear|injustice|soulcalibur|virtua\s+fighter|fatal\s+fury|samurai\s+shodown|skullgirls|blazblue|granblue\s+fantasy\s+versus|naruto\s+x?\s*boruto|demon\s+slayer|jojo'?s\s+bizarre|fighting|brawler|luta)\b/i,
  },
  {
    category: "Esportes",
    pattern:
      /\b(?:ea\s+sports\s+fc|fc\s*2[4-9]|fifa\s*\d*|efootball|pes\s*\d{4}|pro\s+evolution|nba\s*2k|madden|mlb\s+the\s+show|nhl\s*\d+|pga\s+tour|topspin|tennis|golf|soccer|football|basketball|baseball|skate\b|tony\s+hawk|riders\s+republic|steep|ao\s+tennis|sports|esporte)\b/i,
  },
  {
    category: "Corrida",
    pattern:
      /\b(?:gran\s+turismo|need\s+for\s+speed|nfs\b|forza|f1\s*\d*|formula\s+1|motogp|wrc\b|dirt\s*(?:rally|\d)|grid\b|the\s+crew|burnout|asphalt|sonic\s+(?:racing|team\s+racing)|crash\s+team\s+racing|kart|hot\s+wheels|ride\s*\d|assetto\s+corsa|project\s+cars|snowrunner|mudrunner|wreckfest|racing|corrida)\b/i,
  },
  {
    category: "Terror",
    pattern:
      /\b(?:resident\s+evil|silent\s+hill|outlast|alan\s+wake|dead\s+space|until\s+dawn|the\s+quarry|dark\s+pictures|amnesia|layers\s+of\s+fear|alien:\s*isolation|dying\s+light|evil\s+within|little\s+nightmares|five\s+nights|fnaf\b|fatal\s+frame|tormented\s+souls|signalis|phasmophobia|madison|visage|blair\s+witch|survival\s+horror|horror|terror)\b/i,
  },
  {
    category: "Tiro / FPS",
    pattern:
      /\b(?:call\s+of\s+duty|black\s+ops|modern\s+warfare|battlefield|doom\b|wolfenstein|metro\s+(?:exodus|2033|last\s+light)|halo\b|far\s+cry|borderlands|tiny\s+tina|sniper\s+elite|sniper\s+ghost|rainbow\s+six|ghost\s+recon|the\s+division|titanfall|bioshock|crysis|robocop:\s*rogue|payday|insurgency|hell\s+let\s+loose|ready\s+or\s+not|serious\s+sam|quak[e]|black\b|first-person\s+shooter|shooter|fps)\b/i,
  },
  {
    category: "RPG",
    pattern:
      /\b(?:elden\s+ring|dark\s+souls|bloodborne|demon'?s\s+souls|final\s+fantasy|persona\s*\d|metaphor:\s*refantazio|shin\s+megami|dragon\s+quest|baldur'?s\s+gate|divinity:\s*original\s+sin|witcher|cyberpunk\s*2077|skyrim|oblivion|elder\s+scrolls|fallout|starfield|diablo|path\s+of\s+exile|nioh|lies\s+of\s+p|monster\s+hunter|yakuza|like\s+a\s+dragon|atelier|tales\s+of|octopath|clair\s+obscur|avowed|mass\s+effect|dragon\s+age|kingdom\s+hearts|hogwarts\s+legacy|mount\s*&\s*blade|kingdom\s+come|dragons?\s+dogma|genshin|honkai|zenless|role-playing|action\s+rpg|jrpg|rpg)\b/i,
  },
  {
    category: "Plataforma",
    pattern:
      /\b(?:mario|sonic\b|sackboy|astro\s*bot|astro'?s\s+playroom|crash\s+bandicoot|spyro|ratchet\s*&\s*clank|rayman|hollow\s+knight|silksong|celeste|ori\s+and|mega\s+man|cuphead|klonoa|pac-man|spongebob|yooka|hat\s+in\s+time|littlebigplanet|tearaway|platformer|plataforma)\b/i,
  },
  {
    category: "Estratégia",
    pattern:
      /\b(?:civilization|xcom|age\s+of\s+empires|age\s+of\s+mythology|total\s+war|stellaris|crusader\s+kings|frostpunk|cities:\s*skylines|tropico|company\s+of\s+heroes|desperados|shadow\s+tactics|commandos|anno\s+\d+|command\s*&\s*conquer|slay\s+the\s+spire|balatro|inscryption|darkest\s+dungeon|strategy|tactical|estrat[ée]gia)\b/i,
  },
  {
    category: "Simulação",
    pattern:
      /\b(?:simulator|simulador|farming\s+sim|flight\s+sim|truck\s+driver|euro\s+truck|train\s+sim|car\s+mechanic|powerwash|house\s+flipper|the\s+sims|planet\s+coaster|planet\s+zoo|two\s+point|jurassic\s+world\s+evolution|construction\s+sim|fishing|hunting|pc\s+building|simulation|simula[çc][ãa]o)\b/i,
  },
  {
    category: "Puzzle",
    pattern:
      /\b(?:tetris|portal\b|talos\s+principle|the\s+witness|cocoon|inside\b|limbo\b|superliminal|unpacking|it\s+takes\s+two|split\s+fiction|brothers:\s*a\s+tale|human\s+fall\s+flat|overcooked|moving\s+out|lego\b|puzzle|quebra-cabe[çc]a)\b/i,
  },
  {
    category: "Aventura",
    pattern:
      /\b(?:zelda|uncharted|tomb\s+raider|last\s+of\s+us|red\s+dead|grand\s+theft\s+auto|gta\b|assassin'?s\s+creed|horizon\s+(?:zero|forbidden)|ghost\s+of\s+(?:tsushima|yotei)|death\s+stranding|spider-man|batman|indiana\s+jones|star\s+wars\s+jedi|star\s+wars\s+outlaws|kena:|plague\s+tale|life\s+is\s+strange|detroit:\s*become|heavy\s+rain|beyond:\s*two|stray\b|alan\s+wake|hellblade|mafia\b|watch\s+dogs|sleeping\s+dogs|adventure|aventura)\b/i,
  },
  {
    category: "Ação",
    pattern:
      /\b(?:god\s+of\s+war|devil\s+may\s+cry|bayonetta|sekiro|black\s+myth|ninja\s+gaiden|stellar\s+blade|hades\b|metal\s+gear|hitman|saints\s+row|just\s+cause|control\b|returnal|armored\s+core|dynasty\s+warriors|samurai\s+warriors|warriors\s+orochi|sifu\b|ghostrunner|max\s+payne|scarface|manhunt|action|a[çc][ãa]o|hack\s+and\s+slash|beat\s+'?em\s+up)\b/i,
  },
  {
    category: "Indie",
    pattern:
      /\b(?:stardew\s+valley|dead\s+cells|vampire\s+survivors|tunic\b|enter\s+the\s+gungeon|binding\s+of\s+isaac|undertale|deltarune|dave\s+the\s+diver|cult\s+of\s+the\s+lamb|dredge\b|indie)\b/i,
  },
];

const STEAM_GENRE_MAP: Record<string, GameGenreCategory> = {
  action: "Ação",
  "ação": "Ação",
  adventure: "Aventura",
  aventura: "Aventura",
  rpg: "RPG",
  "role-playing": "RPG",
  fighting: "Luta",
  sports: "Esportes",
  esportes: "Esportes",
  racing: "Corrida",
  corrida: "Corrida",
  strategy: "Estratégia",
  "estratégia": "Estratégia",
  simulation: "Simulação",
  "simulação": "Simulação",
  indie: "Indie",
  casual: "Puzzle",
};

export function mapExternalGenreToCategory(
  rawGenre: string | null | undefined
): GameGenreCategory | null {
  if (!rawGenre) return null;
  const lower = rawGenre.trim().toLowerCase();
  if (STEAM_GENRE_MAP[lower]) return STEAM_GENRE_MAP[lower];
  for (const [k, v] of Object.entries(STEAM_GENRE_MAP)) {
    if (lower.includes(k)) return v;
  }
  return null;
}

export function inferGameGenre(input: {
  title: string;
  description?: string | null;
  tags?: string[];
  currentCategory?: string | null;
}): GameGenreCategory | null {
  if (input.currentCategory && GAME_GENRE_CATEGORIES.has(input.currentCategory)) {
    return input.currentCategory as GameGenreCategory;
  }

  // Keep non-game categories untouched
  if (
    input.currentCategory &&
    ["Loja / Catálogo", "Mod / Ferramenta", "Promoção", "Vídeo / Gameplay"].includes(
      input.currentCategory
    )
  ) {
    return null;
  }

  const titleText = input.title ?? "";
  for (const rule of GENRE_RULES) {
    if (rule.pattern.test(titleText)) {
      return rule.category;
    }
  }

  const combined = `${titleText}\n${input.description ?? ""}\n${(input.tags ?? []).join(" ")}`;
  for (const rule of GENRE_RULES) {
    if (rule.pattern.test(combined)) {
      return rule.category;
    }
  }

  return null;
}
