/**
 * Assistente de construção ("Subir de Rank"): as regras, sem Foundry.
 *
 * O assistente trabalha sobre um **rascunho**: o Rank de destino, os valores dos atributos e o que
 * a pessoa escolheu da biblioteca (poderes, traços, tags, origem e ocupação). Nada vai para a ficha
 * até a confirmação. A conferência é a mesma da aba Construção (`buildReport`), então o assistente
 * e a ficha nunca discordam sobre o que passou do limite.
 *
 * Vocabulário:
 *  - `state`: foto da ficha: `{ rank, abilities, powers, traits, tags, origins, occupations, powerTraitSwaps, extraPoints }`
 *    (`powers` e `traits` são `{ name, system?, granted }`; o resto são nomes);
 *  - `world`: os itens do mundo que dá para escolher:
 *    `{ powers, traits, tags, origins, occupations }`, cada um `{ id, name, system }`;
 *  - `draft`: `{ targetRank, abilities, powers: id[], traits: id[], tags: id[], origin: id|null, occupation: id|null }`.
 */

import { parseGrantLabel } from "./grants.mjs";
import { abilityCap, buildReport, checkPrerequisites, clampRank, MAX_RANK, MIN_ABILITY, powerSetOf, toInt } from "./rules.mjs";

/** As etapas, na ordem. */
export const WIZARD_STEPS = Object.freeze(["rank", "points", "powers", "traits", "review"]);

/** Erros de cota: sempre travam a confirmação (os outros só travam se forem novos). */
const QUOTA_CODES = new Set(["pointsOver", "powersOver", "traitsOver"]);

const norm = (text) => String(text ?? "").trim().toLowerCase();

/* -------------------------------------------- */
/*  Trava da ficha                              */
/* -------------------------------------------- */

/**
 * A construção da ficha está travada (só o assistente mexe em Rank, atributos, poderes, traços e tags)?
 * NPCs nunca travam: o Narrador ajusta adversários caso a caso.
 * @param {{type?: string, system?: {freeEdit?: boolean}}} actor
 */
export function isBuildLocked(actor) {
  return actor?.type === "character" && !actor?.system?.freeEdit;
}

/** Tipos de item que a trava protege (o que o assistente cria). */
export const LOCKED_ITEM_TYPES = Object.freeze(["power", "trait", "tag", "origin", "occupation"]);

/* -------------------------------------------- */
/*  Nomes concedidos por origem e ocupação      */
/* -------------------------------------------- */

/** Nome de uma concessão ("Nome", "Nome (nota)" ou `{ name }`). */
function entryName(entry) {
  if (typeof entry === "string") return parseGrantLabel(entry)?.name ?? "";
  return String(entry?.name ?? "").trim();
}

/** O que uma origem ou ocupação concede: `{ powers, traits, tags }` (listas de nomes). */
export function grantedNames(item) {
  const read = (list) => (Array.isArray(list) ? list.map(entryName).filter(Boolean) : []);
  return { powers: read(item?.system?.powers), traits: read(item?.system?.traits), tags: read(item?.system?.tags) };
}

const byId = (list, id) => list.find((entry) => entry.id === id) ?? null;

/* -------------------------------------------- */
/*  Rascunho                                    */
/* -------------------------------------------- */

/**
 * Rank sugerido: se a construção atual já está completa (pontos, poderes e traços usados),
 * o próximo; senão, o atual (completar o que falta).
 * @param {object} state
 * @returns {number}
 */
export function suggestedRank(state) {
  const report = buildReport(stateInput(state));
  const complete = report.points.left <= 0 && report.powers.used >= report.powers.allowed && report.traits.used >= report.traits.allowed;
  return complete ? Math.min(MAX_RANK, clampRank(state.rank) + 1) : clampRank(state.rank);
}

/** A ficha ainda não tem nada construído (personagem novo)? */
export function isEmptyBuild(state) {
  return !state.origins.length && !state.occupations.length && !state.powers.length && !state.traits.length && !state.tags.length;
}

/** Rascunho novo, sem nenhuma escolha. */
export function newDraft(state, { rank } = {}) {
  return {
    targetRank: Math.max(clampRank(state.rank), clampRank(rank ?? suggestedRank(state))),
    abilities: { ...state.abilities },
    powers: [],
    traits: [],
    tags: [],
    origin: null,
    occupation: null,
  };
}

/** Troca o Rank de destino (nunca abaixo do atual; no máximo 6). */
export function setTargetRank(state, draft, rank) {
  return { ...draft, targetRank: Math.max(clampRank(state.rank), clampRank(rank)) };
}

/**
 * Muda um atributo. Subir passa de no máximo o teto do Rank de destino (3 + Rank), a não ser
 * que o valor já estivesse acima; descer nunca passa de -3.
 */
export function setAbility(draft, key, value) {
  if (!(key in draft.abilities)) return draft;
  const before = toInt(draft.abilities[key]);
  const cap = Math.max(abilityCap(draft.targetRank), before);
  const next = Math.min(cap, Math.max(MIN_ABILITY, toInt(value, before)));
  return { ...draft, abilities: { ...draft.abilities, [key]: next } };
}

/** Soma ou subtrai do atributo. */
export function adjustAbility(draft, key, delta) {
  if (!(key in draft.abilities)) return draft;
  return setAbility(draft, key, toInt(draft.abilities[key]) + toInt(delta));
}

/** Marca ou desmarca uma escolha da biblioteca ("powers", "traits" ou "tags"). */
export function togglePick(draft, kind, id) {
  if (!["powers", "traits", "tags"].includes(kind) || !id) return draft;
  const list = draft[kind];
  return { ...draft, [kind]: list.includes(id) ? list.filter((x) => x !== id) : [...list, id] };
}

/** Escolhe a origem ou a ocupação (`null` desmarca). */
export function setBackground(draft, kind, id) {
  if (kind !== "origin" && kind !== "occupation") return draft;
  return { ...draft, [kind]: id || null };
}

/* -------------------------------------------- */
/*  Conferência do rascunho                     */
/* -------------------------------------------- */

/** Entrada de `buildReport` para a ficha como ela está. */
function stateInput(state) {
  return {
    rank: state.rank,
    abilities: state.abilities,
    powers: state.powers,
    traits: state.traits,
    tags: state.tags,
    origins: state.origins,
    powerTraitSwaps: state.powerTraitSwaps,
    extraPoints: state.extraPoints,
  };
}

/** A ficha mais o rascunho, na forma que `buildReport` lê. */
export function previewInput(state, world, draft) {
  const origin = byId(world.origins, draft.origin);
  const occupation = byId(world.occupations, draft.occupation);
  const granted = [grantedNames(origin), grantedNames(occupation)];

  const powers = [...state.powers];
  const traits = [...state.traits];
  const tags = [...state.tags];
  const origins = [...state.origins];
  const have = (list, name) => list.some((entry) => norm(entry.name ?? entry) === norm(name));

  if (origin && !origins.some((n) => norm(n) === norm(origin.name))) origins.push(origin.name);
  // O que a origem dá não gasta escolha; o que a ocupação dá também não.
  for (const g of granted) {
    for (const name of g.powers) if (!have(powers, name)) powers.push({ name, system: {}, granted: true });
    for (const name of g.traits) if (!have(traits, name)) traits.push({ name, granted: true });
    for (const name of g.tags) if (!have(tags, name)) tags.push(name);
  }
  for (const id of draft.powers) {
    const power = byId(world.powers, id);
    if (power && !have(powers, power.name)) powers.push({ name: power.name, system: power.system ?? {}, granted: false });
  }
  for (const id of draft.traits) {
    const trait = byId(world.traits, id);
    if (trait && !have(traits, trait.name)) traits.push({ name: trait.name, granted: false });
  }
  for (const id of draft.tags) {
    const tag = byId(world.tags, id);
    if (tag && !have(tags, tag.name)) tags.push(tag.name);
  }

  return {
    rank: draft.targetRank,
    abilities: draft.abilities,
    powers,
    traits,
    tags,
    origins,
    powerTraitSwaps: state.powerTraitSwaps,
    extraPoints: state.extraPoints,
  };
}

/** Relatório de construção do rascunho (mesmas contas da aba Construção). */
export function previewReport(state, world, draft) {
  return buildReport(previewInput(state, world, draft));
}

const problemKey = (p) => JSON.stringify([p.code, p.ability ?? "", p.power ?? "", p.kind ?? "", p.value ?? ""]);

/**
 * Os erros que impedem confirmar: os de cota (pontos, poderes, traços) e os que a ficha ainda não tinha.
 * Um problema antigo (um pré-requisito que já faltava antes) não prende o personagem no assistente.
 */
export function blockingProblems(report, baseline) {
  const old = new Set((baseline?.problems ?? []).filter((p) => p.level === "error").map(problemKey));
  return report.problems.filter((p) => p.level === "error" && (QUOTA_CODES.has(p.code) || !old.has(problemKey(p))));
}

/** Resumo do que sobra por escolher no rascunho. */
export function remaining(report) {
  return {
    points: report.points.left,
    powers: report.powers.allowed - report.powers.used,
    traits: report.traits.allowed - report.traits.used,
  };
}

/** Dá para confirmar? */
export function canFinish(state, world, draft) {
  const baseline = buildReport(stateInput(state));
  return blockingProblems(previewReport(state, world, draft), baseline).length === 0;
}

/* -------------------------------------------- */
/*  Listas da biblioteca                        */
/* -------------------------------------------- */

/** Nomes que o personagem teria com o rascunho (para os pré-requisitos), sem contar `exceptName`. */
function haveFor(input, exceptName = "") {
  const names = (list) => list.map((entry) => entry.name ?? entry).filter((n) => norm(n) !== norm(exceptName));
  return {
    rank: input.rank,
    powers: names(input.powers),
    traits: names(input.traits),
    tags: names(input.tags),
    origins: input.origins,
  };
}

/**
 * Poderes do mundo com a situação de cada um para este rascunho.
 * `status`: `have` (já na ficha ou concedido), `picked` (no rascunho), `ok`, `blocked` ou `narrative`.
 * @returns {Array<{id: string, name: string, set: string, status: string, missing: Array<{kind: string, value: string}>, manual: string[]}>}
 */
export function powerRows(state, world, draft) {
  const input = previewInput(state, world, draft);
  const owned = new Set([...state.powers.map((p) => norm(p.name))]);
  const grantedPowers = new Set(input.powers.filter((p) => p.granted).map((p) => norm(p.name)));
  const picked = new Set(draft.powers);

  return world.powers.map((power) => {
    const set = powerSetOf(power.system);
    const have = owned.has(norm(power.name)) || grantedPowers.has(norm(power.name));
    const isPicked = picked.has(power.id);
    const narrative = !!power.system?.narrative;
    const check = checkPrerequisites({ ...power.system, name: power.name }, haveFor(input, power.name));
    const status = have ? "have" : isPicked ? "picked" : narrative ? "narrative" : check.ok ? "ok" : "blocked";
    return { id: power.id, name: power.name, set, status, missing: check.missing, manual: check.manual };
  });
}

/** Traços ou tags do mundo: `have`, `picked` ou `ok`. */
export function simpleRows(state, world, draft, kind) {
  const input = previewInput(state, world, draft);
  const names = new Set((kind === "traits" ? input.traits : input.tags).map((entry) => norm(entry.name ?? entry)));
  const picked = new Set(draft[kind]);
  const have = new Set((kind === "traits" ? state.traits : state.tags).map((entry) => norm(entry.name ?? entry)));
  return world[kind].map((item) => ({
    id: item.id,
    name: item.name,
    status: picked.has(item.id) ? "picked" : have.has(norm(item.name)) || names.has(norm(item.name)) ? "have" : "ok",
  }));
}

/* -------------------------------------------- */
/*  O que muda (revisão)                        */
/* -------------------------------------------- */

/** Lista do que a confirmação faz. */
export function draftChanges(state, world, draft) {
  const abilities = Object.keys(draft.abilities)
    .filter((key) => toInt(draft.abilities[key]) !== toInt(state.abilities[key]))
    .map((key) => ({ key, from: toInt(state.abilities[key]), to: toInt(draft.abilities[key]) }));
  const name = (list, id) => byId(list, id)?.name;
  const origin = byId(world.origins, draft.origin);
  const occupation = byId(world.occupations, draft.occupation);
  return {
    rankFrom: clampRank(state.rank),
    rankTo: draft.targetRank,
    abilities,
    powers: draft.powers.map((id) => name(world.powers, id)).filter(Boolean),
    traits: draft.traits.map((id) => name(world.traits, id)).filter(Boolean),
    tags: draft.tags.map((id) => name(world.tags, id)).filter(Boolean),
    origin: origin?.name ?? null,
    occupation: occupation?.name ?? null,
    grants: [grantedNames(origin), grantedNames(occupation)].reduce(
      (all, g) => ({ powers: [...all.powers, ...g.powers], traits: [...all.traits, ...g.traits], tags: [...all.tags, ...g.tags] }),
      { powers: [], traits: [], tags: [] }
    ),
  };
}

/** Há algo a mudar (Rank, atributo ou escolha)? */
export function hasChanges(changes) {
  return (
    changes.rankTo !== changes.rankFrom ||
    changes.abilities.length > 0 ||
    changes.powers.length > 0 ||
    changes.traits.length > 0 ||
    changes.tags.length > 0 ||
    !!changes.origin ||
    !!changes.occupation
  );
}

/**
 * Os ids dos itens a criar na ficha, na ordem: origem e ocupação primeiro (concedem o resto), depois poderes, traços e tags.
 * @returns {string[]}
 */
export function itemsToAdd(draft) {
  return [draft.origin, draft.occupation, ...draft.powers, ...draft.traits, ...draft.tags].filter(Boolean);
}

/** As mudanças de dados do ator (Rank e atributos) que a confirmação grava. */
export function actorUpdates(state, draft) {
  const updates = {};
  if (draft.targetRank !== clampRank(state.rank)) updates["system.attributes.rank.value"] = draft.targetRank;
  for (const key of Object.keys(draft.abilities)) {
    if (toInt(draft.abilities[key]) !== toInt(state.abilities[key])) updates[`system.abilities.${key}.value`] = toInt(draft.abilities[key]);
  }
  return updates;
}
