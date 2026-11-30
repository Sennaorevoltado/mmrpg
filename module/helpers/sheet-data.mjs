/**
 * Dados que as abas novas da ficha mostram: construção (pontos, cotas, pré-requisitos), biblioteca de
 * poderes, reservas, condições e histórico. Só monta listas e textos; as contas ficam em rules.mjs.
 */
import {
  buildReport,
  checkPrerequisites,
  CONDITIONS,
  conditionEffects,
  numberedName,
  poolState,
  powerFocusCost,
  powerSetOf,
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

/** Nome do atributo para as mensagens (Corpo a Corpo, Agilidade...). */
function abilityName(key) {
  const path = CONFIG.MARVEL_MULTIVERSE.abilities[key];
  return path ? localize(path) : key;
}

/** O que o personagem já tem, no formato que `checkPrerequisites` lê. */
export function haveOf(actor) {
  const names = (type) => actor.items.filter((i) => i.type === type).map((i) => i.name);
  return {
    rank: actor.system.attributes.rank.value,
    powers: names("power"),
    tags: names("tag"),
    traits: names("trait"),
    origins: names("origin"),
  };
}

/* -------------------------------------------- */
/*  Construção                                  */
/* -------------------------------------------- */

/** Texto de um problema do relatório de construção. */
export function problemText(problem) {
  const data = { ...problem };
  if (problem.ability) data.ability = abilityName(problem.ability);
  if (problem.kind) data.kind = localize(`MARVEL_MULTIVERSE.Build.Kind.${problem.kind}`);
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
    powerTraitSwaps: system.powerTraitSwaps,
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
    meters: [
      {
        key: "points",
        label: localize("MARVEL_MULTIVERSE.Build.Points"),
        text: format("MARVEL_MULTIVERSE.Build.PointsLine", { spent: report.points.spent, allowed: report.points.allowed }),
        pct: percent(report.points.spent, report.points.allowed),
        over: report.points.left < 0,
      },
      {
        key: "powers",
        label: localize("MARVEL_MULTIVERSE.Build.Powers"),
        text: format("MARVEL_MULTIVERSE.Build.Of", { used: report.powers.used, allowed: report.powers.allowed }),
        pct: percent(report.powers.used, report.powers.allowed),
        over: report.powers.used > report.powers.allowed,
      },
      {
        key: "traits",
        label: localize("MARVEL_MULTIVERSE.Build.Traits"),
        text: format("MARVEL_MULTIVERSE.Build.Of", { used: report.traits.used, allowed: report.traits.allowed }),
        pct: percent(report.traits.used, report.traits.allowed),
        over: report.traits.used > report.traits.allowed,
      },
    ],
    capText: format("MARVEL_MULTIVERSE.Build.AbilityCap", { cap: report.abilityCap }),
    thematicText: report.powers.bonus > 0 ? format("MARVEL_MULTIVERSE.Build.Thematic", { bonus: report.powers.bonus, sets: report.powers.sets }) : "",
    messages,
    hasMessages: messages.length > 0,
  };
}

/** Itens do mundo de um tipo, em ordem alfabética, para os seletores de origem, ocupação, traço e tag. */
export function worldChoices(type) {
  return game.items
    .filter((i) => i.type === type)
    .map((i) => ({ id: i.id, name: i.name }))
    .sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang ?? "pt-BR"));
}

/**
 * Biblioteca de poderes: os poderes do mundo, com a situação dos pré-requisitos para este personagem.
 * @param {Actor} actor
 * @returns {{rows: object[], sets: object[]}}
 */
export function powerLibrary(actor) {
  const config = CONFIG.MARVEL_MULTIVERSE;
  const have = haveOf(actor);
  const haveNames = new Set(have.powers.map((n) => n.toLowerCase()));
  const setOrder = new Map(Object.values(config.powersets).map((s, i) => [s.label, i]));
  const setName = (label) => {
    const entry = Object.values(config.powersets).find((s) => s.label === label);
    return entry ? localize(entry.name) : label;
  };

  const rows = [];
  const sets = new Map();
  for (const item of game.items) {
    if (item.type !== "power") continue;
    const system = plain(item);
    const set = powerSetOf(system);
    sets.set(set, setName(set));
    const owned = haveNames.has(item.name.toLowerCase());
    const narrative = !!system.narrative;
    const check = checkPrerequisites({ ...system, name: item.name }, have);
    const ok = !owned && !narrative && check.ok;
    const missing = check.missing.map((m) => `${localize(`MARVEL_MULTIVERSE.Build.Kind.${m.kind}`)} ${m.value}`);
    const cost = powerFocusCost(system);
    rows.push({
      id: item.id,
      uuid: item.uuid,
      name: item.name,
      key: item.name.toLowerCase(),
      set,
      setName: setName(set),
      owned,
      narrative,
      ok,
      status: owned ? "have" : narrative ? "narrative" : ok ? "ok" : "blocked",
      statusText: owned
        ? localize("MARVEL_MULTIVERSE.Build.Have")
        : narrative
          ? localize("MARVEL_MULTIVERSE.Build.Narrative")
          : ok
            ? localize("MARVEL_MULTIVERSE.Build.Available")
            : format("MARVEL_MULTIVERSE.Build.Missing", { list: missing.join("; ") }),
      cost: cost.cost ? `${cost.cost}${cost.variable ? "+" : ""}` : "",
      manual: check.manual.join("; "),
    });
  }

  rows.sort((a, b) => (setOrder.get(a.set) ?? 99) - (setOrder.get(b.set) ?? 99) || numberedSort(a.name, b.name));
  const setList = [...sets.entries()]
    .map(([label, name]) => ({ label, name }))
    .sort((a, b) => (setOrder.get(a.label) ?? 99) - (setOrder.get(b.label) ?? 99));
  return { rows, sets: setList };
}

/** Ordena "Mighty 2" antes de "Mighty 10". */
function numberedSort(a, b) {
  const x = numberedName(a);
  const y = numberedName(b);
  if (x.base === y.base) return x.level - y.level;
  return a.localeCompare(b);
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

/** As 14 condições com o estado atual. */
export function conditionRows(actor) {
  const statuses = actor.statuses ?? new Set();
  return Object.entries(CONDITIONS).map(([id, rule]) => ({
    id,
    name: localize(`MARVEL_MULTIVERSE.Condition.${id}.name`),
    text: localize(`MARVEL_MULTIVERSE.Condition.${id}.text`),
    img: rule.img,
    active: statuses.has(id),
    auto: !!rule.auto,
    dot: rule.dot ?? 0,
  }));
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
