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

test("as 20 condições existem e têm ícone, e nenhum ícone se repete", () => {
  const ids = Object.keys(R.CONDITIONS);
  assert.equal(ids.length, 20);
  for (const id of ["ablaze", "bleeding", "blinded", "deafened", "demoralized", "grabbed", "pinned", "paralyzed", "prone", "stunned", "surprised", "unconscious", "shattered", "killed", "asleep", "corroding", "exhausted", "frightened", "infected", "poisoned"]) {
    assert.ok(ids.includes(id), id);
    assert.match(R.CONDITIONS[id].img, /\.svg$/);
  }
  assert.equal(R.statusEffectDefs().length, 20);
  assert.equal(R.statusEffectDefs()[0].name, "MARVEL_MULTIVERSE.Condition.ablaze.name");
  // Dois estados com o mesmo ícone se confundem no token: cada condição tem o seu.
  const icons = ids.map((id) => R.CONDITIONS[id].img);
  assert.equal(new Set(icons).size, icons.length);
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
  // Poder de dois conjuntos conta no que o personagem já usa (Brawn: Super-Strength e Tactics, com Crushing Grip e Jump 1).
  const brawn = [["Martial Arts", "Super-Strength"], ["Super-Strength"], ["Spider-Powers", "Super-Strength"], ["Tactics"], "Basic"];
  assert.deepEqual(R.thematicBonus(4, brawn), { bonus: 2, sets: 2 });
  assert.deepEqual(R.thematicBonus(4, ["Martial Arts, Super-Strength", "Martial Arts, Tactics"]), { bonus: 3, sets: 1 }, "Martial Arts cobre os dois");
  assert.deepEqual(R.powerSetsOf({ powerSet: "Martial Arts, Super-Strength" }), ["Martial Arts", "Super-Strength"]);
});

test("construção: cota de traços (1 por Rank; os de origem e ocupação não gastam)", () => {
  const traits = (n, granted = false) => Array.from({ length: n }, (_, i) => ({ name: `T${i}`, granted }));
  assert.ok(!codes(R.buildReport({ rank: 2, abilities: abilities({ mle: 0, agl: 0, res: 0, vig: 0, ego: 0, log: 0 }), traits: traits(2) })).includes("traitsOver"));
  assert.ok(codes(R.buildReport({ rank: 2, abilities: abilities(), traits: traits(3) })).includes("traitsOver"));
  assert.ok(!codes(R.buildReport({ rank: 2, abilities: abilities(), traits: [...traits(2), ...traits(5, true).map((t) => ({ ...t, name: `G${t.name}` }))] })).includes("traitsOver"));
});

test("construção: escolha de poder trocada por ponto de atributo (+1 ponto, -1 poder cada)", () => {
  const many = (n) => Array.from({ length: n }, (_, i) => power(`P${i}`, { powerSet: "Magic" }));

  // Rank 3: 15 pontos e 14 poderes (12 do Rank + 2 de bônus temático). Trocar 2 escolhas: 17 pontos e 12 poderes.
  const swapped = R.buildReport({ rank: 3, abilities: abilities({ mle: 4, agl: 4 }), powers: many(12), powerPointSwaps: 2 });
  assert.equal(swapped.points.allowed, 17);
  assert.equal(swapped.points.spent, 17);
  assert.equal(swapped.points.fromPicks, 2);
  assert.equal(swapped.powers.allowed, 12);
  assert.equal(swapped.powers.base, 12);
  assert.equal(swapped.ok, true);
  assert.deepEqual(codes(swapped), []);

  // Um poder a mais do que sobrou depois da troca estoura a cota; um ponto a mais também.
  assert.ok(codes(R.buildReport({ rank: 3, abilities: abilities(), powers: many(13), powerPointSwaps: 2 })).includes("powersOver"));
  assert.ok(codes(R.buildReport({ rank: 3, abilities: abilities({ mle: 5, agl: 4 }), powers: many(12), powerPointSwaps: 2 })).includes("pointsOver"));

  // As duas trocas juntas, mais os pontos extras da origem, somam cada uma no seu lugar.
  const both = R.buildReport({ rank: 3, abilities: abilities(), powers: many(10), powerTraitSwaps: 1, powerPointSwaps: 1, extraPoints: 5 });
  assert.equal(both.points.allowed, 15 + 5 + 1);
  assert.equal(both.points.extra, 5);
  assert.equal(both.points.fromPicks, 1);
  assert.equal(both.powers.allowed, 14 - 1 - 1);
  assert.equal(both.traits.allowed, 3 + 1);
  assert.equal(both.traits.swaps, 1);

  // Número negativo ou texto não vira ponto nem poder.
  const bad = R.buildReport({ rank: 3, abilities: abilities(), powers: many(14), powerPointSwaps: -4, powerTraitSwaps: -2 });
  assert.equal(bad.points.fromPicks, 0);
  assert.equal(bad.powers.allowed, 14);
  assert.equal(bad.traits.allowed, 3);
});

test("origens e ocupações que cabem: uma de cada, mais uma por Extraordinary Origin e por Extra Occupation", () => {
  assert.deepEqual(R.backgroundSlots(), { origins: 1, occupations: 1 });
  assert.deepEqual(R.backgroundSlots([]), { origins: 1, occupations: 1 });
  assert.deepEqual(R.backgroundSlots([{ name: "Extraordinary Origin" }]), { origins: 2, occupations: 1 });
  assert.deepEqual(R.backgroundSlots(["Extra Occupation", "extra occupation"]), { origins: 1, occupations: 3 });
  // Nota entre parênteses e maiúsculas não atrapalham; cada cópia conta; outros traços não.
  assert.deepEqual(
    R.backgroundSlots([{ name: "Extraordinary Origin (Mutação)" }, { name: "EXTRAORDINARY ORIGIN" }, { name: "Extra Occupation (Espião)" }, { name: "Durão" }, { name: "Extra Occupations" }]),
    { origins: 3, occupations: 2 }
  );
});

test("construção: origem e ocupação a mais viram aviso (não erro) até ter o traço que dá a vaga", () => {
  const five = abilities({ mle: 1, agl: 1, res: 1, vig: 1, ego: 1, log: 0 });
  const sem = R.buildReport({ rank: 1, abilities: five, origins: ["Mutação", "Tecnologia"], occupations: ["Detetive", "Médico"] });
  assert.deepEqual(sem.origins, { allowed: 1, used: 2 });
  assert.deepEqual(sem.occupations, { allowed: 1, used: 2 });
  assert.deepEqual(
    sem.problems.filter((p) => p.code === "originsOver" || p.code === "occupationsOver").map((p) => [p.code, p.level, p.used, p.allowed]),
    [
      ["originsOver", "warn", 2, 1],
      ["occupationsOver", "warn", 2, 1],
    ]
  );
  assert.equal(sem.ok, true, "é aviso: quem decide é o Narrador");

  // Os traços abrem as vagas, mesmo quando a própria origem os concedeu (não gastam escolha de traço).
  const com = R.buildReport({
    rank: 1,
    abilities: five,
    origins: ["Mutação", "Tecnologia"],
    occupations: ["Detetive", "Médico"],
    traits: [
      { name: "Extraordinary Origin", granted: true },
      { name: "Extra Occupation (Médico)", granted: true },
    ],
  });
  assert.deepEqual(com.origins, { allowed: 2, used: 2 });
  assert.deepEqual(com.occupations, { allowed: 2, used: 2 });
  assert.deepEqual(codes(com), []);

  // Uma só de cada nunca avisa.
  assert.deepEqual(codes(R.buildReport({ rank: 1, abilities: five, origins: ["Mutação"], occupations: ["Detetive"] })), []);
});

test("as listas de códigos e de tipos que o validador confere batem com o que o relatório de construção produz", () => {
  const seen = new Set();
  const many = Array.from({ length: 6 }, (_, i) => power(`P${i}`, { powerSet: "Magic" }));
  const first = R.buildReport({
    rank: 1,
    abilities: { mle: 9, agl: 5, res: -4, vig: 0, ego: 0, log: 0 },
    powers: [...many, power("Selo", { prereqPowers: ["Inexistente"] }), power("Livre", { prereqOther: ["Aprovação do Narrador"] })],
    traits: [{ name: "A" }, { name: "B" }, { name: "C" }],
    origins: ["Special Training"],
    occupations: ["Detetive", "Médico"],
  });
  const second = R.buildReport({ rank: 1, abilities: { mle: 1 }, origins: ["Mutação", "Tecnologia"] });
  // Itens icônicos mal montados: sem poderes, restrições demais, tipo repetido e poder repetido.
  const third = R.buildReport({
    rank: 6,
    abilities: { mle: 0 },
    iconic: [
      { name: "Vazio", system: { origin: "Magic", powers: "", restrictions: "Carried", ownership: "owner" } },
      { name: "Pesado", system: { origin: "Magic", powers: "Flight 1; Flight 1", restrictions: "Carried; Worn; Flashy; Loud", ownership: "owner" } },
    ],
  });
  for (const report of [first, second, third]) for (const problem of report.problems) seen.add(problem.code);
  assert.deepEqual([...seen].sort(), [...R.BUILD_PROBLEM_CODES].sort());

  const missing = R.checkPrerequisites(
    { name: "Poder 2", minRank: 6, prereqPowers: ["X"], prereqAny: [["Y", "Z"]], prereqTags: ["T"], prereqTraits: ["Tr"], prereqOrigins: ["O"] },
    { rank: 1, powers: [], tags: [], traits: [], origins: [] }
  );
  assert.deepEqual([...new Set(missing.missing.map((m) => m.kind))].sort(), [...R.PREREQ_KINDS].sort());
});

test("teto de Rank (rank cap): do Rank atual ao máximo; sem valor, o máximo do jogo", () => {
  assert.equal(R.clampRankCap(), 6);
  assert.equal(R.clampRankCap(undefined), 6);
  assert.equal(R.clampRankCap(null), 6);
  assert.equal(R.clampRankCap(""), 6);
  assert.equal(R.clampRankCap("abc"), 6);
  assert.equal(R.clampRankCap(4), 4);
  assert.equal(R.clampRankCap("5", 2), 5);
  assert.equal(R.clampRankCap(9), 6, "nunca passa do máximo do jogo");
  assert.equal(R.clampRankCap(0), 1, "nem fica abaixo de 1");
  assert.equal(R.clampRankCap(-3), 1);
  assert.equal(R.clampRankCap(2, 3), 3, "o teto nunca fica abaixo do Rank atual");
  assert.equal(R.clampRankCap(6, 9), 6);
});

test("construção: confere os pré-requisitos de cada poder", () => {
  const report = R.buildReport({
    rank: 2,
    abilities: abilities(),
    powers: [power("Mighty 1"), power("Mighty 3", { minRank: 4, prereqPowers: ["Mighty 2"] })],
    tags: ["Heroic (Street)"],
  });
  const prereq = report.problems.filter((p) => p.code === "prereq" && p.power === "Mighty 3");
  // Mighty 3 já traz o Mighty 2 (o número maior substitui os de baixo): só falta o Rank.
  assert.deepEqual(prereq.map((p) => p.kind).sort(), ["rank"]);
  assert.equal(report.ok, false);

  const missing = R.buildReport({
    rank: 4,
    abilities: abilities(),
    powers: [power("Mighty 2", { prereqPowers: ["Mighty 1"] }), power("Mighty 3", { prereqPowers: ["Mighty 2"] }), power("Flight 2"), power("Combo", { prereqPowers: ["Flight 1", "Shield 1"] })],
  });
  const lacking = missing.problems.filter((p) => p.code === "prereq").map((p) => `${p.power}: ${p.value}`);
  assert.deepEqual(lacking, ["Combo: Shield 1"], "Flight 2 cumpre o pré-requisito Flight 1; Shield 1 falta de verdade");
});

test("construção: poder numerado gasta uma escolha por nível, contando os níveis que a ficha não lista", () => {
  assert.equal(R.impliedLevelPicks(["Shield 3"]), 2, "Shield 3 sozinho: Shield 1 e 2 também foram pegos");
  assert.equal(R.impliedLevelPicks(["Shield 1", "Shield 3"]), 1, "com Shield 1 na lista, falta só o 2");
  assert.equal(R.impliedLevelPicks(["Mighty 1", "Mighty 2"]), 0);
  assert.equal(R.impliedLevelPicks(["Mighty 3", "Sturdy 4", "Smash", "Jump 1"]), 5);
  assert.deepEqual([...R.impliedPowerNames(["Mighty 3", "Smash"])].sort(), ["mighty 1", "mighty 2", "mighty 3", "smash"]);

  // Colossus (Livro Básico, Rank 4): Mighty 3, Sturdy 4 e mais 9 poderes fecham as 16 escolhas.
  const others = ["Banging Heads", "Clobber", "Crushing Grip", "Ground-Shaking Stomp", "Immovable", "Jump 1", "Quick Toss", "Smash", "Unrelenting Smash"];
  const report = R.buildReport({
    rank: 4,
    abilities: { mle: 6, agl: 2, res: 6, vig: 3, ego: 1, log: 2 },
    powers: [power("Mighty 3", { powerSet: "Super-Strength" }), power("Sturdy 4", { powerSet: "Resistance" }), ...others.map((n) => power(n, { powerSet: "Super-Strength" }))],
  });
  assert.equal(report.powers.used, 16);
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

test("construção: poder exclusivo de item icônico não gasta escolha nem conta como conjunto", () => {
  assert.equal(R.isIconicOnlyPower({ powerSet: "Itens Icônicos" }), true);
  assert.equal(R.isIconicOnlyPower({ powerSet: "Iconic Items" }), true);
  assert.equal(R.isIconicOnlyPower({ powerSet: "Shield Bearer" }), false);
  // Captain America (Sam Wilson), Cataclysm of Kang p. 181: 18 escolhas no Rank 4 (16 + 2 de bônus por Shield Bearer e Telepathy).
  const shield = ["Brace for Impact", "Do This All Day", "Hurled Shield Bash", "Hurled Shield Block", "Hurled Shield Deflection", "Rico-Shield", "Shield 3", "Shield Bash", "Shield Deflection"];
  const report = R.buildReport({
    rank: 4,
    abilities: { mle: 5, agl: 5, res: 3, vig: 3, ego: 2, log: 2 },
    powers: [
      power("Iconic Weapon: Captain America's Shield"),
      power("Inspiration"),
      power("Flight 2"),
      power("Mighty 1"),
      ...shield.map((n) => power(n, { powerSet: "Shield Bearer" })),
      power("Animal Bond (Redwing)", { powerSet: "Telepathy" }),
      power("Animal Communication", { powerSet: "Telepathy" }),
      power("Reduced Focus", { powerSet: "Itens Icônicos" }),
      power("Stackable", { powerSet: "Itens Icônicos" }),
    ],
  });
  assert.equal(report.powers.used, 18);
  assert.equal(report.powers.allowed, 18);
  assert.equal(report.powers.sets, 2);
});

test("construção: Surprising Power libera Rank e origem do poder que nomeia; 'Extraordinary Origin (2)' vale duas", () => {
  const blast = power("Elemental Blast", { powerSet: "Elemental Control" });
  const barrage = power("Elemental Barrage", { powerSet: "Elemental Control", minRank: 4, prereqPowers: ["Elemental Blast"] });
  const supernova = power("Supernova", { powerSet: "Elemental Control", minRank: 4, prereqPowers: ["Elemental Blast"] });
  const base = { rank: 3, abilities: abilities(), powers: [blast, barrage, supernova] };
  const ranks = (traits) => R.buildReport({ ...base, traits }).problems.filter((p) => p.code === "prereq").map((p) => p.power);
  assert.deepEqual(ranks([]), ["Elemental Barrage", "Supernova"]);
  // Electro (Spider-Verse): "Surprising Power (2): Elemental Barrage, Supernova".
  assert.deepEqual(ranks([{ name: "Surprising Power (2): Elemental Barrage, Supernova" }]), []);
  assert.deepEqual(ranks([{ name: "Surprising Power (Elemental Barrage)" }]), ["Supernova"]);
  // Valeria Richards (Secret Wars): "Surprising Power (2): Brilliance 3 and 4".
  const valeria = R.surprisingPowerCheck([{ name: "Surprising Power (2): Brilliance 3 and 4" }]);
  assert.equal(valeria("Brilliance 4"), true);
  assert.equal(valeria("Brilliance 3"), true);
  assert.equal(valeria("Brilliance 2"), false);
  assert.equal(R.surprisingPowerCheck([{ name: "Surprising Power (Teleport Blink)" }])("Blink"), true);
  // O poder de pré-requisito continua valendo.
  const lacking = R.buildReport({ rank: 3, abilities: abilities(), powers: [barrage], traits: [{ name: "Surprising Power (Elemental Barrage)" }] });
  assert.deepEqual(lacking.problems.filter((p) => p.code === "prereq").map((p) => p.value), ["Elemental Blast"]);

  assert.equal(R.traitCopies("Extraordinary Origin (2)"), 2);
  assert.equal(R.traitCopies("Big (Reach 2)"), 1);
  assert.deepEqual(R.backgroundSlots([{ name: "Extraordinary Origin (2)" }, { name: "Extra Occupation" }]), { origins: 3, occupations: 2 });
  const report = R.buildReport({ rank: 3, abilities: abilities(), traits: [{ name: "Extraordinary Origin (2)" }, { name: "Fearless" }], origins: ["A", "B", "C"] });
  assert.equal(report.traits.used, 3);
  assert.ok(!report.problems.some((p) => p.code === "originsOver"));
});

test("construção: Special Training aceita o poder do Surprising Power e o do item icônico", () => {
  const report = R.buildReport({
    rank: 2,
    abilities: abilities(),
    origins: ["Special Training"],
    traits: [{ name: "Surprising Power (Clone Moves)" }],
    powers: [power("Clone Moves", { powerSet: "Power Control" }), power("Iconic Item: Widow's Bite"), power("Raio", { powerSet: "Telekinesis" })],
  });
  assert.deepEqual(report.problems.filter((p) => p.code === "specialTraining").map((p) => p.power), ["Raio"]);
});
