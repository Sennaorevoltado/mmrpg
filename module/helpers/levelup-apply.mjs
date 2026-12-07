/**
 * Concluir o construtor: grava o nome, o Rank, os atributos e os dados pessoais, cria os itens escolhidos (origem e ocupação
 * concedem o resto, como ao soltar na ficha) e anota no histórico.
 */
import { actorUpdates, draftChanges, hasChanges, itemsToAdd } from "./levelup.mjs";

const localize = (key) => game.i18n.localize(key);
const format = (key, data) => game.i18n.format(key, data);

/** Texto curto do que mudou, para o histórico. */
export function changesText(changes) {
  const parts = [];
  if (changes.rankTo !== changes.rankFrom) parts.push(format("MARVEL_MULTIVERSE.LevelUp.logRank", { from: changes.rankFrom, to: changes.rankTo }));
  if (changes.rankCap.to !== changes.rankCap.from) parts.push(format("MARVEL_MULTIVERSE.LevelUp.logRankCap", { cap: changes.rankCap.to }));
  if (changes.name || changes.img || changes.highConcept) parts.push(localize("MARVEL_MULTIVERSE.LevelUp.logConcept"));
  if (changes.abilities.length) parts.push(format("MARVEL_MULTIVERSE.LevelUp.logAbilities", { n: changes.abilities.length }));
  if (changes.origins.length) parts.push(format("MARVEL_MULTIVERSE.LevelUp.logOrigin", { name: changes.origins.join(", ") }));
  if (changes.occupations.length) parts.push(format("MARVEL_MULTIVERSE.LevelUp.logOccupation", { name: changes.occupations.join(", ") }));
  if (changes.powers.length) parts.push(format("MARVEL_MULTIVERSE.LevelUp.logPowers", { list: changes.powers.join(", ") }));
  if (changes.traits.length) parts.push(format("MARVEL_MULTIVERSE.LevelUp.logTraits", { list: changes.traits.join(", ") }));
  if (changes.tags.length) parts.push(format("MARVEL_MULTIVERSE.LevelUp.logTags", { list: changes.tags.join(", ") }));
  if (changes.personal.length) parts.push(format("MARVEL_MULTIVERSE.LevelUp.logPersonal", { n: changes.personal.length }));
  const swapped = changes.swaps.traits.to !== changes.swaps.traits.from || changes.swaps.points.to !== changes.swaps.points.from || changes.extraPoints.to !== changes.extraPoints.from;
  if (swapped) parts.push(localize("MARVEL_MULTIVERSE.LevelUp.logSwaps"));
  return parts.join("; ");
}

/**
 * @param {Actor} actor
 * @param {object} state    Foto da ficha de antes (`captureState`)
 * @param {object} world
 * @param {object} draft
 * @param {object} [deps]
 * @param {(id: string) => Promise<any>} [deps.addItem]   Cria um item do mundo na ficha (padrão: o mesmo caminho do "+" da biblioteca)
 * @returns {Promise<{applied: boolean, failed: string[], changes: object}>}
 */
export async function applyDraft(actor, state, world, draft, { addItem } = {}) {
  const changes = draftChanges(state, world, draft);
  if (!hasChanges(changes)) return { applied: false, failed: [], changes };

  // Saúde e Foco cheios continuam cheios depois da construção (Battle Ready, por exemplo, sobe o Foco máximo em 30).
  const pools = ["health", "focus"];
  const wasFull = Object.fromEntries(pools.map((key) => [key, !!actor.system?.autoResources && Number(actor.system?.[key]?.value) >= Number(actor.system?.[key]?.max)]));

  // Dados e atributos primeiro: os pré-requisitos de Rank e o cálculo automático já enxergam o novo valor.
  const updates = actorUpdates(state, draft);
  if (Object.keys(updates).length) await actor.update(updates);

  const add = addItem ?? ((id) => actor.sheet._addWorldItem(id, null, { force: true }));
  const failed = [];
  for (const id of itemsToAdd(draft)) {
    try {
      await add(id);
    } catch (err) {
      console.warn("mmrpg | não foi possível criar um item do Construtor", id, err);
      failed.push(id);
    }
  }

  const refill = {};
  for (const key of pools) {
    const pool = actor.system?.[key];
    if (wasFull[key] && pool && Number(pool.value) < Number(pool.max)) refill[`system.${key}.value`] = Number(pool.max);
  }
  if (Object.keys(refill).length) await actor.update(refill);

  await actor.logHistory?.({ type: "build", text: format("MARVEL_MULTIVERSE.History.build", { text: changesText(changes) }) });
  return { applied: true, failed, changes };
}

/** Aviso da tela depois de confirmar. */
export function notifyApplied(result) {
  if (!result.applied) return;
  ui.notifications.info(localize("MARVEL_MULTIVERSE.LevelUp.done"));
  if (result.failed.length) ui.notifications.warn(format("MARVEL_MULTIVERSE.LevelUp.someFailed", { n: result.failed.length }));
}
