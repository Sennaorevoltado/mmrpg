/**
 * Rank X (Secret Wars, cap. 9): personagens fortes demais para os números (Galactus, Uatu, a Fênix...). São só do
 * Narrador. A ficha não tem atributos, Saúde nem Foco de verdade: tem traços, tags, poderes narrativos, limitações e
 * itens, e um comportamento padrão.
 *
 * Regras que o sistema aplica:
 *  - Atributos, Saúde e Foco ilimitados. Diante de seres menores, o personagem pode ser **falível**: atributos 20,
 *    defesas 30, multiplicador de dano x10 e no máximo 100 de Foco por rodada. Ele pode voltar ao **infinito** quando
 *    quiser (aí não há rolagem: o Narrador decide).
 *  - Dano não tira Saúde. Quem tem **Limited Omnipotence** cai inconsciente com 308 de dano numa só rodada (se estiver
 *    distraído ou ocupado com outra coisa); a ficha soma o dano da rodada e zera quando a rodada vira.
 */
import { grantItemData } from "./grants.mjs";

/** Números do Rank X falível e o dano que derruba quem tem Limited Omnipotence. */
export const RANK_X = Object.freeze({ ability: 20, defense: 30, multiplier: 10, focusPerRound: 100, knockout: 308 });

/** As origens de Rank X do Secret Wars (só servem para Rank X). */
export const RANK_X_ORIGINS = Object.freeze(["Abstract Entity", "Cosmic Being", "Dominion", "Primordial Being"]);

const LIMITED_OMNIPOTENCE = "limited omnipotence";

/** A ficha é de Rank X? */
export const isRankX = (actor) => !!actor?.system?.rankX?.enabled;

/** Rank X no modo infinito (sem números)? */
export const isInfinite = (actor) => isRankX(actor) && !!actor.system.rankX.infinite;

/** Tem a limitação Limited Omnipotence (cai com 308 de dano numa rodada)? */
export function hasLimitedOmnipotence(actor) {
  return [...(actor?.items ?? [])].some((i) => i.type === "power" && String(i.name).toLowerCase().startsWith(LIMITED_OMNIPOTENCE));
}

/** Poder narrativo (do conjunto Narrative ou marcado como narrativo) que não é limitação. */
const isNarrativePower = (item) => item.type === "power" && !item.system?.limitation && (item.system?.narrative || String(item.system?.powerSet ?? "").split(",")[0].trim() === "Narrative");
const isLimitation = (item) => item.type === "power" && !!item.system?.limitation;

/**
 * O que a ficha mostra no quadro Rank X.
 * @param {Actor} actor
 */
export function rankXView(actor) {
  if (!isRankX(actor)) return { enabled: false };
  const items = [...(actor.items ?? [])];
  const row = (i) => ({ id: i.id, name: i.name, img: i.img });
  const byName = (a, b) => a.name.localeCompare(b.name);
  const roundDamage = Math.max(0, Number(actor.system.rankX.roundDamage) || 0);
  const limited = hasLimitedOmnipotence(actor);
  return {
    enabled: true,
    infinite: !!actor.system.rankX.infinite,
    fallible: !actor.system.rankX.infinite,
    numbers: RANK_X,
    roundDamage,
    limited,
    knockedOut: limited && roundDamage >= RANK_X.knockout,
    behavior: actor.system.rankX.behavior ?? "",
    powers: items.filter(isNarrativePower).map(row).sort(byName),
    limitations: items.filter(isLimitation).map(row).sort(byName),
    items: items.filter((i) => i.type === "item" || i.type === "iconic").map(row).sort(byName),
  };
}

/**
 * Atributos derivados do Rank X: no modo falível (e também no infinito, para o que precisar de número), atributos
 * 20, defesas 30, multiplicador x10 e testes fora de combate +20. Roda depois dos efeitos e antes das condições.
 * @param {object} system   Os dados do ator (`actor.system`), já com os valores calculados
 */
export function applyRankXNumbers(system) {
  if (!system?.rankX?.enabled) return;
  for (const key in system.abilities) {
    const a = system.abilities[key];
    a.value = RANK_X.ability;
    a.defense = RANK_X.defense;
    a.damageMultiplier = RANK_X.multiplier;
    a.noncom = RANK_X.ability;
  }
  if (system.attributes?.init) system.attributes.init.value = RANK_X.ability;
}

/** As origens de Rank X do mundo (pela pasta "Patamar X"/"Rank X" ou pelo nome do livro). */
export function rankXOrigins(items = game.items) {
  const names = new Set(RANK_X_ORIGINS.map((n) => n.toLowerCase()));
  const folderOf = (item) => {
    const parts = [];
    for (let f = item.folder; f; f = f.folder) parts.push(String(f.name ?? ""));
    return parts.join("/");
  };
  return [...(items ?? [])]
    .filter((i) => i.type === "origin" && (names.has(String(i.name).toLowerCase()) || /patamar x|rank x/i.test(folderOf(i))))
    .map((i) => ({ id: i.id, name: i.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Cria uma ficha de Rank X (NPC, só do Narrador), com a origem de Rank X escolhida e o que ela concede (tags, traços
 * e poderes narrativos, copiados do mundo).
 * @param {object} options
 * @param {string} options.name
 * @param {string} [options.originId]   Origem do mundo
 * @returns {Promise<Actor>}
 */
export async function createRankX({ name, originId = "" } = {}) {
  const actor = await Actor.create({
    name: String(name ?? "").trim() || game.i18n.localize("MARVEL_MULTIVERSE.RankX.defaultName"),
    type: "npc",
    system: { attributes: { rank: { value: 6 } }, rankX: { enabled: true, infinite: false, roundDamage: 0 } },
  });
  const origin = originId ? game.items?.get(originId) : null;
  if (origin) {
    const data = [];
    const have = new Set();
    const push = (entry) => {
      const key = `${entry.type}:${entry.name.toLowerCase()}`;
      if (have.has(key)) return;
      have.add(key);
      data.push(entry);
    };
    const own = origin.toObject();
    for (const key of ["_id", "folder", "sort", "ownership", "_stats"]) delete own[key];
    push(own);
    for (const [field, type] of [["tags", "tag"], ["traits", "trait"], ["powers", "power"]]) {
      for (const entry of origin.system?.[field] ?? []) {
        const granted = grantItemData(entry, type);
        if (!granted) continue;
        foundry.utils.setProperty(granted, "flags.mmrpg.granted", "origin");
        push(granted);
      }
    }
    await actor.createEmbeddedDocuments("Item", data);
  }
  return actor;
}

/**
 * Liga ou desliga o Rank X de uma ficha (só o Narrador).
 * @param {Actor} actor
 * @param {boolean} [on]   Sem valor: troca
 */
export async function setRankX(actor, on = !isRankX(actor)) {
  if (!game.user?.isGM || !actor) return null;
  const changes = { "system.rankX.enabled": !!on, "system.rankX.roundDamage": 0 };
  if (on) changes["system.freeEdit"] = true;
  return actor.update(changes);
}

/** Troca entre falível (20/30/x10) e infinito. */
export async function setRankXInfinite(actor, infinite) {
  if (!isRankX(actor)) return null;
  return actor.update({ "system.rankX.infinite": !!infinite });
}

/**
 * Dano num Rank X: não tira Saúde nem Foco; o de Saúde soma no dano da rodada (Limited Omnipotence cai com 308).
 * @returns {Promise<{roundDamage: number, knockedOut: boolean}>}
 */
export async function rankXDamage(actor, amount, type = "health") {
  const dmg = Math.max(0, Math.trunc(Number(amount) || 0));
  const before = Math.max(0, Number(actor.system.rankX.roundDamage) || 0);
  const roundDamage = type === "focus" ? before : before + dmg;
  if (roundDamage !== before) await actor.update({ "system.rankX.roundDamage": roundDamage });
  return { roundDamage, knockedOut: hasLimitedOmnipotence(actor) && before < RANK_X.knockout && roundDamage >= RANK_X.knockout };
}

/** Rodada nova no combate: zera o dano da rodada dos Rank X que estão nele (só o Narrador grava). */
export async function resetRankXRound(combat, changes) {
  if (!game.user?.isGM || !changes || !("round" in changes)) return 0;
  let done = 0;
  for (const combatant of combat?.combatants ?? []) {
    const actor = combatant.actor;
    if (isRankX(actor) && Number(actor.system.rankX.roundDamage) > 0) {
      await actor.update({ "system.rankX.roundDamage": 0 });
      done++;
    }
  }
  return done;
}
