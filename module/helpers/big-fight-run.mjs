/**
 * Grandes Lutas no Foundry: o estado da luta (uma configuração do mundo que só o Narrador muda), os grupos de adversários
 * (um NPC com a Saúde e o Foco somados), a iniciativa por lado, o dano em área dos heróis contra um grupo e o ataque do grupo
 * contra os heróis. As contas estão em big-fight.mjs.
 */
import {
  AREA_MAX_TARGETS,
  areaDamage,
  areaTargets,
  bestModifier,
  distributeAttacks,
  emptyFight,
  focusAfterLosses,
  groupActorData,
  groupAttackBonus,
  groupFocusCost,
  groupInfo,
  healthSplit,
  membersLeft,
  nextTurn,
  normalizeFight,
  startFight,
  swapFirst,
} from "./big-fight.mjs";
import { toInt } from "./rules.mjs";
import { playerHeroes } from "./sinister-plot-run.mjs";
import * as vitals from "./vitals.mjs";

const SCOPE = "mmrpg";
/** Nome da configuração do mundo que guarda a luta. */
export const FIGHT_SETTING = "bigFight";
const NS = "MARVEL_MULTIVERSE.BigFight";
const localize = (key) => game.i18n.localize(key);
const format = (key, data) => game.i18n.format(key, data);
const esc = (text) => Handlebars.escapeExpression(String(text ?? ""));
const warn = (key, data) => (ui.notifications.warn(data ? format(`${NS}.Warn.${key}`, data) : localize(`${NS}.Warn.${key}`)), null);

/** Registra a configuração (escondida) da luta. */
export function registerBigFightSetting() {
  game.settings.register(SCOPE, FIGHT_SETTING, { scope: "world", config: false, type: Object, default: emptyFight() });
}

/** A luta de agora (sempre válida). */
export function getFight() {
  try {
    return normalizeFight(game.settings.get(SCOPE, FIGHT_SETTING));
  } catch (error) {
    return emptyFight();
  }
}

async function saveFight(state) {
  const value = normalizeFight(state);
  await game.settings.set(SCOPE, FIGHT_SETTING, value);
  Hooks.callAll("mmrpgBigFight", value);
  return value;
}

function gmOnly() {
  if (game.user?.isGM) return false;
  ui.notifications.warn(localize("MARVEL_MULTIVERSE.NarratorTools.gmOnly"));
  return true;
}

/** Nome de um lado ("Heróis" ou "Adversários"). */
export function sideName(side) {
  return localize(`${NS}.Side.${side === "foes" ? "foes" : "heroes"}`);
}

/* -------------------------------------------- */
/*  Quem luta                                   */
/* -------------------------------------------- */

/** O grupo como a janela o mostra (ou `null` se o personagem não é um grupo). */
export function groupRow(actor) {
  const info = groupInfo(actor?.flags?.[SCOPE]?.group);
  if (!info) return null;
  const health = toInt(actor.system?.health?.value);
  const members = membersLeft(health, info.healthEach);
  const split = healthSplit(health, info.healthEach);
  return {
    id: actor.id,
    uuid: actor.uuid,
    name: String(actor.name ?? ""),
    img: actor.img ?? "",
    count: info.count,
    members,
    down: members === 0,
    healthEach: info.healthEach,
    focusEach: info.focusEach,
    health,
    healthMax: toInt(actor.system?.health?.max),
    focus: toInt(actor.system?.focus?.value),
    focusMax: toInt(actor.system?.focus?.max),
    partial: split.partial,
  };
}

/** Os grupos do mundo, em ordem de nome. */
export function worldGroups() {
  return [...(game.actors ?? [])]
    .map((actor) => groupRow(actor))
    .filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Os NPCs que podem virar grupo (os que ainda não são grupo), em ordem de nome. */
export function groupSources() {
  return [...(game.actors ?? [])]
    .filter((actor) => actor.type === "npc" && !groupInfo(actor.flags?.[SCOPE]?.group))
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));
}

/** Os NPCs com token na cena que está aberta (sem repetir; os grupos ficam de fora, já aparecem como grupo). */
export function sceneNpcs() {
  const tokens = globalThis.canvas?.scene?.tokens ?? game.scenes?.viewed?.tokens ?? [];
  const seen = new Set();
  const out = [];
  for (const token of tokens) {
    const actor = token?.actor;
    if (!actor || actor.type !== "npc" || seen.has(actor.id) || groupInfo(actor.flags?.[SCOPE]?.group)) continue;
    seen.add(actor.id);
    out.push(game.actors?.get(actor.id) ?? actor);
  }
  return out;
}

/** Os heróis da luta: os marcados quando ela começou, ou todos os personagens dos jogadores. */
export function fightHeroes(fight = getFight()) {
  const chosen = fight.heroes.map((id) => game.actors?.get(id)).filter(Boolean);
  return chosen.length ? chosen : playerHeroes();
}

/** Os adversários da luta (grupos e NPCs marcados quando ela começou). */
export function fightFoes(fight = getFight()) {
  return fight.groups.map((id) => game.actors?.get(id)).filter(Boolean);
}

/** O modificador de iniciativa de um personagem (Vigilância e bônus). */
export function initiativeModifier(actor) {
  return toInt(actor?.system?.attributes?.init?.value);
}

/** O melhor modificador do lado e quem o tem. */
export function sideBest(actors) {
  const list = (actors ?? []).filter(Boolean);
  const value = bestModifier(list.map((actor) => initiativeModifier(actor)));
  const who = list.find((actor) => initiativeModifier(actor) === value) ?? null;
  return { value, name: who?.name ?? "" };
}

/* -------------------------------------------- */
/*  Criar grupos                                */
/* -------------------------------------------- */

/**
 * Cria o grupo: uma cópia do NPC com a Saúde e o Foco de todos somados (e a ficha ligada ao token, para todos os tokens
 * do grupo serem o mesmo personagem).
 * @param {Actor} source
 * @param {object} input
 * @param {number} input.count     Quantos adversários iguais (2 ou mais)
 * @param {string} [input.name]    Padrão: "Nome (xN)"
 * @returns {Promise<Actor|null>}
 */
export async function createGroup(source, { count, name = "" } = {}) {
  if (gmOnly()) return null;
  if (!source || source.type !== "npc") return warn("groupSource");
  if (groupInfo(source.flags?.[SCOPE]?.group)) return warn("alreadyGroup", { name: source.name });
  const n = toInt(count);
  if (n < 2) return warn("groupCount");
  const data = groupActorData(source.toObject(), {
    count: n,
    name,
    healthEach: toInt(source.system?.health?.max),
    focusEach: toInt(source.system?.focus?.max),
  });
  data.prototypeToken = { ...(data.prototypeToken ?? {}), actorLink: true, name: data.name };
  const actor = await Actor.create(data);
  if (actor) ui.notifications.info(format(`${NS}.created`, { name: actor.name, count: n }));
  return actor ?? null;
}

/**
 * Quando a Saúde de um grupo cai e integrantes saem, o Foco do grupo não passa do que os que ficaram têm.
 * @param {Actor} actor
 * @returns {Promise<number|null>}   O Foco novo, ou `null` se não mudou
 */
export async function capGroupFocus(actor) {
  const info = groupInfo(actor?.flags?.[SCOPE]?.group);
  if (!info) return null;
  const next = focusAfterLosses({ health: actor.system.health.value, healthEach: info.healthEach, focus: actor.system.focus.value, focusEach: info.focusEach });
  if (next === null) return null;
  await actor.update({ "system.focus.value": next });
  return next;
}

/* -------------------------------------------- */
/*  A luta                                      */
/* -------------------------------------------- */

/** Rola o d616 de um lado: o resultado e os dados (o Marvel "M" vale 6; Fantástico não dá rodada bônus aqui). */
async function rollSide(modifier) {
  const mod = toInt(modifier);
  const roll = new CONFIG.Dice.MarvelMultiverseRoll(`{1d6,1dm,1d6}${mod ? `+${mod}` : ""}`, {});
  await roll.evaluate({});
  const { dice, fantastic } = vitals.d616Summary(roll);
  return { total: toInt(roll.total), dice: dice.map((value, index) => (index === 1 && fantastic ? "M" : String(value))) };
}

/** Uma linha de iniciativa do cartão. */
function initiativeLine(side, best, rolled) {
  const who = best.name ? format(`${NS}.Chat.bestBy`, { name: best.name }) : "";
  return `<li><b>${esc(sideName(side))}</b>: ${esc(rolled.dice.join(" · "))} + ${best.value} = <b>${rolled.total}</b> <small>${esc(who)}</small></li>`;
}

async function postFightCard(lines, { title, note = "" } = {}) {
  const content = `<div class="mm-fight-card"><h3>${esc(title)}</h3>${lines}${note ? `<p class="mm-note">${esc(note)}</p>` : ""}</div>`;
  return ChatMessage.create({ speaker: { alias: localize(`${NS}.title`) }, content });
}

/**
 * Começa a Grande Luta: cada lado rola a iniciativa com o melhor modificador dele (empate: os heróis) e o primeiro lado age.
 * @param {object} input
 * @param {Actor[]} [input.heroes]   Padrão: os personagens dos jogadores
 * @param {Actor[]} input.foes       Os grupos e os NPCs que lutam
 * @param {(modifier: number) => Promise<{total: number, dice: string[]}>} [input.roll]   Rolagem de um lado (os testes trocam)
 * @returns {Promise<object|null>}   A luta salva
 */
export async function beginBigFight({ heroes = playerHeroes(), foes = [], roll = rollSide } = {}) {
  if (gmOnly()) return null;
  const heroList = (heroes ?? []).filter(Boolean);
  const foeList = (foes ?? []).filter(Boolean);
  if (!heroList.length) return warn("noHeroes");
  if (!foeList.length) return warn("noFoes");
  const heroBest = sideBest(heroList);
  const foeBest = sideBest(foeList);
  const heroRoll = await roll(heroBest.value);
  const foeRoll = await roll(foeBest.value);
  const state = startFight(getFight(), { heroes: heroRoll.total, foes: foeRoll.total });
  state.heroes = heroList.map((actor) => actor.id);
  state.groups = foeList.map((actor) => actor.id);
  const saved = await saveFight(state);
  const lines = `<ul class="mm-fight-init">${initiativeLine("heroes", heroBest, heroRoll)}${initiativeLine("foes", foeBest, foeRoll)}</ul>
    <p class="mm-fight-first">${esc(format(`${NS}.Chat.first`, { side: sideName(saved.first) }))}</p>`;
  await postFightCard(lines, { title: localize(`${NS}.Chat.start`), note: localize(`${NS}.Chat.startNote`) });
  return saved;
}

/** Passa a vez para o outro lado (e a rodada, quando volta ao primeiro). */
export async function advanceBigFight() {
  if (gmOnly()) return null;
  const fight = getFight();
  if (!fight.active) return warn("notActive");
  const saved = await saveFight(nextTurn(fight));
  await postFightCard(`<p>${esc(format(`${NS}.Chat.turn`, { round: saved.round, side: sideName(saved.turn) }))}</p>`, { title: localize(`${NS}.title`) });
  return saved;
}

/** Troca quem age primeiro (o Narrador decide um empate ou corrige a cena). */
export async function swapBigFightFirst() {
  if (gmOnly()) return null;
  const fight = getFight();
  if (!fight.active) return warn("notActive");
  const saved = await saveFight(swapFirst(fight));
  await postFightCard(`<p>${esc(format(`${NS}.Chat.first`, { side: sideName(saved.first) }))}</p>`, { title: localize(`${NS}.title`) });
  return saved;
}

/** Encerra a luta (os grupos continuam no mundo). */
export async function endBigFight() {
  if (gmOnly()) return null;
  const fight = getFight();
  if (!fight.active) return warn("notActive");
  const saved = await saveFight(emptyFight());
  await postFightCard(`<p>${esc(localize(`${NS}.Chat.ended`))}</p>`, { title: localize(`${NS}.title`) });
  return saved;
}

/* -------------------------------------------- */
/*  Ataques                                     */
/* -------------------------------------------- */

/**
 * Dano de um ataque dos heróis em vários alvos contra um grupo: um ou dois alvos valem como um só; mais de dois atingem
 * o grupo até o máximo de alvos do ataque, 10 ou os integrantes de pé.
 * @param {Actor} group
 * @param {object} input
 * @param {number} input.damage    Dano de um alvo (o do cartão de dano, já com a Redução de Dano do grupo)
 * @param {number} input.targets   Quantos alvos o ataque pode atingir
 * @returns {Promise<{hits: number, total: number}|null>}
 */
export async function applyAreaDamage(group, { damage, targets }) {
  if (gmOnly()) return null;
  const row = groupRow(group);
  if (!row) return warn("notGroup");
  if (row.down) return warn("groupDown", { name: row.name });
  const per = Math.max(0, toInt(damage));
  if (!per) return warn("noDamage");
  const hits = areaTargets({ targets, members: row.members });
  const total = areaDamage(per, hits);
  await vitals.applyDamage(group, total, "health", { source: format(`${NS}.areaSource`, { hits }) });
  await capGroupFocus(group);
  const after = groupRow(group);
  await postFightCard(`<p>${esc(format(`${NS}.Chat.area`, { name: row.name, hits, per, total }))}</p><p>${esc(format(`${NS}.Chat.membersLeft`, { members: after?.members ?? 0, count: row.count }))}</p>`, {
    title: localize(`${NS}.title`),
    note: hits > 1 ? localize(`${NS}.Chat.areaNote`) : "",
  });
  return { hits, total };
}

/**
 * A vez do grupo: paga o Foco do ataque (cada integrante paga), reparte os ataques entre os heróis e rola uma vez, com +1
 * para cada atacante a mais contra o herói mais visado. O cartão confere o total contra a Defesa de cada herói atacado.
 *
 * @param {Actor} group
 * @param {object} input
 * @param {string} input.ability         mle, agl, ego ou log
 * @param {number} [input.costEach=0]    Foco que o ataque custa a cada integrante
 * @param {number} [input.attackers]     Quantos atacam (padrão: todos os de pé)
 * @param {Actor[]} [input.heroes]       Padrão: os heróis da luta
 * @param {() => number} [input.random]  Sorteio do empate de Rank (os testes trocam)
 * @returns {Promise<Roll|null>}
 */
export async function groupAttack(group, { ability, costEach = 0, attackers, heroes, random = Math.random } = {}) {
  if (gmOnly()) return null;
  const row = groupRow(group);
  if (!row) return warn("notGroup");
  if (row.down) return warn("groupDown", { name: row.name });
  const config = CONFIG.MARVEL_MULTIVERSE;
  if (!config.damageAbilities.includes(ability)) return warn("noAbility");
  const count = Math.min(row.members, Math.max(1, toInt(attackers ?? row.members, row.members)));
  const list = (heroes ?? fightHeroes()).filter(Boolean);
  if (!list.length) return warn("noHeroes");

  const cost = groupFocusCost(costEach, count);
  if (cost > row.focus) return warn("noFocus", { cost, focus: row.focus });

  const split = distributeAttacks({ attackers: count, heroes: list.map((actor) => ({ id: actor.id, rank: actor.system?.attributes?.rank?.value })), random });
  const attacked = split.filter((entry) => entry.count > 0).map((entry) => ({ ...entry, actor: list.find((actor) => actor.id === entry.id) }));
  const bonus = groupAttackBonus(split.map((entry) => entry.count));

  if (cost) {
    await group.update({ "system.focus.value": row.focus - cost });
    await vitals.logHistory(group, { type: "focus", delta: -cost, text: format(`${NS}.focusPaid`, { cost, count, each: toInt(costEach) }) });
  }

  const flavor = format(`${NS}.Roll.flavor`, {
    count,
    split: attacked.map((entry) => `${entry.actor.name} ×${entry.count}`).join(", "),
  });
  return group.rollAbility(ability, {
    bonus,
    flavorExtra: cost ? `${flavor} · ${format(`${NS}.Roll.focus`, { cost })}` : flavor,
    targets: attacked.map((entry) => ({ actor: entry.actor })),
    extraFlags: { groupAttack: { count, split: attacked.map(({ id, count: n }) => ({ id, count: n })) } },
  });
}

export { AREA_MAX_TARGETS };
