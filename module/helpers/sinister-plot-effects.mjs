/**
 * Efeitos que a Trama Sinistra deixa nas fichas (sem depender de vitals.mjs, para a rolagem consultar sem importação circular).
 *
 * Cada efeito é um Efeito Ativo descritivo com a marca `flags.mmrpg.sinisterPlot`:
 *   { effect, round, combatId, by }
 *  - `trouble`  o oponente escolhido tem Trouble em todas as ações por uma rodada;
 *  - `edge`     o vilão tem Edge em todas as ações por uma rodada;
 *  - `marvel`   o dado Marvel da próxima rolagem do vilão vira "M" (o efeito sai na hora em que a rolagem usa).
 * Os de uma rodada saem quando a rodada do combate passa (ou quando o combate acaba); o `marvel` também sai com o combate.
 */
import { toInt } from "./rules.mjs";

export const SCOPE = "mmrpg";
export const FLAG = "sinisterPlot";

/** Os efeitos que têm marca. */
export const PLOT_EFFECT_IDS = Object.freeze(["trouble", "edge", "marvel"]);

/** A marca de um efeito (ou null se não é da Trama Sinistra). */
export function plotInfo(effect) {
  const info = effect?.getFlag?.(SCOPE, FLAG);
  return info && typeof info === "object" && PLOT_EFFECT_IDS.includes(info.effect) ? info : null;
}

/** Os efeitos da Trama Sinistra de um personagem. */
export function plotEffects(actor) {
  return [...(actor?.effects ?? [])].filter((effect) => plotInfo(effect));
}

/**
 * O que a Trama Sinistra muda na próxima rolagem do personagem.
 * @returns {{edge: ActiveEffect|null, trouble: ActiveEffect|null, marvel: ActiveEffect|null}}
 */
export function plotRollState(actor) {
  const out = { edge: null, trouble: null, marvel: null };
  for (const effect of plotEffects(actor)) {
    const { effect: kind } = plotInfo(effect);
    out[kind] ??= effect;
  }
  return out;
}

/** O efeito de "dado Marvel vira M" é gasto na rolagem: sai da ficha. */
export async function consumePlotMarvel(actor) {
  const effect = plotRollState(actor).marvel;
  if (!effect) return false;
  await actor.deleteEmbeddedDocuments("ActiveEffect", [effect.id]);
  return true;
}

/**
 * Esse efeito já acabou? (uma rodada que passou, ou o combate terminou)
 * @param {object} info     A marca do efeito
 * @param {{round: number, combatId: string|null, ended?: boolean}} now
 */
export function plotEffectExpired(info, { round, combatId, ended = false }) {
  if (!info || (info.combatId ?? null) !== (combatId ?? null)) return false;
  if (ended) return true;
  if (info.effect === "marvel") return false;
  return toInt(info.round) < toInt(round);
}

/** Todos os personagens que podem ter efeito: os do mundo e os do combate (tokens sem ficha própria). */
function actorsToClean(combat) {
  const out = new Set([...(game.actors?.contents ?? game.actors ?? [])]);
  for (const combatant of combat?.combatants ?? []) if (combatant.actor) out.add(combatant.actor);
  return out;
}

/**
 * Tira os efeitos da Trama Sinistra que acabaram: os de uma rodada que passou, ou todos os do combate se ele terminou.
 * Só o Narrador ativo chama.
 * @param {Combat} combat
 * @param {{ended?: boolean}} [options]
 */
export async function cleanupPlotEffects(combat, { ended = false } = {}) {
  const now = { round: toInt(combat?.round), combatId: combat?.id ?? null, ended };
  for (const actor of actorsToClean(combat)) {
    const ids = plotEffects(actor)
      .filter((effect) => plotEffectExpired(plotInfo(effect), now))
      .map((effect) => effect.id);
    if (ids.length) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
  }
}
