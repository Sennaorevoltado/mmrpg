/**
 * Trama Sinistra no Foundry: quem são os vilões, mudar os pontos e a equipe, e gastar pontos (descontar de quem paga, aplicar o
 * efeito e avisar no chat). As contas estão em sinister-plot.mjs e os efeitos de ficha em sinister-plot-effects.mjs.
 *
 * O que o sistema faz sozinho: Trouble e Edge de uma rodada (efeito descritivo + lembrete no cartão de rolagem), dado Marvel que
 * vira M na próxima rolagem, teste de recuperação grátis, Saúde ou Foco cheios e a limpeza das condições. Ação e reação extras
 * só ficam registradas no chat: quem narra decide quando acontecem.
 */
import { roundDuration } from "./compat.mjs";
import { FLAG, SCOPE, plotEffects, plotInfo } from "./sinister-plot-effects.mjs";
import {
  availablePoints,
  canUsePoints,
  clampPoints,
  effectById,
  effectNeeds,
  hasVillainTag,
  maxPoints,
  normalizePool,
  planSpend,
} from "./sinister-plot.mjs";
import { CONDITIONS, toInt } from "./rules.mjs";
import * as vitals from "./vitals.mjs";

const NS = "MARVEL_MULTIVERSE.SinisterPlot";
const localize = (key) => game.i18n.localize(key);
const format = (key, data) => game.i18n.format(key, data);
const esc = (text) => Handlebars.escapeExpression(String(text ?? ""));
const warn = (key, data) => ui.notifications.warn(data ? format(`${NS}.Warn.${key}`, data) : localize(`${NS}.Warn.${key}`));

/** Ícones dos efeitos (os do próprio Foundry). */
const EFFECT_ICON = Object.freeze({ trouble: "icons/svg/downgrade.svg", edge: "icons/svg/upgrade.svg", marvel: "icons/svg/d6-grey.svg" });

/* -------------------------------------------- */
/*  Os vilões                                   */
/* -------------------------------------------- */

/** Nomes das tags do personagem. */
export function tagNames(actor) {
  return [...(actor?.items ?? [])].filter((item) => item.type === "tag").map((item) => item.name);
}

/** O vilão como a Trama Sinistra o vê. */
export function villainOf(actor) {
  const sys = actor?.system ?? {};
  const rank = toInt(sys.attributes?.rank?.value);
  const plot = sys.sinisterPlot ?? {};
  return {
    id: actor?.id ?? "",
    uuid: actor?.uuid ?? "",
    name: String(actor?.name ?? ""),
    img: actor?.img ?? "",
    rank,
    villain: hasVillainTag(tagNames(actor)),
    able: canUsePoints(actor?.statuses ?? []),
    points: clampPoints(plot.points, rank),
    max: maxPoints(rank),
    team: String(plot.team ?? "").trim(),
  };
}

/** Todos os vilões do mundo (personagens com a tag Villainous), em ordem de nome. */
export function worldVillains() {
  return [...(game.actors ?? [])]
    .filter((actor) => (actor.type === "npc" || actor.type === "character") && hasVillainTag(tagNames(actor)))
    .map((actor) => villainOf(actor))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Os adversários da luta que ainda não têm a tag: o Narrador pode marcá-los de uma vez. */
export function worldNpcsWithoutTag() {
  return [...(game.actors ?? [])].filter((actor) => actor.type === "npc" && !hasVillainTag(tagNames(actor)));
}

/** Os heróis dos jogadores (personagens com dono jogador), para escolher alvo de Trouble. */
export function playerHeroes() {
  return [...(game.actors ?? [])].filter((actor) => actor.type === "character" && actor.hasPlayerOwner);
}

/* -------------------------------------------- */
/*  Pontos, equipe e tag                        */
/* -------------------------------------------- */

/** Põe os pontos de um vilão (entre 0 e o Rank). */
export async function setPlotPoints(actor, points) {
  if (!actor?.isOwner) return warn("notAllowed", { name: actor?.name ?? "" }), null;
  const value = clampPoints(points, actor.system.attributes?.rank?.value);
  await actor.update({ "system.sinisterPlot.points": value });
  return value;
}

/** Enche os pontos do vilão (1 por Rank). */
export function fillPlotPoints(actor) {
  return setPlotPoints(actor, maxPoints(actor?.system?.attributes?.rank?.value));
}

/** Põe o nome da equipe de vilões. */
export async function setPlotTeam(actor, team) {
  if (!actor?.isOwner) return warn("notAllowed", { name: actor?.name ?? "" }), null;
  const text = String(team ?? "").trim();
  await actor.update({ "system.sinisterPlot.team": text });
  return text;
}

/** Dá a tag Villainous ao personagem (se ainda não tem). */
export async function addVillainTag(actor) {
  if (!actor?.isOwner) return warn("notAllowed", { name: actor?.name ?? "" }), null;
  if (hasVillainTag(tagNames(actor))) return null;
  const [item] = await actor.createEmbeddedDocuments("Item", [{ name: "Villainous", type: "tag" }]);
  return item ?? null;
}

/* -------------------------------------------- */
/*  Gastar pontos                               */
/* -------------------------------------------- */

/** O estado de combate de agora (para os efeitos de uma rodada). */
function combatNow() {
  const combat = game.combat;
  return { round: toInt(combat?.round), combatId: combat?.id ?? null };
}

/** Cria um efeito descritivo da Trama Sinistra (troca o do mesmo tipo que já exista). */
async function createPlotEffect(actor, kind, by) {
  const stale = plotEffects(actor)
    .filter((effect) => plotInfo(effect).effect === kind)
    .map((effect) => effect.id);
  if (stale.length) await actor.deleteEmbeddedDocuments("ActiveEffect", stale);
  const data = {
    name: localize(`${NS}.Status.${kind}.name`),
    img: EFFECT_ICON[kind],
    description: `<p>${esc(localize(`${NS}.Status.${kind}.text`))}</p>`,
    flags: { [SCOPE]: { [FLAG]: { effect: kind, by: String(by ?? ""), ...combatNow() } } },
  };
  const duration = kind === "marvel" ? null : roundDuration(1);
  if (duration) data.duration = duration;
  const [effect] = await actor.createEmbeddedDocuments("ActiveEffect", [data]);
  return effect ?? null;
}

/** Condições ligadas hoje (todas são adversas). */
export function activeConditions(actor) {
  return Object.keys(CONDITIONS).filter((id) => vitals.hasCondition(actor, id));
}

/** Tira todas as condições (o "mundo volta ao normal" de 6 pontos). */
async function clearConditions(actor) {
  if (vitals.hasCondition(actor, "exhausted")) await vitals.setExhaustion(actor, 0);
  for (const id of activeConditions(actor)) await vitals.setCondition(actor, id, false);
}

/** Acha o personagem de um alvo (endereço, personagem ou token). */
async function resolveTarget(target) {
  if (!target) return null;
  const doc = typeof target === "string" ? await fromUuid(target) : target;
  return doc?.actor ?? doc ?? null;
}

/**
 * Faz o que o efeito pede. Devolve as frases do que aconteceu, para o cartão do chat.
 * @returns {Promise<string[]>}
 */
async function applyEffect(actor, id, { pool, condition, target }) {
  const notes = [];
  switch (id) {
    case "trouble": {
      const victim = await resolveTarget(target);
      if (victim?.isOwner && victim.id !== actor.id) {
        await createPlotEffect(victim, "trouble", actor.name);
        notes.push(format(`${NS}.Chat.troubleOn`, { name: victim.name }));
      } else notes.push(localize(`${NS}.Chat.troubleAny`));
      break;
    }
    case "edge":
      await createPlotEffect(actor, "edge", actor.name);
      break;
    case "marvel":
      await createPlotEffect(actor, "marvel", actor.name);
      break;
    case "recovery": {
      await vitals.recoveryCheck(actor, normalizePool(pool), { free: true });
      if (condition && vitals.hasCondition(actor, condition) && condition in CONDITIONS) {
        await vitals.setCondition(actor, condition, false);
        notes.push(format(`${NS}.Chat.conditionOff`, { name: localize(`MARVEL_MULTIVERSE.Condition.${condition}.name`) }));
      }
      break;
    }
    case "refill": {
      const key = normalizePool(pool);
      await vitals.healPool(actor, key, toInt(actor.system[key]?.max), { reason: localize(`${NS}.title`) });
      break;
    }
    case "reset":
      await vitals.healPool(actor, "health", toInt(actor.system.health.max), { reason: localize(`${NS}.title`) });
      await vitals.healPool(actor, "focus", toInt(actor.system.focus.max), { reason: localize(`${NS}.title`) });
      await clearConditions(actor);
      break;
    default:
      break;
  }
  return notes;
}

/** O cartão do chat: quem gastou, o efeito, quem pagou e quantos pontos sobram. */
function buildCard({ actor, effect, parts, left, notes }) {
  const name = localize(`${NS}.Effect.${effect.id}.name`);
  const paid = parts.map((part) => `${esc(part.name)} ${part.take}`).join(", ");
  const lines = [
    `<p class="mm-plot-line"><b>${esc(actor.name)}</b> ${esc(format(`${NS}.Chat.spent`, { cost: effect.cost }))}: <b>${esc(name)}</b></p>`,
    `<p class="mm-plot-text">${esc(localize(`${NS}.Effect.${effect.id}.text`))}</p>`,
    ...notes.map((note) => `<p class="mm-note">${esc(note)}</p>`),
  ];
  if (parts.length > 1 || parts[0]?.name !== actor.name) lines.push(`<p class="mm-note">${esc(localize(`${NS}.Chat.paidBy`))}: ${paid}</p>`);
  lines.push(`<p class="mm-note">${esc(format(`${NS}.Chat.left`, { name: actor.name, left }))}</p>`);
  return `<div class="mm-plot-card">${lines.join("")}</div>`;
}

/**
 * Gasta pontos da Trama Sinistra num efeito da tabela.
 *
 * @param {Actor} actor                 O vilão que usa o efeito
 * @param {string} effectId             Um dos oito efeitos
 * @param {object} [options]
 * @param {boolean} [options.pooled=true]   Usa também os pontos dos vilões da mesma equipe
 * @param {"health"|"focus"} [options.pool] Reserva da recuperação e do "tudo de volta"
 * @param {string} [options.condition]      Condição que a recuperação tira
 * @param {string|Actor} [options.target]   Oponente que fica com Trouble
 * @returns {Promise<{ok: true, effect: string, cost: number, parts: object[]}|{ok: false, reason: string}>}
 */
export async function spendPlot(actor, effectId, { pooled = true, pool = "health", condition = "", target = null } = {}) {
  const effect = effectById(effectId);
  if (!effect) return { ok: false, reason: "effect" };
  const spender = villainOf(actor);
  const others = worldVillains().filter((v) => v.id !== spender.id);
  const plan = planSpend({ cost: effect.cost, spender, others, pooled });
  if (!plan.ok) {
    warn(plan.reason, { name: actor.name, cost: effect.cost, missing: plan.missing ?? 0, have: plan.have ?? 0 });
    return { ok: false, reason: plan.reason };
  }

  const owners = plan.parts.map((part) => (part.id === actor.id ? actor : game.actors.get(part.id)));
  if (!game.user?.isGM && owners.some((owner) => !owner?.isOwner)) {
    warn("notAllowed", { name: actor.name });
    return { ok: false, reason: "notAllowed" };
  }
  const needs = effectNeeds(effectId);
  const chosenPool = needs.pool ? normalizePool(pool) : "";

  // Desconta os pontos de quem paga e só então aplica o efeito; se o efeito falhar, devolve os pontos.
  const before = new Map();
  for (const [i, part] of plan.parts.entries()) {
    const owner = owners[i];
    const current = villainOf(owner).points;
    before.set(owner, current);
    await owner.update({ "system.sinisterPlot.points": Math.max(0, current - part.take) });
  }
  let notes;
  try {
    notes = await applyEffect(actor, effectId, { pool: chosenPool, condition, target });
  } catch (error) {
    for (const [owner, points] of before) await owner.update({ "system.sinisterPlot.points": points });
    throw error;
  }

  const left = availablePoints({ spender: villainOf(actor), others: worldVillains().filter((v) => v.id !== spender.id), pooled });
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: buildCard({ actor, effect, parts: plan.parts, left, notes }),
  });
  return { ok: true, effect: effectId, cost: effect.cost, parts: plan.parts };
}

/* -------------------------------------------- */
/*  Painel da ficha                             */
/* -------------------------------------------- */

/**
 * O painel da Trama Sinistra na ficha (só o Narrador vê): os pontos, a equipe e os botões.
 * Aparece sempre na ficha de NPC e, na de personagem, só quando ele tem a tag Villainous.
 * @param {Actor} actor
 * @param {object} [options]
 * @param {boolean} [options.isGM]   Padrão: o usuário é o Narrador
 * @returns {object|null}   `null` quando o painel não aparece
 */
export function plotPanel(actor, { isGM = !!game.user?.isGM } = {}) {
  if (!isGM || !actor) return null;
  const villain = villainOf(actor);
  if (actor.type !== "npc" && !villain.villain) return null;
  return {
    villain: villain.villain,
    points: villain.points,
    max: villain.max,
    team: villain.team,
    able: villain.able,
    canDown: villain.points > 0,
    canUp: villain.points < villain.max,
    full: villain.points >= villain.max,
  };
}
