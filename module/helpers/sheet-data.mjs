/**
 * Dados que as abas novas da ficha mostram: a conferência da construção (pontos, cotas, pré-requisitos),
 * reservas, condições e histórico. Só monta listas e textos; as contas ficam em rules.mjs.
 */
import {
  buildReport,
  CONDITIONS,
  conditionEffects,
  exhaustionLevel,
  EXHAUSTION_MAX,
  focusSurcharge,
  poolState,
  powerFocusCost,
  toInt,
  turnEndDamage,
} from "./rules.mjs";
import { hasWeird } from "./karma.mjs";
import { itemImage } from "./item-icons.mjs";

const localize = (key) => game.i18n.localize(key);
const format = (key, data) => game.i18n.format(key, data);

/** O item veio de uma origem, ocupação ou forma (não gasta escolha de poder nem de traço)? */
export function isGranted(item) {
  return !!(item.getFlag?.("mmrpg", "grantedBy") || item.getFlag?.("mmrpg", "granted"));
}

/** Os dados de origem de um item (cópia simples, com as listas como listas de verdade). */
export const plain = (item) => (typeof item.system?.toObject === "function" ? item.system.toObject() : { ...item.system });

/** Os itens icônicos de uma lista de itens, como `buildReport` os lê (`{ name, system }`). */
export const iconicOf = (items) => items.filter((i) => i.type === "iconic").map((i) => ({ name: i.name, system: plain(i) }));

/** Nome do atributo para as mensagens (Corpo a Corpo, Agilidade...). */
function abilityName(key) {
  const path = CONFIG.MARVEL_MULTIVERSE.abilities[key];
  return path ? localize(path) : key;
}

/* -------------------------------------------- */
/*  Construção                                  */
/* -------------------------------------------- */

/** Texto de um problema do relatório de construção. */
export function problemText(problem) {
  const data = { ...problem };
  if (problem.ability) data.ability = abilityName(problem.ability);
  if (problem.kind) data.kind = localize(`MARVEL_MULTIVERSE.Build.Kind.${problem.kind}`);
  if (problem.restriction) data.restriction = localize(`MARVEL_MULTIVERSE.Iconic.Restriction.${problem.restriction}`);
  return format(`MARVEL_MULTIVERSE.Build.Problem.${problem.code}`, data);
}

const LEVEL_ICON = { error: "fa-circle-xmark", warn: "fa-triangle-exclamation", info: "fa-circle-info" };

const percent = (part, whole) => (whole > 0 ? Math.max(0, Math.min(100, Math.round((part / whole) * 100))) : 0);

/**
 * Relatório de construção do personagem, pronto para a ficha.
 * @param {Actor} actor
 */
export function buildSummary(actor) {
  const system = actor.system;
  const items = actor.items.contents;
  const abilities = Object.fromEntries(Object.keys(system.abilities).map((k) => [k, system.abilities[k].value]));

  // O valor "de origem" (sem efeitos de forma): a construção confere o que o jogador escolheu.
  const src = actor.system._source ?? actor._source?.system;
  if (src?.abilities) for (const key of Object.keys(abilities)) if (src.abilities[key]) abilities[key] = toInt(src.abilities[key].value);

  const report = buildReport({
    rank: toInt(src?.attributes?.rank?.value ?? system.attributes.rank.value),
    abilities,
    powers: items.filter((i) => i.type === "power").map((i) => ({ name: i.name, system: plain(i), granted: isGranted(i) })),
    traits: items.filter((i) => i.type === "trait").map((i) => ({ name: i.name, granted: isGranted(i) })),
    tags: items.filter((i) => i.type === "tag").map((i) => i.name),
    origins: items.filter((i) => i.type === "origin").map((i) => i.name),
    occupations: items.filter((i) => i.type === "occupation").map((i) => i.name),
    iconic: iconicOf(items),
    powerTraitSwaps: system.powerTraitSwaps,
    powerPointSwaps: system.powerPointSwaps,
    extraPoints: system.extraPoints,
  });

  const messages = report.problems.map((p) => ({
    level: p.level,
    levelLabel: localize(`MARVEL_MULTIVERSE.Build.Level.${p.level}`),
    icon: LEVEL_ICON[p.level] ?? "fa-circle-info",
    text: problemText(p),
  }));

  return {
    ...report,
    messages,
    hasMessages: messages.length > 0,
  };
}

/* -------------------------------------------- */
/*  Combate                                     */
/* -------------------------------------------- */

/** Reservas (Saúde, Foco, Karma) com barra e estado. */
export function poolRows(actor) {
  const s = actor.system;
  const rows = [];
  for (const key of ["health", "focus"]) {
    const value = toInt(s[key].value);
    const max = toInt(s[key].max);
    const state = poolState(value, max);
    rows.push({
      key,
      label: localize(`MARVEL_MULTIVERSE.Resource.${key}`),
      value,
      max,
      pct: percent(Math.max(0, value), max),
      state,
      stateLabel: localize(`MARVEL_MULTIVERSE.Combat.State.${key}.${state}`),
      reduction: toInt(s[`${key}DamageReduction`]),
    });
  }
  const karma = toInt(s.karma.value);
  const karmaMax = toInt(s.karma.max);
  const bad = toInt(s.karma.bad);
  const borrowed = toInt(s.karma.borrowed);
  const weird = hasWeird(actor.items.filter((i) => i.type === "trait").map((i) => i.name));
  rows.push({
    key: "karma",
    label: localize("MARVEL_MULTIVERSE.Resource.karma"),
    value: karma,
    max: karmaMax,
    // O Karma pode passar do padrão (prêmio do Narrador): a barra enche até o máximo e para.
    pct: percent(karma, karmaMax),
    state: "ok",
    stateLabel: "",
    reduction: 0,
    isKarma: true,
    bad,
    borrowed,
    weird,
    rank: Math.max(1, toInt(s.attributes.rank.value, 1)),
    extra: weird || bad > 0 || borrowed > 0,
  });
  return rows;
}

/** Defesa e dano de cada atributo (a tabela da aba Combate). */
export function defenseRows(actor) {
  const config = CONFIG.MARVEL_MULTIVERSE;
  return Object.keys(config.abilities).map((key) => {
    const a = actor.system.abilities[key];
    const attacks = config.damageAbilities.includes(key);
    return {
      key,
      label: localize(config.abilities[key]),
      defense: a.defense,
      attacks,
      multiplier: a.damageMultiplier,
      value: a.value,
    };
  });
}

/** Armas e poderes que atacam (têm atributo e ataque), prontos para clicar e rolar. */
export function attackRows(actor) {
  return actor.items
    .filter((i) => (i.type === "weapon" || i.type === "power") && i.system.attack && i.system.ability)
    .map((i) => {
      const cost = i.type === "power" ? powerFocusCost(plain(i)) : { cost: 0, variable: false };
      const bonus = i.type === "weapon" ? String(i.system.damageMultiplierBonus ?? "") : "";
      return {
        id: i.id,
        name: i.name,
        img: itemImage(i),
        typeLabel: localize(`TYPES.Item.${i.type}`),
        ability: abilityName(i.system.ability),
        bonus: bonus && bonus !== "0" ? bonus : "",
        range: i.type === "weapon" ? (i.system.range ? String(i.system.range) : localize("MARVEL_MULTIVERSE.AttackKind.close")) : String(i.system.range ?? ""),
        cost: cost.cost ? `${cost.cost}${cost.variable ? "+" : ""}` : "",
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/* -------------------------------------------- */
/*  Condições                                   */
/* -------------------------------------------- */

/** As condições com o estado atual (e, nas que pedem teste ou têm nível, o botão do teste e o nível). */
export function conditionRows(actor) {
  const statuses = actor.statuses ?? new Set();
  const abilities = CONFIG.MARVEL_MULTIVERSE?.abilities ?? {};
  const level = exhaustionLevel(statuses, actor.system?.exhaustion);
  return Object.entries(CONDITIONS).map(([id, rule]) => {
    const active = statuses.has(id);
    const row = {
      id,
      name: localize(`MARVEL_MULTIVERSE.Condition.${id}.name`),
      text: localize(`MARVEL_MULTIVERSE.Condition.${id}.text`),
      img: rule.img,
      active,
      auto: !!rule.auto,
      dot: rule.dot ?? 0,
      check: null,
      hasLevels: !!rule.focusSurcharge,
    };
    if (rule.check) {
      row.check = { ability: rule.check.ability, tn: rule.check.tn, label: format("MARVEL_MULTIVERSE.Conditions.Check", { ability: localize(abilities[rule.check.ability] ?? rule.check.ability), tn: rule.check.tn }) };
    }
    if (rule.focusSurcharge && active) {
      row.level = level;
      row.levelLabel = format("MARVEL_MULTIVERSE.Conditions.Level", { level, extra: level * rule.focusSurcharge });
      row.canLevelUp = level < EXHAUSTION_MAX;
    }
    return row;
  });
}

/** O aviso do Exausto na aba Combate: quanto a mais custam os poderes com Foco (vazio sem a condição). */
export function exhaustionNote(actor) {
  const extra = focusSurcharge(actor.statuses ?? [], actor.system?.exhaustion);
  if (!extra) return "";
  return format("MARVEL_MULTIVERSE.Combat.ExhaustedNote", { level: exhaustionLevel(actor.statuses ?? [], actor.system?.exhaustion), extra });
}

/** Resumo das condições ativas (nomes e dano de fim de turno). */
export function conditionSummary(actor) {
  const rows = conditionRows(actor).filter((c) => c.active);
  const effects = conditionEffects(actor.statuses ?? []);
  const dot = turnEndDamage(actor.statuses ?? [], actor.system.healthDamageReduction);
  return {
    active: rows,
    hasActive: rows.length > 0,
    endTurn: dot.raw > 0 ? format("MARVEL_MULTIVERSE.Conditions.EndTurn", { amount: dot.amount }) : "",
    effects,
  };
}

/* -------------------------------------------- */
/*  Histórico                                   */
/* -------------------------------------------- */

const HISTORY_ICON = {
  roll: "fa-dice",
  damage: "fa-burst",
  heal: "fa-heart-pulse",
  focus: "fa-brain",
  karma: "fa-star",
  condition: "fa-bolt",
  rest: "fa-bed",
  build: "fa-arrow-up",
  note: "fa-note-sticky",
};

/** Linhas do histórico, da mais nova para a mais antiga. */
export function historyRows(history = []) {
  const lang = game.i18n.lang ?? "pt-BR";
  return [...history].reverse().map((h) => {
    const date = new Date(h.ts ?? 0);
    const valid = Number.isFinite(date.getTime()) && h.ts;
    return {
      type: h.type ?? "note",
      typeLabel: localize(`MARVEL_MULTIVERSE.History.Type.${HISTORY_ICON[h.type] ? h.type : "note"}`),
      icon: HISTORY_ICON[h.type] ?? HISTORY_ICON.note,
      text: String(h.text ?? ""),
      delta: h.delta ?? 0,
      deltaText: h.delta ? (h.delta > 0 ? `+${h.delta}` : String(h.delta)) : "",
      time: valid ? date.toLocaleString(lang, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "",
    };
  });
}
