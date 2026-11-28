/**
 * Regras de gasto de Karma em funções puras (sem Foundry).
 *
 * Livro Básico (Personagens, Karma):
 *  - Depois de um teste, o personagem gasta 1 Karma para ter um edge (re-rola um dado e fica com o melhor).
 *  - Quando um inimigo faz um teste que afeta o personagem, o alvo gasta 1 Karma para dar trouble ao atacante
 *    (o atacante re-rola o MELHOR dos dados dele e fica com o pior).
 *  - Ninguém gasta mais de 1 Karma no mesmo teste. Recuperação com Karma não aceita Karma para re-rolar.
 *  - O Karma volta ao número padrão (Rank, só para Heroic) depois de uma boa noite de sono; o excesso some.
 *  - O Narrador dá Karma por boa interpretação, salvar alguém, discurso inspirador, frase de efeito ou traço desafiador.
 *
 * Spider-Verse (Bad Karma): quem tem o traço Weird pode gastar mais de 1 Karma no mesmo teste e, depois de gastar
 * todo o Karma, gastar até Rank pontos que não tem por dia. Cada ponto extra ou emprestado cria 1 de Bad Karma.
 * O Karma ganho paga Bad Karma antes (1 por ponto), inclusive o do descanso.
 *
 * Secret Wars (A Primeira Família, Rally nível 2): na batalha, quem ficou sem Karma gasta 1 Karma de outro membro da equipe.
 */

import { toInt } from "./rules.mjs";

/** O nome é o traço Weird (em inglês ou "Estranho")? */
export function isWeirdName(name) {
  const text = String(name ?? "").toLowerCase().trim();
  return /(^|[\s(])weird($|[\s)])/.test(text) || /^estranh[oa]($|[\s(])/.test(text);
}

/** Algum dos nomes é o traço Weird? */
export function hasWeird(names) {
  return [...(names ?? [])].some(isWeirdName);
}

/**
 * Como 1 ponto de Karma pode ser pago num teste.
 *
 * @param {object} input
 * @param {number} input.available       Karma que o personagem tem
 * @param {number} [input.spentOnCheck]  Pontos que o personagem já gastou neste teste
 * @param {boolean} [input.weird]        Tem o traço Weird?
 * @param {number} [input.borrowedToday] Pontos emprestados hoje
 * @param {number} [input.rank]
 * @param {boolean} [input.shared]       A Primeira Família está valendo?
 * @param {number} [input.donors]        Quantos outros personagens têm Karma para dar
 * @returns {{ok: boolean, source: "own"|"team"|"borrowed"|null, bad: 0|1, reason: string}}
 *   `source` diz de onde vem o ponto, `bad` se cria 1 de Bad Karma e `reason` ("limit", "noKarma" ou "borrowLimit") por que não deu.
 */
export function planKarmaSpend({ available, spentOnCheck = 0, weird = false, borrowedToday = 0, rank = 1, shared = false, donors = 0 }) {
  const spent = Math.max(0, toInt(spentOnCheck));
  if (spent >= 1 && !weird) return { ok: false, source: null, bad: 0, reason: "limit" };
  const extra = spent >= 1 ? 1 : 0;

  if (toInt(available) > 0) return { ok: true, source: "own", bad: extra, reason: "" };
  if (shared && toInt(donors) > 0) return { ok: true, source: "team", bad: extra, reason: "" };
  if (weird) {
    if (toInt(borrowedToday) < Math.max(1, toInt(rank, 1))) return { ok: true, source: "borrowed", bad: 1, reason: "" };
    return { ok: false, source: null, bad: 0, reason: "borrowLimit" };
  }
  return { ok: false, source: null, bad: 0, reason: "noKarma" };
}

/**
 * O que muda na ficha de quem gasta o ponto: Karma, Bad Karma e pontos emprestados.
 * @param {{value:number, bad:number, borrowed:number}} karma
 * @param {{source: "own"|"team"|"borrowed", bad: number}} plan
 * @returns {{value:number, bad:number, borrowed:number}}
 */
export function karmaAfterSpend(karma, plan) {
  const next = { value: toInt(karma.value), bad: toInt(karma.bad), borrowed: toInt(karma.borrowed) };
  if (plan.source === "own") next.value -= 1;
  if (plan.source === "borrowed") next.borrowed += 1;
  // Do Karma de outro membro (team) quem gasta não perde o seu: o doador perde 1.
  next.bad += plan.bad ?? 0;
  next.value = Math.max(0, next.value);
  return next;
}

/**
 * Karma que o personagem ganha (o Narrador deu): primeiro paga Bad Karma, 1 por ponto. O Karma pode passar do padrão.
 * @returns {{value:number, bad:number, paid:number, gained:number}}
 */
export function karmaAfterAward({ value, bad = 0 }, amount) {
  const give = Math.max(0, toInt(amount));
  const paid = Math.min(Math.max(0, toInt(bad)), give);
  const gained = give - paid;
  return { value: toInt(value) + gained, bad: toInt(bad) - paid, paid, gained };
}

/**
 * Karma depois de uma boa noite de sono: volta ao número padrão (o excesso some; quem não é herói fica sem).
 * O Karma que volta paga Bad Karma antes.
 * @returns {{value:number, bad:number, paid:number, gained:number, lost:number}}
 */
export function karmaAfterSleep({ value, max, bad = 0 }) {
  const cur = Math.max(0, toInt(value));
  const top = Math.max(0, toInt(max));
  if (cur >= top) return { value: top, bad: toInt(bad), paid: 0, gained: 0, lost: cur - top };
  const back = top - cur;
  const paid = Math.min(Math.max(0, toInt(bad)), back);
  return { value: top - paid, bad: toInt(bad) - paid, paid, gained: back - paid, lost: 0 };
}

/** Pontos que o personagem já gastou neste teste (guardados na mensagem, por personagem). */
export function karmaSpentOn(roll, actorId) {
  return Math.max(0, toInt(roll?.karma?.[actorId]));
}

/** O mapa de Karma gasto no teste, com mais 1 ponto para o personagem. */
export function withKarmaSpent(roll, actorId) {
  const map = { ...(roll?.karma ?? {}) };
  map[actorId] = karmaSpentOn(roll, actorId) + 1;
  return map;
}
