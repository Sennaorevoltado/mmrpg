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
 *  - `disadvantage`: Desvantagem em todos os testes;
 *  - `noActions`: não faz ações;
 *  - `endsConcentration`: encerra poderes de concentração;
 *  - `auto`: ligada sozinha pela reserva (health/focus);
 *  - `end`: como acaba (texto curto do jogo).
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
  stunned: { img: "icons/svg/daze.svg", speed: "zero", noActions: true, endsConcentration: true },
  surprised: { img: "icons/svg/hazard.svg" },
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
 * Dano por condições no fim do turno (Em Chamas, Sangrando). Condições diferentes somam; a mesma não.
 * Cada nível de Redução de Dano de Saúde protege 5 pontos por turno. PENDENTE: o livro não diz se a
 * proteção vale por condição ou no total; aqui vale no total.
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

/** Resumo do que as condições ativas fazem (para a ficha e para a rolagem). */
export function conditionEffects(statuses) {
  const have = new Set(statuses);
  const out = { speed: "normal", defenseTo10: false, disadvantage: false, noActions: false, endsConcentration: false, active: [] };
  for (const [key, rule] of Object.entries(CONDITIONS)) {
    if (!have.has(key)) continue;
    out.active.push(key);
    if (rule.speed === "zero") out.speed = "zero";
    else if (rule.speed === "half" && out.speed !== "zero") out.speed = "half";
    if (rule.defenseTo10) out.defenseTo10 = true;
    if (rule.disadvantage) out.disadvantage = true;
    if (rule.noActions) out.noActions = true;
    if (rule.endsConcentration) out.endsConcentration = true;
  }
  return out;
}

/* -------------------------------------------- */
/*  Poderes: nome numerado, pré-requisitos      */
/* -------------------------------------------- */

/** "Mighty 3" -> { base: "Mighty", level: 3 }; sem número, level 0. */
export function numberedName(name) {
  const match = String(name ?? "").trim().match(/^(.*\S)\s+(\d+)$/);
  return match ? { base: match[1], level: Number(match[2]) } : { base: String(name ?? "").trim(), level: 0 };
}

const norm = (text) => String(text ?? "").trim().toLowerCase();

/** Conjuntos que a origem Special Training pode usar (sem outra origem). */
export const SPECIAL_TRAINING_SETS = Object.freeze(["Martial Arts", "Melee Weapons", "Ranged Weapons", "Shield Bearer", "Tactics", "Basic"]);

/** Primeiro conjunto de um poder ("Magic, Telepathy" -> "Magic"). */
export function powerSetOf(power) {
  const raw = String(power?.powerSet ?? "").split(",")[0].trim();
  return raw || "Basic";
}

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
  const powers = lower(have.powers);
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
  const { base, level } = numberedName(power.name ?? "");
  if (level > 1 && !powers.has(norm(`${base} ${level - 1}`))) {
    const written = (power.prereqPowers ?? []).some((n) => norm(n) === norm(`${base} ${level - 1}`));
    if (!written) missing.push({ kind: "power", value: `${base} ${level - 1}` });
  }

  return { ok: missing.length === 0, missing, manual: [...(power.prereqOther ?? [])] };
}

/**
 * Bônus temático: quem usa menos conjuntos do que o Rank ganha (Rank - conjuntos) poderes extras.
 * Poderes básicos e narrativos não contam como conjunto. PENDENTE: confirmar o caso de zero conjuntos.
 */
export function thematicBonus(rank, setNames) {
  const sets = new Set([...setNames].filter((s) => s && s !== "Basic" && s !== "Narrative"));
  if (!sets.size) return { bonus: 0, sets: 0 };
  return { bonus: Math.max(0, clampRank(rank) - sets.size), sets: sets.size };
}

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
 * @param {number} [input.powerTraitSwaps=0]            Escolhas de poder trocadas por traço (+traço, -poder)
 * @param {number} [input.extraPoints=0]                Pontos de atributo extras (origem que sobe de Rank etc.)
 */
export function buildReport({ rank, abilities, powers = [], traits = [], tags = [], origins = [], powerTraitSwaps = 0, extraPoints = 0 }) {
  const r = clampRank(rank);
  const problems = [];
  const add = (level, code, data = {}) => problems.push({ level, code, ...data });

  // Pontos de atributo.
  const allowed = abilityPointsForRank(r) + toInt(extraPoints);
  const spent = Object.values(abilities ?? {}).reduce((sum, v) => sum + toInt(v), 0);
  const left = allowed - spent;
  if (left < 0) add("error", "pointsOver", { by: -left });
  else if (left > 0) add("info", "pointsLeft", { left });

  const cap = abilityCap(r);
  for (const [key, value] of Object.entries(abilities ?? {})) {
    if (toInt(value) > cap) add("error", "abilityCap", { ability: key, value: toInt(value), cap });
    if (toInt(value) < MIN_ABILITY) add("error", "abilityMin", { ability: key, value: toInt(value) });
  }

  // Poderes: cota (com bônus temático e trocas por traço).
  const chosen = powers.filter((p) => !p.granted && !p.system?.narrative);
  const { bonus, sets } = thematicBonus(r, chosen.map((p) => powerSetOf(p.system)));
  const powerAllowed = powerSlotsForRank(r) + bonus - toInt(powerTraitSwaps);
  const powerUsed = chosen.length;
  if (powerUsed > powerAllowed) add("error", "powersOver", { used: powerUsed, allowed: powerAllowed });

  // Traços: cota (os da origem e da ocupação não gastam).
  const traitAllowed = traitSlotsForRank(r) + toInt(powerTraitSwaps);
  const traitUsed = traits.filter((t) => !t.granted).length;
  if (traitUsed > traitAllowed) add("error", "traitsOver", { used: traitUsed, allowed: traitAllowed });

  // Pré-requisitos de cada poder.
  const have = {
    rank: r,
    powers: powers.map((p) => p.name),
    tags: [...tags],
    traits: traits.map((t) => t.name),
    origins: [...origins],
  };
  const traitBases = new Set([...have.traits, ...have.traits.map((t) => t.replace(/\s*\(.*\)\s*$/, ""))]);
  have.traits = [...traitBases];
  have.tags = [...new Set([...have.tags, ...have.tags.map((t) => t.replace(/\s*\(.*\)\s*$/, ""))])];
  for (const power of powers) {
    if (power.system?.narrative) continue;
    const result = checkPrerequisites({ ...power.system, name: power.name }, have);
    for (const m of result.missing) add("error", "prereq", { power: power.name, kind: m.kind, value: m.value });
    for (const text of result.manual) add("warn", "prereqManual", { power: power.name, value: text });
  }

  // Special Training sem outra origem: só certos conjuntos.
  const originSet = new Set(origins.map(norm));
  if (originSet.has("special training") && originSet.size === 1) {
    for (const power of chosen) {
      const set = powerSetOf(power.system);
      const allowedBasic = set === "Basic" && power.system?.specialTraining;
      if (!(SPECIAL_TRAINING_SETS.includes(set) && (set !== "Basic" || allowedBasic))) {
        add("warn", "specialTraining", { power: power.name, set });
      }
    }
  }

  return {
    rank: r,
    points: { allowed, spent, left },
    abilityCap: cap,
    powers: { allowed: powerAllowed, used: powerUsed, bonus, sets, base: powerSlotsForRank(r) },
    traits: { allowed: traitAllowed, used: traitUsed },
    problems,
    ok: !problems.some((p) => p.level === "error"),
  };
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
 * @returns {{ok: boolean, reason?: "limit"|"low", limit?: number}}
 */
export function canSpendFocus({ amount, rank, current }) {
  const a = Math.max(0, toInt(amount));
  const limit = focusSpendLimit(rank);
  if (a > limit) return { ok: false, reason: "limit", limit };
  if (toInt(current) - a < 1) return { ok: false, reason: "low", limit };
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
