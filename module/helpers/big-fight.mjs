/**
 * Grandes Lutas (Vingadores, capítulo 8, "Big Fights"): regras para batalhas com muitos adversários, que o sistema comum
 * deixa lentas. Só funções puras (sem Foundry).
 *
 * O que o livro manda (e este módulo calcula):
 *  - Iniciativa por lado: cada lado rola uma vez com o melhor modificador de iniciativa dele; vence o maior total e,
 *    empatando, os heróis; sem rodada bônus (Fantásticos não contam);
 *  - Movimento ignorado: todos alcançam todos;
 *  - Adversários iguais formam um grupo, com a Saúde e o Foco somados; o dano do herói tira Saúde do grupo inteiro e, cada
 *    vez que o total fecha a Saúde de um integrante, ele sai da luta (inconsciente);
 *  - Vários alvos: um ataque que acerta dois alvos vale como um só contra o grupo; um que atinge mais de dois alcança
 *    todo o grupo, até o máximo de alvos do ataque ou 10 (o que for menos), e o efeito de um Fantástico vale para todos;
 *  - Vez dos adversários: se o ataque custa Foco, cada integrante paga e o custo sai do Foco do grupo; o grupo ataca todos
 *    os heróis de uma vez, repartindo os ataques por igual (os que sobram vão para os heróis de Rank mais alto, e o
 *    empate se resolve no sorteio); há uma só rolagem para o grupo, com +1 para cada adversário além do primeiro contra
 *    o herói mais visado, comparada com a Defesa de cada herói.
 *
 * O sistema representa cada grupo por um personagem (NPC) cuja Saúde e Foco são o total do grupo.
 */
import { toInt } from "./rules.mjs";

export const SIDES = Object.freeze(["heroes", "foes"]);
/** Um ataque em área atinge no máximo isto (o livro: "até dez alvos"). */
export const AREA_MAX_TARGETS = 10;

/** O outro lado. */
export function otherSide(side) {
  return side === "foes" ? "heroes" : "foes";
}

/* -------------------------------------------- */
/*  Grupos                                      */
/* -------------------------------------------- */

/** Saúde (ou Foco) de cada integrante, no mínimo 1 (para a conta nunca dividir por zero). */
function each(value) {
  return Math.max(1, toInt(value));
}

/**
 * Quantos integrantes ainda estão de pé: a Saúde do grupo dividida pela de um integrante, para cima.
 * (360 de Saúde com 30 cada = 12; depois de 39 de dano, 321 = 11 integrantes.)
 * @param {number} health      Saúde que o grupo tem agora
 * @param {number} healthEach  Saúde de um integrante
 */
export function membersLeft(health, healthEach) {
  const value = toInt(health);
  return value <= 0 ? 0 : Math.ceil(value / each(healthEach));
}

/**
 * Como a Saúde do grupo se reparte: os que estão inteiros e o que sobrou do ferido.
 * (183 de Saúde com 30 cada = 6 inteiros e 1 com 3.)
 * @returns {{full: number, partial: number}}   `partial` é 0 quando todos estão inteiros
 */
export function healthSplit(health, healthEach) {
  const value = Math.max(0, toInt(health));
  const size = each(healthEach);
  return { full: Math.floor(value / size), partial: value % size };
}

/** A Saúde e o Foco somados de um grupo novo. */
export function groupTotals({ count, healthEach, focusEach }) {
  const n = Math.max(0, toInt(count));
  return { health: n * Math.max(0, toInt(healthEach)), focus: n * Math.max(0, toInt(focusEach)) };
}

/** O Foco que o grupo pode ter com os integrantes que restam (quando um sai, leva o Foco dele). */
export function focusCap(members, focusEach) {
  return Math.max(0, toInt(members)) * Math.max(0, toInt(focusEach));
}

/**
 * O Foco do grupo depois que integrantes saíram: não passa do que os que ficaram têm.
 * @returns {number|null}   O novo Foco, ou `null` se não precisa mudar
 */
export function focusAfterLosses({ health, healthEach, focus, focusEach }) {
  const cap = focusCap(membersLeft(health, healthEach), focusEach);
  const value = toInt(focus);
  return value > cap ? cap : null;
}

/** O custo em Foco de um ataque do grupo: cada integrante paga o custo do ataque. */
export function groupFocusCost(costEach, members) {
  return Math.max(0, toInt(costEach)) * Math.max(0, toInt(members));
}

/* -------------------------------------------- */
/*  Ataques dos heróis em vários alvos          */
/* -------------------------------------------- */

/**
 * Quantos integrantes do grupo um ataque dos heróis atinge. Ataque de um ou dois alvos vale como um só (não se divide o
 * dano); de mais de dois, atinge todo o grupo até o máximo de alvos do ataque, 10 ou os integrantes que restam.
 * @param {object} input
 * @param {number} input.targets   Quantos alvos o ataque pode atingir
 * @param {number} input.members   Integrantes de pé
 */
export function areaTargets({ targets, members }) {
  const reach = toInt(targets);
  const left = Math.max(0, toInt(members));
  if (left === 0) return 0;
  if (reach <= 2) return 1;
  return Math.min(reach, AREA_MAX_TARGETS, left);
}

/** O dano total de um ataque em área: o dano de cada alvo vezes os alvos atingidos. */
export function areaDamage(perTarget, hits) {
  return Math.max(0, toInt(perTarget)) * Math.max(0, toInt(hits));
}

/* -------------------------------------------- */
/*  Iniciativa por lado                         */
/* -------------------------------------------- */

/** O melhor modificador de iniciativa de um lado (0 se não há ninguém). */
export function bestModifier(modifiers) {
  const list = (modifiers ?? []).map((m) => Number(m)).filter((m) => Number.isFinite(m));
  return list.length ? Math.max(...list.map((m) => Math.trunc(m))) : 0;
}

/** Quem age primeiro: o maior total; em caso de empate, os heróis. */
export function firstSide({ heroes, foes }) {
  return toInt(foes) > toInt(heroes) ? "foes" : "heroes";
}

/* -------------------------------------------- */
/*  Ataques dos adversários                     */
/* -------------------------------------------- */

/** Embaralha uma cópia da lista (Fisher-Yates) com o sorteio dado. */
function shuffled(list, random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(random() * (i + 1)));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Reparte os ataques do grupo entre os heróis, por igual. Os ataques que sobram vão para os heróis de Rank mais alto, antes
 * dos de Rank mais baixo; no mesmo Rank o Narrador sorteia.
 * (12 agentes contra Thor 6, Viúva 4, Capitão 4, Hulk 6 e Homem de Ferro 5: dois para cada um e os dois que sobram para Thor e Hulk.)
 *
 * @param {object} input
 * @param {number} input.attackers
 * @param {Array<{id: string, rank: number}>} input.heroes
 * @param {() => number} [input.random]   Sorteio de 0 a 1 (padrão: Math.random)
 * @returns {Array<{id: string, count: number}>}   Na mesma ordem dos heróis
 */
export function distributeAttacks({ attackers, heroes, random = Math.random }) {
  const list = (heroes ?? []).filter((hero) => hero?.id !== undefined && hero?.id !== null);
  if (!list.length) return [];
  const total = Math.max(0, toInt(attackers));
  const base = Math.floor(total / list.length);
  let extra = total % list.length;
  const counts = new Map(list.map((hero) => [hero.id, base]));

  const ranks = [...new Set(list.map((hero) => toInt(hero.rank)))].sort((a, b) => b - a);
  for (const rank of ranks) {
    if (extra <= 0) break;
    const tier = list.filter((hero) => toInt(hero.rank) === rank);
    const chosen = extra >= tier.length ? tier : shuffled(tier, random).slice(0, extra);
    for (const hero of chosen) counts.set(hero.id, counts.get(hero.id) + 1);
    extra -= chosen.length;
  }
  return list.map((hero) => ({ id: hero.id, count: counts.get(hero.id) }));
}

/** O bônus da rolagem do grupo: +1 para cada atacante além do primeiro contra o herói mais visado. */
export function groupAttackBonus(counts) {
  const most = Math.max(0, ...(counts ?? []).map((n) => toInt(n)));
  return Math.max(0, most - 1);
}

/* -------------------------------------------- */
/*  Estado da luta                              */
/* -------------------------------------------- */

/** A luta como começa (o Narrador guarda isto numa configuração do mundo). */
export function emptyFight() {
  return { active: false, round: 1, first: "", turn: "", initiative: null, heroes: [], groups: [] };
}

/** Lista de ids sem repetir nem vazios. */
function ids(list) {
  return [...new Set((Array.isArray(list) ? list : []).map((id) => String(id ?? "")).filter(Boolean))];
}

/** O estado lido do mundo, sempre inteiro e válido (a configuração pode ter lixo ou faltar). */
export function normalizeFight(raw) {
  const base = emptyFight();
  if (!raw || typeof raw !== "object") return base;
  const side = (value) => (SIDES.includes(value) ? value : "");
  const first = side(raw.first);
  const init = raw.initiative && typeof raw.initiative === "object" ? { heroes: toInt(raw.initiative.heroes), foes: toInt(raw.initiative.foes) } : null;
  return {
    active: raw.active === true,
    round: Math.max(1, toInt(raw.round, 1)),
    first,
    turn: first ? side(raw.turn) || first : "",
    initiative: init,
    heroes: ids(raw.heroes),
    groups: ids(raw.groups),
  };
}

/** Começa a luta: guarda a iniciativa dos lados e deixa o primeiro lado agir. */
export function startFight(fight, { heroes, foes }) {
  const state = normalizeFight(fight);
  const first = firstSide({ heroes, foes });
  return { ...state, active: true, round: 1, first, turn: first, initiative: { heroes: toInt(heroes), foes: toInt(foes) } };
}

/**
 * Passa a vez: do primeiro lado ao segundo na mesma rodada; do segundo, ao primeiro na rodada seguinte.
 * Sem iniciativa rolada, os heróis agem primeiro.
 */
export function nextTurn(fight) {
  const state = normalizeFight(fight);
  const first = state.first || "heroes";
  const turn = state.turn || first;
  if (turn === first) return { ...state, first, turn: otherSide(first) };
  return { ...state, first, turn: first, round: state.round + 1 };
}

/** Troca quem age primeiro (o Narrador corrige um empate ou uma decisão de cena). */
export function swapFirst(fight) {
  const state = normalizeFight(fight);
  const first = otherSide(state.first || "heroes");
  return { ...state, first, turn: first };
}

/* -------------------------------------------- */
/*  Personagem que representa o grupo           */
/* -------------------------------------------- */

/** Os dados do grupo guardados na ficha (`flags.mmrpg.group`), ou `null` se o personagem não é um grupo. */
export function groupInfo(flag) {
  if (!flag || typeof flag !== "object") return null;
  const count = toInt(flag.count);
  if (count < 1) return null;
  return { count, healthEach: each(flag.healthEach), focusEach: Math.max(0, toInt(flag.focusEach)) };
}

/**
 * Os dados do personagem que representa um grupo, a partir dos de um adversário (uma cópia, com o total de Saúde e Foco).
 * A Saúde e o Foco passam a ser digitados (sem cálculo automático), porque o total do grupo é a conta da luta.
 *
 * @param {object} source                       Dados do adversário (`actor.toObject()`)
 * @param {object} input
 * @param {number} input.count
 * @param {string} [input.name]                  Padrão: "Nome (xN)"
 * @param {number} [input.healthEach]            Saúde de um integrante (padrão: o máximo gravado na cópia)
 * @param {number} [input.focusEach]             Foco de um integrante (padrão: o máximo gravado na cópia)
 * @returns {object}
 */
export function groupActorData(source, { count, name = "", healthEach, focusEach }) {
  const n = Math.max(1, toInt(count));
  const data = JSON.parse(JSON.stringify(source ?? {}));
  delete data._id;
  delete data._stats;
  const eachHealth = each(healthEach === undefined ? data.system?.health?.max : healthEach);
  const eachFocus = Math.max(0, toInt(focusEach === undefined ? data.system?.focus?.max : focusEach));
  const totals = groupTotals({ count: n, healthEach: eachHealth, focusEach: eachFocus });
  data.name = String(name || "").trim() || `${data.name ?? ""} (x${n})`;
  data.system = {
    ...(data.system ?? {}),
    autoResources: false,
    health: { ...(data.system?.health ?? {}), value: totals.health, max: totals.health },
    focus: { ...(data.system?.focus ?? {}), value: totals.focus, max: totals.focus },
  };
  data.flags = { ...(data.flags ?? {}), mmrpg: { ...(data.flags?.mmrpg ?? {}), group: { count: n, healthEach: eachHealth, focusEach: eachFocus } } };
  return data;
}
