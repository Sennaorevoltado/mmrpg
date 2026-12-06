/**
 * Capangas no Foundry: o rascunho da janela do Narrador, o resumo (orçamento de atributos, traços, poderes, Saúde e Foco),
 * a leitura do formulário e a criação do NPC. Traços, poderes e tags que existem no mundo com o mesmo nome entram completos;
 * os outros entram só com o nome, para o Narrador completar na ficha. As regras estão em henchmen.mjs.
 */
import { grantItemData } from "./grants.mjs";
import {
  HENCHMAN_ABILITIES,
  HENCHMAN_MAX_RANK,
  abilityTotal,
  buildHenchman,
  cleanNames,
  defaultHenchmanAbilities,
  henchmanBudget,
  henchmanPowerSlots,
  henchmanProblems,
  henchmanRankLimit,
  henchmanTraitSlots,
  henchmanVitals,
  normalizeAbilities,
} from "./henchmen.mjs";
import { toInt } from "./rules.mjs";
import { battleMultiplier } from "./settings.mjs";

const NS = "MARVEL_MULTIVERSE.Henchmen";
const localize = (key) => game.i18n.localize(key);
const format = (key, data) => game.i18n.format(key, data);
const esc = (text) => Handlebars.escapeExpression(String(text ?? ""));

/** Rank do capanga entre 1 e 3. */
function clampRank(rank) {
  return Math.min(HENCHMAN_MAX_RANK, Math.max(1, toInt(rank, 1)));
}

/** Um capanga novo, com os atributos padrão do livro (todos iguais ao Rank, Lógica 0). */
export function henchmanDraft(rank = 1) {
  const r = clampRank(rank);
  return { name: "", rank: r, bossRank: 0, abilities: defaultHenchmanAbilities(r), traits: "", powers: "", tags: "" };
}

/** O rascunho sempre inteiro (o que vem da janela pode faltar ou ter lixo). */
export function normalizeDraft(raw = {}) {
  const r = clampRank(raw.rank);
  return {
    name: String(raw.name ?? "").trim(),
    rank: r,
    bossRank: Math.max(0, toInt(raw.bossRank)),
    abilities: raw.abilities ? normalizeAbilities(raw.abilities) : defaultHenchmanAbilities(r),
    traits: String(raw.traits ?? ""),
    powers: String(raw.powers ?? ""),
    tags: String(raw.tags ?? ""),
  };
}

/**
 * Troca o Rank do rascunho. Se os atributos ainda eram os padrão do Rank antigo, vêm os do Rank novo.
 * @returns {object}   Um rascunho novo
 */
export function changeDraftRank(draft, rank) {
  const current = normalizeDraft(draft);
  const r = clampRank(rank);
  const wasDefault = HENCHMAN_ABILITIES.every((key) => current.abilities[key] === defaultHenchmanAbilities(current.rank)[key]);
  return { ...current, rank: r, abilities: wasDefault ? defaultHenchmanAbilities(r) : current.abilities };
}

/** Lê o formulário de capanga da janela (campos `hench.*`). */
export function readHenchmanForm(root) {
  const field = (name) => root?.querySelector?.(`[name="hench.${name}"]`);
  const value = (name) => field(name)?.value ?? "";
  return normalizeDraft({
    name: value("name"),
    rank: value("rank"),
    bossRank: value("bossRank"),
    abilities: Object.fromEntries(HENCHMAN_ABILITIES.map((key) => [key, value(`abilities.${key}`)])),
    traits: value("traits"),
    powers: value("powers"),
    tags: value("tags"),
  });
}

/** O texto de um problema do capanga. */
export function henchmanProblemText(problem) {
  if (problem.code === "bossRank" && toInt(problem.max) < 1) return format(`${NS}.Problem.bossRankNone`, problem);
  return format(`${NS}.Problem.${problem.code}`, problem);
}

/** O que entra na conta das regras (as listas digitadas viram nomes). */
function rulesInput(draft) {
  return { ...draft, traits: cleanNames(draft.traits), powers: cleanNames(draft.powers), tags: cleanNames(draft.tags) };
}

/**
 * Tudo o que a aba Capangas mostra.
 * @param {object} draft
 * @param {object} [options]
 * @param {number} [options.multiplier]   Multiplicador de batalha (padrão: o do mundo)
 */
export function henchmanView(draft, { multiplier = battleMultiplier() } = {}) {
  const d = normalizeDraft(draft);
  const input = rulesInput(d);
  const budget = henchmanBudget(d.rank);
  const total = abilityTotal(d.abilities);
  const vitals = henchmanVitals(d.abilities, multiplier);
  const problems = henchmanProblems(input).map((problem) => ({ code: problem.code, text: henchmanProblemText(problem) }));
  const cfg = CONFIG.MARVEL_MULTIVERSE;
  return {
    draft: d,
    rankOptions: Array.from({ length: HENCHMAN_MAX_RANK }, (_, i) => ({ value: i + 1, selected: i + 1 === d.rank })),
    abilities: HENCHMAN_ABILITIES.map((key) => ({ key, label: localize(cfg.abilities[key]), value: d.abilities[key] })),
    budget,
    total,
    left: budget - total,
    traitSlots: henchmanTraitSlots(d.rank),
    powerSlots: henchmanPowerSlots(d.rank),
    traitsUsed: input.traits.length,
    powersUsed: input.powers.length,
    rankLimit: d.bossRank ? henchmanRankLimit(d.bossRank) : HENCHMAN_MAX_RANK,
    health: vitals.health,
    focus: vitals.focus,
    multiplier,
    problems,
    ok: problems.length === 0,
  };
}

/** O resumo da aba em HTML (a janela troca só este pedaço enquanto o Narrador digita). */
export function henchmanSummaryHtml(view) {
  const line = (key, data) => `<li>${esc(format(`${NS}.Summary.${key}`, data))}</li>`;
  const items = [
    line("abilities", { total: view.total, budget: view.budget }),
    line("traits", { used: view.traitsUsed, max: view.traitSlots }),
    line("powers", { used: view.powersUsed, max: view.powerSlots }),
    line("vitals", { health: view.health, focus: view.focus, multiplier: view.multiplier }),
  ].join("");
  const problems = view.problems.length
    ? `<ul class="mm-nt-problems">${view.problems.map((p) => `<li>${esc(p.text)}</li>`).join("")}</ul>`
    : `<p class="mm-nt-ok">${esc(localize(`${NS}.ready`))}</p>`;
  return `<ul class="mm-nt-summary-list">${items}</ul>${problems}`;
}

/**
 * Cria o capanga: um NPC com os atributos, a Saúde e o Foco do livro e os traços, poderes e tags pedidos.
 * Só o Narrador cria; se algo está fora das regras, avisa e não cria.
 *
 * @param {object} draft
 * @param {object} [options]
 * @param {number} [options.multiplier]
 * @param {boolean} [options.render=true]   Abrir a ficha do capanga criado
 * @returns {Promise<Actor|null>}
 */
export async function createHenchman(draft, { multiplier = battleMultiplier(), render = true } = {}) {
  if (!game.user?.isGM) {
    ui.notifications.warn(localize("MARVEL_MULTIVERSE.NarratorTools.gmOnly"));
    return null;
  }
  const d = normalizeDraft(draft);
  const input = rulesInput(d);
  const problems = henchmanProblems(input);
  if (problems.length) {
    ui.notifications.warn(henchmanProblemText(problems[0]));
    return null;
  }
  const note = d.bossRank ? format(`${NS}.note`, { rank: d.rank, boss: d.bossRank }) : format(`${NS}.noteNoBoss`, { rank: d.rank });
  const { actor, items } = buildHenchman({ ...input, multiplier, note: `<p>${esc(note)}</p>` });
  const data = { ...actor, items: items.map((item) => grantItemData(item.name, item.type) ?? item) };
  const created = await Actor.create(data);
  if (!created) return null;
  ui.notifications.info(format(`${NS}.created`, { name: created.name }));
  if (render) created.sheet?.render?.(true);
  return created;
}
