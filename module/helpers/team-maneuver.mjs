/**
 * Manobra de equipe: regras puras (sem Foundry).
 *
 * Livro Básico (Combate, Manobras de equipe, p. 38-39):
 *  - Equipe: no mínimo 2 personagens. Cada personagem participa de uma só manobra por batalha.
 *  - Tipos: ofensiva, defensiva e de apoio (rally), cada um com 3 níveis.
 *  - O nível máximo vem do Patamar (Rank) médio da equipe: 1-2 nível 1 (5 de Foco por membro),
 *    3-4 nível 2 (10 de Foco), 5-6 nível 3 (15 de Foco). Dá para usar um nível menor e pagar o custo menor.
 *  - Só se ativa no começo de uma rodada. Cada membro paga o Foco por conta própria; quem não consegue
 *    pode gastar 1 de Karma. Quem não paga não recebe os benefícios.
 *  - Efeitos: ofensiva (vantagem, rolar de novo, Fantástico), defensiva (Redução de Dano 2/4/8 na rodada),
 *    apoio (desvantagem em todas as ações contra a equipe, recuperação, curar um caído).
 *
 * Leituras assumidas (estão em docs/PENDENCIAS.md):
 *  - O Patamar médio é arredondado para baixo (2,5 conta como 2).
 *  - O Foco da manobra segue a regra geral de gastar Foco (no máximo 5 x Rank de uma vez e nunca deixa o Foco abaixo de 1).
 *  - A Redução de Dano defensiva vale para a Saúde e não soma com outras (vale a maior).
 *
 * Manobras por equipe (catálogo em team-maneuvers-catalog.mjs): a reunião pode escolher uma delas em vez de tipo e nível
 * livres. A escolha trava o tipo e o nível nos da manobra (o custo e o Rank médio exigido seguem o nível) e troca o efeito
 * padrão pelo da manobra.
 */

import { canSpendFocus, clampRank, toInt } from "./rules.mjs";
import { specialById } from "./team-maneuvers-catalog.mjs";

/** Tipos de manobra, na ordem em que aparecem. */
export const MANEUVER_TYPES = Object.freeze(["offensive", "defensive", "rally"]);

/** Níveis de manobra. */
export const MANEUVER_LEVELS = Object.freeze([1, 2, 3]);

/** Foco que cada membro paga, por nível. */
export const MANEUVER_FOCUS_COST = Object.freeze({ 1: 5, 2: 10, 3: 15 });

/** Redução de Dano da manobra defensiva, por nível. */
export const MANEUVER_REDUCTION = Object.freeze({ 1: 2, 2: 4, 3: 8 });

/** Motivos pelos quais a manobra não pode ser ativada (`planActivation`). */
export const PROBLEM_CODES = Object.freeze(["closed", "noType", "fewMembers", "fewPayers", "levelTooHigh"]);

/** Mínimo de membros para formar a equipe. */
export const MIN_MEMBERS = 2;

/** Situações da reunião. */
export const STATUS = Object.freeze({ gathering: "gathering", active: "active", cancelled: "cancelled" });

/** O tipo é um dos três? (senão, vazio) */
export function normalizeType(type) {
  const key = String(type ?? "");
  return MANEUVER_TYPES.includes(key) ? key : "";
}

/** Nível entre 1 e 3 (o que não é número vira 1). */
export function normalizeLevel(level) {
  const n = toInt(level, 1);
  return Math.min(3, Math.max(1, n));
}

/** Foco que cada membro paga neste nível. */
export function maneuverFocusCost(level) {
  return MANEUVER_FOCUS_COST[normalizeLevel(level)];
}

/** Redução de Dano da manobra defensiva neste nível. */
export function maneuverReduction(level) {
  return MANEUVER_REDUCTION[normalizeLevel(level)];
}

/**
 * Patamar médio dos membros (sem arredondar). 0 se não há ninguém.
 * @param {number[]} ranks
 */
export function averageRank(ranks) {
  const list = [...(ranks ?? [])].map((r) => clampRank(r));
  if (!list.length) return 0;
  return list.reduce((sum, r) => sum + r, 0) / list.length;
}

/**
 * Nível máximo de manobra que o Patamar médio permite (0 sem membros).
 * 1-2 vale nível 1, 3-4 nível 2, 5-6 nível 3; a média é arredondada para baixo.
 * @param {number} average
 */
export function maxManeuverLevel(average) {
  const avg = Number(average);
  if (!Number.isFinite(avg) || avg < 1) return 0;
  return Math.min(3, Math.ceil(Math.floor(avg) / 2));
}

/* -------------------------------------------- */
/*  Reunião (estado guardado na mensagem do chat) */
/* -------------------------------------------- */

/**
 * Reunião nova. O personagem que reuniu a equipe entra sozinho como primeiro membro.
 * @param {object} input
 * @param {string} input.type
 * @param {number} input.level
 * @param {string} [input.special]   Id de uma manobra por equipe (o tipo e o nível dela valem no lugar dos de cima)
 * @param {{actorId: string, name: string, userId?: string, snap?: object}} input.initiator
 */
export function newGathering({ type, level, special = "", initiator }) {
  const entry = specialById(special);
  return {
    type: entry ? entry.type : normalizeType(type),
    level: entry ? entry.level : normalizeLevel(level),
    special: entry ? entry.id : "",
    initiator: initiator.actorId,
    status: STATUS.gathering,
    members: [memberEntry(initiator)],
  };
}

/**
 * Linha de um membro na reunião. O `snap` (Rank, Foco, Karma e imagem na última vez que o Narrador mexeu na reunião)
 * serve a quem não enxerga o personagem do outro jogador; quem enxerga usa a ficha de verdade.
 */
function memberEntry(member) {
  const snap = member.snap && typeof member.snap === "object" ? member.snap : {};
  return {
    actorId: member.actorId,
    name: String(member.name ?? ""),
    userId: member.userId ?? "",
    snap: { rank: clampRank(snap.rank), focus: toInt(snap.focus), karma: toInt(snap.karma), img: String(snap.img ?? "") },
  };
}

/**
 * Põe um personagem na reunião.
 * @returns {{state: object, ok: boolean, reason: ""|"closed"|"duplicate"|"invalid"}}
 */
export function addMember(state, member) {
  if (state.status !== STATUS.gathering) return { state, ok: false, reason: "closed" };
  if (!member?.actorId) return { state, ok: false, reason: "invalid" };
  if (state.members.some((m) => m.actorId === member.actorId)) return { state, ok: false, reason: "duplicate" };
  return { state: { ...state, members: [...state.members, memberEntry(member)] }, ok: true, reason: "" };
}

/**
 * Tira um personagem da reunião. Quem reuniu a equipe sai só se desfizer a reunião (cancelar).
 * @returns {{state: object, ok: boolean, reason: ""|"closed"|"initiator"|"missing"}}
 */
export function removeMember(state, actorId) {
  if (state.status !== STATUS.gathering) return { state, ok: false, reason: "closed" };
  if (actorId === state.initiator) return { state, ok: false, reason: "initiator" };
  if (!state.members.some((m) => m.actorId === actorId)) return { state, ok: false, reason: "missing" };
  return { state: { ...state, members: state.members.filter((m) => m.actorId !== actorId) }, ok: true, reason: "" };
}

/** Atualiza o retrato (Rank, Foco, Karma e imagem) dos membros; `snaps` é `{ [actorId]: {...} }` só com quem a mesa consegue ler. */
export function refreshSnaps(state, snaps) {
  return { ...state, members: state.members.map((m) => (snaps?.[m.actorId] ? memberEntry({ ...m, snap: snaps[m.actorId] }) : m)) };
}

/**
 * Muda o tipo, o nível e/ou a manobra por equipe escolhidos (valores fora do permitido são ignorados).
 *
 * Com `special` de uma manobra do catálogo, o tipo e o nível passam a ser os dela e ficam travados: pedidos de tipo ou nível
 * enquanto ela está escolhida não valem. `special` vazio (ou desconhecido) volta às manobras padrão e libera tipo e nível,
 * que ficam como estavam a menos que o mesmo pedido traga outros.
 */
export function setChoice(state, { type, level, special } = {}) {
  if (state.status !== STATUS.gathering) return state;
  let next = { ...state, special: state.special ?? "" };
  if (special !== undefined) {
    const entry = specialById(special);
    if (entry) return { ...next, special: entry.id, type: entry.type, level: entry.level };
    next = { ...next, special: "" };
  } else if (next.special) {
    return next;
  }
  return {
    ...next,
    type: type === undefined ? next.type : normalizeType(type),
    level: level === undefined ? next.level : normalizeLevel(level),
  };
}

/* -------------------------------------------- */
/*  Pagamento e ativação                        */
/* -------------------------------------------- */

/**
 * Como um membro paga o custo: Foco se pode; senão 1 de Karma; senão não paga (e fica sem os benefícios).
 * @param {object} input
 * @param {number} input.cost    Foco do nível
 * @param {number} input.rank
 * @param {number} input.focus   Foco atual
 * @param {number} input.karma   Karma atual
 * @returns {{method: "focus"|"karma"|"none", reason: ""|"limit"|"low"|"noKarma"}}
 *   `reason` diz por que o Foco não serviu (ou por que nem o Karma serviu).
 */
export function planMemberPayment({ cost, rank, focus, karma }) {
  const check = canSpendFocus({ amount: cost, rank, current: focus });
  if (check.ok) return { method: "focus", reason: "" };
  if (toInt(karma) >= 1) return { method: "karma", reason: check.reason };
  return { method: "none", reason: "noKarma" };
}

/**
 * Confere a reunião e diz o que acontece com cada membro se a manobra for ativada agora.
 *
 * @param {object} input
 * @param {object} input.state                            Reunião
 * @param {Object<string, {rank:number, focus:number, karma:number}>} input.actors   Dados de cada membro, por id
 * @param {Iterable<string>} [input.used]                  Quem já participou de uma manobra nesta batalha
 * @returns {{
 *   ok: boolean,
 *   problems: string[],
 *   average: number,
 *   maxLevel: number,
 *   cost: number,
 *   members: Array<{actorId: string, name: string, rank: number, focus: number, karma: number, method: "focus"|"karma"|"none", reason: string, locked: boolean}>,
 *   payers: number
 * }}
 *   `problems`: "closed", "noType", "fewMembers", "levelTooHigh", "fewPayers".
 */
export function planActivation({ state, actors, used = [] }) {
  const usedSet = new Set(used);
  const cost = maneuverFocusCost(state.level);
  const members = state.members.map((m) => {
    const data = actors?.[m.actorId] ?? {};
    const rank = clampRank(data.rank);
    const focus = toInt(data.focus);
    const karma = toInt(data.karma);
    const locked = usedSet.has(m.actorId);
    const pay = locked ? { method: "none", reason: "locked" } : planMemberPayment({ cost, rank, focus, karma });
    return { actorId: m.actorId, name: m.name, rank, focus, karma, method: pay.method, reason: pay.reason, locked };
  });
  const average = averageRank(members.map((m) => m.rank));
  const maxLevel = maxManeuverLevel(average);
  const payers = members.filter((m) => m.method !== "none").length;

  const problems = [];
  if (state.status !== STATUS.gathering) problems.push("closed");
  if (!state.type) problems.push("noType");
  if (members.length < MIN_MEMBERS) problems.push("fewMembers");
  else if (payers < MIN_MEMBERS) problems.push("fewPayers");
  if (members.length >= MIN_MEMBERS && state.level > maxLevel) problems.push("levelTooHigh");

  return { ok: problems.length === 0, problems, average, maxLevel, cost, members, payers };
}

/* -------------------------------------------- */
/*  Uma manobra por batalha                     */
/* -------------------------------------------- */

/** Ids de quem já participou de uma manobra (o valor guardado no combate: `{ [actorId]: {...} }`). */
export function usedActorIds(stored) {
  return Object.keys(stored && typeof stored === "object" ? stored : {});
}

/**
 * O que o combate guarda depois da ativação: cada membro que pagou fica marcado.
 * @param {object|undefined} stored   Valor de antes
 * @param {string[]} actorIds         Quem pagou
 * @param {{type: string, level: number, round: number}} info
 */
export function markUsed(stored, actorIds, { type, level, round }) {
  const next = { ...(stored && typeof stored === "object" ? stored : {}) };
  for (const id of actorIds) next[id] = { type, level, round: toInt(round) };
  return next;
}
