/**
 * Grandes Lutas: grupos (integrantes de pé, Saúde e Foco), ataques em área, iniciativa por lado, repartição dos ataques do grupo
 * (com o exemplo do livro: 12 agentes contra Thor, Viúva Negra, Capitão América, Hulk e Homem de Ferro), estado da luta e o
 * personagem que representa o grupo. Só as regras puras.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  AREA_MAX_TARGETS,
  SIDES,
  areaDamage,
  areaTargets,
  bestModifier,
  distributeAttacks,
  emptyFight,
  firstSide,
  focusAfterLosses,
  focusCap,
  groupActorData,
  groupAttackBonus,
  groupFocusCost,
  groupInfo,
  groupTotals,
  healthSplit,
  membersLeft,
  nextTurn,
  normalizeFight,
  otherSide,
  startFight,
  swapFirst,
} from "../module/helpers/big-fight.mjs";

/** Sorteio que devolve sempre a sequência dada (e depois 0). */
const sequence = (...values) => {
  let i = 0;
  return () => values[i++] ?? 0;
};
const counts = (list) => Object.fromEntries(list.map((x) => [x.id, x.count]));

/* -------------------------------------------- */
/*  Grupos: os números do livro                 */
/* -------------------------------------------- */

test("12 agentes de 30 de Saúde somam 360 de Saúde e 720 de Foco (agentes de 60 de Foco)", () => {
  assert.deepEqual(groupTotals({ count: 12, healthEach: 30, focusEach: 60 }), { health: 360, focus: 720 });
  assert.deepEqual(groupTotals({ count: 4, healthEach: 60, focusEach: 90 }), { health: 240, focus: 360 }, "4 oficiais da Hydra: 240 e 360");
  assert.deepEqual(groupTotals({ count: 0, healthEach: 30, focusEach: 60 }), { health: 0, focus: 0 });
  assert.deepEqual(groupTotals({ count: -3, healthEach: 30, focusEach: 60 }), { health: 0, focus: 0 });
});

test("o dano do Hulk (39) deixa 321 de Saúde e 11 agentes; o segundo golpe (138) deixa 183 e 7 (6 inteiros e 1 com 3)", () => {
  assert.equal(membersLeft(360, 30), 12);
  assert.equal(membersLeft(360 - 39, 30), 11);
  assert.deepEqual(healthSplit(321, 30), { full: 10, partial: 21 });
  assert.equal(membersLeft(321 - 138, 30), 7);
  assert.deepEqual(healthSplit(183, 30), { full: 6, partial: 3 });
});

test("o Elemental Barrage do Thor: 10 alvos de 20 dá 200 e deixa 160 de Saúde: 5 inteiros e 1 com 10", () => {
  const hits = areaTargets({ targets: 10, members: 12 });
  assert.equal(hits, 10);
  assert.equal(areaDamage(20, hits), 200);
  assert.equal(membersLeft(360 - 200, 30), 6);
  assert.deepEqual(healthSplit(160, 30), { full: 5, partial: 10 });
});

test("membersLeft: zero ou menos de Saúde é grupo fora da luta; Saúde por integrante nunca divide por zero", () => {
  assert.equal(membersLeft(0, 30), 0);
  assert.equal(membersLeft(-40, 30), 0);
  assert.equal(membersLeft(1, 30), 1);
  assert.equal(membersLeft(30, 30), 1);
  assert.equal(membersLeft(31, 30), 2);
  assert.equal(membersLeft(5, 0), 5, "Saúde de integrante inválida vale 1");
  assert.equal(membersLeft("x", 30), 0);
});

test("healthSplit: grupo inteiro não tem ferido; Saúde negativa vira zero", () => {
  assert.deepEqual(healthSplit(360, 30), { full: 12, partial: 0 });
  assert.deepEqual(healthSplit(-5, 30), { full: 0, partial: 0 });
});

test("o Foco do grupo não passa do que os integrantes que ficaram têm", () => {
  assert.equal(focusCap(11, 60), 660);
  assert.equal(focusCap(0, 60), 0);
  assert.equal(focusAfterLosses({ health: 321, healthEach: 30, focus: 720, focusEach: 60 }), 660);
  assert.equal(focusAfterLosses({ health: 360, healthEach: 30, focus: 720, focusEach: 60 }), null, "ninguém saiu: nada muda");
  assert.equal(focusAfterLosses({ health: 321, healthEach: 30, focus: 100, focusEach: 60 }), null, "o Foco já era menor");
  assert.equal(focusAfterLosses({ health: 0, healthEach: 30, focus: 100, focusEach: 60 }), 0);
});

test("cada integrante paga o custo em Foco do ataque do grupo", () => {
  assert.equal(groupFocusCost(5, 12), 60);
  assert.equal(groupFocusCost(0, 12), 0);
  assert.equal(groupFocusCost(5, 0), 0);
  assert.equal(groupFocusCost(-5, 3), 0);
});

/* -------------------------------------------- */
/*  Ataques dos heróis em vários alvos          */
/* -------------------------------------------- */

test("um ataque de um ou dois alvos vale como um só; mais de dois alcança o grupo até o máximo, 10 ou os integrantes", () => {
  assert.equal(areaTargets({ targets: 1, members: 12 }), 1);
  assert.equal(areaTargets({ targets: 2, members: 12 }), 1, "dois alvos: não se divide o dano");
  assert.equal(areaTargets({ targets: 3, members: 12 }), 3);
  assert.equal(areaTargets({ targets: 6, members: 4 }), 4, "só há 4 integrantes");
  assert.equal(areaTargets({ targets: 30, members: 40 }), AREA_MAX_TARGETS);
  assert.equal(AREA_MAX_TARGETS, 10);
  assert.equal(areaTargets({ targets: 5, members: 0 }), 0, "grupo vazio não é atingido");
  assert.equal(areaTargets({ targets: 0, members: 5 }), 1);
});

test("areaDamage: dano de cada alvo vezes os atingidos, sem valores negativos", () => {
  assert.equal(areaDamage(20, 10), 200);
  assert.equal(areaDamage(20, 0), 0);
  assert.equal(areaDamage(-4, 3), 0);
});

/* -------------------------------------------- */
/*  Iniciativa por lado                         */
/* -------------------------------------------- */

test("cada lado usa o melhor modificador de iniciativa dele", () => {
  assert.equal(bestModifier([2, 5, 3]), 5);
  assert.equal(bestModifier([-2, -1]), -1);
  assert.equal(bestModifier([]), 0);
  assert.equal(bestModifier(undefined), 0);
  assert.equal(bestModifier(["4", "x", 1.9]), 4);
});

test("vence o maior total; em empate, os heróis", () => {
  assert.equal(firstSide({ heroes: 15, foes: 14 }), "heroes");
  assert.equal(firstSide({ heroes: 14, foes: 15 }), "foes");
  assert.equal(firstSide({ heroes: 14, foes: 14 }), "heroes");
  assert.deepEqual([...SIDES], ["heroes", "foes"]);
  assert.equal(otherSide("heroes"), "foes");
  assert.equal(otherSide("foes"), "heroes");
  assert.equal(otherSide(undefined), "foes");
});

/* -------------------------------------------- */
/*  Ataques dos adversários                     */
/* -------------------------------------------- */

const party = [
  { id: "thor", rank: 6 },
  { id: "widow", rank: 4 },
  { id: "cap", rank: 4 },
  { id: "hulk", rank: 6 },
  { id: "iron", rank: 5 },
];

test("o exemplo do livro: 12 agentes, dois para cada herói e os dois que sobram para Thor e Hulk (Rank 6)", () => {
  const out = distributeAttacks({ attackers: 12, heroes: party });
  assert.deepEqual(counts(out), { thor: 3, widow: 2, cap: 2, hulk: 3, iron: 2 });
  assert.deepEqual(
    out.map((x) => x.id),
    ["thor", "widow", "cap", "hulk", "iron"],
    "a ordem dos heróis é a de entrada"
  );
});

test("a sobra vai para o Rank mais alto antes do mais baixo, e depois de cobrir o topo desce de Rank", () => {
  // 13 atacantes: base 2, sobra 3 -> Thor, Hulk (Rank 6) e mais um do Rank 5.
  assert.deepEqual(counts(distributeAttacks({ attackers: 13, heroes: party })), { thor: 3, widow: 2, cap: 2, hulk: 3, iron: 3 });
  // 14 atacantes: sobra 4 -> Thor, Hulk, Homem de Ferro e um dos dois de Rank 4 (sorteio).
  const fourteen = counts(distributeAttacks({ attackers: 14, heroes: party, random: sequence(0) }));
  assert.equal(fourteen.thor + fourteen.hulk + fourteen.iron, 9);
  assert.equal(fourteen.widow + fourteen.cap, 5);
  assert.equal(Math.max(fourteen.widow, fourteen.cap), 3);
});

test("empate de Rank: o sorteio decide quem leva a sobra, e só os empatados entram nele", () => {
  const pair = [
    { id: "a", rank: 3 },
    { id: "b", rank: 3 },
    { id: "c", rank: 3 },
  ];
  const first = counts(distributeAttacks({ attackers: 4, heroes: pair, random: () => 0.99 }));
  const second = counts(distributeAttacks({ attackers: 4, heroes: pair, random: () => 0 }));
  for (const result of [first, second]) {
    assert.equal(result.a + result.b + result.c, 4);
    assert.equal(Math.max(...Object.values(result)), 2);
    assert.equal(Math.min(...Object.values(result)), 1);
  }
  assert.notDeepEqual(first, second, "sorteios diferentes escolhem heróis diferentes");
});

test("menos atacantes que heróis: só os de Rank mais alto são atacados", () => {
  assert.deepEqual(counts(distributeAttacks({ attackers: 2, heroes: party })), { thor: 1, widow: 0, cap: 0, hulk: 1, iron: 0 });
  assert.deepEqual(counts(distributeAttacks({ attackers: 0, heroes: party })), { thor: 0, widow: 0, cap: 0, hulk: 0, iron: 0 });
  assert.deepEqual(counts(distributeAttacks({ attackers: 1, heroes: [{ id: "x", rank: 1 }] })), { x: 1 });
});

test("sem heróis, ninguém é atacado; entradas ruins não quebram", () => {
  assert.deepEqual(distributeAttacks({ attackers: 5, heroes: [] }), []);
  assert.deepEqual(distributeAttacks({ attackers: 5 }), []);
  assert.deepEqual(distributeAttacks({ attackers: -5, heroes: [{ id: "a", rank: 1 }] }), [{ id: "a", count: 0 }]);
  assert.deepEqual(distributeAttacks({ attackers: 3, heroes: [null, { id: "a", rank: 1 }, { rank: 2 }] }), [{ id: "a", count: 3 }]);
});

test("a distribuição sempre soma os atacantes (1 a 30 atacantes, 1 a 6 heróis)", () => {
  for (let heroes = 1; heroes <= 6; heroes++) {
    const list = Array.from({ length: heroes }, (_, i) => ({ id: `h${i}`, rank: 1 + (i % 4) }));
    for (let attackers = 0; attackers <= 30; attackers++) {
      const out = distributeAttacks({ attackers, heroes: list, random: Math.random });
      assert.equal(out.reduce((sum, x) => sum + x.count, 0), attackers, `${attackers} atacantes, ${heroes} heróis`);
      const values = out.map((x) => x.count);
      assert.ok(Math.max(...values) - Math.min(...values) <= 1, "a repartição é por igual (diferença de no máximo 1)");
    }
  }
});

test("o bônus do grupo: +1 por atacante além do primeiro contra o herói mais visado (Thor e Hulk com 3 dão +2)", () => {
  assert.equal(groupAttackBonus([3, 2, 2, 3, 2]), 2);
  assert.equal(groupAttackBonus([1, 1]), 0);
  assert.equal(groupAttackBonus([0, 0]), 0);
  assert.equal(groupAttackBonus([]), 0);
  assert.equal(groupAttackBonus(undefined), 0);
  assert.equal(groupAttackBonus([7]), 6);
});

/* -------------------------------------------- */
/*  Estado da luta                              */
/* -------------------------------------------- */

test("a luta começa parada, sem rodada e sem ninguém", () => {
  assert.deepEqual(emptyFight(), { active: false, round: 1, first: "", turn: "", initiative: null, heroes: [], groups: [] });
});

test("normalizeFight conserta lixo da configuração e nunca devolve estado quebrado", () => {
  assert.deepEqual(normalizeFight(undefined), emptyFight());
  assert.deepEqual(normalizeFight(null), emptyFight());
  assert.deepEqual(normalizeFight("x"), emptyFight());
  const odd = normalizeFight({ active: "yes", round: -4, first: "elves", turn: "foes", initiative: { heroes: "12", foes: "x" }, heroes: ["a", "a", "", null, 5], groups: "nope" });
  assert.equal(odd.active, false, "só true liga");
  assert.equal(odd.round, 1);
  assert.equal(odd.first, "");
  assert.equal(odd.turn, "", "sem quem age primeiro, não há vez");
  assert.deepEqual(odd.initiative, { heroes: 12, foes: 0 });
  assert.deepEqual(odd.heroes, ["a", "5"]);
  assert.deepEqual(odd.groups, []);
  const ok = normalizeFight({ active: true, round: 3, first: "foes", turn: "heroes", heroes: ["h1"], groups: ["g1", "g2"] });
  assert.deepEqual({ active: ok.active, round: ok.round, first: ok.first, turn: ok.turn, heroes: ok.heroes, groups: ok.groups }, { active: true, round: 3, first: "foes", turn: "heroes", heroes: ["h1"], groups: ["g1", "g2"] });
  assert.equal(normalizeFight({ first: "foes", turn: "bogus" }).turn, "foes", "vez inválida volta para quem age primeiro");
});

test("startFight: guarda a iniciativa dos lados e deixa o vencedor agir; empate é dos heróis", () => {
  const a = startFight(emptyFight(), { heroes: 14, foes: 17 });
  assert.deepEqual({ active: a.active, round: a.round, first: a.first, turn: a.turn, initiative: a.initiative }, { active: true, round: 1, first: "foes", turn: "foes", initiative: { heroes: 14, foes: 17 } });
  assert.equal(startFight(emptyFight(), { heroes: 14, foes: 14 }).first, "heroes");
  const keep = startFight({ ...emptyFight(), heroes: ["h"], groups: ["g"], round: 9 }, { heroes: 1, foes: 0 });
  assert.deepEqual([keep.heroes, keep.groups, keep.round], [["h"], ["g"], 1], "a lista de heróis e grupos fica; a rodada volta ao 1");
});

test("nextTurn: o primeiro lado age, depois o outro, e então começa a rodada seguinte", () => {
  let fight = startFight(emptyFight(), { heroes: 20, foes: 10 });
  assert.deepEqual([fight.round, fight.turn], [1, "heroes"]);
  fight = nextTurn(fight);
  assert.deepEqual([fight.round, fight.turn], [1, "foes"]);
  fight = nextTurn(fight);
  assert.deepEqual([fight.round, fight.turn], [2, "heroes"]);
  fight = nextTurn(fight);
  assert.deepEqual([fight.round, fight.turn], [2, "foes"]);

  let foesFirst = startFight(emptyFight(), { heroes: 5, foes: 9 });
  foesFirst = nextTurn(foesFirst);
  assert.deepEqual([foesFirst.round, foesFirst.turn], [1, "heroes"]);
  foesFirst = nextTurn(foesFirst);
  assert.deepEqual([foesFirst.round, foesFirst.turn], [2, "foes"]);
});

test("nextTurn sem iniciativa rolada começa pelos heróis", () => {
  const fight = nextTurn(emptyFight());
  assert.deepEqual([fight.first, fight.turn, fight.round], ["heroes", "foes", 1]);
});

test("swapFirst troca quem age primeiro e volta a vez para ele", () => {
  const fight = swapFirst(startFight(emptyFight(), { heroes: 20, foes: 10 }));
  assert.deepEqual([fight.first, fight.turn], ["foes", "foes"]);
  assert.equal(swapFirst(emptyFight()).first, "foes", "sem iniciativa, os heróis eram o padrão");
});

/* -------------------------------------------- */
/*  O personagem que representa o grupo         */
/* -------------------------------------------- */

test("groupInfo só reconhece um grupo de verdade", () => {
  assert.deepEqual(groupInfo({ count: 12, healthEach: 30, focusEach: 60 }), { count: 12, healthEach: 30, focusEach: 60 });
  assert.deepEqual(groupInfo({ count: "4", healthEach: 0, focusEach: -2 }), { count: 4, healthEach: 1, focusEach: 0 });
  for (const bad of [undefined, null, "x", {}, { count: 0 }, { count: -1 }]) assert.equal(groupInfo(bad), null, JSON.stringify(bad));
});

test("groupActorData: cópia do adversário com o total do grupo, reservas à mão e a marca do grupo", () => {
  const source = {
    _id: "abc",
    _stats: { x: 1 },
    name: "Agente da Hydra",
    type: "npc",
    system: { attributes: { rank: { value: 1 } }, abilities: { agl: { value: 1 } }, health: { value: 30, max: 30 }, focus: { value: 60, max: 60 }, autoResources: true },
    flags: { other: { keep: true } },
  };
  const data = groupActorData(source, { count: 12 });
  assert.equal(data.name, "Agente da Hydra (x12)");
  assert.equal(data._id, undefined);
  assert.equal(data._stats, undefined);
  assert.deepEqual(data.system.health, { value: 360, max: 360 });
  assert.deepEqual(data.system.focus, { value: 720, max: 720 });
  assert.equal(data.system.autoResources, false);
  assert.equal(data.system.attributes.rank.value, 1);
  assert.deepEqual(data.flags.mmrpg.group, { count: 12, healthEach: 30, focusEach: 60 });
  assert.deepEqual(data.flags.other, { keep: true });
  assert.equal(source.system.health.max, 30, "a ficha de origem não muda");
  assert.equal(source.system.autoResources, true);
});

test("groupActorData usa a Saúde e o Foco já calculados quando a ficha de origem calcula sozinha, e aceita nome próprio", () => {
  const data = groupActorData({ name: "X", system: { health: { value: 0, max: 0 }, focus: { value: 0, max: 0 } } }, { count: 3, name: "  Capangas  ", healthEach: 60, focusEach: 30 });
  assert.equal(data.name, "Capangas");
  assert.deepEqual(data.system.health, { value: 180, max: 180 });
  assert.deepEqual(data.system.focus, { value: 90, max: 90 });
  assert.deepEqual(data.flags.mmrpg.group, { count: 3, healthEach: 60, focusEach: 30 });
});

test("groupActorData: contagem inválida vira 1 e sem dados não quebra", () => {
  const data = groupActorData(undefined, { count: 0 });
  assert.equal(data.flags.mmrpg.group.count, 1);
  assert.equal(data.system.health.max, 1);
});
