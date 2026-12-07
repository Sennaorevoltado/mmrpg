/**
 * O Construtor de Personagem visto pela janela: lê a ficha e o mundo, e monta os dados que o
 * modelo Handlebars mostra. Sem janela aqui, para os testes cobrirem.
 */
import {
  backgroundRoom,
  backgroundRows,
  blockingProblems,
  canFinish,
  draftChanges,
  hasChanges,
  isEmptyBuild,
  PERSONAL_FIELDS,
  PERSONAL_STEP_FIELDS,
  powerRows,
  previewInput,
  previewReport,
  remaining,
  RICH_PERSONAL_FIELDS,
  settleSwaps,
  simpleRows,
  slotTrait,
  stepGuide,
  suggestedRank,
  WIZARD_STEPS,
} from "./levelup.mjs";
import {
  abilityCap,
  abilityPointsForRank,
  backgroundSlots,
  buildReport,
  clampRank,
  clampRankCap,
  defenseOf,
  focusMax,
  healthMax,
  karmaMax,
  MAX_RANK,
  numberedName,
  powerSlotsForRank,
  runSpeed,
  toInt,
  traitFocusBonus,
  traitSlotsForRank,
} from "./rules.mjs";
import { defaultIconFor, itemImage } from "./item-icons.mjs";
import { battleMultiplier } from "./settings.mjs";
import { buildItems, iconicOf, plain, problemText } from "./sheet-data.mjs";
import { isSimpleRichText, plainText, richToText } from "./text.mjs";

const localize = (key) => game.i18n.localize(key);
const format = (key, data) => game.i18n.format(key, data);

const byName = (a, b) => a.name.localeCompare(b.name, game.i18n.lang ?? "pt-BR");
const norm = (text) => String(text ?? "").trim().toLowerCase();

/** Atributos que servem para atacar (o livro: Melee, Agility, Ego e Logic). */
const ATTACK_ABILITIES = new Set(["mle", "agl", "ego", "log"]);

/** A ficha como o Construtor a lê (o valor "de origem" dos atributos, sem efeitos de forma). */
export function captureState(actor) {
  const system = actor.system;
  const src = system._source ?? actor._source?.system;
  const items = actor.items.contents;
  const abilities = Object.fromEntries(Object.keys(system.abilities).map((key) => [key, toInt(src?.abilities?.[key]?.value ?? system.abilities[key].value)]));
  const names = (type) => items.filter((i) => i.type === type).map((i) => i.name);
  return {
    name: actor.name ?? "",
    img: actor.img ?? "",
    highConcept: String(system.highConcept ?? ""),
    rank: toInt(src?.attributes?.rank?.value ?? system.attributes.rank.value),
    rankCap: clampRankCap(system.rankCap, toInt(src?.attributes?.rank?.value ?? system.attributes.rank.value)),
    heroic: system.heroic !== false,
    abilities,
    // Saúde e Foco máximos de agora: com o cálculo automático desligado (fichas do livro), o Construtor parte deles.
    pools: { auto: system.autoResources !== false, health: toInt(system.health?.max), focus: toInt(system.focus?.max) },
    ...buildItems(items),
    tags: names("tag"),
    origins: names("origin"),
    occupations: names("occupation"),
    iconic: iconicOf(items),
    powerTraitSwaps: toInt(system.powerTraitSwaps),
    powerPointSwaps: toInt(system.powerPointSwaps),
    extraPoints: toInt(system.extraPoints),
    // Marcas, Personalidade e História são texto rico na ficha: o Construtor mostra o texto simples (e só deixa editar se não tiver formatação).
    personal: Object.fromEntries(PERSONAL_FIELDS.map((key) => [key, RICH_PERSONAL_FIELDS.includes(key) ? richToText(system[key]) : String(system[key] ?? "")])),
    personalLocked: Object.fromEntries(RICH_PERSONAL_FIELDS.map((key) => [key, !isSimpleRichText(system[key])])),
    /** Ícone de cada item que a ficha já tem (para a revisão), pelo tipo e nome. */
    icons: Object.fromEntries(items.map((i) => [`${i.type}:${norm(i.name)}`, itemImage(i)])),
  };
}

/**
 * Saúde e Foco máximos com o rascunho: Resiliência e Vigilância × multiplicador, mais 30 de Foco com Battle Ready.
 * Com o cálculo automático desligado (as fichas do livro), parte do máximo que a ficha tem e soma só o que o rascunho muda.
 * @returns {{health: number, focus: number}}
 */
export function poolPreview(state, input, draft, multiplier) {
  const names = (list) => (list ?? []).map((entry) => entry?.name ?? entry);
  const health = (res) => healthMax(res, multiplier);
  const focus = (vig, traits) => focusMax(vig, multiplier) + traitFocusBonus(names(traits));
  const next = { health: health(draft.abilities.res), focus: focus(draft.abilities.vig, input.traits) };
  const pools = state.pools;
  if (!pools || pools.auto) return next;
  return {
    health: pools.health + next.health - health(state.abilities.res),
    focus: pools.focus + next.focus - focus(state.abilities.vig, state.traits),
  };
}

/** Os itens do mundo que dá para escolher. */
export function loadWorld() {
  const list = (type) =>
    game.items
      .filter((item) => item.type === type)
      .map((item) => ({ id: item.id, name: item.name, img: itemImage(item), system: plain(item) }))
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

/** Começo de um texto (sem marcas HTML, em uma linha), cortado numa palavra. */
function excerpt(text, max = 170) {
  const clean = plainText(text, Infinity);
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max).replace(/\s+\S*$/, "")}…`;
}

/**
 * O que a lista mostra de um item além do nome: o começo da descrição (`summary`), a descrição maior para a dica (`full`) e uma
 * linha com o que ajuda a escolher (exemplos, Rank mínimo, limitação ou restrição).
 * @param {{system?: object}|undefined} item   O item do mundo
 * @param {"origin"|"occupation"|"trait"|"tag"} kind
 * @returns {{summary: string, full: string, meta: string}}
 */
export function describeItem(item, kind) {
  const system = item?.system ?? {};
  const text = system.description || "";
  const meta = [];
  const examples = plainText(system.examples);
  if ((kind === "origin" || kind === "occupation") && examples) meta.push(format("MARVEL_MULTIVERSE.LevelUp.metaExamples", { text: examples }));
  if (kind === "origin" && toInt(system.minimumRank) > 0) meta.push(format("MARVEL_MULTIVERSE.LevelUp.metaMinRank", { rank: toInt(system.minimumRank) }));
  const limitation = plainText(system.limitation);
  if (kind === "origin" && limitation) meta.push(format("MARVEL_MULTIVERSE.LevelUp.metaLimit", { text: limitation }));
  const restriction = plainText(system.restriction);
  if ((kind === "trait" || kind === "tag") && restriction) meta.push(format("MARVEL_MULTIVERSE.LevelUp.metaRestriction", { text: restriction }));
  return { summary: excerpt(text), full: excerpt(text, 700), meta: meta.join(" · ") };
}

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

function statusText(row, kind = "") {
  switch (row.status) {
    case "have":
      return localize("MARVEL_MULTIVERSE.Build.Have");
    case "picked":
      return localize("MARVEL_MULTIVERSE.LevelUp.picked");
    case "narrative":
      return localize("MARVEL_MULTIVERSE.LevelUp.narrativeFree");
    case "full":
      return localize(kind === "occupation" ? "MARVEL_MULTIVERSE.LevelUp.noRoomOccupation" : "MARVEL_MULTIVERSE.LevelUp.noRoomOrigin");
    case "blocked":
      return format("MARVEL_MULTIVERSE.Build.Missing", { list: row.missing.map((m) => `${localize(`MARVEL_MULTIVERSE.Build.Kind.${m.kind}`)} ${m.value}`).join("; ") });
    default:
      return localize("MARVEL_MULTIVERSE.Build.Available");
  }
}

/** Dano base de um ataque: (dMarvel × Rank) + atributo, no formato do livro. Sem bônus de poderes. */
function damageText(rank, score) {
  const value = toInt(score);
  const sign = value < 0 ? "−" : "+";
  return value === 0 ? `M×${rank}` : `M×${rank} ${sign} ${Math.abs(value)}`;
}

/** Ícone de um item pelo tipo e nome: o da ficha, o do mundo ou o padrão do tipo. */
function iconOf(state, world, type, name) {
  const key = `${type}:${norm(name)}`;
  if (state.icons?.[key]) return state.icons[key];
  const list = world[`${type}s`] ?? [];
  const found = list.find((entry) => norm(entry.name) === norm(name));
  return found?.img ?? defaultIconFor({ type, name });
}

/**
 * Tudo o que o modelo da janela mostra.
 * @param {object} input
 * @param {object} input.state     `captureState(actor)`
 * @param {object} input.world     `loadWorld()`
 * @param {object} input.draft
 * @param {string} input.step      Uma das `WIZARD_STEPS`
 * @param {{restored?: boolean, dropped?: number}} [input.session]   O que a janela sabe do rascunho guardado (retomado? quantas escolhas guardadas saíram?)
 */
export function buildWizardView({ state, world, draft, step, session = {}, ui = {} }) {
  const config = CONFIG.MARVEL_MULTIVERSE;
  // O que passou do orçamento sai das escolhas de poder que sobram (o Construtor faz a conta sozinho).
  draft = settleSwaps(state, world, draft);
  const baseline = buildReport({
    rank: state.rank,
    abilities: state.abilities,
    powers: state.powers,
    traits: state.traits,
    tags: state.tags,
    origins: state.origins,
    occupations: state.occupations,
    iconic: state.iconic ?? [],
    powerTraitSwaps: state.powerTraitSwaps,
    powerPointSwaps: state.powerPointSwaps,
    extraPoints: state.extraPoints,
  });
  const input = previewInput(state, world, draft);
  const report = previewReport(state, world, draft);
  const left = remaining(report);
  const blocking = blockingProblems(report, baseline);
  const changes = draftChanges(state, world, draft);
  const current = Math.max(0, WIZARD_STEPS.indexOf(step));
  const rank = draft.targetRank;
  const cap = abilityCap(rank);
  const rankFrom = clampRank(state.rank);
  const rankCap = clampRankCap(draft.rankCap, state.rank);

  // Orçamento (sempre à vista, à direita): pontos de atributo e traços do Rank, e as escolhas de poder, que pagam o que passar.
  const pointSwaps = toInt(draft.powerPointSwaps);
  const traitSwaps = toInt(draft.powerTraitSwaps);
  const pointsBudget = report.points.allowed - pointSwaps;
  const traitsBudget = report.traits.allowed - traitSwaps;
  const picksTotal = report.powers.base + report.powers.bonus;
  const picksUsed = report.powers.used + pointSwaps + traitSwaps;
  const picksLeft = picksTotal - picksUsed;
  const meters = [
    { key: "points", label: localize("MARVEL_MULTIVERSE.LevelUp.budgetPoints"), used: report.points.spent, allowed: pointsBudget, over: left.points < 0, paid: pointSwaps > 0 },
    { key: "traits", label: localize("MARVEL_MULTIVERSE.LevelUp.budgetTraits"), used: report.traits.used, allowed: traitsBudget, over: left.traits < 0, paid: traitSwaps > 0 },
    { key: "powers", label: localize("MARVEL_MULTIVERSE.LevelUp.budgetPowers"), used: picksUsed, allowed: picksTotal, over: picksLeft < 0, paid: false },
  ].map((m) => ({ ...m, text: `${m.used} / ${m.allowed}`, pct: percent(m.used, m.allowed) }));
  const spareText = picksLeft > 0 ? format("MARVEL_MULTIVERSE.LevelUp.sparePicks", { n: picksLeft }) : "";
  const paidPointsText = pointSwaps > 0 ? format("MARVEL_MULTIVERSE.LevelUp.paidPoints", { n: pointSwaps }) : "";
  const paidTraitsText = traitSwaps > 0 ? format("MARVEL_MULTIVERSE.LevelUp.paidTraits", { n: traitSwaps }) : "";

  // Os números da ficha com o rascunho (as contas básicas do livro, Cap. 5 "Other Scores").
  const score = (key) => toInt(draft.abilities[key]);
  const multiplier = battleMultiplier();
  const sizeKey = draft.personal?.size || "average";
  const sizeLabel = config.sizes[sizeKey] ? localize(config.sizes[sizeKey].label) : sizeKey;
  const pools = poolPreview(state, input, draft, multiplier);
  const scores = [
    { key: "health", label: localize("MARVEL_MULTIVERSE.Resource.health"), value: pools.health, tone: "health" },
    { key: "focus", label: localize("MARVEL_MULTIVERSE.Resource.focus"), value: pools.focus, tone: "focus" },
    { key: "karma", label: localize("MARVEL_MULTIVERSE.Resource.karma"), value: karmaMax(rank, state.heroic), tone: "karma" },
    { key: "initiative", label: localize("MARVEL_MULTIVERSE.Sheet.Initiative"), value: `${score("vig") >= 0 ? "+" : "−"}${Math.abs(score("vig"))}`, tone: "" },
    { key: "speed", label: localize("MARVEL_MULTIVERSE.LevelUp.runSpeed"), value: runSpeed(score("agl")), tone: "" },
    { key: "size", label: localize("MARVEL_MULTIVERSE.Sheet.Size"), value: sizeLabel, tone: "", small: true },
  ];

  // Atributos: nome inteiro em inglês, a inicial forma MARVEL.
  const abilityRows = Object.keys(draft.abilities).map((key) => {
    const value = toInt(draft.abilities[key]);
    const label = localize(config.abilities[key]);
    return {
      key,
      letter: label.trim().charAt(0).toUpperCase(),
      label,
      value,
      before: toInt(state.abilities[key]),
      changed: value !== toInt(state.abilities[key]),
      canUp: value < Math.max(cap, toInt(state.abilities[key])),
      canDown: value > -3,
      defense: defenseOf(value),
      damage: ATTACK_ABILITIES.has(key) ? damageText(rank, value) : "—",
      attack: ATTACK_ABILITIES.has(key),
    };
  });

  // Poderes, em grupos por conjunto, na ordem do livro.
  const { order, name: setName } = setInfo();
  const worldPowers = new Map(world.powers.map((p) => [p.id, p]));
  const groups = new Map();
  for (const row of powerRows(state, world, draft)) {
    const source = worldPowers.get(row.id);
    const system = source?.system ?? {};
    const entry = {
      ...row,
      img: source?.img ?? defaultIconFor({ type: "power", name: row.name, powerSet: row.set }),
      statusText: statusText(row),
      disabled: row.status === "have" || row.status === "blocked",
      picked: row.status === "picked",
      locked: row.status === "blocked",
      search: row.name.toLowerCase(),
      setName: setName(row.set),
      requires: plainText(system.prerequisites, 160),
      action: String(system.action ?? "").trim(),
      costText: String(system.cost ?? "").trim(),
      // O que falta para poder escolher ("precisa de Accuracy 1 · precisa de Rank 2").
      needs: row.status === "blocked" ? row.missing.map((m) => format("MARVEL_MULTIVERSE.LevelUp.needs", { what: m.kind === "rank" ? `Rank ${m.value}` : m.value })).join(" · ") : "",
      summary: excerpt(system.effect || system.description),
      full: excerpt(system.effect || system.description, 700),
    };
    if (!groups.has(row.set)) groups.set(row.set, { label: row.set, name: setName(row.set), rows: [] });
    groups.get(row.set).rows.push(entry);
  }
  const powerGroups = [...groups.values()]
    .sort((a, b) => (order.get(a.label) ?? 99) - (order.get(b.label) ?? 99))
    .map((group) => ({ ...group, rows: group.rows.sort(numbered), picked: group.rows.filter((r) => r.picked).length }));
  const powerSets = powerGroups.map((g) => ({ label: g.label, name: g.name }));
  const pickedPowers = draft.powers
    .map((id) => worldPowers.get(id))
    .filter(Boolean)
    .map((p) => ({ id: p.id, name: p.name, img: p.img, removable: true }));

  const simple = (kind) =>
    simpleRows(state, world, draft, kind).map((row) => ({
      ...row,
      ...describeItem(world[kind].find((w) => w.id === row.id), kind === "traits" ? "trait" : "tag"),
      img: world[kind].find((w) => w.id === row.id)?.img,
      statusText: row.status === "have" ? localize("MARVEL_MULTIVERSE.Build.Have") : row.status === "picked" ? localize("MARVEL_MULTIVERSE.LevelUp.picked") : localize("MARVEL_MULTIVERSE.Build.Available"),
      disabled: row.status === "have",
      picked: row.status === "picked",
      search: row.name.toLowerCase(),
    }));

  // Origens e ocupações: a lista do mundo, com o que cada uma concede (traços, tags e poderes).
  const chip = (type) => (name) => ({ name, img: iconOf(state, world, type, name) });
  const background = (kind) =>
    backgroundRows(state, world, draft, kind).map((row) => {
      const source = world[`${kind}s`].find((w) => w.id === row.id);
      const described = describeItem(source, kind);
      const minRank = kind === "origin" ? toInt(source?.system?.minimumRank) : 0;
      return {
        ...row,
        ...described,
        img: source?.img,
        traitChips: row.grants.traits.map(chip("trait")),
        tagChips: row.grants.tags.map(chip("tag")),
        powerChips: row.grants.powers.map(chip("power")),
        minRank: minRank > 1 ? minRank : 0,
        tooltip: [described.meta, described.full].filter(Boolean).join(" — "),
        statusText: statusText(row, kind),
        disabled: row.status === "have" || row.status === "full",
        picked: row.status === "picked",
        search: row.name.toLowerCase(),
      };
    });
  /** "Suas escolhas": o que a ficha já tem (fixo) e o que foi escolhido agora (com um X para tirar). */
  const choicesOf = (kind) => {
    const key = `${kind}s`;
    const fixed = state[key].map((name) => ({ id: "", name, img: iconOf(state, world, kind, name), removable: false }));
    const picked = draft[key].map((id) => world[key].find((w) => w.id === id)).filter(Boolean).map((item) => ({ id: item.id, name: item.name, img: item.img, removable: true }));
    return [...fixed, ...picked];
  };
  /** O botão "Outra origem"/"Outra ocupação": escolhe o traço que abre mais um lugar. */
  const anotherOf = (kind) => {
    const trait = slotTrait(world, kind);
    const taken = !!trait && draft.traits.includes(trait.id);
    return {
      kind,
      label: localize(`MARVEL_MULTIVERSE.LevelUp.another.${kind}`),
      disabled: !trait || taken,
      hint: !trait
        ? format("MARVEL_MULTIVERSE.LevelUp.anotherMissing", { trait: kind === "origin" ? "Extraordinary Origin" : "Extra Occupation" })
        : taken
          ? format("MARVEL_MULTIVERSE.LevelUp.anotherTaken", { trait: trait.name })
          : format("MARVEL_MULTIVERSE.LevelUp.anotherHint", { trait: trait.name }),
    };
  };
  const slots = backgroundSlots(input.traits);

  // Revisão.
  const messages = report.problems
    .filter((p) => p.code !== "pointsLeft")
    .map((p) => ({ level: p.level, icon: LEVEL_ICON[p.level] ?? "fa-circle-info", text: problemText(p) }));
  const leftovers = [];
  if (left.points > 0) leftovers.push(format("MARVEL_MULTIVERSE.LevelUp.leftPoints", { n: left.points }));
  if (left.powers > 0) leftovers.push(format("MARVEL_MULTIVERSE.LevelUp.leftPowers", { n: left.powers }));
  if (left.traits > 0) leftovers.push(format("MARVEL_MULTIVERSE.LevelUp.leftTraits", { n: left.traits }));

  const abilityChanges = changes.abilities.map((c) => `${localize(config.abilities[c.key])}: ${c.from} → ${c.to}`);
  const personalChanges = changes.personal.map((c) => `${localize(`MARVEL_MULTIVERSE.Sheet.${PERSONAL_LABEL[c.key]}`)}: ${c.to || "—"}`);
  const finish = canFinish(state, world, draft);
  const changed = hasChanges(changes);

  // O que a ficha terá ao concluir (o que já tem, o que as origens e ocupações dão e o que foi escolhido).
  const havingOf = (type, list) => list.map((entry) => entry.name ?? entry).map((name) => ({ name, img: iconOf(state, world, type, name) }));
  const review = {
    origins: havingOf("origin", input.origins),
    occupations: havingOf("occupation", input.occupations),
    traits: havingOf("trait", input.traits),
    tags: havingOf("tag", input.tags),
    powers: havingOf("power", input.powers),
  };

  // Os dados pessoais do passo 7.
  const sizeOptions = Object.entries(config.sizes).map(([key, entry]) => ({ value: key, label: localize(entry.label), selected: key === sizeKey }));
  const personal = PERSONAL_STEP_FIELDS.map((key) => ({
    key,
    label: localize(`MARVEL_MULTIVERSE.Sheet.${PERSONAL_LABEL[key]}`),
    value: draft.personal?.[key] ?? "",
    select: key === "size",
    // Personalidade e História: caixas grandes, na largura toda.
    area: key === "personality" || key === "history",
    wide: key === "personality" || key === "history",
    // Texto com formatação (negrito, lista...) só muda na aba Biografia: aqui fica só para ler.
    locked: !!state.personalLocked?.[key],
    options: key === "size" ? sizeOptions : null,
  }));

  // A grade de Ranks do passo 1 (o livro, "Resources by Rank").
  const rankTiles = Array.from({ length: MAX_RANK }, (_, i) => i + 1).map((value) => ({
    value,
    points: abilityPointsForRank(value),
    powers: powerSlotsForRank(value),
    traits: traitSlotsForRank(value),
    cap: abilityCap(value),
    selected: value === rank,
    disabled: value < rankFrom || value > rankCap,
  }));

  // Resumo da lateral e do menu.
  const origins = input.origins;
  const occupations = input.occupations;
  const traitCount = input.traits.length;
  const tagCount = input.tags.length;
  // Dados pessoais preenchidos (o tamanho sempre tem valor, então não conta; o nome real é do passo 1).
  const typedFields = PERSONAL_STEP_FIELDS.filter((key) => key !== "size");
  const personalFilled = typedFields.filter((key) => !!draft.personal?.[key]).length;
  const realname = draft.personal?.realname ?? "";
  // O que falta em cada passo (a linha de orientação do passo aberto e as marcas da lista de passos).
  const guideInfo = { name: draft.name, realname, origins: origins.length, occupations: occupations.length, left, blocked: blocking.length, changed, personalFilled };
  const guides = Object.fromEntries(WIZARD_STEPS.map((key) => [key, stepGuide(key, guideInfo)]));
  const done = Object.fromEntries(WIZARD_STEPS.map((key) => [key, key !== "review" && guides[key].tone === "ok"]));
  const sub = {
    concept: `${localize("MARVEL_MULTIVERSE.Sheet.Rank")} ${rank}`,
    origin: origins.join(", "),
    occupation: occupations.join(", "),
    traits: format("MARVEL_MULTIVERSE.LevelUp.navTraits", { traits: traitCount, tags: tagCount }),
    abilities: `${report.points.spent} / ${pointsBudget}`,
    powers: `${picksUsed} / ${picksTotal}`,
    personal: `${personalFilled} / ${typedFields.length}`,
    review: "",
  };
  // Passos obrigatórios que faltam (origem, ocupação): a lista mostra um "1" vermelho ao lado, como no livro de regras online.
  const REQUIRED = new Set(["origin", "occupation"]);
  const steps = WIZARD_STEPS.map((key, index) => ({
    key,
    number: index + 1,
    label: localize(`MARVEL_MULTIVERSE.LevelUp.step.${key}`),
    sub: sub[key],
    current: index === current,
    done: done[key] && index !== current,
    // Passou de um limite (pontos, poderes ou traços a mais): a lista avisa com uma exclamação, mesmo em outro passo.
    alert: guides[key].tone === "error" && key !== "review" && index !== current,
    pending: guides[key].tone === "todo" && REQUIRED.has(key),
  }));
  const guide = guides[step] ?? guides.concept;
  // O aviso em cima do passo só aparece quando falta o obrigatório ou passou do limite (as cotas já estão nos selos do topo).
  const showGuide = step === "review" || guide.tone === "error" || (guide.tone === "todo" && (REQUIRED.has(step) || step === "concept"));
  const nextKey = WIZARD_STEPS[current + 1];
  const restoredText = !session.restored
    ? ""
    : session.dropped > 0
      ? format(session.dropped === 1 ? "MARVEL_MULTIVERSE.LevelUp.restoredDroppedOne" : "MARVEL_MULTIVERSE.LevelUp.restoredDroppedMany", { n: session.dropped })
      : localize("MARVEL_MULTIVERSE.LevelUp.restored");

  const stepNumber = current + 1;
  return {
    step,
    stepConcept: step === "concept",
    stepOrigin: step === "origin",
    stepOccupation: step === "occupation",
    stepTraits: step === "traits",
    stepAbilities: step === "abilities",
    stepPowers: step === "powers",
    stepPersonal: step === "personal",
    stepReview: step === "review",
    steps,
    stepTitle: `${stepNumber}. ${localize(`MARVEL_MULTIVERSE.LevelUp.stepTitle.${step}`)}`,
    guide: {
      tone: guide.tone,
      show: showGuide,
      icon: guide.tone === "ok" ? "fa-check" : guide.tone === "error" ? "fa-xmark" : "fa-triangle-exclamation",
      text: format(`MARVEL_MULTIVERSE.LevelUp.Guide.${guide.code}`, { n: guide.n }),
    },
    spareText,
    paidPointsText,
    paidTraitsText,
    pointsBudget,
    picksLeft,
    picksChip: `${picksLeft} / ${picksTotal}`,
    originChoices: choicesOf("origin"),
    occupationChoices: choicesOf("occupation"),
    traitChoices: input.traits.map((t) => {
      const item = world.traits.find((w) => draft.traits.includes(w.id) && norm(w.name) === norm(t.name));
      return { id: item?.id ?? "", name: t.name, img: iconOf(state, world, "trait", t.name), removable: !!item };
    }),
    tagChoices: input.tags.map((name) => {
      const item = world.tags.find((w) => draft.tags.includes(w.id) && norm(w.name) === norm(name));
      return { id: item?.id ?? "", name, img: iconOf(state, world, "tag", name), removable: !!item };
    }),
    anotherOrigin: anotherOf("origin"),
    anotherOccupation: anotherOf("occupation"),
    traitsView: ui.traitsView === "tags" ? "tags" : "traits",
    traitsViewTags: ui.traitsView === "tags",
    nextLabel: nextKey ? format("MARVEL_MULTIVERSE.LevelUp.nextTo", { step: localize(`MARVEL_MULTIVERSE.LevelUp.step.${nextKey}`) }) : "",
    restoredText,
    stepHint: format(`MARVEL_MULTIVERSE.LevelUp.stepHint.${step}`, { cap, rank, points: report.points.allowed, picks: report.powers.base, traits: report.traits.allowed }),
    rank: {
      from: rankFrom,
      to: rank,
      changed: rank !== rankFrom,
    },
    rankTiles,
    rankCap,
    rankCapOptions: Array.from({ length: MAX_RANK }, (_, i) => i + 1).map((value) => ({ value, selected: value === rankCap, disabled: value < rankFrom })),
    concept: { name: draft.name, realname, highConcept: draft.highConcept },
    portrait: draft.img || state.img,
    built: !isEmptyBuild(state),
    meters,
    scores,
    cap,
    abilityRows,
    pointsLeft: left.points,
    pointsChip: `${pointsBudget - report.points.spent} / ${pointsBudget}`,
    pointsOverBudget: pointsBudget - report.points.spent < 0,
    extraPoints: toInt(draft.extraPoints),
    powerGroups,
    powerSets,
    pickedPowers,
    hasPickedPowers: pickedPowers.length > 0,
    hasPowers: powerGroups.length > 0,
    powersChip: `${picksLeft} / ${picksTotal}`,
    powersLine: format("MARVEL_MULTIVERSE.LevelUp.powersLine", { base: report.powers.base, bonus: report.powers.bonus, sets: report.powers.sets, used: report.powers.used }),
    swaps: {
      traits: { value: toInt(draft.powerTraitSwaps), canUp: toInt(draft.powerTraitSwaps) + toInt(draft.powerPointSwaps) < powerSlotsForRank(rank), canDown: toInt(draft.powerTraitSwaps) > 0 },
      points: { value: toInt(draft.powerPointSwaps), canUp: toInt(draft.powerTraitSwaps) + toInt(draft.powerPointSwaps) < powerSlotsForRank(rank), canDown: toInt(draft.powerPointSwaps) > 0 },
    },
    traitRows: simple("traits"),
    tagRows: simple("tags"),
    traitsChip: `${traitsBudget - report.traits.used} / ${traitsBudget}`,
    traitsOverBudget: traitsBudget - report.traits.used < 0,
    originRows: background("origin"),
    occupationRows: background("occupation"),
    originRoom: backgroundRoom(state, world, draft, "origin"),
    occupationRoom: backgroundRoom(state, world, draft, "occupation"),
    originSlots: slots.origins,
    occupationSlots: slots.occupations,
    originNote: format("MARVEL_MULTIVERSE.LevelUp.originNote", { allowed: slots.origins, have: input.origins.length }),
    occupationNote: format("MARVEL_MULTIVERSE.LevelUp.occupationNote", { allowed: slots.occupations, have: input.occupations.length }),
    personal,
    changes,
    abilityChanges,
    personalChanges,
    hasPersonalChanges: personalChanges.length > 0,
    grants: changes.grants,
    hasGrants: changes.grants.powers.length + changes.grants.traits.length + changes.grants.tags.length > 0,
    review,
    summaryLists: [
      { key: "origins", label: localize("TYPES.Item.origin"), items: review.origins },
      { key: "occupations", label: localize("TYPES.Item.occupation"), items: review.occupations },
      { key: "traits", label: localize("MARVEL_MULTIVERSE.Sheet.Traits"), items: review.traits },
      { key: "tags", label: localize("MARVEL_MULTIVERSE.Sheet.Tags"), items: review.tags },
      { key: "powers", label: localize("MARVEL_MULTIVERSE.Sheet.Powers"), items: review.powers },
    ]
      .filter((list) => list.items.length)
      .map((list) => ({ ...list, count: list.items.length })),
    messages,
    hasMessages: messages.length > 0,
    leftovers,
    hasLeftovers: leftovers.length > 0,
    blockedCount: blocking.length,
    canFinish: finish && changed,
    canDiscard: changed,
    nothingToDo: !changed,
    canBack: current > 0,
    canNext: current < WIZARD_STEPS.length - 1,
    isLast: current === WIZARD_STEPS.length - 1,
  };
}

/** Chave de idioma de cada dado pessoal (`MARVEL_MULTIVERSE.Sheet.<chave>`), as mesmas da aba Biografia. */
const PERSONAL_LABEL = Object.freeze({
  realname: "RealName",
  gender: "Gender",
  size: "Size",
  height: "Height",
  weight: "Weight",
  eyes: "Eyes",
  hair: "Hair",
  distinguishingFeatures: "FeaturesLong",
  teams: "Teams",
  base: "Base",
  personality: "Personality",
  history: "History",
});
