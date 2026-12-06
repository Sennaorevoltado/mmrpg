/**
 * Manobra de equipe: o que cada manobra MUDA em status (regras puras, sem Foundry).
 *
 * O Livro Básico (Combate, pp. 38-39) e as expansões descrevem o efeito de cada manobra em texto corrido. Aqui cada manobra
 * (as nove padrão e as 45 por equipe) ganha uma ficha curta do que ela muda em quem participa e paga o custo, que é o que
 * justifica o Foco (ou o Karma) de cada membro:
 *
 *  - `kind`   a categoria da mudança (Edge, Redução de Dano, ação extra, aliado...), mostrada como etiqueta;
 *  - `who`    quem recebe: cada membro que pagou, um membro, os oponentes (a mudança é contra quem age contra a equipe) ou
 *             a cena (um aliado ou reforço que o Narrador põe em campo);
 *  - `lasts`  por quanto tempo vale: a rodada, a batalha, uma hora, até o fim da aventura ou na hora (efeito imediato).
 *
 * O texto de cada uma está no idioma (`MARVEL_MULTIVERSE.TeamManeuver.Status.<chave>`), escrito para este sistema.
 *
 * O que o sistema faz com isso na ativação (`team-maneuver-run.mjs`):
 *  - a Redução de Dano da defensiva padrão é uma alteração de verdade na ficha (`changes`);
 *  - o que dura a rodada ou a batalha e vale para os membros (ou contra quem age contra eles) vira um Efeito Ativo na ficha de
 *    cada membro que pagou, com a descrição, que sai quando a rodada passa ou o combate acaba (`persistent`);
 *  - o resto (aliados, fuga, recuperação, avanço...) é só o cartão do chat: a mesa aplica.
 */
import { specialById, SPECIAL_MANEUVERS } from "./team-maneuvers-catalog.mjs";
import { MANEUVER_LEVELS, MANEUVER_TYPES, maneuverFocusCost, maneuverReduction, normalizeLevel, normalizeType } from "./team-maneuver.mjs";

/** As categorias de mudança (cada uma tem a sua etiqueta em `TeamManeuver.Status.Kind.<categoria>`). */
export const STATUS_KINDS = Object.freeze([
  "edge",
  "reroll",
  "fantastic",
  "reduction",
  "trouble",
  "recovery",
  "revive",
  "karma",
  "action",
  "speed",
  "power",
  "ally",
  "move",
  "condition",
  "retreat",
  "initiative",
  "shared",
  "gear",
  "advance",
  "borrow",
]);

/** Quem recebe a mudança (`TeamManeuver.Status.Who.<quem>`). */
export const STATUS_WHO = Object.freeze(["members", "one", "enemies", "table"]);

/** Por quanto tempo vale (`TeamManeuver.Status.Lasts.<quanto>`). */
export const STATUS_LASTS = Object.freeze(["round", "battle", "hour", "adventure", "instant"]);

/** Como o sistema trata a manobra (`TeamManeuver.Status.Applied.<como>`): altera a ficha, põe um efeito nela ou só avisa no cartão. */
export const STATUS_APPLIED = Object.freeze(["stat", "effect", "card"]);

const members = "members";

/** As nove manobras padrão. A Redução de Dano da defensiva vem de `maneuverReduction`. */
const STANDARD = Object.freeze({
  offensive: {
    1: { kind: "edge", who: members, lasts: "round" },
    2: { kind: "reroll", who: members, lasts: "round" },
    3: { kind: "fantastic", who: members, lasts: "round" },
  },
  defensive: {
    1: { kind: "reduction", who: members, lasts: "round" },
    2: { kind: "reduction", who: members, lasts: "round" },
    3: { kind: "reduction", who: members, lasts: "round" },
  },
  rally: {
    1: { kind: "trouble", who: "enemies", lasts: "round" },
    2: { kind: "recovery", who: members, lasts: "instant" },
    3: { kind: "revive", who: "one", lasts: "instant" },
  },
});

/** As 45 manobras por equipe, pelo id do catálogo. */
export const SPECIAL_STATUS = Object.freeze({
  /* X-Men */
  "alpha-flight-need-a-hand": { kind: "ally", who: "table", lasts: "battle" },
  "exiles-outta-here": { kind: "retreat", who: members, lasts: "instant" },
  "marauders-boarding-action": { kind: "action", who: members, lasts: "round" },
  "new-mutants-lessons-learned": { kind: "advance", who: members, lasts: "adventure" },
  "x-factor-get-a-clue": { kind: "edge", who: members, lasts: "hour" },
  "x-force-gloves-off": { kind: "condition", who: members, lasts: "round" },
  "x-men-instant-comeback": { kind: "revive", who: "one", lasts: "instant" },

  /* Spider-Verse: heróis */
  "clones-no-youre-the-clone": { kind: "trouble", who: "enemies", lasts: "round" },
  "daredevil-neighborhood-heroes": { kind: "speed", who: members, lasts: "round" },
  "deadpool-very-funny": { kind: "power", who: members, lasts: "battle" },
  "fantastic-four-worlds-greatest": { kind: "edge", who: members, lasts: "battle" },
  "human-torch-haul-them-in": { kind: "move", who: members, lasts: "round" },
  "spider-army-summon-spider-help": { kind: "ally", who: "table", lasts: "battle" },
  "spider-society-summon-a-spider-leader": { kind: "ally", who: "table", lasts: "battle" },
  "symbiotes-hive-minding": { kind: "power", who: members, lasts: "battle" },
  "web-warriors-life-and-destiny": { kind: "power", who: members, lasts: "round" },

  /* Spider-Verse: vilões */
  "inheritors-feeding-time": { kind: "power", who: members, lasts: "round" },
  "klyntar-better-together": { kind: "shared", who: members, lasts: "battle" },
  "maggia-our-thing": { kind: "ally", who: "table", lasts: "instant" },
  "sinister-six-all-together-now": { kind: "initiative", who: members, lasts: "battle" },
  "sinister-squadron-mirror-mirror": { kind: "ally", who: "table", lasts: "battle" },

  /* Vingadores: heróis */
  "avengers-once-an-avenger": { kind: "ally", who: "table", lasts: "battle" },
  "champions-reaction-speed": { kind: "action", who: members, lasts: "round" },
  "new-avengers-battle-suit-shuffle": { kind: "gear", who: "one", lasts: "round" },
  "shield-calling-in-big-backup": { kind: "ally", who: "table", lasts: "battle" },
  "thunderbolts-justice-like-lightning": { kind: "karma", who: members, lasts: "instant" },
  "ultimates-1610-the-ultimate-betrayal": { kind: "ally", who: "table", lasts: "battle" },
  "ultimates-616-big-blue-marvel": { kind: "ally", who: "table", lasts: "battle" },
  "ultimates-6160-a-way-out": { kind: "retreat", who: members, lasts: "instant" },
  "west-coast-avengers-sky-cycling": { kind: "gear", who: members, lasts: "instant" },

  /* Vingadores: vilões */
  "black-order-enter-thanos": { kind: "ally", who: "table", lasts: "battle" },
  "dark-avengers-void-where-prohibited": { kind: "ally", who: "table", lasts: "battle" },
  "hydra-cut-off-one-head": { kind: "ally", who: "table", lasts: "instant" },
  "masters-of-evil-zemo-returns": { kind: "ally", who: "table", lasts: "battle" },

  /* Secret Wars: heróis */
  "fantastic-four-the-first-family": { kind: "shared", who: members, lasts: "battle" },
  "fantastic-four-first-steps": { kind: "power", who: members, lasts: "battle" },
  "future-foundation-science": { kind: "edge", who: members, lasts: "battle" },
  "guardians-who-can-it-be-now": { kind: "trouble", who: "enemies", lasts: "round" },
  "illuminati-hard-choices": { kind: "borrow", who: members, lasts: "round" },
  "secret-wars-heroes-all-together-now": { kind: "shared", who: members, lasts: "battle" },
  "thor-corps-krakadoom": { kind: "power", who: members, lasts: "round" },

  /* Secret Wars: vilões */
  "annihilation-wave-swarm": { kind: "shared", who: members, lasts: "round" },
  "cabal-justify-the-means": { kind: "borrow", who: members, lasts: "round" },
  "frightful-four-evil-plan": { kind: "shared", who: members, lasts: "battle" },
  "secret-wars-villains-strange-bedfellows": { kind: "shared", who: members, lasts: "battle" },
});

/** Texto da etiqueta de uma categoria. */
export function statusKindKey(kind) {
  return `MARVEL_MULTIVERSE.TeamManeuver.Status.Kind.${kind}`;
}

/** Texto de quem recebe. */
export function statusWhoKey(who) {
  return `MARVEL_MULTIVERSE.TeamManeuver.Status.Who.${who}`;
}

/** Texto da duração. */
export function statusLastsKey(lasts) {
  return `MARVEL_MULTIVERSE.TeamManeuver.Status.Lasts.${lasts}`;
}

/** Texto de como o sistema trata a manobra. */
export function statusAppliedKey(applied) {
  return `MARVEL_MULTIVERSE.TeamManeuver.Status.Applied.${applied}`;
}

/** Chave do texto do que a manobra muda: a do id (por equipe) ou `<tipo><nível>` (padrão). */
export function statusTextId({ type, level, special = "" }) {
  const entry = specialById(special);
  return entry ? entry.id : `${normalizeType(type)}${normalizeLevel(level)}`;
}

/** Chave do texto do que a manobra muda, no idioma. */
export function statusTextKey(choice) {
  return `MARVEL_MULTIVERSE.TeamManeuver.Status.${statusTextId(choice)}`;
}

/**
 * O que a manobra escolhida muda em status.
 *
 * @param {{type: string, level: number, special?: string}} choice   A escolha da reunião (a manobra por equipe, se houver, vale no lugar de tipo e nível)
 * @returns {null|{
 *   id: string,
 *   special: boolean,
 *   kind: string,
 *   who: string,
 *   lasts: string,
 *   value: number|null,
 *   cost: number,
 *   changes: Array<{key: string, type: string, value: number}>,
 *   persistent: boolean,
 *   applied: "stat"|"effect"|"card"
 * }}  null se não há manobra escolhida (sem tipo).
 *   `persistent`: vira um Efeito Ativo na ficha de cada membro que pagou (dura a rodada ou a batalha e vale para os membros
 *   ou contra quem age contra eles).
 */
export function maneuverStatus(choice) {
  const entry = specialById(choice?.special);
  const type = entry ? entry.type : normalizeType(choice?.type);
  if (!type) return null;
  const level = entry ? entry.level : normalizeLevel(choice?.level);
  const base = entry ? SPECIAL_STATUS[entry.id] : STANDARD[type]?.[level];
  if (!base) return null;

  const value = !entry && base.kind === "reduction" ? maneuverReduction(level) : null;
  const changes = value ? [{ key: "system.healthDamageReduction", type: "upgrade", value }] : [];
  const persistent = (base.who === "members" || base.who === "enemies") && (base.lasts === "round" || base.lasts === "battle");
  return {
    id: statusTextId({ type, level, special: entry?.id ?? "" }),
    special: !!entry,
    kind: base.kind,
    who: base.who,
    lasts: base.lasts,
    value,
    cost: maneuverFocusCost(level),
    changes,
    persistent,
    applied: changes.length ? "stat" : persistent ? "effect" : "card",
  };
}

/** Todas as escolhas possíveis (as nove padrão e as por equipe), para conferir que cada uma tem texto. */
export function allStatusChoices() {
  const out = [];
  for (const type of MANEUVER_TYPES) for (const level of MANEUVER_LEVELS) out.push({ type, level, special: "" });
  for (const entry of SPECIAL_MANEUVERS) out.push({ type: entry.type, level: entry.level, special: entry.id });
  return out;
}
