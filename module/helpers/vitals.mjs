/**
 * Ações da ficha sobre Saúde, Foco, Karma e condições: dano, cura, gasto de Foco, recuperação com
 * Karma, descanso e histórico. Cada função recebe o ator e faz a mudança (e o registro) de uma vez.
 *
 * As contas ficam em rules.mjs; aqui só se lê a ficha, grava a mudança e avisa no chat.
 */
import {
  afterGain,
  afterLoss,
  canSpendFocus,
  clampRank,
  CONDITIONS,
  EXHAUSTION_MAX,
  exhaustionLevel,
  focusSurcharge,
  pushHistory,
  powerFocusCost,
  recoveryAmount,
  restAmount,
  toInt,
  turnEndDamage,
  vitalConditions,
} from "./rules.mjs";

import { askRecoveryPayer } from "./karma-dialogs.mjs";
import { restMultipliers } from "./headquarters-effects.mjs";
import { recoveryAddsAbility, sharedKarmaEnabled } from "./settings.mjs";
import { isInfinite, isRankX, RANK_X, rankXDamage } from "./rank-x.mjs";
import { focusBoost } from "./focus-boost.mjs";
import {
  hasWeird,
  karmaAfterAward,
  karmaAfterSleep,
  karmaAfterSpend,
  planKarmaSpend,
} from "./karma.mjs";

const SCOPE = "mmrpg";
const localize = (key) => game.i18n.localize(key);
const format = (key, data) => game.i18n.format(key, data);
const esc = (text) => Handlebars.escapeExpression(String(text ?? ""));

/** Chave de texto do nome de uma reserva. */
const POOL_LABEL = { health: "MARVEL_MULTIVERSE.Resource.health", focus: "MARVEL_MULTIVERSE.Resource.focus", karma: "MARVEL_MULTIVERSE.Resource.karma" };

const poolName = (key) => localize(POOL_LABEL[key] ?? key);

/* -------------------------------------------- */
/*  Histórico                                   */
/* -------------------------------------------- */

/**
 * Acrescenta uma linha ao histórico da ficha. Nunca derruba quem chamou: se não der para gravar, segue.
 * @param {Actor} actor
 * @param {{type: string, text: string, delta?: number}} entry
 */
export async function logHistory(actor, entry) {
  if (!actor?.isOwner) return;
  try {
    const history = pushHistory(actor.system.activityLog, entry);
    await actor.update({ "system.activityLog": history }, { mmrpgHistory: true, render: true });
  } catch (err) {
    console.warn(`${SCOPE} | não foi possível gravar o histórico`, err);
  }
}

/* -------------------------------------------- */
/*  Condições                                   */
/* -------------------------------------------- */

/** A condição está ligada? */
export function hasCondition(actor, id) {
  return !!actor?.statuses?.has?.(id);
}

/**
 * Liga ou desliga uma condição (efeito de status do Foundry).
 * @param {Actor} actor
 * @param {string} id
 * @param {boolean} [active]    Sem valor, alterna
 * @param {object} [options]
 * @param {boolean} [options.log=true]
 */
export async function setCondition(actor, id, active, { log = true } = {}) {
  if (!(id in CONDITIONS)) return false;
  const now = hasCondition(actor, id);
  const want = active === undefined ? !now : !!active;
  if (want === now) return false;
  // Exausto tem nível: ao ligar começa no 1 (se a ficha ainda não tem um) e ao desligar volta a 0.
  if (id === "exhausted" && want && toInt(actor.system?.exhaustion) < 1) await actor.update({ "system.exhaustion": 1 });
  await actor.toggleStatusEffect(id, { active: want });
  if (id === "exhausted" && !want && toInt(actor.system?.exhaustion) > 0) await actor.update({ "system.exhaustion": 0 });
  if (log) {
    const name = localize(`MARVEL_MULTIVERSE.Condition.${id}.name`);
    await logHistory(actor, { type: "condition", text: format(want ? "MARVEL_MULTIVERSE.History.conditionOn" : "MARVEL_MULTIVERSE.History.conditionOff", { name }) });
  }
  return true;
}

/** Nível de Exausto do personagem agora (0 se não está exausto). */
export function actorExhaustion(actor) {
  return exhaustionLevel(actor?.statuses ?? [], actor?.system?.exhaustion);
}

/** Foco somado ao custo dos poderes pelo Exausto (5 por nível). */
export function actorFocusSurcharge(actor) {
  return focusSurcharge(actor?.statuses ?? [], actor?.system?.exhaustion);
}

/**
 * Põe o nível de Exausto: 0 desliga a condição; 1 ou mais liga (se preciso) e grava o nível.
 * @param {Actor} actor
 * @param {number} level
 * @returns {Promise<number>}  O nível que ficou
 */
export async function setExhaustion(actor, level) {
  const want = Math.min(EXHAUSTION_MAX, Math.max(0, toInt(level)));
  if (want === 0) {
    await setCondition(actor, "exhausted", false);
    return 0;
  }
  if (toInt(actor.system?.exhaustion) !== want) await actor.update({ "system.exhaustion": want });
  if (!hasCondition(actor, "exhausted")) await setCondition(actor, "exhausted", true);
  return want;
}

/**
 * A condição Exausto saiu do personagem por fora da ficha (pelo ícone do token, por exemplo):
 * o nível gravado volta a 0, para a próxima exaustão não herdar o número antigo.
 */
export async function clearStaleExhaustion(actor) {
  if (!actor || hasCondition(actor, "exhausted") || toInt(actor.system?.exhaustion) < 1) return false;
  await actor.update({ "system.exhaustion": 0 });
  return true;
}

/** Uma sincronização por vez por personagem (evita criar o mesmo efeito duas vezes). */
const syncQueue = new WeakMap();

/** Liga e desliga sozinhas as condições que dependem de Saúde e Foco (inconsciente, desmoralizado, morto, abalado). */
export function syncVitalConditions(actor) {
  const previous = syncQueue.get(actor) ?? Promise.resolve();
  const run = previous.catch(() => {}).then(async () => {
    const { on, off } = vitalConditions({ health: actor.system.health, focus: actor.system.focus });
    for (const id of off) if (hasCondition(actor, id)) await setCondition(actor, id, false);
    for (const id of on) if (!hasCondition(actor, id)) await setCondition(actor, id, true);
  });
  syncQueue.set(actor, run);
  return run;
}

/* -------------------------------------------- */
/*  Saúde, Foco e Karma                         */
/* -------------------------------------------- */

/**
 * Tira pontos de Saúde ou de Foco (o valor pode ficar negativo; Saúde abaixo de 1 deixa inconsciente).
 *
 * @param {Actor} actor
 * @param {number} amount                   Dano já calculado (com Redução de Dano)
 * @param {"health"|"focus"} [type="health"]
 * @param {object} [options]
 * @param {string} [options.source]         De onde veio (para o histórico)
 * @param {boolean} [options.announce=false] Avisar no chat
 * @returns {Promise<{from: number, to: number}|null>}
 */
export async function applyDamage(actor, amount, type = "health", { source = "", announce = false } = {}) {
  const key = type === "focus" ? "focus" : "health";
  const dmg = Math.max(0, toInt(amount));
  if (!dmg) return null;
  if (isRankX(actor)) return rankXTakesDamage(actor, dmg, key, { source, announce });
  const from = toInt(actor.system[key].value);
  const to = afterLoss(from, dmg);
  await actor.update({ [`system.${key}.value`]: to });
  await logHistory(actor, {
    type: "damage",
    delta: -dmg,
    text: format("MARVEL_MULTIVERSE.History.damage", { amount: dmg, pool: poolName(key), from, to, source: source ? ` (${source})` : "" }),
  });
  if (announce) {
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      content: `<p>${format("MARVEL_MULTIVERSE.Vitals.tookDamage", { name: `<b>${esc(actor.name)}</b>`, amount: `<b>${dmg}</b>`, pool: esc(poolName(key)), value: to, max: actor.system[key].max })}</p>`,
    });
  }
  await syncVitalConditions(actor);
  return { from, to };
}

/** Dano num Rank X: a Saúde e o Foco não baixam; o dano de Saúde soma no da rodada (veja rank-x.mjs). */
async function rankXTakesDamage(actor, dmg, key, { source = "", announce = false } = {}) {
  const { roundDamage, knockedOut } = await rankXDamage(actor, dmg, key);
  const text = format("MARVEL_MULTIVERSE.RankX.damageLog", { amount: dmg, pool: poolName(key), round: roundDamage, source: source ? ` (${source})` : "" });
  await logHistory(actor, { type: "damage", delta: 0, text });
  if (announce || knockedOut) {
    const parts = [format("MARVEL_MULTIVERSE.RankX.damageChat", { name: `<b>${esc(actor.name)}</b>`, amount: `<b>${dmg}</b>`, pool: esc(poolName(key)), round: roundDamage })];
    if (knockedOut) parts.push(format("MARVEL_MULTIVERSE.RankX.knockout", { name: `<b>${esc(actor.name)}</b>`, limit: RANK_X.knockout }));
    await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: parts.map((p) => `<p>${p}</p>`).join("") });
  }
  const value = toInt(actor.system[key].value);
  return { from: value, to: value, rankX: true, roundDamage, knockedOut };
}

/**
 * Devolve pontos de Saúde, Foco ou Karma (sem passar do máximo).
 * @returns {Promise<{from: number, to: number}|null>}
 */
export async function healPool(actor, type, amount, { reason = "" } = {}) {
  const key = ["health", "focus", "karma"].includes(type) ? type : "health";
  const gain = Math.max(0, toInt(amount));
  if (!gain) return null;
  // Rank X: Saúde e Foco ilimitados, não há o que recuperar.
  if (key !== "karma" && isRankX(actor)) return null;
  const from = toInt(actor.system[key].value);
  const to = afterGain(from, actor.system[key].max, gain);
  if (to === from) return { from, to };
  await actor.update({ [`system.${key}.value`]: to });
  await logHistory(actor, {
    type: "heal",
    delta: to - from,
    text: format("MARVEL_MULTIVERSE.History.heal", { amount: to - from, pool: poolName(key), from, to, reason: reason ? ` (${reason})` : "" }),
  });
  if (key !== "karma") await syncVitalConditions(actor);
  return { from, to };
}

/**
 * Gasta Foco: confere o limite por vez (5 x Rank) e o piso (não deixa o Foco abaixo de 1 de propósito).
 * @param {Actor} actor
 * @param {number} amount
 * @param {object} [options]
 * @param {string} [options.reason]   Poder ou motivo (para o histórico)
 * @param {number} [options.extra=0]  Acréscimo que ignora o limite por vez (o do Exausto); só conta no piso
 * @returns {Promise<boolean>}        Verdadeiro se gastou
 */
export async function spendFocus(actor, amount, { reason = "", extra = 0 } = {}) {
  const spend = Math.max(0, toInt(amount));
  if (!spend) return true;
  if (isRankX(actor)) {
    // Rank X: Foco ilimitado; falível, gasta no máximo 100 por rodada (o Foco não baixa).
    if (!isInfinite(actor) && spend > RANK_X.focusPerRound) {
      ui.notifications.warn(format("MARVEL_MULTIVERSE.Vitals.focusLimit", { amount: spend, limit: RANK_X.focusPerRound, current: "∞" }));
      return false;
    }
    return true;
  }
  const surcharge = Math.max(0, toInt(extra));
  const total = spend + surcharge;
  const rank = actor.system.attributes.rank.value;
  const current = toInt(actor.system.focus.value);
  const check = canSpendFocus({ amount: spend, extra: surcharge, rank, current });
  if (!check.ok) {
    const key = check.reason === "limit" ? "MARVEL_MULTIVERSE.Vitals.focusLimit" : "MARVEL_MULTIVERSE.Vitals.focusLow";
    ui.notifications.warn(format(key, { amount: check.reason === "limit" ? spend : total, limit: check.limit, current }));
    return false;
  }
  const why = [reason, surcharge ? format("MARVEL_MULTIVERSE.Vitals.exhaustedExtra", { extra: surcharge }) : ""].filter(Boolean).join(", ");
  await actor.update({ "system.focus.value": current - total });
  await logHistory(actor, {
    type: "focus",
    delta: -total,
    text: format("MARVEL_MULTIVERSE.History.focus", { amount: total, from: current, to: current - total, reason: why ? ` (${why})` : "" }),
  });
  return true;
}

/** Gasta Karma (1 por vez, sem passar de 0). */
export async function spendKarma(actor, amount = 1, { reason = "" } = {}) {
  const spend = Math.max(1, toInt(amount));
  const current = toInt(actor.system.karma.value);
  if (current < spend) {
    ui.notifications.warn(localize("MARVEL_MULTIVERSE.Vitals.noKarma"));
    return false;
  }
  await actor.update({ "system.karma.value": current - spend });
  await logHistory(actor, {
    type: "karma",
    delta: -spend,
    text: format("MARVEL_MULTIVERSE.History.karma", { amount: spend, from: current, to: current - spend, reason: reason ? ` (${reason})` : "" }),
  });
  return true;
}

/* -------------------------------------------- */
/*  Karma: gasto num teste, Bad Karma, prêmio   */
/* -------------------------------------------- */

/** O personagem tem o traço Weird (Spider-Verse)? */
export function actorIsWeird(actor) {
  return hasWeird([...(actor?.items ?? [])].filter((item) => item.type === "trait").map((item) => item.name));
}

/** O que a ficha tem de Karma agora: valor, máximo, Bad Karma, pontos emprestados hoje, Rank e se é Weird. */
export function karmaState(actor) {
  const k = actor?.system?.karma ?? {};
  return {
    value: toInt(k.value),
    max: toInt(k.max),
    bad: toInt(k.bad),
    borrowed: toInt(k.borrowed),
    rank: clampRank(actor?.system?.attributes?.rank?.value),
    weird: actorIsWeird(actor),
  };
}

/**
 * Personagens que podem dar 1 Karma por A Primeira Família (Rally nível 2): outros personagens de jogadores
 * com Karma que o usuário pode alterar. Vazio se a manobra não está valendo.
 * @param {Actor} actor   Quem vai gastar (não entra na lista)
 * @returns {Actor[]}     Do que tem mais Karma para o que tem menos
 */
export function karmaDonors(actor) {
  if (!sharedKarmaEnabled()) return [];
  const owner = (a) => a.isOwner || a.testUserPermission?.(game.user, "OWNER");
  return [...(game.actors ?? [])]
    .filter((a) => a.id !== actor.id && a.type === "character" && a.hasPlayerOwner && toInt(a.system?.karma?.value) > 0 && owner(a))
    .sort((a, b) => toInt(b.system.karma.value) - toInt(a.system.karma.value));
}

/**
 * Como o personagem pode pagar 1 ponto de Karma agora. Ainda não gasta nada.
 * @param {Actor} actor
 * @param {number} [spentOnCheck]   Pontos que ele já gastou no teste em questão
 * @returns {{plan: object, state: object, donor: Actor|null}}
 */
export function planKarma(actor, spentOnCheck = 0) {
  const state = karmaState(actor);
  const donors = karmaDonors(actor);
  const plan = planKarmaSpend({
    available: state.value,
    spentOnCheck,
    weird: state.weird,
    borrowedToday: state.borrowed,
    rank: state.rank,
    shared: sharedKarmaEnabled(),
    donors: donors.length,
  });
  return { plan, state, donor: plan.source === "team" ? (donors[0] ?? null) : null };
}

/** Avisa na tela por que o Karma não pôde ser gasto. Devolve true se o plano vale. */
export function karmaPlanOk({ plan }, name = "") {
  if (plan.ok) return true;
  const key = { limit: "limit", borrowLimit: "borrowLimit" }[plan.reason] ?? "none";
  ui.notifications.warn(format(`MARVEL_MULTIVERSE.Karma.no.${key}`, { name }));
  return false;
}

/**
 * Paga 1 ponto de Karma do jeito que o plano disse: do próprio Karma, do de um colega (A Primeira Família)
 * ou emprestado (Weird, cria Bad Karma). Grava a ficha e o histórico.
 *
 * @param {Actor} actor
 * @param {{plan: object, state: object, donor: Actor|null}} info   Resultado de `planKarma`
 * @param {object} [options]
 * @param {string} [options.reason]
 * @returns {Promise<{remaining: number, bad: number, badGained: number, source: string, donor: Actor|null}>}
 */
export async function payKarma(actor, info, { reason = "" } = {}) {
  const { plan, state, donor } = info;
  const next = karmaAfterSpend(state, plan);
  const update = {};
  if (next.value !== state.value) update["system.karma.value"] = next.value;
  if (next.bad !== state.bad) update["system.karma.bad"] = next.bad;
  if (next.borrowed !== state.borrowed) update["system.karma.borrowed"] = next.borrowed;
  if (Object.keys(update).length) await actor.update(update);

  const notes = [];
  if (reason) notes.push(reason);
  if (plan.source === "team" && donor) {
    const from = toInt(donor.system.karma.value);
    await donor.update({ "system.karma.value": Math.max(0, from - 1) });
    await logHistory(donor, {
      type: "karma",
      delta: -1,
      text: format("MARVEL_MULTIVERSE.History.karma", {
        amount: 1,
        from,
        to: Math.max(0, from - 1),
        reason: ` (${format("MARVEL_MULTIVERSE.Karma.givenTo", { name: actor.name })})`,
      }),
    });
    notes.push(format("MARVEL_MULTIVERSE.Karma.fromTeam", { name: donor.name }));
  }
  if (plan.source === "borrowed") notes.push(localize("MARVEL_MULTIVERSE.Karma.borrowed"));
  if (plan.bad) notes.push(format("MARVEL_MULTIVERSE.Karma.badGained", { bad: next.bad }));

  await logHistory(actor, {
    type: "karma",
    delta: plan.source === "own" ? -1 : 0,
    text: format("MARVEL_MULTIVERSE.History.karma", {
      amount: 1,
      from: state.value,
      to: next.value,
      reason: notes.length ? ` (${notes.join("; ")})` : "",
    }),
  });
  return { remaining: next.value, bad: next.bad, badGained: plan.bad, source: plan.source, donor };
}

/**
 * O Narrador dá Karma (ou o personagem ganha por outro motivo). O Karma pode passar do número padrão;
 * ele paga Bad Karma antes, 1 por ponto.
 *
 * @param {Actor} actor
 * @param {number} amount
 * @param {object} [options]
 * @param {string} [options.reason]     Motivo (boa interpretação, ajudar alguém, discurso, frase de efeito, traço desafiador...)
 * @param {boolean} [options.announce]  Avisar no chat
 * @returns {Promise<{from: number, to: number, gained: number, paid: number}|null>}
 */
export async function awardKarma(actor, amount, { reason = "", announce = false } = {}) {
  const give = Math.max(0, toInt(amount));
  if (!give) return null;
  const state = karmaState(actor);
  const out = karmaAfterAward({ value: state.value, bad: state.bad }, give);
  await actor.update({ "system.karma.value": out.value, "system.karma.bad": out.bad });
  const extra = out.paid ? ` ${format("MARVEL_MULTIVERSE.Karma.paidBad", { paid: out.paid, bad: out.bad })}` : "";
  await logHistory(actor, {
    type: "karma",
    delta: out.gained,
    text: format("MARVEL_MULTIVERSE.History.karmaAward", { amount: give, from: state.value, to: out.value, reason: reason ? ` (${reason})` : "", extra }),
  });
  if (announce) {
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      content: `<p>${format("MARVEL_MULTIVERSE.Karma.awarded", {
        name: `<b>${esc(actor.name)}</b>`,
        amount: `<b>${give}</b>`,
        reason: reason ? ` (${esc(reason)})` : "",
      })}${extra ? ` ${esc(extra.trim())}` : ""}</p>`,
    });
  }
  return { from: state.value, to: out.value, gained: out.gained, paid: out.paid };
}

/** Uma consequência do Bad Karma aconteceu (Fantástico de falha, tecnologia que falha): o personagem perde 1 ponto de Bad Karma. */
export async function chargeBadKarma(actor, amount = 1) {
  const state = karmaState(actor);
  const take = Math.min(state.bad, Math.max(1, toInt(amount)));
  if (!take) return null;
  await actor.update({ "system.karma.bad": state.bad - take });
  await logHistory(actor, {
    type: "karma",
    delta: 0,
    text: format("MARVEL_MULTIVERSE.History.badKarma", { amount: take, from: state.bad, to: state.bad - take }),
  });
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>${format("MARVEL_MULTIVERSE.Karma.charged", { name: `<b>${esc(actor.name)}</b>`, bad: `<b>${state.bad - take}</b>` })}</p>`,
  });
  return { from: state.bad, to: state.bad - take };
}

/**
 * Usa um poder: gasta o Foco do custo (pergunta o valor quando o custo é "ou mais" ou variável).
 * @param {Actor} actor
 * @param {Item} power
 * @returns {Promise<boolean>}  Verdadeiro se pode seguir (gastou, ou não custa Foco)
 */
export async function payPowerCost(actor, power, options = {}) {
  return (await payPowerFocus(actor, power, options)) !== false;
}

/**
 * Como `payPowerCost`, mas devolve quanto Foco o poder recebeu (sem o acréscimo do Exausto), ou `false` se não
 * pôde pagar. Num poder de custo variável, `amount` (vindo da aba Ataques) evita a pergunta; abaixo do mínimo,
 * vale o mínimo.
 * @param {Actor} actor
 * @param {Item} power
 * @param {object} [options]
 * @param {number} [options.amount]   Foco escolhido na ficha
 * @returns {Promise<number|false>}
 */
export async function payPowerFocus(actor, power, { amount: chosen } = {}) {
  const { cost, variable: textVariable } = powerFocusCost(power.system);
  const boost = focusBoost(power);
  const min = boost ? Math.max(cost, boost.min) : cost;
  const variable = textVariable || !!boost;
  if (!min && !variable) return 0;
  let amount = min;
  if (variable) {
    let n = Number(chosen);
    if (chosen === undefined || chosen === null || chosen === "" || !Number.isFinite(n)) {
      const asked = await askNumber({ title: power.name, label: format("MARVEL_MULTIVERSE.Vitals.askFocus", { min }), value: min });
      if (asked === null) return false;
      n = asked;
    }
    amount = Math.max(min, toInt(n));
  }
  // Exausto: +5 por nível no custo de todo poder que custa Foco (sem passar pelo limite de gasto por vez).
  const ok = await spendFocus(actor, amount, { reason: power.name, extra: actorFocusSurcharge(actor) });
  return ok ? amount : false;
}

/** Pergunta um número ao jogador. Resolve com o número ou null se cancelar. */
export async function askNumber({ title, label, value = 0 }) {
  const DialogV2 = foundry.applications?.api?.DialogV2;
  if (typeof DialogV2?.prompt === "function") {
    try {
      const result = await DialogV2.prompt({
        window: { title },
        content: `<div class="form-group"><label>${esc(label)}</label><input type="number" name="amount" value="${toInt(value)}" min="0" autofocus></div>`,
        ok: { label: localize("MARVEL_MULTIVERSE.Vitals.confirm"), callback: (event, button) => Number(button.form.elements.amount.value) },
        rejectClose: false,
        modal: true,
      });
      return Number.isFinite(result) ? result : null;
    } catch (err) {
      return null;
    }
  }
  const raw = globalThis.prompt?.(label, String(toInt(value)));
  const n = Number(raw);
  return raw === null || raw === undefined || !Number.isFinite(n) ? null : n;
}

/* -------------------------------------------- */
/*  Recuperação e descanso                      */
/* -------------------------------------------- */

/**
 * Recuperação com Karma: gasta 1 Karma e faz um teste de Resiliência (Saúde) ou Vigilância (Foco) contra
 * NA 10. Passando, recupera dado Marvel x Rank (dobra no Fantástico). Não dá para usar Karma no teste.
 *
 * Um aliado também pode pagar o Karma e dar a ação (Livro Básico): quem está inconsciente ou desmoralizado
 * não age, então o Karma é de quem ajuda e o teste usa o atributo de quem se recupera.
 *
 * @param {Actor} actor
 * @param {"health"|"focus"} type
 * @param {object} [options]
 * @param {Actor|null} [options.helper]   Quem paga o Karma; `null` é o próprio personagem. Sem valor, pergunta quando há quem ajude.
 */
export async function recoveryCheck(actor, type, { helper, free = false } = {}) {
  const key = type === "focus" ? "focus" : "health";
  const abilityKey = key === "focus" ? "vig" : "res";

  // Recuperação de graça (a Trama Sinistra paga o teste com pontos, não com Karma): ninguém gasta Karma.
  let payer = free ? null : helper === undefined ? await chooseRecoveryPayer(actor) : helper;
  if (payer === false) return null;
  if (!payer || payer.id === actor.id) payer = null;
  const spender = payer ?? actor;

  if (!free) {
    const info = planKarma(spender, 0);
    if (!karmaPlanOk(info, spender.name)) return null;
    const recoveryName = localize("MARVEL_MULTIVERSE.Vitals.recovery");
    await payKarma(spender, info, { reason: payer ? format("MARVEL_MULTIVERSE.Karma.helpReason", { name: actor.name }) : recoveryName });
  }

  const helpNote = payer ? format("MARVEL_MULTIVERSE.Karma.helpFlavor", { helper: payer.name }) : "";
  const flavor = [format("MARVEL_MULTIVERSE.Vitals.recoveryFlavor", { pool: poolName(key) }), helpNote].filter(Boolean).join(" · ");
  const roll = await actor.rollAbility(abilityKey, { flavorExtra: flavor, noKarma: true });
  if (!roll) return null;

  const { marvelValue, fantastic } = d616Summary(roll);
  const passed = roll.total >= 10;
  if (!passed) {
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      content: `<p>${format("MARVEL_MULTIVERSE.Vitals.recoveryFail", { name: `<b>${esc(actor.name)}</b>`, pool: esc(poolName(key)) })}</p>`,
    });
    return { passed, amount: 0 };
  }

  const addAbility = recoveryAddsAbility();
  const amount = recoveryAmount({
    marvelValue,
    rank: actor.system.attributes.rank.value,
    fantastic,
    abilityScore: actor.system.abilities[abilityKey].value,
    addAbility,
  });
  await healPool(actor, key, amount, { reason: localize("MARVEL_MULTIVERSE.Vitals.recovery") });
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>${format("MARVEL_MULTIVERSE.Vitals.recoveryOk", { name: `<b>${esc(actor.name)}</b>`, amount: `<b>${amount}</b>`, pool: esc(poolName(key)) })}</p>`,
  });
  return { passed, amount };
}

/**
 * Quem gasta o Karma da recuperação. Só pergunta quando o personagem está inconsciente ou desmoralizado
 * (não age sozinho) e há um aliado com Karma que o usuário pode controlar.
 * @returns {Promise<Actor|null|false>}  O aliado, `null` para o próprio personagem ou `false` se cancelou.
 */
async function chooseRecoveryPayer(actor) {
  if (!hasCondition(actor, "unconscious") && !hasCondition(actor, "demoralized")) return null;
  const helpers = [...(game.actors ?? [])].filter((a) => {
    if (a.id === actor.id || a.type !== "character" || !a.hasPlayerOwner || !a.isOwner) return false;
    const state = karmaState(a);
    return state.value > 0 || state.weird;
  });
  if (!helpers.length) return null;
  const choice = await askRecoveryPayer({
    name: actor.name,
    selfKarma: toInt(actor.system.karma.value),
    helpers: helpers.map((a) => ({ id: a.id, name: a.name, karma: toInt(a.system.karma.value) })),
  });
  if (choice === undefined) return null;
  if (choice === null) return false;
  if (choice === "") return null;
  return helpers.find((a) => a.id === choice) ?? null;
}

/** Valor do dado Marvel (o "M" vale 6) e se foi Fantástico, de uma rolagem d616 já feita. */
export function d616Summary(roll) {
  const die = roll?.dice?.[1];
  const fantastic = !!die?.results?.some((r) => r.active && r.result === 1);
  const marvelValue = fantastic ? 6 : toInt(die?.total ?? die?.results?.find((r) => r.active)?.result);
  const all = (roll?.dice ?? []).map((d) => toInt(d.total));
  return { marvelValue, fantastic, dice: all };
}

/**
 * Descanso: devolve Saúde e Foco (Rank por hora de descanso, o dobro por hora de sono).
 * Uma noite de sono (8 horas ou mais) também devolve o Karma ao máximo.
 */
export async function rest(actor, { restHours = 0, sleepHours = 0 } = {}) {
  const rank = clampRank(actor.system.attributes.rank.value);
  const amount = restAmount(rank, { restHours, sleepHours });
  const reason = format("MARVEL_MULTIVERSE.Vitals.restReason", { rest: restHours, sleep: sleepHours });
  const before = { health: actor.system.health.value, focus: actor.system.focus.value };
  // Intervalo na sede: a Enfermaria dobra a cura de Saúde e o Consultório de Terapia a de Foco.
  const mult = restMultipliers(actor);
  const healed = { health: amount * mult.health, focus: amount * mult.focus };
  if (amount > 0) {
    await healPool(actor, "health", healed.health, { reason });
    await healPool(actor, "focus", healed.focus, { reason });
  }
  let karmaBack = 0;
  const details = [];
  const notes = [];
  if (amount > 0 && (mult.health > 1 || mult.focus > 1)) {
    notes.push(format("MARVEL_MULTIVERSE.Headquarters.restBonus", { health: healed.health, focus: healed.focus }));
  }
  if (toInt(sleepHours) >= 8) {
    // A exaustão acaba com uma boa noite de sono (Spider-Verse e Avengers).
    if (hasCondition(actor, "exhausted")) {
      await setCondition(actor, "exhausted", false);
      notes.push(localize("MARVEL_MULTIVERSE.Vitals.exhaustedEnded"));
    }
    // Boa noite de sono: o Karma volta ao padrão (o que passa disso some), paga Bad Karma antes e o empréstimo do dia zera.
    const state = karmaState(actor);
    const out = karmaAfterSleep({ value: state.value, max: state.max, bad: state.bad });
    await actor.update({ "system.karma.value": out.value, "system.karma.bad": out.bad, "system.karma.borrowed": 0 });
    karmaBack = out.gained;
    if (out.paid) details.push(format("MARVEL_MULTIVERSE.Karma.sleepPaid", { paid: out.paid, bad: out.bad }));
    if (out.lost) details.push(format("MARVEL_MULTIVERSE.Karma.sleepLost", { lost: out.lost }));
    if (out.gained || out.paid || out.lost || state.borrowed) {
      await logHistory(actor, {
        type: "karma",
        delta: out.value - state.value,
        text: format("MARVEL_MULTIVERSE.History.karmaSleep", { from: state.value, to: out.value, details: details.length ? ` (${details.join("; ")})` : "" }),
      });
    }
  }
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>${format("MARVEL_MULTIVERSE.Vitals.rested", { name: `<b>${esc(actor.name)}</b>`, amount: `<b>${amount}</b>`, karma: karmaBack })}${details.length || notes.length ? ` ${esc([...details, ...notes].join(" "))}` : ""}</p>`,
  });
  return { amount, karmaBack, before };
}

/** Enche Saúde, Foco e Karma (fim de aventura, ou para começar de novo). */
export async function restoreAll(actor) {
  const s = actor.system;
  await actor.update({
    "system.health.value": toInt(s.health.max),
    "system.focus.value": toInt(s.focus.max),
    "system.karma.value": toInt(s.karma.max),
    "system.karma.borrowed": 0,
  });
  for (const id of ["unconscious", "demoralized", "killed", "shattered"]) if (hasCondition(actor, id)) await setCondition(actor, id, false, { log: false });
  await logHistory(actor, { type: "rest", text: localize("MARVEL_MULTIVERSE.History.restoreAll") });
}

/* -------------------------------------------- */
/*  Fim de turno                                */
/* -------------------------------------------- */

/**
 * Dano de condições no fim do turno (Em Chamas, Sangrando, Corroendo).
 * @param {Actor} actor
 * @returns {Promise<number>}  Dano aplicado
 */
export async function applyTurnEndDamage(actor) {
  const { amount, causes } = turnEndDamage(actor.statuses ?? [], actor.system.healthDamageReduction);
  if (!amount) return 0;
  const names = causes.map((c) => localize(`MARVEL_MULTIVERSE.Condition.${c}.name`)).join(", ");
  await applyDamage(actor, amount, "health", { source: names, announce: true });
  return amount;
}

/**
 * Condições que pedem um teste no início do turno (Envenenado): o teste e a NA de cada uma.
 * @param {Iterable<string>} statuses
 * @returns {{id: string, ability: string, tn: number}[]}
 */
export function turnStartChecks(statuses) {
  const have = new Set(statuses);
  return Object.entries(CONDITIONS)
    .filter(([id, rule]) => have.has(id) && rule.check?.when === "turnStart")
    .map(([id, rule]) => ({ id, ability: rule.check.ability, tn: rule.check.tn }));
}

/**
 * Avisa no chat o teste que as condições pedem no início do turno do personagem (sem custo de ação).
 * @param {Actor} actor
 * @returns {Promise<number>}  Quantos avisos mandou
 */
export async function announceTurnStart(actor) {
  const checks = turnStartChecks(actor?.statuses ?? []);
  for (const { id, ability, tn } of checks) {
    const text = format("MARVEL_MULTIVERSE.Conditions.TurnStart", {
      name: `<b>${esc(actor.name)}</b>`,
      condition: esc(localize(`MARVEL_MULTIVERSE.Condition.${id}.name`)),
      ability: esc(localize(CONFIG.MARVEL_MULTIVERSE.abilities[ability])),
      tn,
    });
    await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: `<p class="mm-condition-reminder">${text}</p>` });
  }
  return checks.length;
}

/**
 * Rola o teste que a condição pede (Assustado: Ego NA 13; Infectado: Resiliência NA 12; Envenenado: Resiliência NA 18).
 * @param {Actor} actor
 * @param {string} id   Condição
 * @returns {Promise<object|null>}
 */
export async function rollConditionCheck(actor, id) {
  const check = CONDITIONS[id]?.check;
  if (!check) return null;
  return actor.rollAbility(check.ability, { difficulty: check.tn, flavorExtra: localize(`MARVEL_MULTIVERSE.Condition.${id}.name`) });
}
