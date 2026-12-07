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
  focusSpendLimit,
  focusSurcharge,
  poolState,
  powerFocusCost,
  settledSwaps,
  toInt,
  turnEndDamage,
  weaponMultiplier,
} from "./rules.mjs";
import { boostRule, boostSummary, focusBoost, focusRange } from "./focus-boost.mjs";
import { isRankX } from "./rank-x.mjs";
import { hasWeird } from "./karma.mjs";
import { itemImage } from "./item-icons.mjs";
import { grantedNames } from "./levelup.mjs";

const localize = (key) => game.i18n.localize(key);
const format = (key, data) => game.i18n.format(key, data);

/** O item veio de uma origem, ocupação ou forma (tem a marca de concessão)? */
export function isGranted(item) {
  return !!(item.getFlag?.("mmrpg", "grantedBy") || item.getFlag?.("mmrpg", "granted"));
}

/**
 * Chaves para comparar o nome de um item com o que uma origem ou ocupação concede, sem a nota entre parênteses e só com
 * letras e números ("Symbiotic Spider-Blinder" e "Symbiotic Spider Blinder" batem): `full` é o nome inteiro e `base`, o que
 * vem antes de ":" ("Anathema: Extreme Heat" tem a base "anathema"). `specific`: o nome tem a parte depois de ":".
 * @param {string} name
 * @returns {{full: string, base: string, specific: boolean}}
 */
export function grantKey(name) {
  const text = String(name ?? "").replace(/\s*\(.*\)\s*$/, "").trim();
  const key = (part) => {
    const plainKey = part.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    return plainKey.replace(/[^a-z0-9]/g, "") || plainKey.trim();
  };
  const colon = text.indexOf(":");
  return { full: key(text), base: key(colon >= 0 ? text.slice(0, colon) : text), specific: colon >= 0 };
}

/**
 * Quem não gasta escolha na construção, item por item (a função lembra o que já usou de cada concessão).
 *  - Poder: o que veio de forma, de uma ocupação ou de um item (marca `granted` "iconic" ou "item": os poderes que um item
 *    icônico, uma nave ou um traje dá). O que a origem lista gasta escolha de poder (Livro Básico, p. 51:
 *    "the powers listed here do not come for free").
 *  - Traço: o que veio de forma, de origem ou de ocupação. As fichas importadas não trazem a marca de concessão: nelas,
 *    um traço com o nome de um traço que uma origem ou ocupação da ficha concede não gasta escolha (uma vez por concessão).
 * @param {Item[]} items   Os itens da ficha
 * @returns {(item: Item) => boolean}
 */
export function grantChecker(items = []) {
  /** As concessões ainda não usadas: `{ type, full, base, specific }`. */
  const left = [];
  for (const item of items) {
    if (item.type !== "origin" && item.type !== "occupation") continue;
    const grants = grantedNames({ system: plain(item) });
    for (const name of grants.traits) left.push({ type: "trait", ...grantKey(name) });
    if (item.type === "occupation") for (const name of grants.powers) left.push({ type: "power", ...grantKey(name) });
  }
  // Item icônico (Expansão Avengers): o traço de dependência dele (Tech Reliance ou Magic Item Reliance) vem de graça. Nas fichas
  // importadas, o item é o poder "Iconic Item: X" (ou "Iconic Weapon: X").
  if (items.some((i) => i.type === "power" && /^\s*iconic (item|weapon)\s*:/i.test(i.name))) {
    for (const name of ["Tech Reliance", "Magic Item Reliance"]) left.push({ type: "trait", ...grantKey(name) });
  }
  // O nome inteiro bate primeiro ("Connections: Military" com "Connections: Military"); a base só vale quando a concessão é
  // genérica ("Anathema" cobre "Anathema: Extreme Heat", mas "Connections: Military" não cobre "Connections: Police").
  const take = (item) => {
    const key = grantKey(item.name);
    let index = left.findIndex((g) => g.type === item.type && g.full === key.full);
    if (index < 0) index = left.findIndex((g) => g.type === item.type && !g.specific && g.base === key.base);
    if (index < 0) return false;
    left.splice(index, 1);
    return true;
  };
  return (item) => {
    if (item.getFlag?.("mmrpg", "grantedBy")) return true;
    const flag = item.getFlag?.("mmrpg", "granted");
    const matched = take(item);
    // Poder com marca de concessão que não seja da origem (ocupação, item icônico, nave...) não gasta escolha.
    if (item.type === "power") return (!!flag && flag !== "origin") || (!flag && matched);
    return !!flag || matched;
  };
}

/** Poderes e traços da ficha como `buildReport` os lê (`{ name, system?, granted, background? }`). */
export function buildItems(items = []) {
  const granted = grantChecker(items);
  // Poderes da lista da origem (com a marca, ou pelo nome nas fichas importadas): gastam escolha, mas não conferem pré-requisito.
  const fromOrigin = new Set();
  for (const item of items) if (item.type === "origin") for (const name of grantedNames({ system: plain(item) }).powers) fromOrigin.add(grantKey(name).full);
  const background = (item) => item.getFlag?.("mmrpg", "granted") === "origin" || fromOrigin.has(grantKey(item.name).full);
  return {
    powers: items.filter((i) => i.type === "power").map((i) => ({ name: i.name, system: plain(i), granted: granted(i), background: background(i) })),
    traits: items.filter((i) => i.type === "trait").map((i) => ({ name: i.name, granted: granted(i) })),
  };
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

  const input = {
    rank: toInt(src?.attributes?.rank?.value ?? system.attributes.rank.value),
    abilities,
    ...buildItems(items),
    tags: items.filter((i) => i.type === "tag").map((i) => i.name),
    origins: items.filter((i) => i.type === "origin").map((i) => i.name),
    occupations: items.filter((i) => i.type === "occupation").map((i) => i.name),
    iconic: iconicOf(items),
    powerTraitSwaps: system.powerTraitSwaps,
    powerPointSwaps: system.powerPointSwaps,
    extraPoints: system.extraPoints,
  };
  // Ponto de atributo ou traço além da cota é pago com escolha de poder, como no Construtor (as fichas do livro fazem isso).
  const report = buildReport({ ...input, ...settledSwaps(input) });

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

const signed = (n) => (toInt(n) >= 0 ? `+${toInt(n)}` : String(toInt(n)));

/** O Foco extra de um poder, para a ficha: a faixa, o valor inicial e o que ele faz. */
function boostView(actor, boost) {
  const { min, max } = focusRange(actor, boost);
  return { kind: boost.kind, per: boost.per, min, max, value: min, rule: boostRule(boost), summary: boostSummary(boost, min) };
}

/**
 * A aba Ataques (como a de ações de ataque do Demiplane): os ataques básicos, as armas e os poderes de ataque, cada um
 * com o teste (atributo contra qual Defesa), o dano (M x multiplicador + atributo), o alcance, a ação e o custo. Nos
 * poderes em que mais Foco melhora o resultado, a linha traz o campo do Foco (do mínimo até 5 x Rank) e o que ele faz.
 * Os outros poderes de Foco variável (Anger, Brace for Impact, Do This All Day, Healing Hands...) vêm à parte.
 * @param {Actor} actor
 */
export function attackTab(actor) {
  const config = CONFIG.MARVEL_MULTIVERSE;
  const abilities = actor.system?.abilities ?? {};
  const damageTypeLabel = (key) => localize(config.damageTypes[key in config.damageTypes ? key : "health"]);
  const line = (abilityKey) => {
    const a = abilities[abilityKey] ?? {};
    return { value: toInt(a.value), mult: toInt(a.damageMultiplier), base: toInt(a.value) + toInt(a.damageBonus) };
  };

  const basic = ["mle", "agl"].map((key) => {
    const a = line(key);
    return {
      id: "",
      basic: key,
      name: localize(key === "mle" ? "MARVEL_MULTIVERSE.AttackTab.basic.mle" : "MARVEL_MULTIVERSE.AttackTab.basic.agl"),
      img: key === "mle" ? "icons/svg/combat.svg" : "icons/svg/target.svg",
      typeLabel: localize("MARVEL_MULTIVERSE.AttackTab.basicType"),
      ability: abilityName(key),
      abilityValue: signed(a.value),
      defense: abilityName(key),
      mult: a.mult,
      base: a.base,
      damageType: damageTypeLabel("health"),
      action: localize("MARVEL_MULTIVERSE.AttackTab.standard"),
      range: localize(key === "mle" ? "MARVEL_MULTIVERSE.AttackKind.close" : "MARVEL_MULTIVERSE.AttackKind.ranged"),
      cost: "",
      edge: false,
      trouble: false,
      boost: null,
    };
  });

  const items = [...(actor.items ?? [])];
  const attacks = items
    .filter((i) => (i.type === "weapon" || i.type === "power") && i.system.attack && i.system.ability in (config.abilities ?? {}))
    .map((i) => {
      const s = i.system;
      const a = line(s.ability);
      const isPower = i.type === "power";
      const mult = i.type === "weapon" ? weaponMultiplier(a.mult, s.damageMultiplierBonus) : a.mult;
      const defenseKey = isPower && s.attackTarget in config.abilities ? s.attackTarget : s.ability;
      const boost = isPower ? focusBoost(i) : null;
      const cost = isPower ? powerFocusCost(plain(i)) : { cost: 0, variable: false };
      const range =
        i.type === "weapon"
          ? s.range
            ? String(s.range)
            : localize("MARVEL_MULTIVERSE.AttackKind.close")
          : String(s.range || (s.attackKind in (config.attackKinds ?? {}) ? localize(config.attackKinds[s.attackKind]) : ""));
      return {
        id: i.id,
        basic: "",
        name: i.name,
        img: itemImage(i),
        typeLabel: localize(`TYPES.Item.${i.type}`),
        ability: abilityName(s.ability),
        abilityValue: signed(a.value),
        defense: abilityName(defenseKey),
        mult,
        base: a.base,
        damageType: damageTypeLabel(s.damageType),
        action: String(s.action ?? ""),
        range,
        cost: cost.cost ? String(cost.cost) : "",
        edge: s.attackEdgeMode === "edge",
        trouble: s.attackEdgeMode === "trouble",
        boost: boost?.kind === "damage" ? boostView(actor, boost) : null,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const focusPowers = items
    .filter((i) => i.type === "power" && !(i.system.attack && i.system.ability))
    .map((i) => ({ item: i, boost: focusBoost(i) }))
    .filter(({ boost }) => boost && boost.kind !== "damage")
    .map(({ item, boost }) => ({
      id: item.id,
      name: item.name,
      img: itemImage(item),
      action: String(item.system.action ?? ""),
      trigger: String(item.system.trigger ?? ""),
      boost: boostView(actor, boost),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const rankX = isRankX(actor);
  const focus = actor.system?.focus ?? {};
  return {
    attacks: [...basic, ...attacks],
    focusPowers,
    focusLine: rankX
      ? localize("MARVEL_MULTIVERSE.AttackTab.focusRankX")
      : format("MARVEL_MULTIVERSE.AttackTab.focusLine", {
          value: toInt(focus.value),
          max: toInt(focus.max),
          limit: focusSpendLimit(actor.system?.attributes?.rank?.value),
        }),
  };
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
