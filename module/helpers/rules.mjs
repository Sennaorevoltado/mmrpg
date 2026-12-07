/**
 * Regras do jogo em funções puras (sem Foundry): fórmulas da ficha, pontos de construção,
 * pré-requisitos de poderes, reservas de Saúde e Foco, condições e Karma.
 *
 * Tudo aqui é testado sem o Foundry (tests/automation.test.mjs). A ficha só chama estas funções.
 * Cada regra vem do resumo explicado do Livro Básico (Caps. 2 a 5 e 7). O que não deu para confirmar
 * está marcado com "PENDENTE" e listado em docs/PENDENCIAS.md.
 */

/* -------------------------------------------- */
/*  Números básicos                             */
/* -------------------------------------------- */

import { iconicBuild } from "./iconic.mjs";

export const MIN_RANK = 1;
export const MAX_RANK = 6;
/** Mínimo de cada atributo. */
export const MIN_ABILITY = -3;
/** Multiplicador de batalha padrão (Saúde = Resiliência x 30, Foco = Vigilância x 30). */
export const BATTLE_MULTIPLIER = 30;
/** Saúde e Foco máximos nunca ficam abaixo disto. */
export const MIN_POOL = 10;

/** Ajuste do número-alvo por dificuldade (o padrão "challenging" é 10 + Rank). */
export const DIFFICULTIES = Object.freeze({
  trivial: -6,
  easy: -4,
  routine: -2,
  challenging: 0,
  difficult: 2,
  ridiculous: 4,
  absurd: 6,
});

/** Inteiro de qualquer entrada (texto, número, vazio). */
export function toInt(value, fallback = 0) {
  const n = Math.trunc(Number(value));
  return Number.isFinite(n) ? n : fallback;
}

/** Rank dentro dos limites do jogo. */
export function clampRank(rank) {
  return Math.min(MAX_RANK, Math.max(MIN_RANK, toInt(rank, MIN_RANK)));
}

/* -------------------------------------------- */
/*  Valores derivados                           */
/* -------------------------------------------- */

/** Pontos de atributo para distribuir: 5 por Rank. */
export function abilityPointsForRank(rank) {
  return 5 * clampRank(rank);
}

/** Teto padrão de um atributo: 3 + Rank (traços e poderes podem superar). */
export function abilityCap(rank) {
  return 3 + clampRank(rank);
}

/** Escolhas de poder: 4 por Rank. */
export function powerSlotsForRank(rank) {
  return 4 * clampRank(rank);
}

/** Traços extras: 1 por Rank. */
export function traitSlotsForRank(rank) {
  return clampRank(rank);
}

/** Saúde máxima: Resiliência x multiplicador (mínimo 10). */
export function healthMax(resilience, multiplier = BATTLE_MULTIPLIER) {
  return Math.max(MIN_POOL, toInt(resilience) * toInt(multiplier, BATTLE_MULTIPLIER));
}

/** Foco máximo: Vigilância x multiplicador (mínimo 10). */
export function focusMax(vigilance, multiplier = BATTLE_MULTIPLIER) {
  return Math.max(MIN_POOL, toInt(vigilance) * toInt(multiplier, BATTLE_MULTIPLIER));
}

/** Foco que o traço Battle Ready soma (Livro Básico, cap. 6: "Add +30 Focus"). */
export const BATTLE_READY_FOCUS = 30;

/**
 * Foco extra dos traços: +30 com Battle Ready (uma cópia só conta uma vez; aceita nota entre parênteses).
 * @param {Iterable<string|{name?: string}>} traits   Nomes dos traços (ou itens com `name`)
 * @returns {number}
 */
export function traitFocusBonus(traits = []) {
  for (const entry of traits ?? []) {
    const name = norm(String(entry?.name ?? entry ?? "").replace(/\s*\(.*\)\s*$/, ""));
    if (BATTLE_READY_NAMES.has(name)) return BATTLE_READY_FOCUS;
  }
  return 0;
}

/** Nomes do traço Battle Ready (o do livro e os de tradução que o mundo pode usar). */
const BATTLE_READY_NAMES = new Set(["battle ready", "pronto para a batalha", "pronto para batalha", "pronto para o combate"]);

/** Karma máximo: igual ao Rank para heróis (tag Heroic); os outros começam sem Karma. */
export function karmaMax(rank, heroic = true) {
  return heroic ? clampRank(rank) : 0;
}

/**
 * Corrida base: 5 casas + 1 para cada 5 pontos completos de Agilidade. Agilidade negativa não tira casas.
 * Big (+1) e Small (-1) são tratados pelos efeitos de tamanho da ficha.
 */
export function runSpeed(agility) {
  return 5 + Math.floor(Math.max(0, toInt(agility)) / 5);
}

/** Escalada, Salto e Natação básicos: metade da Corrida (arredondada para cima). */
export function halfSpeed(run) {
  return Math.ceil(toInt(run) * 0.5);
}

/** Defesa: 10 + valor do atributo. */
export function defenseOf(score) {
  return 10 + toInt(score);
}

/** Número-alvo de um teste: 10 + Rank, ajustado pela dificuldade (nunca abaixo de 10). */
export function targetNumber(rank, difficulty = "challenging") {
  const mod = DIFFICULTIES[difficulty] ?? 0;
  return Math.max(10, 10 + clampRank(rank) + mod);
}

/** Foco máximo que se gasta de uma vez: 5 x Rank. */
export function focusSpendLimit(rank) {
  return 5 * clampRank(rank);
}

/* -------------------------------------------- */
/*  Dano e reservas                             */
/* -------------------------------------------- */

/**
 * Dano de um ataque: dado Marvel x (multiplicador - Redução de Dano do alvo) + atributo; dobra no
 * Fantástico. Redução que zera o multiplicador anula o dano inteiro.
 */
export function damageOf({ marvelValue, multiplier, reduction = 0, abilityScore, fantastic = false }) {
  const net = toInt(multiplier) - toInt(reduction);
  let dmg = net <= 0 ? 0 : toInt(marvelValue) * net + toInt(abilityScore);
  if (fantastic) dmg *= 2;
  return { net, dmg: Math.max(0, dmg) };
}

/**
 * Multiplicador de dano com uma arma. "+1" soma ao multiplicador do personagem (bônus de multiplicador
 * não se acumulam entre si: vale o maior, e aqui só a arma entra); "x2" usa o próprio multiplicador da
 * arma (granada), não o de quem atira; vazio ou "0" não muda nada.
 * @param {number} base           Multiplicador do personagem (Rank)
 * @param {string|number} bonus   Texto do campo da arma
 */
export function weaponMultiplier(base, bonus) {
  const text = String(bonus ?? "").trim().toLowerCase().replace("×", "x");
  const own = text.match(/^x\s*(\d+)$/);
  if (own) return Number(own[1]);
  const add = text.match(/^\+?\s*(-?\d+)$/);
  return toInt(base) + (add ? Number(add[1]) : 0);
}

/** Recuperação com Karma: dado Marvel x Rank (dobra no Fantástico). PENDENTE: o livro soma o atributo no exemplo. */
export function recoveryAmount({ marvelValue, rank, fantastic = false, abilityScore = 0, addAbility = false }) {
  let total = toInt(marvelValue) * clampRank(rank);
  if (addAbility) total += toInt(abilityScore);
  return fantastic ? total * 2 : total;
}

/** Cura de descanso: Rank por hora de descanso leve; o dobro por hora de sono. */
export function restAmount(rank, { restHours = 0, sleepHours = 0 } = {}) {
  const r = clampRank(rank);
  return r * Math.max(0, toInt(restHours)) + r * 2 * Math.max(0, toInt(sleepHours));
}

/**
 * Situação de uma reserva.
 *
 * Saúde: abaixo de 1 = inconsciente; no negativo igual ao máximo (ou pior) = morto.
 * Foco: 0 ou menos = desmoralizado; no negativo igual ao máximo (ou pior) = abalado.
 * @returns {"ok"|"down"|"gone"}
 */
export function poolState(value, max) {
  const v = toInt(value);
  const m = Math.max(1, toInt(max));
  if (v >= 1) return "ok";
  if (v <= -m) return "gone";
  return "down";
}

/** Novo valor de uma reserva depois de perder `amount` (o valor pode ficar negativo). */
export function afterLoss(value, amount) {
  return toInt(value) - Math.max(0, toInt(amount));
}

/** Novo valor de uma reserva depois de ganhar `amount` (nunca passa do máximo). */
export function afterGain(value, max, amount) {
  const v = toInt(value);
  const m = toInt(max);
  const gained = v + Math.max(0, toInt(amount));
  // Quem está no negativo sobe a partir do negativo; o teto é o máximo.
  return Math.min(m, gained);
}

/* -------------------------------------------- */
/*  Condições                                   */
/* -------------------------------------------- */

/**
 * Condições do jogo e o que cada uma faz em números.
 *  - `dot`: perde essa Saúde no fim de cada turno;
 *  - `speed`: "half" (velocidade pela metade) ou "zero" (não se move);
 *  - `defenseTo10`: todas as defesas caem para 10;
 *  - `disadvantage`: Desvantagem nos testes (Desmoralizado: todos; Atordoado: ação padrão e reação);
 *  - `noActions`: não faz ações;
 *  - `endsConcentration`: encerra poderes de concentração;
 *  - `auto`: ligada sozinha pela reserva (health/focus);
 *  - `focusSurcharge`: Foco somado ao custo de cada poder com custo de Foco, por nível da condição (Exausto);
 *  - `check`: o teste que a condição pede (`ability`, `tn` fixa e `when`: "turnStart" avisa no começo do turno).
 */
export const CONDITIONS = Object.freeze({
  ablaze: { img: "icons/svg/fire.svg", dot: 5 },
  bleeding: { img: "icons/svg/blood.svg", dot: 5 },
  blinded: { img: "icons/svg/blind.svg", speed: "half", endsConcentration: true },
  deafened: { img: "icons/svg/deaf.svg", endsConcentration: true },
  demoralized: { img: "icons/svg/terror.svg", disadvantage: true, endsConcentration: true, auto: "focus" },
  grabbed: { img: "icons/svg/net.svg" },
  pinned: { img: "icons/svg/anchor.svg", speed: "zero" },
  paralyzed: { img: "icons/svg/paralysis.svg", speed: "zero", noActions: true },
  prone: { img: "icons/svg/falling.svg" },
  // Regra nova (Spider-Verse, X-Men, Avengers, Secret Wars): Desvantagem em ação padrão e reação, sem ação de
  // movimento; ainda usa poderes de ação padrão ou reação. O Livro Básico dizia "sem ações".
  stunned: { img: "icons/svg/daze.svg", speed: "zero", disadvantage: true, endsConcentration: true },
  surprised: { img: "icons/svg/hazard.svg" },
  // Condições novas (Spider-Verse, X-Men e Avengers). Os ícones são do próprio Foundry.
  asleep: { img: "icons/svg/sleep.svg", speed: "zero", noActions: true, defenseTo10: true },
  corroding: { img: "icons/svg/acid.svg", dot: 5 },
  exhausted: { img: "icons/svg/downgrade.svg", disadvantage: true, focusSurcharge: 5 },
  frightened: { img: "icons/svg/eye.svg", check: { ability: "ego", tn: 13 } },
  infected: { img: "icons/svg/biohazard.svg", check: { ability: "res", tn: 12 } },
  poisoned: { img: "icons/svg/poison.svg", check: { ability: "res", tn: 18, when: "turnStart" } },
  unconscious: { img: "icons/svg/unconscious.svg", speed: "zero", noActions: true, defenseTo10: true, endsConcentration: true, auto: "health" },
  shattered: { img: "icons/svg/degen.svg", speed: "zero", noActions: true, auto: "focus" },
  killed: { img: "icons/svg/skull.svg", speed: "zero", noActions: true, auto: "health" },
});

/** As condições no formato de `CONFIG.statusEffects` do Foundry (nome é chave de texto, traduzida na hora de mostrar). */
export function statusEffectDefs() {
  return Object.entries(CONDITIONS).map(([id, rule]) => ({ id, name: `MARVEL_MULTIVERSE.Condition.${id}.name`, img: rule.img }));
}

/** Condições que a Saúde e o Foco ligam e desligam sozinhos. */
export const VITAL_CONDITIONS = Object.freeze({
  health: { down: "unconscious", gone: "killed" },
  focus: { down: "demoralized", gone: "shattered" },
});

/**
 * Quais condições de Saúde e Foco devem estar ligadas agora.
 * @returns {{on: string[], off: string[]}}
 */
export function vitalConditions({ health, focus }) {
  const on = [];
  const off = [];
  for (const [key, pool] of [["health", health], ["focus", focus]]) {
    const state = poolState(pool?.value, pool?.max);
    const map = VITAL_CONDITIONS[key];
    for (const [stateName, condition] of Object.entries(map)) (state === stateName ? on : off).push(condition);
  }
  return { on, off };
}

/**
 * Dano por condições no fim do turno (Em Chamas, Sangrando, Corroendo). Condições diferentes somam; a mesma não.
 * Cada nível de Redução de Dano de Saúde protege 5 pontos por turno, no total das condições
 * (X-Men, Secret Wars e Avengers: "Sturdy 2 protege de até 10 pontos de dano de condições por turno").
 * @param {Iterable<string>} statuses
 * @param {number} reduction
 */
export function turnEndDamage(statuses, reduction = 0) {
  const have = new Set(statuses);
  let total = 0;
  const causes = [];
  for (const [key, rule] of Object.entries(CONDITIONS)) {
    if (rule.dot && have.has(key)) {
      total += rule.dot;
      causes.push(key);
    }
  }
  return { amount: Math.max(0, total - 5 * Math.max(0, toInt(reduction))), raw: total, causes };
}

/** Nível máximo de Exausto que a ficha aceita (cada nível são 24 horas a mais acordado). */
export const EXHAUSTION_MAX = 20;

/**
 * Nível de Exausto: 0 sem a condição; com ela, o número gravado na ficha, mas nunca menos de 1
 * (a condição pode ser ligada pelo ícone do token, que não grava nível).
 * @param {Iterable<string>} statuses
 * @param {number} stored   `system.exhaustion` do personagem
 */
export function exhaustionLevel(statuses, stored = 0) {
  if (!new Set(statuses).has("exhausted")) return 0;
  return Math.min(EXHAUSTION_MAX, Math.max(1, toInt(stored)));
}

/**
 * Foco somado ao custo de cada poder que custa Foco: 5 por nível de Exausto. Esse excesso ignora o limite
 * de gasto por vez (Spider-Verse e Avengers: Webtrapping 10 + 15 = 25 com limite 20).
 */
export function focusSurcharge(statuses, stored = 0) {
  return exhaustionLevel(statuses, stored) * CONDITIONS.exhausted.focusSurcharge;
}

/** Resumo do que as condições ativas fazem (para a ficha e para a rolagem). */
export function conditionEffects(statuses) {
  const have = new Set(statuses);
  const out = { speed: "normal", defenseTo10: false, disadvantage: false, disadvantageFrom: [], noActions: false, endsConcentration: false, active: [] };
  for (const [key, rule] of Object.entries(CONDITIONS)) {
    if (!have.has(key)) continue;
    out.active.push(key);
    if (rule.speed === "zero") out.speed = "zero";
    else if (rule.speed === "half" && out.speed !== "zero") out.speed = "half";
    if (rule.defenseTo10) out.defenseTo10 = true;
    if (rule.disadvantage) {
      out.disadvantage = true;
      out.disadvantageFrom.push(key);
    }
    if (rule.noActions) out.noActions = true;
    if (rule.endsConcentration) out.endsConcentration = true;
  }
  return out;
}

/* -------------------------------------------- */
/*  Poderes: nome numerado, pré-requisitos      */
/* -------------------------------------------- */

/** Poderes básicos que somam o nível no multiplicador de dano e nos testes fora de combate de um atributo. */
export const ABILITY_BOOST_POWERS = Object.freeze({ mighty: "mle", accuracy: "agl", discipline: "ego", brilliance: "log" });

/**
 * O bônus de Mighty, Accuracy, Discipline e Brilliance por atributo ("Mighty 2" -> { mle: 2 }). Vale o maior nível
 * de cada poder (os níveis não somam).
 * @param {string[]} powerNames
 * @returns {Record<string, number>}
 */
export function powerAbilityBonus(powerNames = []) {
  const out = {};
  for (const name of powerNames) {
    const { base, level } = numberedName(name);
    const key = ABILITY_BOOST_POWERS[String(base).toLowerCase()];
    if (key && level > 0) out[key] = Math.max(out[key] ?? 0, level);
  }
  return out;
}

/**
 * Poderes que mudam a Defesa como o livro a imprime na ficha:
 *  - Spider-Sense: +2 na Defesa de Agilidade;
 *  - Brawling: usa a Defesa de Corpo a Corpo contra ataques de Agilidade (a de Agilidade fica com a maior);
 *  - Evasion: usa a Defesa de Agilidade contra ataques de Corpo a Corpo;
 *  - Integrity: usa a Defesa de Lógica contra ataques de Ego;
 *  - Wisdom: usa a Defesa de Ego contra ataques de Lógica.
 * Muda `abilities` no lugar (as Defesas já com o atributo e os efeitos de tamanho).
 * @param {Record<string, {defense: number}>} abilities
 * @param {string[]} powerNames
 */
export function applyDefensePowers(abilities, powerNames = []) {
  const has = new Set(powerNames.map((n) => String(n).trim().toLowerCase()));
  if (!abilities) return;
  if (has.has("spider-sense") && abilities.agl) abilities.agl.defense += 2;
  const pairs = [];
  if (has.has("brawling")) pairs.push(["agl", "mle"]);
  if (has.has("evasion")) pairs.push(["mle", "agl"]);
  if (has.has("integrity")) pairs.push(["ego", "log"]);
  if (has.has("wisdom")) pairs.push(["log", "ego"]);
  // Os valores de antes, para Brawling e Evasion juntos não dependerem da ordem.
  const before = Object.fromEntries(Object.entries(abilities).map(([k, v]) => [k, v?.defense]));
  for (const [target, other] of pairs) {
    if (!abilities[target] || before[other] === undefined) continue;
    abilities[target].defense = Math.max(abilities[target].defense, before[other]);
  }
}

/** "Mighty 3" -> { base: "Mighty", level: 3 }; sem número, level 0. */
export function numberedName(name) {
  const match = String(name ?? "").trim().match(/^(.*\S)\s+(\d+)$/);
  return match ? { base: match[1], level: Number(match[2]) } : { base: String(name ?? "").trim(), level: 0 };
}

const norm = (text) => String(text ?? "").trim().toLowerCase();

/**
 * Os nomes dos poderes mais os níveis de baixo que um poder numerado traz: quem tem "Mighty 3" tem também
 * Mighty 1 e Mighty 2 (o livro: o número maior substitui os de baixo, e para tê-lo é preciso ter pego os anteriores).
 * As fichas do livro só listam o nível mais alto.
 * @param {Iterable<string>} names
 * @returns {Set<string>}   Nomes em minúsculas
 */
export function impliedPowerNames(names = []) {
  const out = new Set();
  for (const name of names ?? []) {
    // A nota entre parênteses não faz parte do nome: "Elemental Blast (Energy)" cumpre "Elemental Blast".
    const plainName = withoutNote(name);
    out.add(norm(name));
    out.add(norm(plainName));
    const { base, level } = numberedName(plainName);
    for (let n = 1; n < level; n++) out.add(norm(`${base} ${n}`));
  }
  return out;
}

/** "Elemental Protection 2 (20 points to shatter)" -> "Elemental Protection 2". */
const withoutNote = (name) => String(name ?? "").replace(/\s*\([^()]*\)\s*$/, "").trim();

/**
 * Escolhas de poder que os níveis de baixo implícitos gastam: "Shield 3" sozinho vale 3 escolhas (Shield 1, 2 e 3);
 * com "Shield 1" também na lista, vale mais 1 (a ficha já conta os dois itens). O livro: "taking a power requires
 * taking the one before it in sequence".
 * @param {Iterable<string>} names   Poderes que gastam escolha
 * @returns {number}
 */
export function impliedLevelPicks(names = []) {
  const byBase = new Map();
  for (const name of names ?? []) {
    const { base, level } = numberedName(withoutNote(name));
    if (level < 1) continue;
    const key = norm(base);
    const entry = byBase.get(key) ?? { top: 0, levels: new Set() };
    entry.top = Math.max(entry.top, level);
    entry.levels.add(level);
    byBase.set(key, entry);
  }
  let extra = 0;
  for (const { top, levels } of byBase.values()) extra += top - levels.size;
  return Math.max(0, extra);
}

/** Conjuntos que a origem Special Training pode usar (sem outra origem). */
export const SPECIAL_TRAINING_SETS = Object.freeze(["Martial Arts", "Melee Weapons", "Ranged Weapons", "Shield Bearer", "Tactics", "Basic"]);

/** Primeiro conjunto de um poder ("Magic, Telepathy" -> "Magic"). */
export function powerSetOf(power) {
  const raw = String(power?.powerSet ?? "").split(",")[0].trim();
  return raw || "Basic";
}

/** Conjunto dos poderes que só itens icônicos têm (Expansão Avengers: Stackable, Reduced Focus, Uru, Swingline...). */
const ICONIC_ONLY_SETS = new Set(["itens icônicos", "itens iconicos", "iconic items", "iconic item"]);

/**
 * Poder exclusivo de item icônico? É uma propriedade do item (que o personagem paga com o Valor de Poder do item), não uma
 * escolha de poder do personagem, e não conta como conjunto no bônus temático.
 */
export function isIconicOnlyPower(power) {
  return powerSetsOf(power).some((set) => ICONIC_ONLY_SETS.has(norm(set)));
}

/** Todos os conjuntos de um poder ("Martial Arts, Super-Strength" -> ["Martial Arts", "Super-Strength"]); sem conjunto, ["Basic"]. */
export function powerSetsOf(power) {
  const list = String(power?.powerSet ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return list.length ? list : ["Basic"];
}

/** Os tipos de pré-requisito que `checkPrerequisites` aponta como faltando (cada um tem o seu texto em `Build.Kind.*`). */
export const PREREQ_KINDS = Object.freeze(["rank", "power", "powerAny", "tag", "trait", "origin"]);

/**
 * Confere os pré-requisitos de um poder contra o que o personagem tem.
 *
 * @param {object} power                   Dados do poder (`system`)
 * @param {object} have
 * @param {number} have.rank
 * @param {Set<string>|string[]} have.powers     Nomes dos poderes do personagem
 * @param {Set<string>|string[]} have.tags       Nomes das tags
 * @param {Set<string>|string[]} have.traits     Nomes dos traços
 * @param {Set<string>|string[]} have.origins    Nomes das origens
 * @returns {{ok: boolean, missing: Array<{kind: string, value: string}>, manual: string[]}}
 */
export function checkPrerequisites(power, have) {
  const missing = [];
  const lower = (list) => new Set([...(list ?? [])].map(norm));
  // Um nível maior cumpre o pré-requisito do menor (Flight 2 cumpre "Flight 1").
  const powers = impliedPowerNames(have.powers);
  const tags = lower(have.tags);
  const traits = lower(have.traits);
  const origins = lower(have.origins);
  const rank = clampRank(have.rank);

  const minRank = toInt(power.minRank);
  if (minRank > rank) missing.push({ kind: "rank", value: String(minRank) });

  for (const name of power.prereqPowers ?? []) if (!powers.has(norm(name))) missing.push({ kind: "power", value: name });
  for (const group of power.prereqAny ?? []) {
    if (!group.some((name) => powers.has(norm(name)))) missing.push({ kind: "powerAny", value: group.join(" / ") });
  }
  for (const name of power.prereqTags ?? []) if (!tags.has(norm(name))) missing.push({ kind: "tag", value: name });
  for (const name of power.prereqTraits ?? []) if (!traits.has(norm(name))) missing.push({ kind: "trait", value: name });
  for (const name of power.prereqOrigins ?? []) if (!origins.has(norm(name))) missing.push({ kind: "origin", value: name });

  // Sequências numeradas: o nível anterior é exigido mesmo sem estar escrito.
  const { base, level } = numberedName(withoutNote(power.name ?? ""));
  if (level > 1 && !powers.has(norm(`${base} ${level - 1}`))) {
    const written = (power.prereqPowers ?? []).some((n) => norm(n) === norm(`${base} ${level - 1}`));
    if (!written) missing.push({ kind: "power", value: `${base} ${level - 1}` });
  }

  return { ok: missing.length === 0, missing, manual: [...(power.prereqOther ?? [])] };
}

/**
 * Bônus temático: quem usa menos conjuntos do que o Rank ganha (Rank - conjuntos) poderes extras.
 * Poderes básicos e narrativos não contam como conjunto. PENDENTE: confirmar o caso de zero conjuntos.
 *
 * Um poder que está em mais de um conjunto ("Crushing Grip": Martial Arts e Super-Strength) conta no conjunto que o
 * personagem já usa: vale o menor número de conjuntos que cobre todos os poderes (o Brawn do livro usa só Super-Strength
 * e Tactics, mesmo com Crushing Grip e Jump 1 na lista).
 * @param {number} rank
 * @param {Array<string|string[]>} setNames   Um item por poder: o conjunto, "A, B" ou a lista dos conjuntos dele
 */
export function thematicBonus(rank, setNames) {
  const free = (s) => !s || s === "Basic" || s === "Narrative";
  const options = [];
  for (const entry of setNames ?? []) {
    const list = (Array.isArray(entry) ? entry : String(entry ?? "").split(",")).map((s) => String(s).trim());
    if (!list.length || list.some(free)) continue;
    options.push([...new Set(list)]);
  }
  // Os de um conjunto só são obrigatórios; os outros entram no conjunto que cobre mais deles (guloso).
  const used = new Set(options.filter((o) => o.length === 1).map((o) => o[0]));
  let left = options.filter((o) => !o.some((s) => used.has(s)));
  while (left.length) {
    const count = new Map();
    for (const o of left) for (const s of o) count.set(s, (count.get(s) ?? 0) + 1);
    const best = [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
    used.add(best);
    left = left.filter((o) => !o.includes(best));
  }
  if (!used.size) return { bonus: 0, sets: 0 };
  return { bonus: Math.max(0, clampRank(rank) - used.size), sets: used.size };
}

/**
 * Quantas origens e ocupações o personagem pode ter: uma de cada, mais uma por cópia do traço
 * Extraordinary Origin (origem) e Extra Occupation (ocupação). Cada cópia do traço pode vir com uma nota
 * entre parênteses, e conta mesmo se a origem ou a ocupação a concedeu.
 * @param {Array<{name?: string}|string>} traits
 * @returns {{origins: number, occupations: number}}
 */
export function backgroundSlots(traits = []) {
  const base = (entry) => norm(String(entry?.name ?? entry ?? "").replace(/\s*\(.*\)\s*$/, ""));
  const count = (name) => traits.filter((t) => base(t) === name).reduce((sum, t) => sum + traitCopies(t), 0);
  return { origins: 1 + count("extraordinary origin"), occupations: 1 + count("extra occupation") };
}

/**
 * Quantas cópias de um traço o item representa: o livro escreve "Extraordinary Origin (2)" e
 * "Surprising Power (2): Brilliance 3 and 4" para o traço tomado duas vezes. Sem o número, 1.
 * @param {string|{name?: string}} entry
 */
export function traitCopies(entry) {
  const match = String(entry?.name ?? entry ?? "").match(/\((\d)\)/);
  const n = match ? Number(match[1]) : 1;
  return n >= 2 && n <= 9 ? n : 1;
}

/**
 * Diz se um poder foi escolhido com o traço Surprising Power (o nome do poder, sem a nota, aparece no texto do traço).
 * @param {Array<{name?: string}|string>} traits
 * @returns {(powerName: string) => boolean}
 */
export function surprisingPowerCheck(traits = []) {
  const texts = surprisingPowerTexts(traits);
  return (powerName) => {
    const plainName = norm(String(powerName ?? "").replace(/\s*\([^()]*\)\s*$/, ""));
    if (!plainName) return false;
    const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = new RegExp(`(^|[^a-z0-9])${escape(plainName)}($|[^a-z0-9])`);
    if (texts.some((text) => pattern.test(text))) return true;
    // "Surprising Power (2): Brilliance 3 and 4": o nível do poder numerado na lista depois do nome.
    const { base, level } = numberedName(plainName);
    if (level < 1) return false;
    const list = new RegExp(`(^|[^a-z0-9])${escape(norm(base))}\\s+(\\d+(?:\\s*(?:,|and|e|&)\\s*\\d+)*)`);
    return texts.some((text) => {
      const match = text.match(list);
      return !!match && match[2].split(/\D+/).map(Number).includes(level);
    });
  };
}

/**
 * Os poderes que o traço Surprising Power libera, pelo texto dele: "Surprising Power (Clone Moves)",
 * "Surprising Power (2): Brilliance 3 and 4", "Surprising Power (2) (Lightning Actions, Molecular Destabilization)".
 * @param {Array<{name?: string}|string>} traits
 * @returns {string[]}   Os textos (minúsculos) que vêm depois do nome do traço
 */
export function surprisingPowerTexts(traits = []) {
  const out = [];
  for (const entry of traits ?? []) {
    const name = String(entry?.name ?? entry ?? "");
    const match = name.match(/^\s*surprising power\b(.*)$/i);
    if (match && match[1].trim()) out.push(norm(match[1]));
  }
  return out;
}

/** Teto de Rank do personagem (o livro: "rank cap"): do Rank atual ao máximo do jogo; sem valor (vazio, nulo, texto), o máximo. */
export function clampRankCap(cap, floor = MIN_RANK) {
  const value = cap === null || cap === undefined || cap === "" ? MAX_RANK : toInt(cap, MAX_RANK);
  return Math.min(MAX_RANK, Math.max(clampRank(floor), value));
}

/** Os códigos de problema que `buildReport` pode produzir (cada um tem o seu texto em `Build.Problem.*`). */
export const BUILD_PROBLEM_CODES = Object.freeze([
  "pointsOver",
  "pointsLeft",
  "abilityCap",
  "abilityMin",
  "powersOver",
  "traitsOver",
  "originsOver",
  "occupationsOver",
  "prereq",
  "prereqManual",
  "specialTraining",
  "iconicNoPowers",
  "iconicTooManyRestrictions",
  "iconicRepeatedKind",
  "iconicDuplicatePower",
]);

/**
 * Relatório de construção do personagem: pontos de atributo, cotas e problemas.
 *
 * @param {object} input
 * @param {number} input.rank
 * @param {Record<string, number>} input.abilities      Valores dos atributos
 * @param {Array<object>} input.powers                  `{ name, system, granted }` (granted: veio de forma)
 * @param {Array<object>} input.traits                  `{ name, granted }` (granted: veio de origem/ocupação)
 * @param {string[]} [input.tags]
 * @param {string[]} [input.origins]
 * @param {string[]} [input.occupations]
 * @param {number} [input.powerTraitSwaps=0]            Escolhas de poder trocadas por traço (+traço, -poder)
 * @param {number} [input.powerPointSwaps=0]            Escolhas de poder trocadas por ponto de atributo (+ponto, -poder)
 * @param {number} [input.extraPoints=0]                Pontos de atributo extras (origem que sobe de Rank etc.)
 * @param {Array<{name: string, system: object}>} [input.iconic]   Itens icônicos da ficha (veja `iconicBuild`): o dono gasta escolhas
 *   de poder (o Valor de Poder do item, abatidos os poderes que já tem), soma a origem do item se ela for nova e ganha de graça o
 *   traço de dependência (Tech Reliance ou Magic Item Reliance); o poder "Iconic Item: nome" de mesmo nome não conta de novo.
 */
export function buildReport({ rank, abilities, powers = [], traits = [], tags = [], origins = [], occupations = [], powerTraitSwaps = 0, powerPointSwaps = 0, extraPoints = 0, iconic = [] }) {
  const r = clampRank(rank);
  const problems = [];
  const add = (level, code, data = {}) => problems.push({ level, code, ...data });

  // Pontos de atributo: os do Rank, os extras e as escolhas de poder que viraram ponto (uma por uma).
  const pointSwaps = Math.max(0, toInt(powerPointSwaps));
  const allowed = abilityPointsForRank(r) + toInt(extraPoints) + pointSwaps;
  const spent = Object.values(abilities ?? {}).reduce((sum, v) => sum + toInt(v), 0);
  const left = allowed - spent;
  if (left < 0) add("error", "pointsOver", { by: -left });
  else if (left > 0) add("info", "pointsLeft", { left });

  const cap = abilityCap(r);
  for (const [key, value] of Object.entries(abilities ?? {})) {
    if (toInt(value) > cap) add("error", "abilityCap", { ability: key, value: toInt(value), cap });
    if (toInt(value) < MIN_ABILITY) add("error", "abilityMin", { ability: key, value: toInt(value) });
  }

  // Poderes: cota (com bônus temático e as trocas por traço e por ponto).
  const traitSwaps = Math.max(0, toInt(powerTraitSwaps));
  const owned = iconicBuild({ items: iconic, powers: powers.map((p) => p.name), origins, traits: traits.map((t) => t.name) });
  const chosen = powers.filter((p) => !p.granted && !p.system?.narrative && !isIconicOnlyPower(p.system) && !owned.represented.has(norm(p.name)));
  const { bonus, sets } = thematicBonus(r, chosen.map((p) => powerSetsOf(p.system)));
  const powerAllowed = powerSlotsForRank(r) + bonus - traitSwaps - pointSwaps;
  // Poder numerado gasta uma escolha por nível: os níveis de baixo que a ficha não lista contam também.
  const powerUsed = chosen.length + impliedLevelPicks(chosen.map((p) => p.name)) + owned.picks;
  if (powerUsed > powerAllowed) add("error", "powersOver", { used: powerUsed, allowed: powerAllowed });

  // Traços: cota (os da origem e da ocupação não gastam).
  const traitAllowed = traitSlotsForRank(r) + traitSwaps;
  const baseName = (t) => norm(String(t?.name ?? "").replace(/\s*\(.*\)\s*$/, ""));
  const freeTraits = new Set(owned.freeTraits.map(norm));
  // "Extraordinary Origin (2)" é o traço tomado duas vezes: gasta duas escolhas.
  const traitUsed = traits.filter((t) => !t.granted && !freeTraits.has(baseName(t))).reduce((sum, t) => sum + traitCopies(t), 0);
  if (traitUsed > traitAllowed) add("error", "traitsOver", { used: traitUsed, allowed: traitAllowed });

  // Origens e ocupações: uma de cada, mais as que os traços Extraordinary Origin e Extra Occupation dão.
  const slots = backgroundSlots(traits);
  const originUsed = origins.length + owned.origins.length;
  if (originUsed > slots.origins) add("warn", "originsOver", { used: originUsed, allowed: slots.origins });

  // Itens icônicos: o que o item tem de errado pelas regras de construção do livro.
  for (const entry of owned.entries) {
    for (const { code, ...detail } of entry.problems) add("warn", `iconic${code.charAt(0).toUpperCase()}${code.slice(1)}`, { item: entry.name, ...detail });
  }
  if (occupations.length > slots.occupations) add("warn", "occupationsOver", { used: occupations.length, allowed: slots.occupations });

  // Pré-requisitos de cada poder.
  const have = {
    rank: r,
    powers: powers.map((p) => p.name),
    tags: [...tags],
    traits: traits.map((t) => t.name),
    origins: [...origins],
  };
  // Surprising Power (Livro Básico, cap. 6): o poder escolhido "can ignore rank and origin requirements"; os poderes de
  // pré-requisito continuam valendo.
  const freed = surprisingPowerCheck(traits);
  const traitBases = new Set([...have.traits, ...have.traits.map((t) => t.replace(/\s*\(.*\)\s*$/, ""))]);
  have.traits = [...traitBases];
  have.tags = [...new Set([...have.tags, ...have.tags.map((t) => t.replace(/\s*\(.*\)\s*$/, ""))])];
  for (const power of powers) {
    // Poder que veio de fora (forma, item icônico, ocupação) ou da lista da origem: quem dá já dispensa os pré-requisitos.
    if (power.system?.narrative || power.granted || power.background) continue;
    const result = checkPrerequisites({ ...power.system, name: power.name }, have);
    const waived = freed(power.name) ? new Set(["rank", "origin"]) : new Set();
    for (const m of result.missing) if (!waived.has(m.kind)) add("error", "prereq", { power: power.name, kind: m.kind, value: m.value });
    for (const text of result.manual) add("warn", "prereqManual", { power: power.name, value: text });
  }

  // Special Training sem outra origem: só certos conjuntos.
  const originSet = new Set(origins.map(norm));
  if (originSet.has("special training") && originSet.size === 1) {
    // Surprising Power libera um poder de fora (Livro Básico: "a character who wants to take a power they normally
    // wouldn't be able to pick because of their origin can do so with the Surprising Power trait"); o poder que representa
    // um item icônico também fica de fora, porque o item traz a própria origem.
    for (const power of chosen) {
      if (/^\s*iconic (item|weapon)\s*:/i.test(power.name) || freed(power.name)) continue;
      // Vale se algum dos conjuntos do poder é permitido (Banging Heads é de Martial Arts e de Super-Strength).
      const sets = powerSetsOf(power.system);
      const fits = sets.some((set) => SPECIAL_TRAINING_SETS.includes(set) && (set !== "Basic" || power.system?.specialTraining));
      if (!fits) add("warn", "specialTraining", { power: power.name, set: sets.join(", ") });
    }
  }

  return {
    rank: r,
    points: { allowed, spent, left, fromPicks: pointSwaps, extra: toInt(extraPoints) },
    abilityCap: cap,
    powers: { allowed: powerAllowed, used: powerUsed, bonus, sets, base: powerSlotsForRank(r) },
    traits: { allowed: traitAllowed, used: traitUsed, swaps: traitSwaps },
    origins: { allowed: slots.origins, used: originUsed },
    iconic: { picks: owned.picks, entries: owned.entries, origins: owned.origins, freeTraits: owned.freeTraits },
    occupations: { allowed: slots.occupations, used: occupations.length },
    problems,
    ok: !problems.some((p) => p.level === "error"),
  };
}

/**
 * As escolhas de poder que pagam o que passou do orçamento (o livro, Cap. 7: uma escolha de poder vira um ponto de atributo ou
 * um traço): os pontos de atributo além do orçamento e os traços além da cota usam as escolhas de poder, uma por uma, até o
 * total de escolhas do Rank. É a mesma conta do Construtor, para a ficha e ele nunca discordarem.
 * @param {object} input   O que `buildReport` lê
 * @returns {{powerPointSwaps: number, powerTraitSwaps: number}}
 */
export function settledSwaps(input) {
  const report = buildReport({ ...input, powerTraitSwaps: 0, powerPointSwaps: 0 });
  const slots = powerSlotsForRank(input.rank);
  const points = Math.min(slots, Math.max(0, -report.points.left));
  const traits = Math.min(slots - points, Math.max(0, report.traits.used - report.traits.allowed));
  return { powerPointSwaps: points, powerTraitSwaps: traits };
}

/* -------------------------------------------- */
/*  Custo de poderes                            */
/* -------------------------------------------- */

/**
 * Custo de Foco de um poder: o número do campo `focusCost` ou, em dados antigos, o primeiro número do texto de custo.
 * @returns {{cost: number, variable: boolean}}
 */
export function powerFocusCost(system = {}) {
  const cost = Math.max(0, toInt(system.focusCost));
  if (cost > 0 || system.focusVariable === true) return { cost, variable: system.focusVariable === true };
  // Dados antigos: só o texto do custo, e só quando fala em Foco ("2 Focus", "3 Foco ou mais").
  const text = String(system.cost ?? "").trim();
  if (!/focus|foco/i.test(text)) return { cost: 0, variable: false };
  const match = text.match(/(\d+)\s*(?:de\s+)?(?:focus|foco)/i) ?? text.match(/(\d+)/);
  return { cost: match ? Number(match[1]) : 0, variable: /ou mais|vari[aá]vel|or more|variable/i.test(text) };
}

/**
 * Pode gastar este Foco agora? Máximo de 5 x Rank por vez e nunca deixa o Foco abaixo de 1 de propósito.
 * O `extra` (o acréscimo do Exausto) não conta no limite por vez, mas conta no piso: o Foco gasto de verdade é `amount + extra`.
 * @returns {{ok: boolean, reason?: "limit"|"low", limit?: number}}
 */
export function canSpendFocus({ amount, rank, current, extra = 0 }) {
  const a = Math.max(0, toInt(amount));
  const e = Math.max(0, toInt(extra));
  const limit = focusSpendLimit(rank);
  if (a > limit) return { ok: false, reason: "limit", limit };
  if (toInt(current) - a - e < 1) return { ok: false, reason: "low", limit };
  return { ok: true, limit };
}

/* -------------------------------------------- */
/*  Histórico                                   */
/* -------------------------------------------- */

/** Quantas linhas o histórico guarda. */
export const HISTORY_LIMIT = 200;

/** Acrescenta uma linha ao histórico, mantendo só as mais recentes. */
export function pushHistory(history, entry, limit = HISTORY_LIMIT) {
  const list = Array.isArray(history) ? history.map((h) => ({ ...h })) : [];
  list.push({ ts: Date.now(), ...entry });
  return list.length > limit ? list.slice(list.length - limit) : list;
}
