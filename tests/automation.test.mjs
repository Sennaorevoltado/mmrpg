/**
 * Regras do jogo em funções puras (module/helpers/rules.mjs): fórmulas, dano, reservas, condições,
 * construção do personagem e pré-requisitos. Não precisam do Foundry.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import * as R from "../module/helpers/rules.mjs";

/* -------------------------------------------- */
/*  Valores derivados                           */
/* -------------------------------------------- */

test("pontos, escolhas e tetos por Rank", () => {
  assert.equal(R.abilityPointsForRank(1), 5);
  assert.equal(R.abilityPointsForRank(3), 15);
  assert.equal(R.abilityPointsForRank(6), 30);
  assert.equal(R.abilityCap(1), 4);
  assert.equal(R.abilityCap(6), 9);
  assert.equal(R.powerSlotsForRank(3), 12);
  assert.equal(R.traitSlotsForRank(3), 3);
  // Rank fora dos limites é cortado.
  assert.equal(R.abilityPointsForRank(0), 5);
  assert.equal(R.abilityPointsForRank(9), 30);
  assert.equal(R.clampRank("abc"), 1);
});

test("Saúde, Foco e Karma máximos", () => {
  assert.equal(R.healthMax(2), 60);
  assert.equal(R.focusMax(3), 90);
  assert.equal(R.healthMax(2, 40), 80, "usa o multiplicador da mesa");
  assert.equal(R.healthMax(0), 10, "nunca menos de 10");
  assert.equal(R.healthMax(-2), 10);
  assert.equal(R.focusMax("x"), 10);
  assert.equal(R.karmaMax(3), 3);
  assert.equal(R.karmaMax(3, false), 0, "só heróis têm Karma");
  assert.equal(R.karmaMax(9), 6);
});

test("Corrida, defesa, número-alvo e limite de Foco", () => {
  assert.equal(R.runSpeed(0), 5);
  assert.equal(R.runSpeed(4), 5);
  assert.equal(R.runSpeed(5), 6);
  assert.equal(R.runSpeed(10), 7);
  assert.equal(R.runSpeed(-3), 5, "Agilidade negativa não tira casas");
  assert.equal(R.halfSpeed(5), 3);
  assert.equal(R.defenseOf(4), 14);
  assert.equal(R.defenseOf(-2), 8);
  assert.equal(R.targetNumber(3), 13);
  assert.equal(R.targetNumber(3, "easy"), 10, "nunca abaixo de 10");
  assert.equal(R.targetNumber(3, "absurd"), 19);
  assert.equal(R.focusSpendLimit(4), 20);
});

/* -------------------------------------------- */
/*  Dano e recuperação                          */
/* -------------------------------------------- */

test("dano: dado Marvel x (multiplicador - redução) + atributo; dobra no Fantástico", () => {
  assert.deepEqual(R.damageOf({ marvelValue: 4, multiplier: 3, abilityScore: 2 }), { net: 3, dmg: 14 });
  assert.deepEqual(R.damageOf({ marvelValue: 4, multiplier: 3, reduction: 1, abilityScore: 2 }), { net: 2, dmg: 10 });
  assert.equal(R.damageOf({ marvelValue: 6, multiplier: 3, abilityScore: 2, fantastic: true }).dmg, 40);
  assert.equal(R.damageOf({ marvelValue: 6, multiplier: 3, reduction: 3, abilityScore: 5 }).dmg, 0, "redução que zera o multiplicador anula o dano inteiro");
  assert.equal(R.damageOf({ marvelValue: 6, multiplier: 2, reduction: 4, abilityScore: 5, fantastic: true }).dmg, 0);
});

test("multiplicador com arma: +N soma, xN usa o próprio da arma", () => {
  assert.equal(R.weaponMultiplier(3, "+1"), 4);
  assert.equal(R.weaponMultiplier(3, "+2"), 5);
  assert.equal(R.weaponMultiplier(3, "x2"), 2, "granada usa o próprio multiplicador");
  assert.equal(R.weaponMultiplier(3, "×2"), 2);
  assert.equal(R.weaponMultiplier(3, "0"), 3);
  assert.equal(R.weaponMultiplier(3, ""), 3);
  assert.equal(R.weaponMultiplier(3, undefined), 3);
  assert.equal(R.weaponMultiplier(3, "lixo"), 3);
});

test("recuperação com Karma: dado Marvel x Rank, soma o atributo se a mesa quiser, dobra no Fantástico", () => {
  assert.equal(R.recoveryAmount({ marvelValue: 6, rank: 4 }), 24);
  assert.equal(R.recoveryAmount({ marvelValue: 6, rank: 4, abilityScore: 3, addAbility: true }), 27, "o exemplo do livro: 6 x 4 + 3");
  assert.equal(R.recoveryAmount({ marvelValue: 6, rank: 4, abilityScore: 3, addAbility: true, fantastic: true }), 54);
});

test("descanso: Rank por hora de descanso, o dobro por hora de sono", () => {
  assert.equal(R.restAmount(3, { restHours: 2 }), 6);
  assert.equal(R.restAmount(3, { sleepHours: 8 }), 48);
  assert.equal(R.restAmount(3, { restHours: 2, sleepHours: 8 }), 54);
  assert.equal(R.restAmount(3, {}), 0);
  assert.equal(R.restAmount(3, { restHours: -4 }), 0);
});

/* -------------------------------------------- */
/*  Reservas                                    */
/* -------------------------------------------- */

test("estado da reserva: ok, no chão ou perdido", () => {
  assert.equal(R.poolState(60, 60), "ok");
  assert.equal(R.poolState(1, 60), "ok");
  assert.equal(R.poolState(0, 60), "down");
  assert.equal(R.poolState(-59, 60), "down");
  assert.equal(R.poolState(-60, 60), "gone");
  assert.equal(R.poolState(-200, 60), "gone");
});

test("perder e ganhar: o valor pode ficar negativo e nunca passa do máximo", () => {
  assert.equal(R.afterLoss(10, 25), -15);
  assert.equal(R.afterLoss(10, -5), 10, "dano negativo não cura");
  assert.equal(R.afterGain(50, 60, 25), 60);
  assert.equal(R.afterGain(-20, 60, 25), 5);
  assert.equal(R.afterGain(5, 60, -9), 5);
});

test("limite de Foco: no máximo 5 x Rank por vez e nunca abaixo de 1", () => {
  assert.deepEqual(R.canSpendFocus({ amount: 10, rank: 2, current: 30 }), { ok: true, limit: 10 });
  assert.equal(R.canSpendFocus({ amount: 11, rank: 2, current: 30 }).reason, "limit");
  assert.equal(R.canSpendFocus({ amount: 5, rank: 2, current: 5 }).reason, "low");
  assert.equal(R.canSpendFocus({ amount: 4, rank: 2, current: 5 }).ok, true);
});

test("custo de Foco do poder: campo próprio ou texto antigo que fala em Foco", () => {
  assert.deepEqual(R.powerFocusCost({ focusCost: 3 }), { cost: 3, variable: false });
  assert.deepEqual(R.powerFocusCost({ focusCost: 5, focusVariable: true }), { cost: 5, variable: true });
  assert.deepEqual(R.powerFocusCost({ cost: "2 Focus" }), { cost: 2, variable: false });
  assert.deepEqual(R.powerFocusCost({ cost: "5 ou mais de Foco" }), { cost: 5, variable: true });
  assert.deepEqual(R.powerFocusCost({ cost: "2" }), { cost: 0, variable: false }, "número solto não é Foco");
  assert.deepEqual(R.powerFocusCost({ cost: "Grátis" }), { cost: 0, variable: false });
  assert.deepEqual(R.powerFocusCost({}), { cost: 0, variable: false });
});

/* -------------------------------------------- */
/*  Condições                                   */
/* -------------------------------------------- */

test("as 14 condições existem e têm ícone", () => {
  const ids = Object.keys(R.CONDITIONS);
  assert.equal(ids.length, 14);
  for (const id of ["ablaze", "bleeding", "blinded", "deafened", "demoralized", "grabbed", "pinned", "paralyzed", "prone", "stunned", "surprised", "unconscious", "shattered", "killed"]) {
    assert.ok(ids.includes(id), id);
    assert.match(R.CONDITIONS[id].img, /\.svg$/);
  }
  assert.equal(R.statusEffectDefs().length, 14);
  assert.equal(R.statusEffectDefs()[0].name, "MARVEL_MULTIVERSE.Condition.ablaze.name");
});

test("condições de Saúde e de Foco ligam e desligam sozinhas", () => {
  const out = R.vitalConditions({ health: { value: 60, max: 60 }, focus: { value: 30, max: 30 } });
  assert.deepEqual(out.on, []);
  assert.deepEqual(out.off.sort(), ["demoralized", "killed", "shattered", "unconscious"]);

  const down = R.vitalConditions({ health: { value: 0, max: 60 }, focus: { value: 0, max: 30 } });
  assert.deepEqual(down.on.sort(), ["demoralized", "unconscious"]);
  assert.ok(down.off.includes("killed") && down.off.includes("shattered"));

  const gone = R.vitalConditions({ health: { value: -60, max: 60 }, focus: { value: -31, max: 30 } });
  assert.deepEqual(gone.on.sort(), ["killed", "shattered"]);
  assert.ok(gone.off.includes("unconscious") && gone.off.includes("demoralized"));
});

test("dano de fim de turno: Em Chamas e Sangrando somam; cada nível de redução protege 5", () => {
  assert.equal(R.turnEndDamage(["ablaze"], 0).amount, 5);
  assert.equal(R.turnEndDamage(["ablaze", "bleeding"], 0).amount, 10);
  assert.equal(R.turnEndDamage(["ablaze", "ablaze"], 0).amount, 5, "a mesma condição não soma");
  assert.equal(R.turnEndDamage(["ablaze", "bleeding"], 1).amount, 5);
  assert.equal(R.turnEndDamage(["ablaze", "bleeding"], 2).amount, 0);
  assert.equal(R.turnEndDamage(["ablaze"], 4).amount, 0, "nunca negativo");
  assert.equal(R.turnEndDamage(["stunned"], 0).amount, 0);
  assert.deepEqual(R.turnEndDamage(["bleeding", "ablaze"], 0).causes, ["ablaze", "bleeding"]);
});

test("efeitos das condições: velocidade, defesa, desvantagem e ações", () => {
  assert.equal(R.conditionEffects([]).speed, "normal");
  assert.equal(R.conditionEffects(["blinded"]).speed, "half");
  assert.equal(R.conditionEffects(["blinded", "pinned"]).speed, "zero", "zero vale mais que metade");
  assert.equal(R.conditionEffects(["unconscious"]).defenseTo10, true);
  assert.equal(R.conditionEffects(["unconscious"]).noActions, true);
  assert.equal(R.conditionEffects(["demoralized"]).disadvantage, true);
  assert.equal(R.conditionEffects(["demoralized"]).noActions, false);
  assert.equal(R.conditionEffects(["prone"]).speed, "normal");
  assert.deepEqual(R.conditionEffects(["stunned", "prone"]).active, ["prone", "stunned"]);
});

/* -------------------------------------------- */
/*  Poderes: pré-requisitos                     */
/* -------------------------------------------- */

const have = (extra = {}) => ({ rank: 3, powers: [], tags: [], traits: [], origins: [], ...extra });

test("nome numerado: base e nível", () => {
  assert.deepEqual(R.numberedName("Mighty 3"), { base: "Mighty", level: 3 });
  assert.deepEqual(R.numberedName("Spider-Sense"), { base: "Spider-Sense", level: 0 });
  assert.deepEqual(R.numberedName("  Flight 2 "), { base: "Flight", level: 2 });
  assert.deepEqual(R.numberedName(undefined), { base: "", level: 0 });
});

test("pré-requisitos: Rank mínimo", () => {
  const power = { name: "Super", minRank: 4 };
  assert.equal(R.checkPrerequisites(power, have({ rank: 3 })).ok, false);
  assert.deepEqual(R.checkPrerequisites(power, have({ rank: 3 })).missing, [{ kind: "rank", value: "4" }]);
  assert.equal(R.checkPrerequisites(power, have({ rank: 4 })).ok, true);
});

test("pré-requisitos: poderes, tags, traços e origens (sem diferenciar maiúsculas)", () => {
  const power = { name: "Combo", prereqPowers: ["Mighty 1"], prereqTags: ["Heroic"], prereqTraits: ["Tough"], prereqOrigins: ["Weird Science"] };
  const none = R.checkPrerequisites(power, have());
  assert.deepEqual(none.missing.map((m) => m.kind).sort(), ["origin", "power", "tag", "trait"]);
  const all = R.checkPrerequisites(power, have({ powers: ["mighty 1"], tags: ["HEROIC"], traits: ["tough"], origins: ["weird science"] }));
  assert.equal(all.ok, true);
});

test("pré-requisitos: 'um destes' aceita qualquer um da lista", () => {
  const power = { name: "Dupla", prereqAny: [["Grow 2", "Shrink 2"]] };
  assert.equal(R.checkPrerequisites(power, have()).missing[0].kind, "powerAny");
  assert.equal(R.checkPrerequisites(power, have({ powers: ["Shrink 2"] })).ok, true);
  assert.equal(R.checkPrerequisites(power, have({ powers: ["Grow 2"] })).ok, true);
});

test("pré-requisitos: sequência numerada exige o nível anterior mesmo sem estar escrito", () => {
  assert.equal(R.checkPrerequisites({ name: "Mighty 1" }, have()).ok, true);
  assert.deepEqual(R.checkPrerequisites({ name: "Mighty 3" }, have({ powers: ["Mighty 1"] })).missing, [{ kind: "power", value: "Mighty 2" }]);
  assert.equal(R.checkPrerequisites({ name: "Mighty 3" }, have({ powers: ["Mighty 2"] })).ok, true);
  // Escrito nos pré-requisitos: não repete o aviso.
  const written = R.checkPrerequisites({ name: "Mighty 3", prereqPowers: ["Mighty 2"] }, have());
  assert.equal(written.missing.length, 1);
});

test("pré-requisitos que o sistema não entende ficam para conferir à mão", () => {
  const out = R.checkPrerequisites({ name: "X", prereqOther: ["Aprovação do Narrador"] }, have());
  assert.equal(out.ok, true);
  assert.deepEqual(out.manual, ["Aprovação do Narrador"]);
});

/* -------------------------------------------- */
/*  Construção do personagem                    */
/* -------------------------------------------- */

const abilities = (o = {}) => ({ mle: 3, agl: 3, res: 3, vig: 2, ego: 2, log: 2, ...o });
const power = (name, system = {}, granted = false) => ({ name, system: { powerSet: "Basic", ...system }, granted });
const codes = (report) => report.problems.map((p) => p.code);

test("construção válida: 15 pontos no Rank 3, nada de errado", () => {
  const report = R.buildReport({ rank: 3, abilities: abilities(), powers: [power("A")] });
  assert.equal(report.points.allowed, 15);
  assert.equal(report.points.spent, 15);
  assert.equal(report.points.left, 0);
  assert.equal(report.ok, true);
  assert.deepEqual(codes(report), []);
});

test("construção: pontos a mais e pontos sobrando", () => {
  const over = R.buildReport({ rank: 3, abilities: abilities({ mle: 5 }) });
  assert.equal(over.points.left, -2);
  assert.ok(codes(over).includes("pointsOver"));
  assert.equal(over.ok, false);

  const left = R.buildReport({ rank: 3, abilities: abilities({ mle: 1 }) });
  assert.equal(left.points.left, 2);
  assert.equal(left.problems.find((p) => p.code === "pointsLeft").level, "info");
  assert.equal(left.ok, true, "pontos sobrando é só aviso");
});

test("construção: teto de atributo pelo Rank e mínimo de -3", () => {
  const report = R.buildReport({ rank: 3, abilities: abilities({ mle: 7, log: -4 }), extraPoints: 100 });
  assert.ok(report.problems.some((p) => p.code === "abilityCap" && p.ability === "mle" && p.cap === 6));
  assert.ok(report.problems.some((p) => p.code === "abilityMin" && p.ability === "log"));
});

test("construção: pontos extras de origem somam ao limite", () => {
  const report = R.buildReport({ rank: 5, abilities: abilities({ mle: 8, agl: 8, res: 8 }), extraPoints: 5 });
  // 25 + 5 = 30 permitidos; 8+8+8+2+2+2 = 30 gastos.
  assert.equal(report.points.allowed, 30);
  assert.ok(!codes(report).includes("pointsOver"));
});

test("construção: cota de poderes (4 por Rank), com bônus temático e trocas por traço", () => {
  const many = (n, set = "Magic") => Array.from({ length: n }, (_, i) => power(`P${i}`, { powerSet: set }));

  // Rank 3, um só conjunto: 12 + (3 - 1) = 14.
  const one = R.buildReport({ rank: 3, abilities: abilities(), powers: many(14) });
  assert.equal(one.powers.allowed, 14);
  assert.equal(one.powers.bonus, 2);
  assert.ok(!codes(one).includes("powersOver"));
  const over = R.buildReport({ rank: 3, abilities: abilities(), powers: many(15) });
  assert.ok(codes(over).includes("powersOver"));

  // Poderes concedidos (origem, forma) e narrativos não gastam escolha.
  const free = R.buildReport({ rank: 3, abilities: abilities(), powers: [...many(14), power("Dado", {}, true), power("Narr", { narrative: true })] });
  assert.ok(!codes(free).includes("powersOver"));

  // Trocar 2 escolhas de poder por 2 traços.
  const swap = R.buildReport({ rank: 3, abilities: abilities(), powers: many(12), powerTraitSwaps: 2 });
  assert.equal(swap.powers.allowed, 12);
  assert.equal(swap.traits.allowed, 5);
});

test("bônus temático: Rank menos conjuntos usados; básicos e narrativos não contam; sem conjunto, sem bônus", () => {
  assert.deepEqual(R.thematicBonus(4, ["Magic", "Magic", "Telepathy"]), { bonus: 2, sets: 2 });
  assert.deepEqual(R.thematicBonus(2, ["Magic", "Telepathy", "Healing"]), { bonus: 0, sets: 3 });
  assert.deepEqual(R.thematicBonus(4, ["Basic", "Narrative"]), { bonus: 0, sets: 0 });
  assert.deepEqual(R.thematicBonus(4, ["Basic", "Magic"]), { bonus: 3, sets: 1 });
});

test("construção: cota de traços (1 por Rank; os de origem e ocupação não gastam)", () => {
  const traits = (n, granted = false) => Array.from({ length: n }, (_, i) => ({ name: `T${i}`, granted }));
  assert.ok(!codes(R.buildReport({ rank: 2, abilities: abilities({ mle: 0, agl: 0, res: 0, vig: 0, ego: 0, log: 0 }), traits: traits(2) })).includes("traitsOver"));
  assert.ok(codes(R.buildReport({ rank: 2, abilities: abilities(), traits: traits(3) })).includes("traitsOver"));
  assert.ok(!codes(R.buildReport({ rank: 2, abilities: abilities(), traits: [...traits(2), ...traits(5, true).map((t) => ({ ...t, name: `G${t.name}` }))] })).includes("traitsOver"));
});

test("construção: confere os pré-requisitos de cada poder", () => {
  const report = R.buildReport({
    rank: 2,
    abilities: abilities(),
    powers: [power("Mighty 1"), power("Mighty 3", { minRank: 4, prereqPowers: ["Mighty 2"] })],
    tags: ["Heroic (Street)"],
  });
  const prereq = report.problems.filter((p) => p.code === "prereq" && p.power === "Mighty 3");
  assert.deepEqual(prereq.map((p) => p.kind).sort(), ["power", "rank"]);
  assert.equal(report.ok, false);
});

test("construção: tag e traço com nota entre parênteses valem pelo nome-base", () => {
  const report = R.buildReport({
    rank: 3,
    abilities: abilities(),
    powers: [power("Combo", { prereqTags: ["Heroic"], prereqTraits: ["Connections"] })],
    tags: ["Heroic (Street)"],
    traits: [{ name: "Connections (Criminal)" }],
  });
  assert.deepEqual(codes(report).filter((c) => c === "prereq"), []);
});

test("construção: Special Training sozinha só permite certos conjuntos", () => {
  const report = R.buildReport({
    rank: 3,
    abilities: abilities(),
    origins: ["Special Training"],
    powers: [power("Golpe", { powerSet: "Martial Arts" }), power("Raio", { powerSet: "Telekinesis" })],
  });
  const flagged = report.problems.filter((p) => p.code === "specialTraining");
  assert.deepEqual(flagged.map((p) => p.power), ["Raio"]);

  const withOther = R.buildReport({ rank: 3, abilities: abilities(), origins: ["Special Training", "Magic"], powers: [power("Raio", { powerSet: "Telekinesis" })] });
  assert.ok(!codes(withOther).includes("specialTraining"), "com outra origem, vale o que ela permite");
});

test("conjunto do poder: primeiro da lista; sem conjunto é Basic", () => {
  assert.equal(R.powerSetOf({ powerSet: "Magic, Telepathy" }), "Magic");
  assert.equal(R.powerSetOf({}), "Basic");
  assert.equal(R.powerSetOf(undefined), "Basic");
});

/* -------------------------------------------- */
/*  Histórico                                   */
/* -------------------------------------------- */

test("histórico guarda só as linhas mais recentes", () => {
  let history = [];
  for (let i = 0; i < R.HISTORY_LIMIT + 5; i++) history = R.pushHistory(history, { type: "note", text: `n${i}` });
  assert.equal(history.length, R.HISTORY_LIMIT);
  assert.equal(history.at(-1).text, `n${R.HISTORY_LIMIT + 4}`);
  assert.equal(history[0].text, "n5");
  assert.ok(history.every((h) => typeof h.ts === "number"));
  assert.deepEqual(R.pushHistory(undefined, { type: "note", text: "a" }).map((h) => h.text), ["a"]);
});
