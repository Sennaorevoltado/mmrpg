/**
 * Confirmar o assistente: grava o Rank e os atributos, cria os itens escolhidos (origem e ocupação
 * concedem o resto, como ao soltar na ficha) e anota no histórico.
 */
import { actorUpdates, draftChanges, hasChanges, itemsToAdd } from "./levelup.mjs";

const localize = (key) => game.i18n.localize(key);
const format = (key, data) => game.i18n.format(key, data);

/** Texto curto do que mudou, para o histórico. */
export function changesText(changes) {
  const parts = [];
  if (changes.rankTo !== changes.rankFrom) parts.push(format("MARVEL_MULTIVERSE.LevelUp.logRank", { from: changes.rankFrom, to: changes.rankTo }));
  if (changes.abilities.length) parts.push(format("MARVEL_MULTIVERSE.LevelUp.logAbilities", { n: changes.abilities.length }));
  if (changes.origin) parts.push(format("MARVEL_MULTIVERSE.LevelUp.logOrigin", { name: changes.origin }));
  if (changes.occupation) parts.push(format("MARVEL_MULTIVERSE.LevelUp.logOccupation", { name: changes.occupation }));
  if (changes.powers.length) parts.push(format("MARVEL_MULTIVERSE.LevelUp.logPowers", { list: changes.powers.join(", ") }));
  if (changes.traits.length) parts.push(format("MARVEL_MULTIVERSE.LevelUp.logTraits", { list: changes.traits.join(", ") }));
  if (changes.tags.length) parts.push(format("MARVEL_MULTIVERSE.LevelUp.logTags", { list: changes.tags.join(", ") }));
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

  // Rank e atributos primeiro: os pré-requisitos de Rank e o cálculo automático já enxergam o novo valor.
  const updates = actorUpdates(state, draft);
  if (Object.keys(updates).length) await actor.update(updates);

  const add = addItem ?? ((id) => actor.sheet._addWorldItem(id, null, { force: true }));
  const failed = [];
  for (const id of itemsToAdd(draft)) {
    try {
      await add(id);
    } catch (err) {
      console.warn("mmrpg | não foi possível criar um item do assistente", id, err);
      failed.push(id);
    }
  }

  await actor.logHistory?.({ type: "build", text: format("MARVEL_MULTIVERSE.History.build", { text: changesText(changes) }) });
  return { applied: true, failed, changes };
}

/** Aviso da tela depois de confirmar. */
export function notifyApplied(result) {
  if (!result.applied) return;
  ui.notifications.info(localize("MARVEL_MULTIVERSE.LevelUp.done"));
  if (result.failed.length) ui.notifications.warn(format("MARVEL_MULTIVERSE.LevelUp.someFailed", { n: result.failed.length }));
}
