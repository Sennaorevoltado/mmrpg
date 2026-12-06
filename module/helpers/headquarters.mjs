/**
 * Sedes (Headquarters): as regras puras (sem Foundry).
 *
 * Expansão Avengers, capítulo das sedes:
 *  - o Rank da equipe é a média dos Ranks dos membros (só os 6 maiores contam), arredondada para cima;
 *  - a equipe escolhe 3 traços por Rank da equipe; as tags são livres;
 *  - as Medidas de Segurança (Ativa e Passiva) começam em TN 15, sobem +2 a cada vez que a equipe as escolhe (no máximo 3 vezes)
 *    e, no intervalo, cada personagem que reforça soma +2 até o próximo intervalo, com teto de TN 25;
 *  - a sede aguenta uma rodada de batalha com super-poderes por traço antes de ficar "seriamente danificada" e o dobro disso
 *    antes de ser destruída; reparar leva uma semana por traço (por rodada) de dano.
 *
 * Os textos de cada problema estão em `MARVEL_MULTIVERSE.Headquarters.Problem.<código>`.
 */
import { toInt } from "./rules.mjs";
import { ACTIVITY_KINDS, HQ_TAGS, HQ_TRAITS, tagById, traitById } from "./headquarters-catalog.mjs";

/** Traços por Rank da equipe. */
export const TRAITS_PER_RANK = 3;
/** Quantos membros entram na média do Rank (os de maior Rank). */
export const RANK_MEMBERS = 6;
/** TN das Medidas de Segurança com uma só seleção, o passo e o teto. */
export const SECURITY_BASE_TN = 15;
export const SECURITY_STEP = 2;
export const SECURITY_MAX_TN = 25;
/** TN para os prisioneiros fugirem, se ninguém os vigia no intervalo. */
export const ESCAPE_TN = 20;
/** Karma que o intervalo custa a cada personagem. */
export const DOWNTIME_KARMA = 1;
/** Tags de personagem que sustentam uma sede (senão ela é uma ocupação irregular). */
export const FUNDING_TAGS = Object.freeze(["rich", "patron", "powerful"]);
/** Rodadas de dano por traço até "seriamente danificada" e o fator até "destruída". */
export const DESTROYED_FACTOR = 2;

/** Estados da sede quanto ao dano. */
export const DAMAGE_STATES = Object.freeze(["ok", "serious", "destroyed"]);

/** Códigos dos problemas que a conferência acha (`Headquarters.Problem.<código>`). */
export const PROBLEM_CODES = Object.freeze({
  errors: ["overCapacity", "traitMax", "unknownTrait", "unknownTag", "incompatible"],
  warnings: ["isolatedTransport", "mobileVehicle", "arcaneHighTech", "noFunding", "prisonersNoCells", "noMembers"],
});

const clamp = (value, min, max) => Math.min(max, Math.max(min, toInt(value)));

/**
 * Rank da equipe: a média dos Ranks dos membros (só os 6 maiores), arredondada para cima.
 * @param {number[]} ranks
 * @returns {number}  0 se não há membros
 */
export function teamRank(ranks) {
  const list = [...(ranks ?? [])]
    .map((r) => toInt(r))
    .filter((r) => r >= 1)
    .map((r) => Math.min(6, r))
    .sort((a, b) => b - a)
    .slice(0, RANK_MEMBERS);
  if (!list.length) return 0;
  return Math.ceil(list.reduce((sum, r) => sum + r, 0) / list.length);
}

/** O Rank que vale: o anotado à mão (1 a 6) ou o da média dos membros (no mínimo 1). */
export function effectiveRank({ override = 0, ranks = [] } = {}) {
  const manual = toInt(override);
  if (manual >= 1) return Math.min(6, manual);
  return Math.max(1, teamRank(ranks));
}

/** Quantos traços o Rank da equipe permite. */
export function traitCapacity(rank) {
  return TRAITS_PER_RANK * clamp(rank, 1, 6);
}

/**
 * Limpa uma lista de traços: tira os desconhecidos, junta os repetidos e põe a quantidade entre 1 e o máximo do traço.
 * @param {Array<{id: string, count?: number, note?: string}>} raw
 * @returns {Array<{id: string, count: number, note: string}>}
 */
export function normalizeTraits(raw) {
  const out = new Map();
  for (const entry of raw ?? []) {
    const info = traitById(entry?.id);
    if (!info) continue;
    const previous = out.get(info.id);
    const count = Math.max(1, toInt(entry.count ?? 1));
    out.set(info.id, {
      id: info.id,
      count: Math.min(info.max, (previous?.count ?? 0) + count),
      note: previous?.note || String(entry.note ?? ""),
    });
  }
  return [...out.values()];
}

/** Quantos traços a lista usa (um traço escolhido 3 vezes conta 3). */
export function countTraits(traits) {
  return (traits ?? []).reduce((sum, t) => sum + Math.max(1, toInt(t?.count ?? 1)), 0);
}

/** Quantas vezes a equipe escolheu um traço (0 se não tem). */
export function traitCount(traits, id) {
  const found = (traits ?? []).find((t) => t?.id === id);
  return found ? Math.max(1, toInt(found.count ?? 1)) : 0;
}

/** Os traços que a sede tem, no formato `{id, count}` já limpo (para os cálculos que não precisam do resto). */
export function hasTrait(traits, id) {
  return traitCount(traits, id) > 0;
}

/**
 * TN das Medidas de Segurança (Ativa ou Passiva): 15 com uma seleção, +2 a cada seleção a mais e +2 por personagem que reforça
 * no intervalo, até 25.
 * @param {{count?: number, participants?: number}} input
 * @returns {number|null}  null se a sede não tem o traço
 */
export function securityTN({ count = 0, participants = 0 } = {}) {
  const selections = clamp(count, 0, 3);
  if (selections < 1) return null;
  const boost = Math.max(0, toInt(participants));
  return Math.min(SECURITY_MAX_TN, SECURITY_BASE_TN + SECURITY_STEP * (selections - 1) + SECURITY_STEP * boost);
}

/** Quantas rodadas de dano a sede aguenta: até ficar seriamente danificada e até ser destruída (uma rodada por traço; o dobro). */
export function damageThresholds(traitTotal) {
  const serious = Math.max(1, toInt(traitTotal));
  return { serious, destroyed: serious * DESTROYED_FACTOR };
}

/** Situação da sede pelo dano sofrido (em rodadas de batalha com super-poderes). */
export function damageStatus({ traits, rounds = 0 } = {}) {
  const { serious, destroyed } = damageThresholds(typeof traits === "number" ? traits : countTraits(traits));
  const taken = Math.max(0, toInt(rounds));
  if (taken >= destroyed) return "destroyed";
  if (taken >= serious) return "serious";
  return "ok";
}

/** Semanas para reparar: uma por rodada (um traço) de dano. */
export function repairWeeks(rounds) {
  return Math.max(0, toInt(rounds));
}

/** Os personagens sustentam a sede? Algum tem a tag Rich, Patron ou Powerful. */
export function fundedByTags(tagNames) {
  const wanted = new Set(FUNDING_TAGS);
  return (tagNames ?? []).some((name) => wanted.has(String(name ?? "").trim().toLowerCase()));
}

/** Pares de tags que o livro não deixa juntas, na ordem do catálogo (cada par uma vez). */
export function incompatiblePairs(tagIds) {
  const have = new Set(tagIds ?? []);
  const pairs = [];
  for (const tag of HQ_TAGS) {
    if (!have.has(tag.id)) continue;
    for (const other of tag.excludes ?? []) {
      if (have.has(other) && tag.id < other) pairs.push([tag.id, other]);
    }
  }
  return pairs;
}

/** Tem algum traço de transporte (Dock, Garage, Hangar ou Teleportation)? */
export function hasTransport(traits) {
  return (traits ?? []).some((t) => traitById(t?.id)?.transport);
}

/**
 * Confere a sede e diz o que está errado (erros: o livro proíbe) e o que merece um aviso (o livro só desaconselha).
 *
 * @param {object} input
 * @param {number} input.rank                         Rank da equipe (o que vale)
 * @param {Array<{id: string, count?: number}>} input.traits
 * @param {Array<{id: string}|string>} input.tags
 * @param {boolean|null} [input.funded]               Algum membro tem Rich, Patron ou Powerful? (null: não se sabe, sem membros)
 * @param {boolean} [input.squatting]                 A sede é uma ocupação (não tem quem pague)
 * @param {boolean} [input.prisoners]                 Há prisioneiros
 * @param {number} [input.members]                    Quantos membros a sede tem
 * @returns {{rank: number, capacity: number, used: number, left: number, errors: object[], warnings: object[]}}
 */
export function buildReport({ rank = 1, traits = [], tags = [], funded = null, squatting = false, prisoners = false, members = null } = {}) {
  const errors = [];
  const warnings = [];
  const effective = clamp(rank, 1, 6);
  const capacity = traitCapacity(effective);

  // Traços: conhecidos, dentro do máximo de cada um e dentro da capacidade.
  const known = [];
  for (const entry of traits ?? []) {
    const info = traitById(entry?.id);
    if (!info) {
      errors.push({ code: "unknownTrait", id: String(entry?.id ?? "") });
      continue;
    }
    const count = Math.max(1, toInt(entry.count ?? 1));
    if (count > info.max) errors.push({ code: "traitMax", id: info.id, max: info.max });
    known.push({ id: info.id, count: Math.min(count, info.max) });
  }
  const used = countTraits(known);
  if (used > capacity) errors.push({ code: "overCapacity", used, capacity });

  // Tags: conhecidas e sem os pares que o livro proíbe.
  const tagIds = [];
  for (const entry of tags ?? []) {
    const id = typeof entry === "string" ? entry : entry?.id;
    if (!tagById(id)) {
      errors.push({ code: "unknownTag", id: String(id ?? "") });
      continue;
    }
    if (!tagIds.includes(id)) tagIds.push(id);
  }
  for (const [a, b] of incompatiblePairs(tagIds)) errors.push({ code: "incompatible", a, b });

  // Avisos: o livro desaconselha, mas deixa.
  const mobile = tagIds.includes("mobile");
  if (tagIds.includes("isolated-location") && !mobile && !hasTransport(known)) warnings.push({ code: "isolatedTransport" });
  if (mobile) warnings.push({ code: "mobileVehicle" });
  if (tagIds.includes("arcane") && tagIds.includes("high-tech")) warnings.push({ code: "arcaneHighTech" });
  if (prisoners && !hasTrait(known, "holding-cells")) warnings.push({ code: "prisonersNoCells" });
  if (members === 0) warnings.push({ code: "noMembers" });
  else if (funded === false && !squatting) warnings.push({ code: "noFunding" });

  return { rank: effective, capacity, used, left: capacity - used, errors, warnings };
}

/**
 * As atividades de intervalo que a sede oferece, uma por traço (duas no Centro de Treinamento), na ordem do catálogo.
 * @param {Array<{id: string}>} traits
 * @returns {Array<{id: string, trait: string, kind: string, ability?: string, attacksOnly?: boolean, pool?: string}>}
 */
export function availableActivities(traits) {
  const have = new Set((traits ?? []).map((t) => t?.id));
  return HQ_TRAITS.filter((t) => have.has(t.id)).flatMap((t) => t.activities.map((a) => ({ ...a, trait: t.id })));
}

/** O texto de ajuda do que cada tipo de atividade faz (chave do idioma, para a ficha). */
export function activityKindKey(kind) {
  return `MARVEL_MULTIVERSE.Headquarters.ActivityKind.${kind}`;
}

/** Os tipos de atividade (para a conferência das chaves do idioma). */
export const ACTIVITY_KIND_LIST = Object.freeze(Object.values(ACTIVITY_KINDS));
