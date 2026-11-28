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
  pushHistory,
  powerFocusCost,
  recoveryAmount,
  restAmount,
  toInt,
  turnEndDamage,
  vitalConditions,
} from "./rules.mjs";

import { recoveryAddsAbility } from "./settings.mjs";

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
  await actor.toggleStatusEffect(id, { active: want });
  if (log) {
    const name = localize(`MARVEL_MULTIVERSE.Condition.${id}.name`);
    await logHistory(actor, { type: "condition", text: format(want ? "MARVEL_MULTIVERSE.History.conditionOn" : "MARVEL_MULTIVERSE.History.conditionOff", { name }) });
  }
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

/**
 * Devolve pontos de Saúde, Foco ou Karma (sem passar do máximo).
 * @returns {Promise<{from: number, to: number}|null>}
 */
export async function healPool(actor, type, amount, { reason = "" } = {}) {
  const key = ["health", "focus", "karma"].includes(type) ? type : "health";
  const gain = Math.max(0, toInt(amount));
  if (!gain) return null;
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
 * @returns {Promise<boolean>}        Verdadeiro se gastou
 */
export async function spendFocus(actor, amount, { reason = "" } = {}) {
  const spend = Math.max(0, toInt(amount));
  if (!spend) return true;
  const rank = actor.system.attributes.rank.value;
  const current = toInt(actor.system.focus.value);
  const check = canSpendFocus({ amount: spend, rank, current });
  if (!check.ok) {
    const key = check.reason === "limit" ? "MARVEL_MULTIVERSE.Vitals.focusLimit" : "MARVEL_MULTIVERSE.Vitals.focusLow";
    ui.notifications.warn(format(key, { amount: spend, limit: check.limit, current }));
    return false;
  }
  await actor.update({ "system.focus.value": current - spend });
  await logHistory(actor, {
    type: "focus",
    delta: -spend,
    text: format("MARVEL_MULTIVERSE.History.focus", { amount: spend, from: current, to: current - spend, reason: reason ? ` (${reason})` : "" }),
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

/**
 * Usa um poder: gasta o Foco do custo (pergunta o valor quando o custo é "ou mais" ou variável).
 * @param {Actor} actor
 * @param {Item} power
 * @returns {Promise<boolean>}  Verdadeiro se pode seguir (gastou, ou não custa Foco)
 */
export async function payPowerCost(actor, power) {
  const { cost, variable } = powerFocusCost(power.system);
  if (!cost && !variable) return true;
  let amount = cost;
  if (variable) {
    const asked = await askNumber({ title: power.name, label: format("MARVEL_MULTIVERSE.Vitals.askFocus", { min: cost }), value: cost });
    if (asked === null) return false;
    amount = Math.max(cost, asked);
  }
  return spendFocus(actor, amount, { reason: power.name });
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
 * @param {Actor} actor
 * @param {"health"|"focus"} type
 */
export async function recoveryCheck(actor, type) {
  const key = type === "focus" ? "focus" : "health";
  const abilityKey = key === "focus" ? "vig" : "res";
  if (!(await spendKarma(actor, 1, { reason: localize("MARVEL_MULTIVERSE.Vitals.recovery") }))) return null;

  const roll = await actor.rollAbility(abilityKey, { flavorExtra: format("MARVEL_MULTIVERSE.Vitals.recoveryFlavor", { pool: poolName(key) }) });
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
  if (amount > 0) {
    await healPool(actor, "health", amount, { reason });
    await healPool(actor, "focus", amount, { reason });
  }
  let karmaBack = 0;
  if (toInt(sleepHours) >= 8) {
    const max = toInt(actor.system.karma.max);
    const cur = toInt(actor.system.karma.value);
    if (cur < max) {
      karmaBack = max - cur;
      await healPool(actor, "karma", karmaBack, { reason });
    }
  }
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>${format("MARVEL_MULTIVERSE.Vitals.rested", { name: `<b>${esc(actor.name)}</b>`, amount: `<b>${amount}</b>`, karma: karmaBack })}</p>`,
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
  });
  for (const id of ["unconscious", "demoralized", "killed", "shattered"]) if (hasCondition(actor, id)) await setCondition(actor, id, false, { log: false });
  await logHistory(actor, { type: "rest", text: localize("MARVEL_MULTIVERSE.History.restoreAll") });
}

/* -------------------------------------------- */
/*  Fim de turno                                */
/* -------------------------------------------- */

/**
 * Dano de condições no fim do turno (Em Chamas, Sangrando).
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
