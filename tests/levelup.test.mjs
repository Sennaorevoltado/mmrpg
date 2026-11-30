/**
 * Assistente de construção ("Subir de Rank"): rascunho, conferência, listas e o que a confirmação grava.
 * Só regras puras: o Foundry de verdade não roda aqui.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadSystem } from "./support/load-system.mjs";

await loadSystem();

const L = await import("../module/helpers/levelup.mjs");

const ABILITIES = { mle: 0, agl: 0, res: 0, vig: 0, ego: 0, log: 0 };

/** Ficha vazia, como um personagem novo. */
const emptyState = (over = {}) => ({
  rank: 1,
  abilities: { ...ABILITIES },
  powers: [],
  traits: [],
  tags: [],
  origins: [],
  occupations: [],
  powerTraitSwaps: 0,
  extraPoints: 0,
  ...over,
});

const power = (id, name, system = {}) => ({ id, name, system: { powerSet: "Basic", ...system } });
const world = (over = {}) => ({
  powers: [
    power("p1", "Super-Força 1", { powerSet: "Super-Strength" }),
    power("p2", "Super-Força 2", { powerSet: "Super-Strength", prereqPowers: ["Super-Força 1"] }),
    power("p3", "Voo 1", { powerSet: "Flight" }),
    power("p4", "Telepatia Básica", { powerSet: "Telepathy", prereqTags: ["Mental"] }),
    power("p5", "Destino Cósmico", { powerSet: "Narrative", narrative: true }),
    power("p6", "Golpe", { powerSet: "Martial Arts" }),
    power("p7", "Raio", { powerSet: "Energy Projection", minRank: 3 }),
  ],
  traits: [
    { id: "t1", name: "Durão", system: {} },
    { id: "t2", name: "Rápido", system: {} },
  ],
  tags: [
    { id: "g1", name: "Mental", system: {} },
    { id: "g2", name: "Urbano", system: {} },
  ],
  origins: [{ id: "o1", name: "Mutação", system: { traits: ["Durão"], tags: [{ name: "Urbano" }], powers: ["Voo 1"] } }],
  occupations: [{ id: "c1", name: "Detetive", system: { tags: ["Mental"], traits: [], powers: [] } }],
  ...over,
});

/* -------------------------------------------- */
/*  Trava                                       */
/* -------------------------------------------- */

test("só personagem sem edição livre fica travado; NPC nunca", () => {
  assert.equal(L.isBuildLocked({ type: "character", system: { freeEdit: false } }), true);
  assert.equal(L.isBuildLocked({ type: "character", system: { freeEdit: true } }), false);
  assert.equal(L.isBuildLocked({ type: "npc", system: { freeEdit: false } }), false);
  assert.equal(L.isBuildLocked(null), false);
});

/* -------------------------------------------- */
/*  Rank sugerido e rascunho                    */
/* -------------------------------------------- */

test("personagem novo: o Rank sugerido é o atual (falta construir) e a ficha é 'vazia'", () => {
  const state = emptyState();
  assert.equal(L.suggestedRank(state), 1);
  assert.equal(L.isEmptyBuild(state), true);
  assert.equal(L.isEmptyBuild(emptyState({ origins: ["Mutação"] })), false);
});

test("construção completa sugere o próximo Rank (no máximo 6)", () => {
  const full = emptyState({
    rank: 1,
    abilities: { mle: 3, agl: 2, res: 0, vig: 0, ego: 0, log: 0 },
    powers: [1, 2, 3, 4].map((n) => ({ name: `P${n}`, system: { powerSet: "Basic" } })),
    traits: [{ name: "Durão" }],
  });
  assert.equal(L.suggestedRank(full), 2);
  assert.equal(L.suggestedRank({ ...full, rank: 6, abilities: { mle: 30, agl: 0, res: 0, vig: 0, ego: 0, log: 0 }, powers: Array.from({ length: 24 }, (_, i) => ({ name: `P${i}`, system: { powerSet: "Basic" } })), traits: Array.from({ length: 6 }, (_, i) => ({ name: `T${i}` })) }), 6);
});

test("o rascunho começa igual à ficha e o Rank nunca fica abaixo do atual", () => {
  const state = emptyState({ rank: 3, abilities: { ...ABILITIES, mle: 4 } });
  const draft = L.newDraft(state, { rank: 2 });
  assert.equal(draft.targetRank, 3);
  assert.deepEqual(draft.abilities, state.abilities);
  assert.deepEqual([draft.powers, draft.traits, draft.tags, draft.origin, draft.occupation], [[], [], [], null, null]);
  assert.equal(L.setTargetRank(state, draft, 5).targetRank, 5);
  assert.equal(L.setTargetRank(state, draft, 9).targetRank, 6);
  assert.equal(L.setTargetRank(state, draft, 1).targetRank, 3);
});

test("atributo: teto de 3 + Rank, piso de -3, e valor já acima do teto não é cortado", () => {
  const state = emptyState();
  let draft = L.newDraft(state);
  assert.equal(L.setAbility(draft, "mle", 99).abilities.mle, 4, "Rank 1: teto 4");
  assert.equal(L.setAbility(draft, "mle", -9).abilities.mle, -3);
  assert.equal(L.setAbility(draft, "mle", "abc").abilities.mle, 0, "lixo mantém o valor");
  assert.equal(L.adjustAbility(draft, "agl", 2).abilities.agl, 2);
  assert.equal(L.adjustAbility(L.adjustAbility(draft, "agl", 2), "agl", -5).abilities.agl, -3);
  draft = L.setTargetRank(state, draft, 3);
  assert.equal(L.setAbility(draft, "mle", 99).abilities.mle, 6, "Rank 3: teto 6");
  const high = { ...draft, abilities: { ...draft.abilities, res: 9 } };
  assert.equal(L.setAbility(high, "res", 20).abilities.res, 9, "não sobe além, mas também não corta o que já estava");
  assert.equal(L.setAbility(high, "res", 8).abilities.res, 8, "descer é livre");
  assert.equal(L.setAbility(draft, "xyz", 3), draft, "atributo desconhecido não muda nada");
});

test("marcar e desmarcar escolhas; origem e ocupação por id", () => {
  let draft = L.newDraft(emptyState());
  draft = L.togglePick(draft, "powers", "p1");
  draft = L.togglePick(draft, "powers", "p3");
  assert.deepEqual(draft.powers, ["p1", "p3"]);
  draft = L.togglePick(draft, "powers", "p1");
  assert.deepEqual(draft.powers, ["p3"]);
  assert.equal(L.togglePick(draft, "armas", "x"), draft);
  draft = L.setBackground(draft, "origin", "o1");
  assert.equal(draft.origin, "o1");
  assert.equal(L.setBackground(draft, "origin", "").origin, null);
  assert.equal(L.setBackground(draft, "foo", "x"), draft);
});

/* -------------------------------------------- */
/*  Conferência                                 */
/* -------------------------------------------- */

test("pontos: 5 por Rank; passar dos pontos trava, sobrar só avisa", () => {
  const state = emptyState();
  const w = world();
  let draft = L.newDraft(state);
  let report = L.previewReport(state, w, draft);
  assert.equal(report.points.allowed, 5);
  assert.deepEqual(L.remaining(report), { points: 5, powers: 4, traits: 1 });
  assert.equal(L.canFinish(state, w, draft), true, "sobrar pontos não trava");

  draft = L.setAbility(L.setAbility(draft, "mle", 4), "agl", 4);
  assert.equal(L.previewReport(state, w, draft).points.left, -3);
  assert.equal(L.canFinish(state, w, draft), false, "gastar além trava");
  assert.ok(L.blockingProblems(L.previewReport(state, w, draft), L.previewReport(state, w, L.newDraft(state))).some((p) => p.code === "pointsOver"));
});

test("poderes: 4 por Rank; o quinto trava", () => {
  const state = emptyState();
  const w = world({ powers: Array.from({ length: 5 }, (_, i) => power(`b${i}`, `Básico ${i}`)) });
  let draft = L.newDraft(state);
  for (let i = 0; i < 4; i++) draft = L.togglePick(draft, "powers", `b${i}`);
  assert.equal(L.canFinish(state, w, draft), true);
  assert.equal(L.remaining(L.previewReport(state, w, draft)).powers, 0);
  draft = L.togglePick(draft, "powers", "b4");
  assert.equal(L.canFinish(state, w, draft), false);
  assert.equal(L.remaining(L.previewReport(state, w, draft)).powers, -1);
});

test("subir de Rank dá +5 pontos, +4 poderes e +1 traço sobre o que já existe", () => {
  const state = emptyState({
    rank: 1,
    abilities: { mle: 3, agl: 2, res: 0, vig: 0, ego: 0, log: 0 },
    powers: [1, 2, 3, 4].map((n) => ({ name: `P${n}`, system: { powerSet: "Basic" } })),
    traits: [{ name: "Durão" }],
  });
  const draft = L.newDraft(state, { rank: 2 });
  assert.equal(draft.targetRank, 2);
  assert.deepEqual(L.remaining(L.previewReport(state, world(), draft)), { points: 5, powers: 4, traits: 1 });
});

test("pré-requisitos contam o que está no rascunho; o poder 2 só vale com o 1 já tido ou escolhido", () => {
  const state = emptyState();
  const w = world();
  let draft = L.newDraft(state);
  let rows = Object.fromEntries(L.powerRows(state, w, draft).map((r) => [r.id, r]));
  assert.equal(rows.p1.status, "ok");
  assert.equal(rows.p2.status, "blocked");
  assert.deepEqual(rows.p2.missing, [{ kind: "power", value: "Super-Força 1" }]);
  assert.equal(rows.p5.status, "narrative");

  draft = L.togglePick(draft, "powers", "p1");
  rows = Object.fromEntries(L.powerRows(state, w, draft).map((r) => [r.id, r]));
  assert.equal(rows.p1.status, "picked");
  assert.equal(rows.p2.status, "ok", "o 1 está no rascunho");

  draft = L.togglePick(draft, "powers", "p2");
  assert.equal(L.canFinish(state, w, draft), true);
  draft = L.togglePick(draft, "powers", "p1");
  assert.equal(L.canFinish(state, w, draft), false, "tirar o 1 deixa o 2 sem pré-requisito");
});

test("poder de Rank mais alto só abre quando o Rank de destino chega lá", () => {
  const state = emptyState();
  const w = world();
  const draft = L.newDraft(state);
  const status = (d) => L.powerRows(state, w, d).find((r) => r.id === "p7").status;
  assert.equal(status(draft), "blocked");
  assert.equal(status(L.setTargetRank(state, draft, 3)), "ok");
});

test("poderes que a origem concede aparecem como já tidos e não gastam escolha", () => {
  const state = emptyState();
  const w = world();
  let draft = L.setBackground(L.newDraft(state), "origin", "o1");
  const rows = Object.fromEntries(L.powerRows(state, w, draft).map((r) => [r.id, r]));
  assert.equal(rows.p3.status, "have", "Voo 1 vem da origem");
  assert.equal(L.remaining(L.previewReport(state, w, draft)).powers, 4, "e não gasta as 4 escolhas");
  assert.equal(L.remaining(L.previewReport(state, w, draft)).traits, 1, "o traço da origem também é de graça");
});

test("tags da origem e da ocupação liberam pré-requisitos de tag", () => {
  const state = emptyState();
  const w = world();
  let draft = L.newDraft(state);
  assert.equal(L.powerRows(state, w, draft).find((r) => r.id === "p4").status, "blocked");
  draft = L.setBackground(draft, "occupation", "c1");
  assert.equal(L.powerRows(state, w, draft).find((r) => r.id === "p4").status, "ok", "Detetive dá a tag Mental");
  const tagRows = L.simpleRows(state, w, draft, "tags");
  assert.equal(tagRows.find((r) => r.id === "g1").status, "have", "a tag da ocupação já está na lista como tida");
  assert.equal(tagRows.find((r) => r.id === "g2").status, "ok");
  draft = L.togglePick(draft, "tags", "g2");
  assert.equal(L.simpleRows(state, w, draft, "tags").find((r) => r.id === "g2").status, "picked");
});

test("traço: 1 por Rank; o segundo trava, a menos que se troque um poder por traço", () => {
  const w = world();
  let draft = L.togglePick(L.togglePick(L.newDraft(emptyState()), "traits", "t1"), "traits", "t2");
  assert.equal(L.canFinish(emptyState(), w, draft), false);
  const swapped = emptyState({ powerTraitSwaps: 1 });
  draft = L.togglePick(L.togglePick(L.newDraft(swapped), "traits", "t1"), "traits", "t2");
  assert.equal(L.canFinish(swapped, w, draft), true);
});

test("um erro que a ficha já tinha não prende o personagem; um novo prende", () => {
  // Já tinha Super-Força 2 sem a 1 (pré-requisito antigo faltando).
  const state = emptyState({ powers: [{ name: "Super-Força 2", system: { powerSet: "Super-Strength", prereqPowers: ["Super-Força 1"] } }] });
  const w = world();
  const draft = L.newDraft(state, { rank: 2 });
  assert.equal(L.canFinish(state, w, draft), true, "o problema antigo não conta");
  // Um poder novo com pré-requisito faltando trava.
  const bad = L.togglePick(draft, "powers", "p4");
  assert.equal(L.canFinish(state, w, bad), false);
});

/* -------------------------------------------- */
/*  O que a confirmação faz                     */
/* -------------------------------------------- */

test("draftChanges e hasChanges mostram o que muda", () => {
  const state = emptyState();
  const w = world();
  const none = L.draftChanges(state, w, L.newDraft(state));
  assert.equal(L.hasChanges(none), false);

  let draft = L.setBackground(L.newDraft(state), "origin", "o1");
  draft = L.setAbility(draft, "mle", 3);
  draft = L.togglePick(draft, "powers", "p1");
  draft = L.togglePick(draft, "traits", "t2");
  const changes = L.draftChanges(state, w, draft);
  assert.deepEqual(changes.abilities, [{ key: "mle", from: 0, to: 3 }]);
  assert.deepEqual(changes.powers, ["Super-Força 1"]);
  assert.deepEqual(changes.traits, ["Rápido"]);
  assert.equal(changes.origin, "Mutação");
  assert.deepEqual(changes.grants.powers, ["Voo 1"]);
  assert.deepEqual(changes.grants.traits, ["Durão"]);
  assert.deepEqual(changes.grants.tags, ["Urbano"]);
  assert.equal(L.hasChanges(changes), true);
});

test("itemsToAdd põe origem e ocupação antes do resto; actorUpdates só grava o que mudou", () => {
  const state = emptyState({ rank: 2, abilities: { ...ABILITIES, mle: 3 } });
  let draft = L.setTargetRank(state, L.newDraft(state), 3);
  draft = L.setBackground(L.setBackground(draft, "occupation", "c1"), "origin", "o1");
  draft = L.togglePick(L.togglePick(L.togglePick(draft, "tags", "g1"), "traits", "t1"), "powers", "p1");
  assert.deepEqual(L.itemsToAdd(draft), ["o1", "c1", "p1", "t1", "g1"]);

  draft = L.setAbility(L.setAbility(draft, "agl", 4), "mle", 3);
  assert.deepEqual(L.actorUpdates(state, draft), { "system.attributes.rank.value": 3, "system.abilities.agl.value": 4 });
  assert.deepEqual(L.actorUpdates(state, L.newDraft(state, { rank: 2 })), {});
});

test("grantedNames lê strings, strings com nota e objetos", () => {
  assert.deepEqual(L.grantedNames({ system: { powers: ["Voo 1", "Elemental Blast (Energy)", { name: "Raio" }], traits: [], tags: null } }), {
    powers: ["Voo 1", "Elemental Blast", "Raio"],
    traits: [],
    tags: [],
  });
  assert.deepEqual(L.grantedNames(null), { powers: [], traits: [], tags: [] });
});
