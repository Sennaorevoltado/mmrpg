/**
 * Construtor de Personagem ("Subir de Rank"): as regras, sem Foundry.
 *
 * O construtor trabalha sobre um **rascunho**: o Rank de destino, os valores dos atributos, o que
 * a pessoa escolheu da biblioteca (poderes, traços, tags, origens e ocupações) e os dados pessoais.
 * Nada vai para a ficha até a confirmação. A conferência é a mesma da ficha (`buildReport`), então o
 * construtor e a ficha nunca discordam sobre o que passou do limite.
 *
 * Vocabulário:
 *  - `state`: foto da ficha: `{ name, img, highConcept, rank, rankCap, abilities, powers, traits, tags, origins, occupations, iconic,
 *    powerTraitSwaps, powerPointSwaps, extraPoints, personal }` (`powers` e `traits` são `{ name, system?, granted }`; `iconic` são
 *    os itens icônicos `{ name, system }`, que entram na conta da construção;
 *    `personal` é `{ realname, gender, size, height, weight, eyes, hair, distinguishingFeatures, teams, base, personality, history }`, com
 *    Marcas distintivas, Personalidade e História em texto simples; o resto são nomes);
 *  - `world`: os itens do mundo que dá para escolher:
 *    `{ powers, traits, tags, origins, occupations }`, cada um `{ id, name, system }`;
 *  - `draft`: `{ targetRank, rankCap, name, img, highConcept, abilities, powers: id[], traits: id[], tags: id[],
 *    origins: id[], occupations: id[], personal, powerTraitSwaps, powerPointSwaps, extraPoints }`.
 */

import { parseGrantLabel } from "./grants.mjs";
import { iconicBuild } from "./iconic.mjs";
import { textToRich } from "./text.mjs";
import {
  abilityCap,
  backgroundSlots,
  buildReport,
  checkPrerequisites,
  clampRank,
  clampRankCap,
  impliedPowerNames,
  MIN_ABILITY,
  powerSetOf,
  powerSlotsForRank,
  settledSwaps,
  toInt,
} from "./rules.mjs";

/** Os passos, na ordem (os mesmos do livro, Cap. 5: conceito e Rank, antecedentes, atributos, poderes e dados pessoais). */
export const WIZARD_STEPS = Object.freeze(["concept", "origin", "occupation", "traits", "abilities", "powers", "personal", "review"]);

/**
 * Dados pessoais que o passo "Dados pessoais" edita (o livro: Real Name, Gender, Size, Height, Weight, Eyes, Hair, Distinguishing
 * Features, Teams, Base, Personality e History).
 */
export const PERSONAL_FIELDS = Object.freeze(["realname", "gender", "size", "height", "weight", "eyes", "hair", "distinguishingFeatures", "teams", "base", "personality", "history"]);

/** Dados pessoais que a ficha guarda como texto rico (os editores da aba Biografia): o Construtor os edita como texto simples. */
export const RICH_PERSONAL_FIELDS = Object.freeze(["distinguishingFeatures", "personality", "history"]);

/** Os campos do passo "Dados Pessoais": os mesmos, menos o nome real, que fica no passo 1 ao lado do codinome. */
export const PERSONAL_STEP_FIELDS = Object.freeze(PERSONAL_FIELDS.filter((key) => key !== "realname"));

/** Erros de cota: sempre travam a confirmação (os outros só travam se forem novos). */
const QUOTA_CODES = new Set(["pointsOver", "powersOver", "traitsOver"]);

const norm = (text) => String(text ?? "").trim().toLowerCase();

/* -------------------------------------------- */
/*  Trava da ficha                              */
/* -------------------------------------------- */

/**
 * A construção da ficha está travada (só o Construtor mexe em Rank, atributos, poderes, traços e tags)?
 * NPCs nunca travam: o Narrador ajusta adversários caso a caso.
 * @param {{type?: string, system?: {freeEdit?: boolean}}} actor
 */
export function isBuildLocked(actor) {
  // Rank X não se constrói (não tem números): nunca trava.
  return actor?.type === "character" && !actor?.system?.freeEdit && !actor?.system?.rankX?.enabled;
}

/** Tipos de item que a trava protege (o que o Construtor cria). */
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
 * o próximo (até o teto de Rank do personagem); senão, o atual (completar o que falta).
 * @param {object} state
 * @returns {number}
 */
export function suggestedRank(state) {
  const report = buildReport(stateInput(state));
  const complete = report.points.left <= 0 && report.powers.used >= report.powers.allowed && report.traits.used >= report.traits.allowed;
  const cap = clampRankCap(state.rankCap, state.rank);
  return complete ? Math.min(cap, clampRank(state.rank) + 1) : clampRank(state.rank);
}

/** A ficha ainda não tem nada construído (personagem novo)? */
export function isEmptyBuild(state) {
  return !state.origins.length && !state.occupations.length && !state.powers.length && !state.traits.length && !state.tags.length;
}

/** Rascunho novo, sem nenhuma escolha: parte da ficha como ela está. */
export function newDraft(state, { rank } = {}) {
  const cap = clampRankCap(state.rankCap, state.rank);
  return {
    targetRank: Math.min(cap, Math.max(clampRank(state.rank), clampRank(rank ?? suggestedRank(state)))),
    rankCap: cap,
    name: String(state.name ?? ""),
    img: String(state.img ?? ""),
    highConcept: String(state.highConcept ?? ""),
    abilities: { ...state.abilities },
    powers: [],
    traits: [],
    tags: [],
    origins: [],
    occupations: [],
    personal: Object.fromEntries(PERSONAL_FIELDS.map((key) => [key, String(state.personal?.[key] ?? "")])),
    powerTraitSwaps: Math.max(0, toInt(state.powerTraitSwaps)),
    powerPointSwaps: Math.max(0, toInt(state.powerPointSwaps)),
    extraPoints: toInt(state.extraPoints),
  };
}

/**
 * O rascunho que ficou guardado, posto de volta de pé: o que ele traz e já não existe (item apagado do mundo ou escolha que a
 * ficha já tem) sai, e os números voltam para dentro dos limites de hoje (Rank, teto de atributo, trocas). Nunca falha: sem nada
 * guardado ou com um valor torto, devolve um rascunho novo.
 * @param {object} state   `captureState(actor)`
 * @param {object} world
 * @param {object|null} saved   O `draft` guardado
 * @returns {{draft: object, restored: boolean, dropped: number}}   `dropped`: quantas escolhas guardadas não deu para manter
 */
export function sanitizeDraft(state, world, saved) {
  const base = newDraft(state);
  if (!saved || typeof saved !== "object" || Array.isArray(saved)) return { draft: base, restored: false, dropped: 0 };
  let dropped = 0;

  const cap = clampRankCap(saved.rankCap ?? base.rankCap, state.rank);
  const targetRank = Math.min(cap, Math.max(clampRank(state.rank), clampRank(saved.targetRank ?? base.targetRank)));
  const owned = {
    powers: new Set(state.powers.map((entry) => norm(entry.name))),
    traits: new Set(state.traits.map((entry) => norm(entry.name))),
    tags: new Set(state.tags.map((name) => norm(name))),
    origins: new Set(state.origins.map((name) => norm(name))),
    occupations: new Set(state.occupations.map((name) => norm(name))),
  };
  const picks = (key) => {
    const known = new Map(world[key].map((item) => [item.id, item]));
    const out = [];
    for (const id of Array.isArray(saved[key]) ? saved[key] : []) {
      const item = known.get(id);
      if (!item || owned[key].has(norm(item.name)) || out.includes(id)) {
        dropped += 1;
        continue;
      }
      out.push(id);
    }
    return out;
  };
  const text = (key) => (typeof saved[key] === "string" ? saved[key] : base[key]);

  const abilities = {};
  for (const key of Object.keys(base.abilities)) {
    const before = toInt(base.abilities[key]);
    const limit = Math.max(abilityCap(targetRank), before);
    abilities[key] = Math.min(limit, Math.max(MIN_ABILITY, toInt(saved.abilities?.[key], before)));
  }
  const personal = Object.fromEntries(PERSONAL_FIELDS.map((key) => [key, typeof saved.personal?.[key] === "string" ? saved.personal[key] : base.personal[key]]));

  let draft = {
    ...base,
    targetRank,
    rankCap: cap,
    name: text("name"),
    img: text("img"),
    highConcept: text("highConcept"),
    abilities,
    powers: picks("powers"),
    traits: picks("traits"),
    tags: picks("tags"),
    origins: picks("origins"),
    occupations: picks("occupations"),
    personal,
  };
  draft = setSwaps(draft, "traits", saved.powerTraitSwaps ?? base.powerTraitSwaps);
  draft = setSwaps(draft, "points", saved.powerPointSwaps ?? base.powerPointSwaps);
  draft = setExtraPoints(draft, saved.extraPoints ?? base.extraPoints);
  return { draft, restored: true, dropped };
}

/** Troca o Rank de destino (nunca abaixo do atual; no máximo o teto de Rank do personagem). */
export function setTargetRank(state, draft, rank) {
  const cap = clampRankCap(draft.rankCap, state.rank);
  return { ...draft, targetRank: Math.min(cap, Math.max(clampRank(state.rank), clampRank(rank))) };
}

/** Troca o teto de Rank (de 1 a 6, nunca abaixo do Rank atual); o Rank de destino desce junto, se passar. */
export function setRankCap(state, draft, cap) {
  const next = clampRankCap(cap, state.rank);
  return { ...draft, rankCap: next, targetRank: Math.min(next, draft.targetRank) };
}

/** Muda o nome (codinome) ou o conceito de uma frase. */
export function setConcept(draft, key, value) {
  if (key !== "name" && key !== "highConcept") return draft;
  return { ...draft, [key]: String(value ?? "").trim() };
}

/** Troca a imagem do personagem. */
export function setImage(draft, path) {
  return { ...draft, img: String(path ?? "").trim() };
}

/** Muda um dado pessoal (só os de `PERSONAL_FIELDS`). */
export function setPersonal(draft, key, value) {
  if (!PERSONAL_FIELDS.includes(key)) return draft;
  return { ...draft, personal: { ...draft.personal, [key]: String(value ?? "").replace(/\r\n?/g, "\n").trim() } };
}

/**
 * Quantas escolhas de poder do Rank viram traço ou ponto de atributo (uma por uma, Cap. 7). Nunca passam das escolhas do Rank
 * de destino somadas (as de traço e as de ponto).
 * @param {"traits"|"points"} kind
 */
export function setSwaps(draft, kind, value) {
  if (kind !== "traits" && kind !== "points") return draft;
  const key = kind === "traits" ? "powerTraitSwaps" : "powerPointSwaps";
  const other = Math.max(0, toInt(draft[kind === "traits" ? "powerPointSwaps" : "powerTraitSwaps"]));
  const room = Math.max(0, powerSlotsForRank(draft.targetRank) - other);
  return { ...draft, [key]: Math.min(room, Math.max(0, toInt(value))) };
}

/**
 * As escolhas de poder que pagam o que passou do orçamento (o livro, Cap. 7: uma escolha de poder vira um ponto de atributo ou um
 * traço). O Construtor faz a conta sozinho: os pontos de atributo além do orçamento e os traços além da cota usam as escolhas de
 * poder que sobram, uma por uma, até o total de escolhas do Rank.
 * @returns {object}   O rascunho com `powerPointSwaps` e `powerTraitSwaps` acertados (o mesmo objeto, se nada mudou)
 */
export function settleSwaps(state, world, draft) {
  const { powerPointSwaps: points, powerTraitSwaps: traits } = settledSwaps(previewInput(state, world, draft));
  if (points === toInt(draft.powerPointSwaps) && traits === toInt(draft.powerTraitSwaps)) return draft;
  return { ...draft, powerPointSwaps: points, powerTraitSwaps: traits };
}

/** O traço que abre lugar para mais uma origem ou ocupação. */
const SLOT_TRAIT = Object.freeze({ origin: "extraordinary origin", occupation: "extra occupation" });

/**
 * O traço do mundo que dá mais uma origem (Extraordinary Origin) ou ocupação (Extra Occupation), ou `null` se o mundo não tem.
 * @param {"origin"|"occupation"} kind
 */
export function slotTrait(world, kind) {
  const want = SLOT_TRAIT[kind];
  if (!want) return null;
  return world.traits.find((trait) => norm(trait.name.replace(/\s*\(.*\)\s*$/, "")) === want) ?? null;
}

/**
 * O botão "Outra origem" (ou "Outra ocupação"): escolhe o traço que abre o lugar (ele gasta uma escolha de traço, ou de poder,
 * se as de traço acabaram). Sem o traço no mundo, ou com ele já escolhido no rascunho, nada muda.
 * @param {"origin"|"occupation"} kind
 */
export function addBackgroundSlot(world, draft, kind) {
  const trait = slotTrait(world, kind);
  if (!trait || draft.traits.includes(trait.id)) return draft;
  return { ...draft, traits: [...draft.traits, trait.id] };
}

/** Pontos de atributo extras (origem que sobe de Rank, por exemplo): de 0 a 60. */
export function setExtraPoints(draft, value) {
  return { ...draft, extraPoints: Math.min(60, Math.max(0, toInt(value))) };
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

const BACKGROUND_KEY = Object.freeze({ origin: "origins", occupation: "occupations" });

/**
 * Quantas origens ou ocupações ainda cabem na ficha: as que o personagem pode ter (uma, mais uma por traço
 * Extraordinary Origin ou Extra Occupation, contando os traços do rascunho) menos as que já tem.
 * @param {"origin"|"occupation"} kind
 */
export function backgroundRoom(state, world, draft, kind) {
  const key = BACKGROUND_KEY[kind];
  if (!key) return 0;
  const slots = backgroundSlots(previewInput(state, world, draft).traits);
  // A origem de um item icônico que o personagem possui também ocupa um lugar.
  const fromItems =
    kind === "origin" ? iconicBuild({ items: state.iconic ?? [], powers: state.powers.map((p) => p.name), origins: state.origins }).origins.length : 0;
  return Math.max(0, slots[key] - state[key].length - fromItems);
}

/**
 * Escolhe ou tira uma origem ou ocupação do rascunho. Com lugar para uma só, a nova troca a anterior; com mais de
 * um lugar, a mais antiga sai quando a lista enche. Sem lugar nenhum (a ficha já tem o que pode ter), nada muda.
 * @param {"origin"|"occupation"} kind
 */
export function toggleBackground(state, world, draft, kind, id) {
  const key = BACKGROUND_KEY[kind];
  if (!key || !id) return draft;
  const list = draft[key];
  if (list.includes(id)) return { ...draft, [key]: list.filter((x) => x !== id) };
  const room = backgroundRoom(state, world, draft, kind);
  if (room <= 0) return draft;
  return { ...draft, [key]: [...list.slice(Math.max(0, list.length - room + 1)), id] };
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
    occupations: state.occupations,
    iconic: state.iconic ?? [],
    powerTraitSwaps: state.powerTraitSwaps,
    powerPointSwaps: state.powerPointSwaps,
    extraPoints: state.extraPoints,
  };
}

/** A ficha mais o rascunho, na forma que `buildReport` lê. */
export function previewInput(state, world, draft) {
  const chosenOrigins = (draft.origins ?? []).map((id) => byId(world.origins, id)).filter(Boolean);
  const chosenOccupations = (draft.occupations ?? []).map((id) => byId(world.occupations, id)).filter(Boolean);
  const granted = [
    ...chosenOrigins.map((item) => ({ ...grantedNames(item), from: "origin" })),
    ...chosenOccupations.map((item) => ({ ...grantedNames(item), from: "occupation" })),
  ];
  const worldPower = (name) => (world.powers ?? []).find((power) => norm(power.name) === norm(name));

  const powers = [...state.powers];
  const traits = [...state.traits];
  const tags = [...state.tags];
  const origins = [...state.origins];
  const occupations = [...state.occupations];
  const have = (list, name) => list.some((entry) => norm(entry.name ?? entry) === norm(name));

  for (const origin of chosenOrigins) if (!have(origins, origin.name)) origins.push(origin.name);
  for (const occupation of chosenOccupations) if (!have(occupations, occupation.name)) occupations.push(occupation.name);
  // Traços e tags da origem e da ocupação não gastam escolha. Os poderes que a origem lista gastam (Livro Básico, p. 51:
  // "the powers listed here do not come for free. When creating a character, these powers must be picked first").
  for (const g of granted) {
    for (const name of g.powers) {
      if (have(powers, name)) continue;
      // Só o conjunto (para o bônus temático): os pré-requisitos dos poderes da origem não se conferem, a origem já os dá.
      const found = worldPower(name)?.system ?? {};
      const system = { powerSet: found.powerSet ?? "", narrative: !!found.narrative };
      powers.push({ name, system, granted: g.from === "occupation", background: true });
    }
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
    occupations,
    iconic: state.iconic ?? [],
    powerTraitSwaps: draft.powerTraitSwaps ?? state.powerTraitSwaps,
    powerPointSwaps: draft.powerPointSwaps ?? state.powerPointSwaps,
    extraPoints: draft.extraPoints ?? state.extraPoints,
  };
}

/** Relatório de construção do rascunho (mesmas contas da ficha). */
export function previewReport(state, world, draft) {
  return buildReport(previewInput(state, world, draft));
}

const problemKey = (p) => JSON.stringify([p.code, p.ability ?? "", p.power ?? "", p.kind ?? "", p.value ?? ""]);

/**
 * Os erros que impedem confirmar: os de cota (pontos, poderes, traços) e os que a ficha ainda não tinha.
 * Um problema antigo (um pré-requisito que já faltava antes) não prende o personagem no Construtor.
 */
export function blockingProblems(report, baseline) {
  const old = new Set((baseline?.problems ?? []).filter((p) => p.level === "error").map(problemKey));
  return report.problems.filter((p) => p.level === "error" && (QUOTA_CODES.has(p.code) || !old.has(problemKey(p))));
}

/** Os códigos que `stepGuide` devolve (o texto de cada um está no idioma, em `LevelUp.Guide.<código>`). */
export const GUIDE_CODES = Object.freeze([
  "ok",
  "conceptBoth",
  "conceptName",
  "conceptReal",
  "origin",
  "occupation",
  "traitsOne",
  "traitsMany",
  "traitsOver",
  "abilitiesOne",
  "abilitiesMany",
  "abilitiesOver",
  "powersOne",
  "powersMany",
  "powersOver",
  "personal",
  "reviewBlocked",
  "reviewNothing",
  "reviewOk",
]);

/**
 * O que falta num passo, para a linha de orientação e as marcas da lista de passos.
 * `tone`: `ok` (o passo está completo), `todo` (falta escolher algo) ou `error` (passou de um limite ou há erro que trava).
 * @param {string} step   Um dos `WIZARD_STEPS`
 * @param {object} info
 * @param {string} info.name           Codinome do rascunho
 * @param {string} info.realname       Nome real do rascunho
 * @param {number} info.origins        Origens que a ficha teria
 * @param {number} info.occupations    Ocupações que a ficha teria
 * @param {{points: number, powers: number, traits: number}} info.left    O que sobra por escolher (`remaining`)
 * @param {number} info.blocked        Quantos erros travam a confirmação
 * @param {boolean} info.changed       Há algo a gravar
 * @param {number} info.personalFilled Dados pessoais preenchidos
 * @returns {{tone: "ok"|"todo"|"error", code: string, n: number}}
 */
export function stepGuide(step, info) {
  const result = (tone, code, n = 0) => ({ tone, code, n });
  const quota = (left, one, many, over) => {
    if (left < 0) return result("error", over, -left);
    if (left === 1) return result("todo", one, 1);
    if (left > 1) return result("todo", many, left);
    return result("ok", "ok");
  };
  switch (step) {
    case "concept":
      if (!info.name && !info.realname) return result("todo", "conceptBoth");
      if (!info.name) return result("todo", "conceptName");
      if (!info.realname) return result("todo", "conceptReal");
      return result("ok", "ok");
    case "origin":
      return info.origins > 0 ? result("ok", "ok") : result("todo", "origin");
    case "occupation":
      return info.occupations > 0 ? result("ok", "ok") : result("todo", "occupation");
    case "traits":
      return quota(info.left.traits, "traitsOne", "traitsMany", "traitsOver");
    case "abilities":
      return quota(info.left.points, "abilitiesOne", "abilitiesMany", "abilitiesOver");
    case "powers":
      return quota(info.left.powers, "powersOne", "powersMany", "powersOver");
    case "personal":
      return info.personalFilled > 0 ? result("ok", "ok") : result("todo", "personal");
    case "review":
      if (info.blocked > 0) return result("error", "reviewBlocked", info.blocked);
      return info.changed ? result("ok", "reviewOk") : result("todo", "reviewNothing");
    default:
      return result("ok", "ok");
  }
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
  // Quem tem um nível maior de um poder numerado já tem os de baixo (Mighty 3 traz Mighty 1 e 2).
  const owned = impliedPowerNames(state.powers.map((p) => p.name));
  const grantedPowers = new Set(input.powers.filter((p) => p.granted || p.background).map((p) => norm(p.name)));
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

/**
 * Origens ou ocupações do mundo: `have` (já na ficha), `picked` (no rascunho), `ok` ou `full` (não cabe mais uma).
 * Cada linha traz o que concede (poderes, traços e tags).
 * @param {"origin"|"occupation"} kind
 */
export function backgroundRows(state, world, draft, kind) {
  const key = BACKGROUND_KEY[kind];
  if (!key) return [];
  const have = new Set(state[key].map(norm));
  const picked = new Set(draft[key]);
  const room = backgroundRoom(state, world, draft, kind);
  return world[key].map((item) => ({
    id: item.id,
    name: item.name,
    grants: grantedNames(item),
    status: picked.has(item.id) ? "picked" : have.has(norm(item.name)) ? "have" : room > 0 ? "ok" : "full",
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
  const names = (list, ids) => ids.map((id) => byId(list, id)?.name).filter(Boolean);
  const chosen = [...draft.origins, ...draft.occupations].map((id) => byId(world.origins, id) ?? byId(world.occupations, id));
  const personal = PERSONAL_FIELDS.filter((key) => String(draft.personal?.[key] ?? "") !== String(state.personal?.[key] ?? "")).map((key) => ({
    key,
    from: String(state.personal?.[key] ?? ""),
    to: String(draft.personal?.[key] ?? ""),
  }));
  const text = (key) => ({ from: String(state[key] ?? ""), to: String(draft[key] ?? "") });
  return {
    rankFrom: clampRank(state.rank),
    rankTo: draft.targetRank,
    rankCap: { from: clampRankCap(state.rankCap, state.rank), to: clampRankCap(draft.rankCap, state.rank) },
    name: draft.name && draft.name !== state.name ? text("name") : null,
    img: draft.img && draft.img !== String(state.img ?? "") ? draft.img : null,
    highConcept: draft.highConcept !== String(state.highConcept ?? "") ? text("highConcept") : null,
    abilities,
    powers: names(world.powers, draft.powers),
    traits: names(world.traits, draft.traits),
    tags: names(world.tags, draft.tags),
    origins: names(world.origins, draft.origins),
    occupations: names(world.occupations, draft.occupations),
    personal,
    swaps: {
      traits: { from: Math.max(0, toInt(state.powerTraitSwaps)), to: Math.max(0, toInt(draft.powerTraitSwaps)) },
      points: { from: Math.max(0, toInt(state.powerPointSwaps)), to: Math.max(0, toInt(draft.powerPointSwaps)) },
    },
    extraPoints: { from: toInt(state.extraPoints), to: toInt(draft.extraPoints) },
    grants: chosen.map(grantedNames).reduce(
      (all, g) => ({ powers: [...all.powers, ...g.powers], traits: [...all.traits, ...g.traits], tags: [...all.tags, ...g.tags] }),
      { powers: [], traits: [], tags: [] }
    ),
  };
}

/**
 * A pessoa mudou alguma coisa no rascunho? O Rank que o Construtor sugere sozinho ao abrir (o seguinte, quando a construção
 * está completa) não conta: abrir e fechar a janela sem mexer em nada não guarda rascunho.
 */
export function hasUserChanges(state, world, draft) {
  const changes = draftChanges(state, world, draft);
  if (!hasChanges(changes)) return false;
  const onlyRank = !hasChanges({ ...changes, rankTo: changes.rankFrom });
  return !(onlyRank && draft.targetRank === newDraft(state).targetRank);
}

/** Há algo a mudar (Rank, atributo, escolha ou dado pessoal)? */
export function hasChanges(changes) {
  return (
    changes.rankTo !== changes.rankFrom ||
    changes.rankCap.to !== changes.rankCap.from ||
    !!changes.name ||
    !!changes.img ||
    !!changes.highConcept ||
    changes.abilities.length > 0 ||
    changes.powers.length > 0 ||
    changes.traits.length > 0 ||
    changes.tags.length > 0 ||
    changes.origins.length > 0 ||
    changes.occupations.length > 0 ||
    changes.personal.length > 0 ||
    changes.extraPoints.to !== changes.extraPoints.from
  );
}

/**
 * Os ids dos itens a criar na ficha, na ordem: origens e ocupações primeiro (concedem o resto), depois poderes, traços e tags.
 * @returns {string[]}
 */
export function itemsToAdd(draft) {
  return [...draft.origins, ...draft.occupations, ...draft.powers, ...draft.traits, ...draft.tags].filter(Boolean);
}

/** As mudanças de dados do ator (nome, Rank, atributos, conceito, dados pessoais e trocas) que a confirmação grava. */
export function actorUpdates(state, draft) {
  const updates = {};
  if (draft.name && draft.name !== state.name) updates.name = draft.name;
  if (draft.img && draft.img !== String(state.img ?? "")) updates.img = draft.img;
  if (draft.targetRank !== clampRank(state.rank)) updates["system.attributes.rank.value"] = draft.targetRank;
  if (clampRankCap(draft.rankCap, state.rank) !== clampRankCap(state.rankCap, state.rank)) updates["system.rankCap"] = clampRankCap(draft.rankCap, state.rank);
  if (draft.highConcept !== String(state.highConcept ?? "")) updates["system.highConcept"] = draft.highConcept;
  for (const key of Object.keys(draft.abilities)) {
    if (toInt(draft.abilities[key]) !== toInt(state.abilities[key])) updates[`system.abilities.${key}.value`] = toInt(draft.abilities[key]);
  }
  for (const key of PERSONAL_FIELDS) {
    const value = String(draft.personal?.[key] ?? "");
    if (value === String(state.personal?.[key] ?? "")) continue;
    // Personalidade e História: o texto simples do Construtor volta para a ficha como parágrafos.
    updates[`system.${key}`] = RICH_PERSONAL_FIELDS.includes(key) ? textToRich(value) : value;
  }
  if (Math.max(0, toInt(draft.powerTraitSwaps)) !== Math.max(0, toInt(state.powerTraitSwaps))) updates["system.powerTraitSwaps"] = Math.max(0, toInt(draft.powerTraitSwaps));
  if (Math.max(0, toInt(draft.powerPointSwaps)) !== Math.max(0, toInt(state.powerPointSwaps))) updates["system.powerPointSwaps"] = Math.max(0, toInt(draft.powerPointSwaps));
  if (toInt(draft.extraPoints) !== toInt(state.extraPoints)) updates["system.extraPoints"] = toInt(draft.extraPoints);
  return updates;
}
