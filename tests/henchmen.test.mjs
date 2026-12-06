/**
 * Capangas: limites de Rank, pontos de atributo (5 por Rank), um traço e um poder por Rank, Saúde e Foco e os dados do personagem
 * que o Foundry cria. Só as regras puras.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  HENCHMAN_ABILITIES,
  HENCHMAN_MAX_RANK,
  HENCHMAN_PROBLEMS,
  HENCHMAN_RARE_RANK,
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
} from "../module/helpers/henchmen.mjs";

const codes = (problems) => problems.map((p) => p.code);

test("o capanga tem 5 pontos de atributo, 1 traço e 1 poder por Rank", () => {
  for (const [rank, total] of [[1, 5], [2, 10], [3, 15]]) {
    assert.equal(henchmanBudget(rank), total);
    assert.equal(henchmanTraitSlots(rank), rank);
    assert.equal(henchmanPowerSlots(rank), rank);
  }
  assert.equal(henchmanBudget(0), 0);
  assert.equal(henchmanBudget(-2), 0);
  assert.equal(henchmanTraitSlots("x"), 0);
});

test("os atributos padrão são todos o Rank, menos Lógica, que é 0 (a soma dá 5 x Rank)", () => {
  assert.deepEqual(defaultHenchmanAbilities(1), { mle: 1, agl: 1, res: 1, vig: 1, ego: 1, log: 0 });
  assert.deepEqual(defaultHenchmanAbilities(2), { mle: 2, agl: 2, res: 2, vig: 2, ego: 2, log: 0 });
  for (const rank of [1, 2, 3]) assert.equal(abilityTotal(defaultHenchmanAbilities(rank)), henchmanBudget(rank));
  assert.deepEqual([...HENCHMAN_ABILITIES], ["mle", "agl", "res", "vig", "ego", "log"]);
});

test("normalizeAbilities completa o que falta com 0 e arredonda para inteiro", () => {
  assert.deepEqual(normalizeAbilities({ mle: "2", agl: 1.9, res: "x" }), { mle: 2, agl: 1, res: 0, vig: 0, ego: 0, log: 0 });
  assert.deepEqual(normalizeAbilities(undefined), { mle: 0, agl: 0, res: 0, vig: 0, ego: 0, log: 0 });
});

test("o Rank do capanga fica abaixo do chefe e nunca passa de 3", () => {
  assert.equal(HENCHMAN_MAX_RANK, 3);
  assert.equal(HENCHMAN_RARE_RANK, 3);
  assert.equal(henchmanRankLimit(1), 0, "um chefe Rank 1 não tem Rank abaixo");
  assert.equal(henchmanRankLimit(2), 1);
  assert.equal(henchmanRankLimit(3), 2);
  assert.equal(henchmanRankLimit(4), 3);
  assert.equal(henchmanRankLimit(6), 3, "o teto é 3 mesmo para Thanos");
  assert.equal(henchmanRankLimit(0), 3, "sem chefe, vale só o teto");
  assert.equal(henchmanRankLimit(undefined), 3);
});

test("cleanNames: tira vazios e repetidos, separa por linha ou ponto e vírgula e guarda a ordem", () => {
  assert.deepEqual(cleanNames(["  Combat Expert ", "", "combat expert", "Sturdy"]), ["Combat Expert", "Sturdy"]);
  assert.deepEqual(cleanNames("Combat Expert\nSturdy; Tough\n\n"), ["Combat Expert", "Sturdy", "Tough"]);
  assert.deepEqual(cleanNames(undefined), []);
  assert.deepEqual(cleanNames([null, undefined, 0]), ["0"]);
});

test("um capanga certo não tem problemas (o exemplo do livro: Rank 1, Combat Expert, Suppressive Fire)", () => {
  const input = { name: "Agente da Hydra", rank: 1, bossRank: 4, abilities: defaultHenchmanAbilities(1), traits: ["Combat Expert"], powers: ["Suppressive Fire"] };
  assert.deepEqual(henchmanProblems(input), []);
});

test("problemas: nome vazio, Rank fora de 1 a 3, Rank que não fica abaixo do chefe", () => {
  const base = { name: "X", rank: 2, abilities: defaultHenchmanAbilities(2) };
  assert.deepEqual(codes(henchmanProblems({ ...base, name: "  " })), ["name"]);
  assert.deepEqual(codes(henchmanProblems({ ...base, rank: 0, abilities: defaultHenchmanAbilities(0) })), ["rank"]);
  assert.deepEqual(codes(henchmanProblems({ ...base, rank: 4, abilities: defaultHenchmanAbilities(4) })), ["rank"]);
  const boss = henchmanProblems({ ...base, bossRank: 2 });
  assert.deepEqual(codes(boss), ["bossRank"]);
  assert.equal(boss[0].max, 1);
  assert.deepEqual(henchmanProblems({ ...base, bossRank: 3 }), []);
  assert.deepEqual(henchmanProblems({ ...base, bossRank: 0 }), [], "sem Rank do chefe não confere");
});

test("problemas: atributos que não somam 5 x Rank, traços e poderes demais", () => {
  const base = { name: "X", rank: 1, abilities: defaultHenchmanAbilities(1) };
  const over = henchmanProblems({ ...base, abilities: { ...base.abilities, log: 1 } });
  assert.deepEqual(codes(over), ["abilityTotal"]);
  assert.equal(over[0].total, 6);
  assert.equal(over[0].budget, 5);
  assert.deepEqual(codes(henchmanProblems({ ...base, abilities: { mle: 1, agl: 1, res: 1, vig: 1, ego: 0, log: 0 } })), ["abilityTotal"]);
  assert.deepEqual(codes(henchmanProblems({ ...base, traits: ["A", "B"] })), ["traits"]);
  assert.deepEqual(codes(henchmanProblems({ ...base, powers: ["A", "B"] })), ["powers"]);
  assert.deepEqual(henchmanProblems({ ...base, traits: ["A", "a", ""] }), [], "repetido e vazio não contam");
  assert.deepEqual(henchmanProblems({ ...base, traits: ["A"], powers: ["P"] }), []);
});

test("todos os códigos de problema estão na lista pública", () => {
  const all = [
    ...henchmanProblems({ name: "", rank: 9, abilities: {}, traits: ["a", "b"], powers: ["a", "b"] }),
    ...henchmanProblems({ name: "x", rank: 2, bossRank: 2, abilities: {}, traits: ["a", "b", "c"], powers: ["a", "b", "c"] }),
  ];
  for (const { code } of all) assert.ok(HENCHMAN_PROBLEMS.includes(code), code);
});

test("Saúde e Foco: Resiliência e Vigilância vezes o multiplicador (30 por padrão)", () => {
  assert.deepEqual(henchmanVitals(defaultHenchmanAbilities(1)), { health: 30, focus: 30 });
  assert.deepEqual(henchmanVitals(defaultHenchmanAbilities(2)), { health: 60, focus: 60 });
  assert.deepEqual(henchmanVitals({ res: 2, vig: 3 }, 10), { health: 20, focus: 30 });
  assert.deepEqual(henchmanVitals({ res: 0, vig: 0 }, 30), { health: 10, focus: 10 }, "o mínimo de qualquer reserva é 10");
  assert.deepEqual(henchmanVitals(undefined), { health: 10, focus: 10 });
});

test("buildHenchman: um NPC com atributos, Saúde e Foco cheios, sem Karma e com os itens por nome", () => {
  const { actor, items } = buildHenchman({
    name: " Agente da Hydra ",
    rank: 1,
    abilities: defaultHenchmanAbilities(1),
    traits: ["Combat Expert"],
    powers: ["Suppressive Fire"],
    tags: ["Villainous", "villainous"],
    note: "Capanga do Caveira Vermelha",
  });
  assert.equal(actor.name, "Agente da Hydra");
  assert.equal(actor.type, "npc");
  assert.equal(actor.system.attributes.rank.value, 1);
  assert.deepEqual(actor.system.abilities.log, { value: 0 });
  assert.deepEqual(actor.system.abilities.mle, { value: 1 });
  assert.deepEqual(actor.system.health, { value: 30, max: 30 });
  assert.deepEqual(actor.system.focus, { value: 30, max: 30 });
  assert.equal(actor.system.autoResources, true);
  assert.equal(actor.system.heroic, false, "capanga não é herói: sem Karma");
  assert.equal(actor.system.history, "Capanga do Caveira Vermelha");
  assert.deepEqual(items, [
    { name: "Combat Expert", type: "trait" },
    { name: "Suppressive Fire", type: "power" },
    { name: "Villainous", type: "tag" },
  ]);
});

test("buildHenchman usa o multiplicador de batalha da mesa", () => {
  const { actor } = buildHenchman({ name: "X", rank: 2, abilities: defaultHenchmanAbilities(2), multiplier: 10 });
  assert.deepEqual(actor.system.health, { value: 20, max: 20 });
  assert.deepEqual(actor.system.focus, { value: 20, max: 20 });
});

test("buildHenchman sem itens e com nome vazio não quebra", () => {
  const { actor, items } = buildHenchman({ name: undefined, rank: 1, abilities: undefined });
  assert.equal(actor.name, "");
  assert.deepEqual(items, []);
  assert.equal(actor.system.abilities.res.value, 0);
});
