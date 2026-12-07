/**
 * O que a janela "Ferramentas do Narrador" mostra: a Trama Sinistra, os Capangas e a Grande Luta.
 * Só monta os dados para o modelo (templates/apps/narrator-tools.hbs); quem age são os módulos *-run.mjs.
 */
import { AREA_MAX_TARGETS, fightFoes, fightHeroes, getFight, groupSources, sceneNpcs, sideBest, sideName, worldGroups } from "./big-fight-run.mjs";
import { henchmanDraft, henchmanSummaryHtml, henchmanView } from "./henchmen-run.mjs";
import { SINISTER_EFFECTS, PLOT_POOLS, availablePoints, effectNeeds, teamKey } from "./sinister-plot.mjs";
import { activeConditions, playerHeroes, villainOf, worldNpcsWithoutTag, worldVillains } from "./sinister-plot-run.mjs";
import { isRankX, rankXOrigins } from "./rank-x.mjs";

const NS = "MARVEL_MULTIVERSE";
const localize = (key) => game.i18n.localize(key);
const format = (key, data) => game.i18n.format(key, data);

/** As abas, na ordem. */
export const TOOL_TABS = Object.freeze(["plot", "henchmen", "fight", "rankx"]);
const TAB_ICONS = Object.freeze({ plot: "fa-solid fa-skull", henchmen: "fa-solid fa-user-ninja", fight: "fa-solid fa-users-rays", rankx: "fa-solid fa-infinity" });

/** A aba pedida, ou a primeira. */
export function normalizeTab(tab) {
  return TOOL_TABS.includes(tab) ? tab : TOOL_TABS[0];
}

/* -------------------------------------------- */
/*  Trama Sinistra                              */
/* -------------------------------------------- */

/**
 * A aba da Trama Sinistra.
 * @param {object} [state]
 * @param {string} [state.villainId]   O vilão escolhido (padrão: o primeiro)
 * @param {boolean} [state.pooled=true]
 * @param {string} [state.pool]        Reserva da recuperação e do "tudo de volta"
 * @param {string} [state.condition]   Condição que a recuperação tira
 * @param {string} [state.target]      Herói que fica com Trouble
 */
export function plotView({ villainId = "", pooled = true, pool = "health", condition = "", target = "" } = {}) {
  const villains = worldVillains();
  const selected = villains.find((v) => v.id === villainId) ?? villains[0] ?? null;
  const candidates = worldNpcsWithoutTag()
    .map((actor) => ({ id: actor.id, name: String(actor.name ?? "") }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const base = {
    villains: villains.map((v) => ({
      id: v.id,
      selected: v.id === selected?.id,
      label: format(`${NS}.SinisterPlot.Tool.villainOption`, { name: v.name, points: v.points, max: v.max }),
    })),
    selected: null,
    candidates,
    hasCandidates: candidates.length > 0,
  };
  if (!selected) return base;

  const actor = game.actors?.get(selected.id) ?? null;
  const others = villains.filter((v) => v.id !== selected.id);
  const mates = selected.team ? others.filter((v) => teamKey(v.team) === teamKey(selected.team)) : [];
  const available = availablePoints({ spender: selected, others, pooled });
  const conditions = actor ? activeConditions(actor) : [];
  const heroes = playerHeroes();
  return {
    ...base,
    selected,
    pooled: !!pooled,
    available,
    canDown: selected.points > 0,
    canUp: selected.points < selected.max,
    mates: mates.map((v) => ({ name: v.name, points: v.points, able: v.able })),
    matesText: mates.map((v) => `${v.name} ${v.points}${v.able ? "" : ` (${localize(`${NS}.SinisterPlot.Tool.down`)})`}`).join(", "),
    targets: heroes.map((hero) => ({ id: hero.id, name: String(hero.name ?? ""), selected: hero.id === target })),
    pools: PLOT_POOLS.map((key) => ({ key, label: localize(`${NS}.Resource.${key}`), selected: key === pool })),
    conditions: conditions.map((id) => ({ id, label: localize(`${NS}.Condition.${id}.name`), selected: id === condition })),
    effects: SINISTER_EFFECTS.map((effect) => {
      const needs = effectNeeds(effect.id);
      return {
        id: effect.id,
        cost: effect.cost,
        name: localize(`${NS}.SinisterPlot.Effect.${effect.id}.name`),
        text: localize(`${NS}.SinisterPlot.Effect.${effect.id}.text`),
        affordable: selected.able && effect.cost <= available,
        uses: [needs.target ? "target" : "", needs.pool ? "pool" : "", needs.condition ? "condition" : ""]
          .filter(Boolean)
          .map((key) => localize(`${NS}.SinisterPlot.Tool.uses.${key}`))
          .join(" · "),
      };
    }),
  };
}

/* -------------------------------------------- */
/*  Grande Luta                                 */
/* -------------------------------------------- */

/**
 * A aba da Grande Luta.
 * @param {object} [state]
 * @param {string[]|null} [state.heroes]   Heróis marcados para a próxima luta (padrão: todos os dos jogadores)
 * @param {string[]|null} [state.foes]     Adversários marcados (padrão: todos os grupos)
 * @param {string} [state.source]          NPC escolhido para virar grupo
 */
export function fightView({ heroes = null, foes = null, source = "" } = {}) {
  const fight = getFight();
  const groups = worldGroups();
  const sources = groupSources();
  const heroList = playerHeroes();
  const onScene = sceneNpcs();
  const heroIds = heroes ? new Set(heroes) : new Set(heroList.map((actor) => actor.id));
  const foeIds = foes ? new Set(foes) : new Set([...groups.map((group) => group.id), ...onScene.map((actor) => actor.id)]);
  // Adversários que dá para marcar: os grupos, os NPCs com token na cena e os que já estão na luta.
  const foeChoices = groups.map((group) => ({ id: group.id, name: group.name, group: true }));
  const listed = new Set(foeChoices.map((foe) => foe.id));
  for (const actor of [...onScene, ...fight.groups.map((id) => game.actors?.get(id)).filter(Boolean)]) {
    if (listed.has(actor.id)) continue;
    listed.add(actor.id);
    foeChoices.push({ id: actor.id, name: String(actor.name ?? ""), group: false });
  }

  let status = localize(`${NS}.BigFight.Status.idle`);
  let initiative = "";
  if (fight.active) {
    status = format(`${NS}.BigFight.Status.active`, { round: fight.round, side: sideName(fight.turn) });
    if (fight.initiative) initiative = format(`${NS}.BigFight.Status.initiative`, { heroes: fight.initiative.heroes, foes: fight.initiative.foes, first: sideName(fight.first) });
  }

  const inFight = fight.active ? { heroes: fightHeroes(fight), foes: fightFoes(fight) } : null;
  const best = inFight ? { heroes: sideBest(inFight.heroes), foes: sideBest(inFight.foes) } : null;
  const abilities = CONFIG.MARVEL_MULTIVERSE.damageAbilities.map((key) => ({ key, label: localize(CONFIG.MARVEL_MULTIVERSE.abilities[key]) }));

  return {
    active: fight.active,
    status,
    initiative,
    turnFoes: fight.active && fight.turn === "foes",
    heroes: heroList.map((actor) => ({ id: actor.id, name: String(actor.name ?? ""), checked: heroIds.has(actor.id) })),
    foes: foeChoices.map((foe) => ({ ...foe, checked: foeIds.has(foe.id) })),
    fighting: inFight
      ? {
          heroes: inFight.heroes.map((actor) => actor.name).join(", "),
          foes: inFight.foes.map((actor) => actor.name).join(", "),
          heroBest: best.heroes.value,
          foeBest: best.foes.value,
        }
      : null,
    sources: sources.map((actor) => ({ id: actor.id, name: String(actor.name ?? ""), selected: actor.id === source })),
    hasSources: sources.length > 0,
    groups: groups.map((group) => ({
      ...group,
      membersText: format(`${NS}.BigFight.Group.members`, { members: group.members, count: group.count }),
      healthText: `${group.health}/${group.healthMax}`,
      focusText: `${group.focus}/${group.focusMax}`,
      eachText: format(`${NS}.BigFight.Group.each`, { health: group.healthEach, focus: group.focusEach }),
      partialText: group.partial ? format(`${NS}.BigFight.Group.partial`, { partial: group.partial }) : "",
      inFight: fight.groups.includes(group.id),
    })),
    abilities,
    maxTargets: AREA_MAX_TARGETS,
    rules: ["initiative", "movement", "groups", "area", "attacks"].map((key) => localize(`${NS}.BigFight.Rules.${key}`)),
  };
}

/* -------------------------------------------- */
/*  A janela                                    */
/* -------------------------------------------- */

/**
 * Tudo o que a janela mostra.
 * @param {object} [state]
 * @param {string} [state.tab]
 * @param {object} [state.plot]       Escolhas da aba Trama Sinistra
 * @param {object} [state.henchman]   Rascunho do capanga
 * @param {object} [state.fight]      Escolhas da aba Grande Luta
 */
/** Aba Rank X: o rascunho da ficha nova, as origens de Rank X do mundo e as fichas de Rank X que já existem. */
export function rankXToolView(draft = {}) {
  const origins = rankXOrigins();
  const originId = origins.some((o) => o.id === draft.originId) ? draft.originId : (origins[0]?.id ?? "");
  return {
    name: draft.name ?? "",
    origins: origins.map((o) => ({ ...o, selected: o.id === originId })),
    hasOrigins: origins.length > 0,
    actors: [...(game.actors ?? [])].filter(isRankX).map((a) => ({ id: a.id, name: a.name, img: a.img })).sort((a, b) => a.name.localeCompare(b.name)),
  };
}

export function buildNarratorView({ tab = "plot", plot = {}, henchman = null, fight = {}, rankx = {} } = {}) {
  const active = normalizeTab(tab);
  const hench = henchmanView(henchman ?? henchmanDraft());
  return {
    tab: active,
    tabs: TOOL_TABS.map((id) => ({ id, label: localize(`${NS}.NarratorTools.Tab.${id}`), icon: TAB_ICONS[id], active: id === active })),
    isPlot: active === "plot",
    isHenchmen: active === "henchmen",
    isFight: active === "fight",
    plot: active === "plot" ? plotView(plot) : null,
    henchman: active === "henchmen" ? { ...hench, summaryHtml: henchmanSummaryHtml(hench) } : null,
    fight: active === "fight" ? fightView(fight) : null,
    isRankX: active === "rankx",
    rankx: active === "rankx" ? rankXToolView(rankx) : null,
  };
}

/** O vilão de um personagem (para abrir a janela já com ele escolhido). */
export function villainIdFor(actor) {
  return villainOf(actor).villain ? actor.id : "";
}
