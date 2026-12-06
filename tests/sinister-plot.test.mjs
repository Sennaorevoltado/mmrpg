/**
 * Trama Sinistra: a tabela de custos, o limite de pontos por Rank, a tag de Vilão, a equipe que junta os pontos e quem paga cada gasto.
 * Só as regras puras (sem Foundry).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DOWN_CONDITIONS,
  PLOT_POOLS,
  SINISTER_EFFECTS,
  SINISTER_IDS,
  VILLAIN_TAGS,
  affordableEffects,
  availablePoints,
  canUsePoints,
  clampPoints,
  effectById,
  effectCost,
  effectNeeds,
  hasVillainTag,
  isVillainTag,
  maxPoints,
  normalizePool,
  plain,
  planSpend,
  teamKey,
} from "../module/helpers/sinister-plot.mjs";

const villain = (id, points, extra = {}) => ({ id, name: id.toUpperCase(), points, villain: true, able: true, team: "", ...extra });

/* -------------------------------------------- */
/*  A tabela do livro                           */
/* -------------------------------------------- */

test("a tabela tem os oito efeitos do livro com os custos 1, 2, 2, 2, 2, 3, 4 e 6", () => {
  assert.deepEqual(
    SINISTER_EFFECTS.map((e) => [e.id, e.cost]),
    [
      ["trouble", 1],
      ["edge", 2],
      ["reaction", 2],
      ["action", 2],
      ["recovery", 2],
      ["marvel", 3],
      ["refill", 4],
      ["reset", 6],
    ]
  );
  assert.equal(new Set(SINISTER_IDS).size, 8);
});

test("effectById e effectCost: o efeito certo, nada para um id que não existe", () => {
  assert.equal(effectById("marvel").cost, 3);
  assert.equal(effectCost("reset"), 6);
  assert.equal(effectById("nada"), null);
  assert.equal(effectCost("nada"), 0);
});

test("a tabela e seus itens não se alteram por fora", () => {
  assert.ok(Object.isFrozen(SINISTER_EFFECTS));
  assert.ok(Object.isFrozen(SINISTER_EFFECTS[0]));
  assert.throws(() => {
    "use strict";
    SINISTER_EFFECTS[0].cost = 0;
  });
});

/* -------------------------------------------- */
/*  Tag de Vilão                                */
/* -------------------------------------------- */

test("a tag de Vilão vale em inglês e nas traduções, sem ligar para acento nem caixa", () => {
  for (const name of ["Villainous", "villainous", "  VILLAINOUS ", "Vilão", "vilao", "Vilanesco", "Malvado"]) {
    assert.equal(isVillainTag(name), true, name);
  }
  for (const name of ["Heroic", "Villain", "Vilania", "", null, undefined, "Villainous Plot"]) {
    assert.equal(isVillainTag(name), false, String(name));
  }
  assert.ok(VILLAIN_TAGS.includes("villainous"));
});

test("hasVillainTag olha a lista de tags do personagem", () => {
  assert.equal(hasVillainTag(["Heroic", "Villainous"]), true);
  assert.equal(hasVillainTag(["Heroic", "Rich"]), false);
  assert.equal(hasVillainTag([]), false);
  assert.equal(hasVillainTag(undefined), false);
});

test("plain tira acento, caixa e espaços repetidos", () => {
  assert.equal(plain("  Ordem   NEGRA "), "ordem negra");
  assert.equal(plain("Vilão"), "vilao");
  assert.equal(plain(null), "");
});

/* -------------------------------------------- */
/*  Pontos por Rank                             */
/* -------------------------------------------- */

test("o vilão tem até 1 ponto por Rank (Thanos, Rank 6, até 6)", () => {
  assert.equal(maxPoints(6), 6);
  assert.equal(maxPoints(1), 1);
  assert.equal(maxPoints(0), 0);
  assert.equal(maxPoints(-3), 0);
  assert.equal(maxPoints(9), 6, "o Rank do jogo acaba no 6");
  assert.equal(maxPoints("4"), 4);
  assert.equal(maxPoints("x"), 0);
});

test("clampPoints mantém os pontos entre 0 e o máximo do Rank", () => {
  assert.equal(clampPoints(9, 4), 4);
  assert.equal(clampPoints(-2, 4), 0);
  assert.equal(clampPoints("3", 4), 3);
  assert.equal(clampPoints(2.9, 4), 2);
  assert.equal(clampPoints(undefined, 4), 0);
});

test("teamKey junta nomes iguais de equipe e deixa a equipe vazia vazia", () => {
  assert.equal(teamKey("Ordem Negra"), teamKey("  ordem negra "));
  assert.equal(teamKey("Ordem Negra"), teamKey("ORDEM NEGRA"));
  assert.equal(teamKey(""), "");
  assert.equal(teamKey(undefined), "");
});

/* -------------------------------------------- */
/*  Inconsciente                                */
/* -------------------------------------------- */

test("vilão inconsciente ou morto não usa pontos; os outros estados deixam usar", () => {
  assert.deepEqual([...DOWN_CONDITIONS].sort(), ["killed", "unconscious"]);
  assert.equal(canUsePoints(["unconscious"]), false);
  assert.equal(canUsePoints(new Set(["killed"])), false);
  assert.equal(canUsePoints(["demoralized", "prone", "stunned"]), true);
  assert.equal(canUsePoints([]), true);
  assert.equal(canUsePoints(undefined), true);
});

/* -------------------------------------------- */
/*  Quem paga o gasto                           */
/* -------------------------------------------- */

test("sem equipe, o vilão paga só com os pontos dele", () => {
  const plan = planSpend({ cost: 2, spender: villain("a", 3) });
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.parts, [{ id: "a", name: "A", take: 2 }]);
  assert.equal(plan.pooled, false);
});

test("pontos de menos: falta o que falta e nada é descontado", () => {
  const plan = planSpend({ cost: 4, spender: villain("a", 1) });
  assert.equal(plan.ok, false);
  assert.equal(plan.reason, "short");
  assert.equal(plan.missing, 3);
  assert.equal(plan.have, 1);
});

test("a equipe junta os pontos: primeiro os de quem gasta, depois os de quem tem mais", () => {
  const spender = villain("thanos", 1, { team: "Ordem Negra" });
  const others = [villain("maw", 2, { team: "Ordem Negra" }), villain("corvus", 3, { team: "ordem negra" }), villain("proxima", 1, { team: "Ordem Negra" })];
  const plan = planSpend({ cost: 6, spender, others });
  assert.equal(plan.ok, true);
  assert.deepEqual(
    plan.parts.map((p) => [p.id, p.take]),
    [
      ["thanos", 1],
      ["corvus", 3],
      ["maw", 2],
    ]
  );
  assert.equal(plan.pooled, true);
  assert.equal(
    plan.parts.reduce((sum, p) => sum + p.take, 0),
    6
  );
});

test("a equipe só paga o que falta: os pontos do próprio vilão vêm primeiro e param no custo", () => {
  const spender = villain("a", 5, { team: "T" });
  const plan = planSpend({ cost: 2, spender, others: [villain("b", 4, { team: "T" })] });
  assert.deepEqual(plan.parts, [{ id: "a", name: "A", take: 2 }]);
  assert.equal(plan.pooled, false);
});

test("empate de pontos: o nome decide a ordem, sempre igual", () => {
  const spender = villain("a", 0, { team: "T" });
  const others = [villain("zeta", 2, { team: "T" }), villain("alfa", 2, { team: "T" })];
  const plan = planSpend({ cost: 3, spender, others });
  assert.deepEqual(
    plan.parts.map((p) => [p.name, p.take]),
    [
      ["ALFA", 2],
      ["ZETA", 1],
    ]
  );
});

test("aliado de outra equipe, sem tag, inconsciente ou sem pontos não entra na conta", () => {
  const spender = villain("a", 1, { team: "T" });
  const others = [
    villain("outra", 5, { team: "Outra" }),
    villain("semequipe", 5, { team: "" }),
    villain("caido", 5, { team: "T", able: false }),
    villain("heroi", 5, { team: "T", villain: false }),
    villain("zerado", 0, { team: "T" }),
  ];
  const plan = planSpend({ cost: 2, spender, others });
  assert.equal(plan.ok, false);
  assert.equal(plan.reason, "short");
  assert.equal(plan.missing, 1);
});

test("com 'juntar' desligado, a equipe não paga", () => {
  const spender = villain("a", 1, { team: "T" });
  const plan = planSpend({ cost: 2, spender, others: [villain("b", 4, { team: "T" })], pooled: false });
  assert.equal(plan.ok, false);
  assert.equal(plan.reason, "short");
});

test("equipe vazia não junta com ninguém (mesmo que o outro também esteja sem equipe)", () => {
  const plan = planSpend({ cost: 2, spender: villain("a", 1), others: [villain("b", 4)] });
  assert.equal(plan.ok, false);
});

test("quem gasta precisa ser vilão e estar de pé", () => {
  assert.deepEqual(planSpend({ cost: 1, spender: villain("a", 3, { villain: false }) }), { ok: false, reason: "notVillain" });
  assert.deepEqual(planSpend({ cost: 1, spender: villain("a", 3, { able: false }) }), { ok: false, reason: "down" });
  assert.deepEqual(planSpend({ cost: 1, spender: null }), { ok: false, reason: "notVillain" });
});

test("o vilão inconsciente também não consegue gastar os pontos dos aliados", () => {
  const down = villain("a", 0, { team: "T", able: false });
  assert.equal(planSpend({ cost: 1, spender: down, others: [villain("b", 4, { team: "T" })] }).reason, "down");
});

test("custo inválido é recusado", () => {
  for (const cost of [0, -1, "x", undefined]) {
    assert.equal(planSpend({ cost, spender: villain("a", 3) }).reason, "cost", String(cost));
  }
});

test("quem gasta não se paga duas vezes, mesmo se aparecer na lista dos outros", () => {
  const spender = villain("a", 1, { team: "T" });
  const plan = planSpend({ cost: 2, spender, others: [spender, villain("b", 1, { team: "T" })] });
  assert.deepEqual(
    plan.parts.map((p) => [p.id, p.take]),
    [
      ["a", 1],
      ["b", 1],
    ]
  );
});

/* -------------------------------------------- */
/*  Pontos disponíveis e menu                   */
/* -------------------------------------------- */

test("availablePoints soma os do vilão e, com equipe junta, os dos aliados em pé", () => {
  const spender = villain("a", 1, { team: "T" });
  const others = [villain("b", 2, { team: "T" }), villain("c", 3, { team: "T", able: false }), villain("d", 4, { team: "X" })];
  assert.equal(availablePoints({ spender, others }), 3);
  assert.equal(availablePoints({ spender, others, pooled: false }), 1);
  assert.equal(availablePoints({ spender: villain("a", 4, { villain: false }), others }), 0);
  assert.equal(availablePoints({ spender: villain("a", 4, { able: false }), others }), 0);
  assert.equal(availablePoints({ spender: villain("a", -2) }), 0, "pontos negativos não existem");
});

test("affordableEffects marca o que cabe nos pontos", () => {
  const rows = affordableEffects(3);
  assert.deepEqual(
    rows.filter((r) => r.affordable).map((r) => r.id),
    ["trouble", "edge", "reaction", "action", "recovery", "marvel"]
  );
  assert.equal(affordableEffects(0).every((r) => !r.affordable), true);
  assert.equal(affordableEffects(6).every((r) => r.affordable), true);
});

test("effectNeeds: quais efeitos pedem reserva, condição ou alvo", () => {
  assert.deepEqual(effectNeeds("recovery"), { pool: true, condition: true, target: false });
  assert.deepEqual(effectNeeds("refill"), { pool: true, condition: false, target: false });
  assert.deepEqual(effectNeeds("trouble"), { pool: false, condition: false, target: true });
  for (const id of ["edge", "reaction", "action", "marvel", "reset"]) assert.deepEqual(effectNeeds(id), { pool: false, condition: false, target: false }, id);
});

test("normalizePool aceita Saúde e Foco; o resto vira Saúde", () => {
  assert.deepEqual([...PLOT_POOLS], ["health", "focus"]);
  assert.equal(normalizePool("focus"), "focus");
  assert.equal(normalizePool("karma"), "health");
  assert.equal(normalizePool(undefined), "health");
});
