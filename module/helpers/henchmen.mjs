/**
 * Capangas (Vingadores, capítulo 8, "Henchmen"): um jeito rápido de o Narrador criar adversários de Rank baixo.
 * Só funções puras (sem Foundry).
 *
 * Regras do livro:
 *  - quase sempre Rank 1 ou 2; Rank 3 no máximo, e só ao serviço de vilões de Rank alto; sempre abaixo do Rank do chefe;
 *  - os atributos somam 5 vezes o Rank (o mais simples: cada um igual ao Rank, menos um, em geral Lógica, que é 0);
 *  - um traço por Rank e um poder por Rank (que respeitam os pré-requisitos), escolhidos para o tipo de capanga;
 *  - tags só as que combinam com o conceito;
 *  - Saúde e Foco como os de qualquer personagem (Resiliência e Vigilância vezes o multiplicador de batalha).
 */
import { BATTLE_MULTIPLIER, focusMax, healthMax, toInt } from "./rules.mjs";

/** O Rank mais alto de um capanga. */
export const HENCHMAN_MAX_RANK = 3;
/** Daqui para cima o Rank do capanga é raro (o livro: "em casos raros, a serviço de vilões de Rank alto"). */
export const HENCHMAN_RARE_RANK = 3;
/** Os seis atributos, na ordem da ficha. */
export const HENCHMAN_ABILITIES = Object.freeze(["mle", "agl", "res", "vig", "ego", "log"]);

/** Pontos de atributo do capanga: 5 por Rank. */
export function henchmanBudget(rank) {
  return 5 * Math.max(0, toInt(rank));
}

/** Traços do capanga: 1 por Rank. */
export function henchmanTraitSlots(rank) {
  return Math.max(0, toInt(rank));
}

/** Poderes do capanga: 1 por Rank. */
export function henchmanPowerSlots(rank) {
  return Math.max(0, toInt(rank));
}

/**
 * O Rank mais alto permitido para o capanga de um chefe: 3 no máximo e abaixo do Rank do chefe.
 * Sem Rank do chefe (0 ou vazio) vale só o teto de 3.
 * @param {number} [bossRank]
 * @returns {number}   0 se o chefe é Rank 1 (nenhum Rank fica abaixo dele)
 */
export function henchmanRankLimit(bossRank) {
  const boss = toInt(bossRank);
  if (boss < 1) return HENCHMAN_MAX_RANK;
  return Math.max(0, Math.min(HENCHMAN_MAX_RANK, boss - 1));
}

/** Atributos padrão do livro: todos iguais ao Rank, menos Lógica, que é 0. */
export function defaultHenchmanAbilities(rank) {
  const value = Math.max(0, toInt(rank));
  return Object.fromEntries(HENCHMAN_ABILITIES.map((key) => [key, key === "log" ? 0 : value]));
}

/** Os atributos como números inteiros, com os seis presentes (o que faltar vira 0). */
export function normalizeAbilities(scores) {
  return Object.fromEntries(HENCHMAN_ABILITIES.map((key) => [key, toInt(scores?.[key])]));
}

/** A soma dos seis atributos. */
export function abilityTotal(scores) {
  return HENCHMAN_ABILITIES.reduce((sum, key) => sum + toInt(scores?.[key]), 0);
}

/** Nomes sem repetir, sem vazio e sem espaço nas pontas (a ordem do que o Narrador digitou fica). */
export function cleanNames(list) {
  const seen = new Set();
  const out = [];
  for (const raw of Array.isArray(list) ? list : String(list ?? "").split(/[\n;]+/)) {
    const name = String(raw ?? "").trim();
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

/** Códigos dos problemas que um capanga pode ter. */
export const HENCHMAN_PROBLEMS = Object.freeze(["name", "rank", "bossRank", "abilityTotal", "traits", "powers"]);

/**
 * O que está fora das regras no capanga.
 *
 * @param {object} input
 * @param {string} input.name
 * @param {number} input.rank
 * @param {number} [input.bossRank]        Rank do chefe (0 ou vazio: não confere)
 * @param {object} input.abilities
 * @param {string[]} [input.traits]
 * @param {string[]} [input.powers]
 * @returns {Array<{code: string, [extra: string]: any}>}
 */
export function henchmanProblems({ name, rank, bossRank = 0, abilities, traits = [], powers = [] }) {
  const problems = [];
  const r = toInt(rank);
  if (!String(name ?? "").trim()) problems.push({ code: "name" });
  if (r < 1 || r > HENCHMAN_MAX_RANK) problems.push({ code: "rank", max: HENCHMAN_MAX_RANK });
  else if (toInt(bossRank) >= 1 && r > henchmanRankLimit(bossRank)) problems.push({ code: "bossRank", bossRank: toInt(bossRank), max: henchmanRankLimit(bossRank) });
  const total = abilityTotal(abilities);
  if (r >= 1 && total !== henchmanBudget(r)) problems.push({ code: "abilityTotal", total, budget: henchmanBudget(r) });
  if (r >= 1 && cleanNames(traits).length > henchmanTraitSlots(r)) problems.push({ code: "traits", max: henchmanTraitSlots(r) });
  if (r >= 1 && cleanNames(powers).length > henchmanPowerSlots(r)) problems.push({ code: "powers", max: henchmanPowerSlots(r) });
  return problems;
}

/** Saúde e Foco do capanga pelas regras (Resiliência e Vigilância vezes o multiplicador). */
export function henchmanVitals(abilities, multiplier = BATTLE_MULTIPLIER) {
  return { health: healthMax(abilities?.res, multiplier), focus: focusMax(abilities?.vig, multiplier) };
}

/**
 * Os dados do personagem (NPC) e dos itens do capanga, prontos para o Foundry criar.
 * Os poderes e traços entram só com o nome (o Narrador completa o texto na ficha, ou troca pelo item do compêndio).
 *
 * @param {object} input
 * @param {string} input.name
 * @param {number} input.rank
 * @param {object} input.abilities
 * @param {string[]} [input.traits]
 * @param {string[]} [input.powers]
 * @param {string[]} [input.tags]
 * @param {number} [input.multiplier]
 * @param {string} [input.note]       Texto da biografia (de que chefe é, por exemplo)
 * @returns {{actor: object, items: object[]}}
 */
export function buildHenchman({ name, rank, abilities, traits = [], powers = [], tags = [], multiplier = BATTLE_MULTIPLIER, note = "" }) {
  const r = toInt(rank);
  const scores = normalizeAbilities(abilities);
  const vitals = henchmanVitals(scores, multiplier);
  const actor = {
    name: String(name ?? "").trim(),
    type: "npc",
    system: {
      attributes: { rank: { value: r } },
      abilities: Object.fromEntries(HENCHMAN_ABILITIES.map((key) => [key, { value: scores[key] }])),
      autoResources: true,
      heroic: false,
      health: { value: vitals.health, max: vitals.health },
      focus: { value: vitals.focus, max: vitals.focus },
      history: String(note ?? ""),
    },
  };
  const items = [
    ...cleanNames(traits).map((itemName) => ({ name: itemName, type: "trait" })),
    ...cleanNames(powers).map((itemName) => ({ name: itemName, type: "power" })),
    ...cleanNames(tags).map((itemName) => ({ name: itemName, type: "tag" })),
  ];
  return { actor, items };
}
