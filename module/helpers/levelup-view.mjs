/**
 * O assistente de construção visto pela janela: lê a ficha e o mundo, e monta os dados que o
 * modelo Handlebars mostra. Sem janela aqui, para os testes cobrirem.
 */
import {
  blockingProblems,
  canFinish,
  draftChanges,
  hasChanges,
  isEmptyBuild,
  powerRows,
  previewReport,
  remaining,
  simpleRows,
  suggestedRank,
  WIZARD_STEPS,
} from "./levelup.mjs";
import { buildReport, abilityCap, clampRank, MAX_RANK, numberedName, toInt } from "./rules.mjs";
import { isGranted, plain, problemText } from "./sheet-data.mjs";

const localize = (key) => game.i18n.localize(key);
const format = (key, data) => game.i18n.format(key, data);

const byName = (a, b) => a.name.localeCompare(b.name, game.i18n.lang ?? "pt-BR");

/** A ficha como o assistente a lê (o valor "de origem" dos atributos, sem efeitos de forma). */
export function captureState(actor) {
  const system = actor.system;
  const src = system._source ?? actor._source?.system;
  const items = actor.items.contents;
  const abilities = Object.fromEntries(Object.keys(system.abilities).map((key) => [key, toInt(src?.abilities?.[key]?.value ?? system.abilities[key].value)]));
  const names = (type) => items.filter((i) => i.type === type).map((i) => i.name);
  return {
    rank: toInt(src?.attributes?.rank?.value ?? system.attributes.rank.value),
    abilities,
    powers: items.filter((i) => i.type === "power").map((i) => ({ name: i.name, system: plain(i), granted: isGranted(i) })),
    traits: items.filter((i) => i.type === "trait").map((i) => ({ name: i.name, granted: isGranted(i) })),
    tags: names("tag"),
    origins: names("origin"),
    occupations: names("occupation"),
    powerTraitSwaps: toInt(system.powerTraitSwaps),
    extraPoints: toInt(system.extraPoints),
  };
}

/** Os itens do mundo que dá para escolher. */
export function loadWorld() {
  const list = (type) =>
    game.items
      .filter((item) => item.type === type)
      .map((item) => ({ id: item.id, name: item.name, system: plain(item) }))
      .sort(byName);
  return { powers: list("power"), traits: list("trait"), tags: list("tag"), origins: list("origin"), occupations: list("occupation") };
}

/** Texto de rótulo do botão da ficha: criar, subir ou completar. */
export function levelUpLabelKey(state) {
  if (isEmptyBuild(state)) return "MARVEL_MULTIVERSE.LevelUp.buttonCreate";
  return suggestedRank(state) > clampRank(state.rank) ? "MARVEL_MULTIVERSE.LevelUp.buttonUp" : "MARVEL_MULTIVERSE.LevelUp.buttonComplete";
}

const LEVEL_ICON = { error: "fa-circle-xmark", warn: "fa-triangle-exclamation", info: "fa-circle-info" };
const percent = (part, whole) => (whole > 0 ? Math.max(0, Math.min(100, Math.round((part / whole) * 100))) : 0);

/** Ordem dos conjuntos de poderes como no livro (a ordem da configuração). */
function setInfo() {
  const sets = Object.values(CONFIG.MARVEL_MULTIVERSE.powersets);
  const order = new Map(sets.map((s, i) => [s.label, i]));
  const name = (label) => {
    const entry = sets.find((s) => s.label === label);
    return entry ? localize(entry.name) : label;
  };
  return { order, name };
}

/** "Mighty 2" antes de "Mighty 10". */
function numbered(a, b) {
  const x = numberedName(a.name);
  const y = numberedName(b.name);
  return x.base === y.base ? x.level - y.level : a.name.localeCompare(b.name);
}

function statusText(row) {
  switch (row.status) {
    case "have":
      return localize("MARVEL_MULTIVERSE.Build.Have");
    case "picked":
      return localize("MARVEL_MULTIVERSE.LevelUp.picked");
    case "narrative":
      return localize("MARVEL_MULTIVERSE.LevelUp.narrativeFree");
    case "blocked":
      return format("MARVEL_MULTIVERSE.Build.Missing", { list: row.missing.map((m) => `${localize(`MARVEL_MULTIVERSE.Build.Kind.${m.kind}`)} ${m.value}`).join("; ") });
    default:
      return localize("MARVEL_MULTIVERSE.Build.Available");
  }
}

/**
 * Tudo o que o modelo da janela mostra.
 * @param {object} input
 * @param {object} input.state     `captureState(actor)`
 * @param {object} input.world     `loadWorld()`
 * @param {object} input.draft
 * @param {string} input.step      Uma das `WIZARD_STEPS`
 */
export function buildWizardView({ state, world, draft, step }) {
  const config = CONFIG.MARVEL_MULTIVERSE;
  const baseline = buildReport({ rank: state.rank, abilities: state.abilities, powers: state.powers, traits: state.traits, tags: state.tags, origins: state.origins, powerTraitSwaps: state.powerTraitSwaps, extraPoints: state.extraPoints });
  const report = previewReport(state, world, draft);
  const left = remaining(report);
  const blocking = blockingProblems(report, baseline);
  const changes = draftChanges(state, world, draft);
  const current = Math.max(0, WIZARD_STEPS.indexOf(step));
  const rank = draft.targetRank;

  // Medidores (sempre visíveis no alto da janela).
  const meters = [
    { key: "points", label: localize("MARVEL_MULTIVERSE.Build.Points"), text: format("MARVEL_MULTIVERSE.Build.PointsLine", { spent: report.points.spent, allowed: report.points.allowed }), used: report.points.spent, allowed: report.points.allowed, over: left.points < 0 },
    { key: "powers", label: localize("MARVEL_MULTIVERSE.Build.Powers"), text: format("MARVEL_MULTIVERSE.Build.Of", { used: report.powers.used, allowed: report.powers.allowed }), used: report.powers.used, allowed: report.powers.allowed, over: left.powers < 0 },
    { key: "traits", label: localize("MARVEL_MULTIVERSE.Build.Traits"), text: format("MARVEL_MULTIVERSE.Build.Of", { used: report.traits.used, allowed: report.traits.allowed }), used: report.traits.used, allowed: report.traits.allowed, over: left.traits < 0 },
  ].map((m) => ({ ...m, pct: percent(m.used, m.allowed) }));

  // Atributos.
  const cap = abilityCap(rank);
  const abilityRows = Object.keys(draft.abilities).map((key) => {
    const value = toInt(draft.abilities[key]);
    return {
      key,
      label: localize(config.abilities[key]),
      value,
      before: toInt(state.abilities[key]),
      changed: value !== toInt(state.abilities[key]),
      canUp: value < Math.max(cap, toInt(state.abilities[key])),
      canDown: value > -3,
    };
  });

  // Poderes, em grupos por conjunto, na ordem do livro.
  const { order, name: setName } = setInfo();
  const groups = new Map();
  for (const row of powerRows(state, world, draft)) {
    const entry = { ...row, statusText: statusText(row), disabled: row.status === "have" || row.status === "blocked", picked: row.status === "picked", search: row.name.toLowerCase() };
    if (!groups.has(row.set)) groups.set(row.set, { label: row.set, name: setName(row.set), rows: [] });
    groups.get(row.set).rows.push(entry);
  }
  const powerGroups = [...groups.values()]
    .sort((a, b) => (order.get(a.label) ?? 99) - (order.get(b.label) ?? 99))
    .map((group) => ({ ...group, rows: group.rows.sort(numbered), picked: group.rows.filter((r) => r.picked).length }));
  const powerSets = powerGroups.map((g) => ({ label: g.label, name: g.name }));

  const simple = (kind) =>
    simpleRows(state, world, draft, kind).map((row) => ({
      ...row,
      statusText: row.status === "have" ? localize("MARVEL_MULTIVERSE.Build.Have") : row.status === "picked" ? localize("MARVEL_MULTIVERSE.LevelUp.picked") : localize("MARVEL_MULTIVERSE.Build.Available"),
      disabled: row.status === "have",
      picked: row.status === "picked",
      search: row.name.toLowerCase(),
    }));

  // Origem e ocupação: só se a ficha ainda não tem.
  const needOrigin = state.origins.length === 0 && world.origins.length > 0;
  const needOccupation = state.occupations.length === 0 && world.occupations.length > 0;
  const choices = (list, picked) => list.map((item) => ({ id: item.id, name: item.name, selected: item.id === picked }));

  // Revisão.
  const messages = report.problems
    .filter((p) => p.code !== "pointsLeft")
    .map((p) => ({ level: p.level, icon: LEVEL_ICON[p.level] ?? "fa-circle-info", text: problemText(p) }));
  const leftovers = [];
  if (left.points > 0) leftovers.push(format("MARVEL_MULTIVERSE.LevelUp.leftPoints", { n: left.points }));
  if (left.powers > 0) leftovers.push(format("MARVEL_MULTIVERSE.LevelUp.leftPowers", { n: left.powers }));
  if (left.traits > 0) leftovers.push(format("MARVEL_MULTIVERSE.LevelUp.leftTraits", { n: left.traits }));

  const abilityChanges = changes.abilities.map((c) => `${localize(config.abilities[c.key])}: ${c.from} → ${c.to}`);
  const finish = canFinish(state, world, draft);
  const changed = hasChanges(changes);

  return {
    step,
    stepRank: step === "rank",
    stepPoints: step === "points",
    stepPowers: step === "powers",
    stepTraits: step === "traits",
    stepReview: step === "review",
    steps: WIZARD_STEPS.map((key, index) => ({ key, number: index + 1, label: localize(`MARVEL_MULTIVERSE.LevelUp.step.${key}`), current: index === current, done: index < current })),
    stepTitle: localize(`MARVEL_MULTIVERSE.LevelUp.stepTitle.${step}`),
    stepHint: format(`MARVEL_MULTIVERSE.LevelUp.stepHint.${step}`, { cap, rank, points: report.points.allowed }),
    rank: {
      from: clampRank(state.rank),
      to: rank,
      changed: rank !== clampRank(state.rank),
      options: Array.from({ length: MAX_RANK - clampRank(state.rank) + 1 }, (_, i) => clampRank(state.rank) + i).map((value) => ({ value, selected: value === rank })),
    },
    meters,
    cap,
    abilityRows,
    powerGroups,
    powerSets,
    hasPowers: powerGroups.length > 0,
    traitRows: simple("traits"),
    tagRows: simple("tags"),
    needOrigin,
    needOccupation,
    origins: choices(world.origins, draft.origin),
    occupations: choices(world.occupations, draft.occupation),
    changes,
    abilityChanges,
    hasAbilityChanges: abilityChanges.length > 0,
    grants: changes.grants,
    hasGrants: changes.grants.powers.length + changes.grants.traits.length + changes.grants.tags.length > 0,
    messages,
    hasMessages: messages.length > 0,
    leftovers,
    hasLeftovers: leftovers.length > 0,
    blockedCount: blocking.length,
    canFinish: finish && changed,
    nothingToDo: !changed,
    canBack: current > 0,
    canNext: current < WIZARD_STEPS.length - 1,
    isLast: current === WIZARD_STEPS.length - 1,
  };
}
