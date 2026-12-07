/**
 * Construtor de Personagem ("Subir de Rank"): rascunho, conferência, listas e o que a confirmação grava.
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
  name: "Novato",
  img: "icons/svg/mystery-man.svg",
  highConcept: "",
  rank: 1,
  rankCap: 6,
  abilities: { ...ABILITIES },
  powers: [],
  traits: [],
  tags: [],
  origins: [],
  occupations: [],
  powerTraitSwaps: 0,
  powerPointSwaps: 0,
  extraPoints: 0,
  personal: { realname: "", gender: "", size: "average", height: "", weight: "", eyes: "", hair: "", distinguishingFeatures: "", teams: "", base: "", personality: "", history: "" },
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
    { id: "t3", name: "Extraordinary Origin", system: {} },
    { id: "t4", name: "Extra Occupation", system: {} },
  ],
  tags: [
    { id: "g1", name: "Mental", system: {} },
    { id: "g2", name: "Urbano", system: {} },
  ],
  origins: [
    { id: "o1", name: "Mutação", system: { traits: ["Durão"], tags: [{ name: "Urbano" }], powers: ["Voo 1"] } },
    { id: "o2", name: "Treinamento Especial", system: {} },
  ],
  occupations: [
    { id: "c1", name: "Detetive", system: { tags: ["Mental"], traits: [], powers: [] } },
    { id: "c2", name: "Estudante", system: {} },
  ],
  ...over,
});

/** Escolhe uma origem ou ocupação do mundo de teste. */
const pickBackground = (state, w, draft, kind, id) => L.toggleBackground(state, w, draft, kind, id);

/* -------------------------------------------- */
/*  Passos                                      */
/* -------------------------------------------- */

test("são oito passos, na ordem do construtor do livro", () => {
  assert.deepEqual([...L.WIZARD_STEPS], ["concept", "origin", "occupation", "traits", "abilities", "powers", "personal", "review"]);
  assert.deepEqual([...L.PERSONAL_FIELDS], ["realname", "gender", "size", "height", "weight", "eyes", "hair", "distinguishingFeatures", "teams", "base", "personality", "history"]);
  assert.deepEqual([...L.RICH_PERSONAL_FIELDS], ["distinguishingFeatures", "personality", "history"]);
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

test("construção completa sugere o próximo Rank (no máximo 6, e nunca além do teto de Rank do personagem)", () => {
  const full = emptyState({
    rank: 1,
    abilities: { mle: 3, agl: 2, res: 0, vig: 0, ego: 0, log: 0 },
    powers: [1, 2, 3, 4].map((n) => ({ name: `P${n}`, system: { powerSet: "Basic" } })),
    traits: [{ name: "Durão" }],
  });
  assert.equal(L.suggestedRank(full), 2);
  assert.equal(L.suggestedRank({ ...full, rankCap: 1 }), 1, "o teto de Rank 1 não deixa sugerir o 2");
  assert.equal(L.suggestedRank({ ...full, rank: 6, abilities: { mle: 30, agl: 0, res: 0, vig: 0, ego: 0, log: 0 }, powers: Array.from({ length: 24 }, (_, i) => ({ name: `P${i}`, system: { powerSet: "Basic" } })), traits: Array.from({ length: 6 }, (_, i) => ({ name: `T${i}` })) }), 6);
});

test("o rascunho começa igual à ficha e o Rank nunca fica abaixo do atual", () => {
  const state = emptyState({ rank: 3, abilities: { ...ABILITIES, mle: 4 }, highConcept: "Herói do bairro" });
  const draft = L.newDraft(state, { rank: 2 });
  assert.equal(draft.targetRank, 3);
  assert.equal(draft.rankCap, 6);
  assert.equal(draft.name, "Novato");
  assert.equal(draft.highConcept, "Herói do bairro");
  assert.deepEqual(draft.abilities, state.abilities);
  assert.deepEqual(draft.personal, state.personal);
  assert.deepEqual([draft.powers, draft.traits, draft.tags, draft.origins, draft.occupations], [[], [], [], [], []]);
  assert.equal(L.setTargetRank(state, draft, 5).targetRank, 5);
  assert.equal(L.setTargetRank(state, draft, 9).targetRank, 6);
  assert.equal(L.setTargetRank(state, draft, 1).targetRank, 3);
});

test("o teto de Rank corta o Rank de destino e nunca fica abaixo do Rank atual", () => {
  const state = emptyState({ rank: 2 });
  let draft = L.newDraft(state);
  assert.equal(L.setTargetRank(state, draft, 6).targetRank, 6);
  draft = L.setRankCap(state, L.setTargetRank(state, draft, 6), 4);
  assert.equal(draft.rankCap, 4);
  assert.equal(draft.targetRank, 4, "o Rank de destino desce junto");
  assert.equal(L.setTargetRank(state, draft, 6).targetRank, 4, "e não passa do teto");
  assert.equal(L.setRankCap(state, draft, 1).rankCap, 2, "o teto nunca fica abaixo do Rank atual");
  assert.equal(L.setRankCap(state, draft, 99).rankCap, 6);
  assert.equal(L.newDraft(emptyState({ rank: 2, rankCap: 4 })).rankCap, 4);
  assert.equal(L.newDraft(emptyState({ rank: 2, rankCap: 4 }), { rank: 6 }).targetRank, 4);
});

test("conceito, imagem e dados pessoais: só os campos conhecidos mudam, com o texto aparado", () => {
  const draft = L.newDraft(emptyState());
  assert.equal(L.setConcept(draft, "name", "  Aranha  ").name, "Aranha");
  assert.equal(L.setConcept(draft, "highConcept", "Estudante com reflexos").highConcept, "Estudante com reflexos");
  assert.equal(L.setConcept(draft, "outro", "x"), draft);
  assert.equal(L.setImage(draft, " img/aranha.webp ").img, "img/aranha.webp");
  assert.equal(L.setPersonal(draft, "eyes", " Castanhos ").personal.eyes, "Castanhos");
  assert.equal(L.setPersonal(draft, "history", "  Mordido por uma aranha.\r\nVirou herói.  ").personal.history, "Mordido por uma aranha.\nVirou herói.", "a história guarda as quebras de linha");
  assert.equal(L.setPersonal(draft, "outro", "x"), draft);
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

test("marcar e desmarcar escolhas de poder, traço e tag", () => {
  let draft = L.newDraft(emptyState());
  draft = L.togglePick(draft, "powers", "p1");
  draft = L.togglePick(draft, "powers", "p3");
  assert.deepEqual(draft.powers, ["p1", "p3"]);
  draft = L.togglePick(draft, "powers", "p1");
  assert.deepEqual(draft.powers, ["p3"]);
  assert.equal(L.togglePick(draft, "armas", "x"), draft);
  assert.equal(L.togglePick(draft, "origins", "o1"), draft, "origem e ocupação têm a própria função");
});

test("origem e ocupação: uma por ficha, e a nova troca a anterior", () => {
  const state = emptyState();
  const w = world();
  let draft = pickBackground(state, w, L.newDraft(state), "origin", "o1");
  assert.deepEqual(draft.origins, ["o1"]);
  draft = pickBackground(state, w, draft, "origin", "o2");
  assert.deepEqual(draft.origins, ["o2"], "com lugar para uma só, a nova troca a anterior");
  draft = pickBackground(state, w, draft, "origin", "o2");
  assert.deepEqual(draft.origins, [], "marcar de novo tira");
  draft = pickBackground(state, w, draft, "occupation", "c1");
  assert.deepEqual(draft.occupations, ["c1"]);
  assert.equal(pickBackground(state, w, draft, "foo", "x"), draft);
  assert.equal(pickBackground(state, w, draft, "origin", ""), draft);
});

test("a ficha que já tem a origem não ganha outra, a menos que tenha o traço Extraordinary Origin", () => {
  const w = world();
  const has = emptyState({ origins: ["Mutação"] });
  assert.equal(L.backgroundRoom(has, w, L.newDraft(has), "origin"), 0);
  assert.deepEqual(pickBackground(has, w, L.newDraft(has), "origin", "o2").origins, [], "sem lugar, nada muda");

  const extra = emptyState({ origins: ["Mutação"], traits: [{ name: "Extraordinary Origin" }] });
  assert.equal(L.backgroundRoom(extra, w, L.newDraft(extra), "origin"), 1);
  assert.deepEqual(pickBackground(extra, w, L.newDraft(extra), "origin", "o2").origins, ["o2"]);
  assert.equal(L.backgroundRoom(extra, w, L.newDraft(extra), "occupation"), 1, "a ocupação continua com uma vaga");
});

test("o traço escolhido no rascunho (Extraordinary Origin ou Extra Occupation) já abre a vaga extra", () => {
  const state = emptyState();
  const w = world();
  let draft = L.togglePick(L.newDraft(state), "traits", "t3");
  assert.equal(L.backgroundRoom(state, w, draft, "origin"), 2);
  assert.equal(L.backgroundRoom(state, w, draft, "occupation"), 1);
  draft = pickBackground(state, w, draft, "origin", "o1");
  draft = pickBackground(state, w, draft, "origin", "o2");
  assert.deepEqual(draft.origins, ["o1", "o2"]);

  // Tirar o traço deixa as duas origens escolhidas: a conferência avisa (a ficha não deixa passar do limite).
  draft = L.togglePick(draft, "traits", "t3");
  assert.ok(L.previewReport(state, w, draft).problems.some((p) => p.code === "originsOver"));
  assert.equal(L.canFinish(state, w, draft), true, "o aviso de origem a mais não trava a ficha antiga, mas aparece na revisão");

  draft = L.togglePick(L.newDraft(state), "traits", "t4");
  assert.equal(L.backgroundRoom(state, w, draft, "occupation"), 2);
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
  assert.equal(L.previewReport(state, w, draft).powers.used, 2);
  draft = L.togglePick(draft, "powers", "p1");
  // Sem o 1 na lista, o 2 traz o 1 (como nas fichas do livro) e continua gastando as duas escolhas.
  assert.equal(L.previewReport(state, w, draft).powers.used, 2, "o nível 1 implícito também gasta escolha");
  assert.equal(L.canFinish(state, w, draft), true);
});

test("quem já tem o nível maior de um poder numerado vê os de baixo como já tidos", () => {
  const state = { ...emptyState(), powers: [{ name: "Super-Força 2", system: { powerSet: "Super-Strength" }, granted: false }] };
  const rows = Object.fromEntries(L.powerRows(state, world(), L.newDraft(state)).map((r) => [r.id, r]));
  assert.equal(rows.p1.status, "have");
  assert.equal(rows.p2.status, "have");
});

test("poder de Rank mais alto só abre quando o Rank de destino chega lá", () => {
  const state = emptyState();
  const w = world();
  const draft = L.newDraft(state);
  const status = (d) => L.powerRows(state, w, d).find((r) => r.id === "p7").status;
  assert.equal(status(draft), "blocked");
  assert.equal(status(L.setTargetRank(state, draft, 3)), "ok");
});

test("poderes que a origem lista aparecem como já tidos e gastam escolha (Livro Básico, p. 51); traços não", () => {
  const state = emptyState();
  const w = world();
  const draft = pickBackground(state, w, L.newDraft(state), "origin", "o1");
  const rows = Object.fromEntries(L.powerRows(state, w, draft).map((r) => [r.id, r]));
  assert.equal(rows.p3.status, "have", "Voo 1 vem da origem");
  assert.equal(L.remaining(L.previewReport(state, w, draft)).powers, 3, "\"the powers listed here do not come for free\": gasta 1 das 4");
  assert.equal(L.remaining(L.previewReport(state, w, draft)).traits, 1, "o traço da origem é de graça");
});

test("poder que a ocupação concede não gasta escolha", () => {
  const state = emptyState();
  const w = world({ occupations: [{ id: "c9", name: "Piloto", system: { powers: ["Voo 1"] } }] });
  const draft = pickBackground(state, w, L.newDraft(state), "occupation", "c9");
  assert.equal(L.remaining(L.previewReport(state, w, draft)).powers, 4);
});

test("tags da origem e da ocupação liberam pré-requisitos de tag", () => {
  const state = emptyState();
  const w = world();
  let draft = L.newDraft(state);
  assert.equal(L.powerRows(state, w, draft).find((r) => r.id === "p4").status, "blocked");
  draft = pickBackground(state, w, draft, "occupation", "c1");
  assert.equal(L.powerRows(state, w, draft).find((r) => r.id === "p4").status, "ok", "Detetive dá a tag Mental");
  const tagRows = L.simpleRows(state, w, draft, "tags");
  assert.equal(tagRows.find((r) => r.id === "g1").status, "have", "a tag da ocupação já está na lista como tida");
  assert.equal(tagRows.find((r) => r.id === "g2").status, "ok");
  draft = L.togglePick(draft, "tags", "g2");
  assert.equal(L.simpleRows(state, w, draft, "tags").find((r) => r.id === "g2").status, "picked");
});

test("origens e ocupações do mundo: tida, escolhida, livre ou sem vaga, com o que cada uma concede", () => {
  const state = emptyState({ origins: ["Mutação"] });
  const w = world();
  let draft = L.newDraft(state);
  let rows = Object.fromEntries(L.backgroundRows(state, w, draft, "origin").map((r) => [r.id, r]));
  assert.equal(rows.o1.status, "have");
  assert.equal(rows.o2.status, "full", "a ficha já tem a origem que pode ter");
  assert.deepEqual(rows.o1.grants, { powers: ["Voo 1"], traits: ["Durão"], tags: ["Urbano"] });

  const occupations = Object.fromEntries(L.backgroundRows(state, w, draft, "occupation").map((r) => [r.id, r]));
  assert.equal(occupations.c1.status, "ok");
  draft = pickBackground(state, w, draft, "occupation", "c1");
  assert.equal(L.backgroundRows(state, w, draft, "occupation").find((r) => r.id === "c1").status, "picked");
  assert.deepEqual(L.backgroundRows(state, w, draft, "ferramenta"), []);
});

test("traço: 1 por Rank; o segundo trava, a menos que se troque um poder por traço", () => {
  const w = world();
  let draft = L.togglePick(L.togglePick(L.newDraft(emptyState()), "traits", "t1"), "traits", "t2");
  assert.equal(L.canFinish(emptyState(), w, draft), false);
  const swapped = emptyState({ powerTraitSwaps: 1 });
  draft = L.togglePick(L.togglePick(L.newDraft(swapped), "traits", "t1"), "traits", "t2");
  assert.equal(L.canFinish(swapped, w, draft), true);
});

test("trocar escolhas de poder: por traço ou por ponto de atributo, uma por uma, sem passar das escolhas do Rank", () => {
  const state = emptyState({ rank: 2 });
  const w = world();
  let draft = L.newDraft(state);
  draft = L.setSwaps(draft, "traits", 2);
  draft = L.setSwaps(draft, "points", 3);
  assert.deepEqual([draft.powerTraitSwaps, draft.powerPointSwaps], [2, 3]);

  const report = L.previewReport(state, w, draft);
  assert.equal(report.traits.allowed, 4, "2 do Rank + 2 trocados");
  assert.equal(report.points.allowed, 13, "10 do Rank + 3 trocados");
  assert.equal(report.powers.allowed, 3, "8 do Rank (+0 de bônus) menos 5 trocados");
  assert.equal(L.remaining(report).powers, 3);

  // O limite é o total de escolhas de poder do Rank de destino (4 por Rank), somando as duas trocas.
  assert.equal(L.setSwaps(draft, "points", 99).powerPointSwaps, 6);
  assert.equal(L.setSwaps(draft, "traits", 99).powerTraitSwaps, 5);
  assert.equal(L.setSwaps(draft, "traits", -4).powerTraitSwaps, 0);
  assert.equal(L.setSwaps(draft, "armas", 1), draft);

  // Gastar os pontos trocados na ficha é permitido; sem a troca, passa do limite.
  const spend = L.setAbility(L.setAbility(L.setAbility(L.setTargetRank(state, draft, 2), "mle", 4), "agl", 4), "res", 4);
  assert.equal(L.canFinish(state, w, spend), true);
  assert.equal(L.canFinish(state, w, L.setSwaps(spend, "points", 0)), false);
});

test("pontos extras de origem: de 0 a 60, entram no limite", () => {
  const state = emptyState();
  const w = world();
  let draft = L.setExtraPoints(L.newDraft(state), 4);
  assert.equal(draft.extraPoints, 4);
  assert.equal(L.previewReport(state, w, draft).points.allowed, 9);
  assert.equal(L.setExtraPoints(draft, -3).extraPoints, 0);
  assert.equal(L.setExtraPoints(draft, 99).extraPoints, 60);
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

  let draft = pickBackground(state, w, L.newDraft(state), "origin", "o1");
  draft = L.setAbility(draft, "mle", 3);
  draft = L.togglePick(draft, "powers", "p1");
  draft = L.togglePick(draft, "traits", "t2");
  const changes = L.draftChanges(state, w, draft);
  assert.deepEqual(changes.abilities, [{ key: "mle", from: 0, to: 3 }]);
  assert.deepEqual(changes.powers, ["Super-Força 1"]);
  assert.deepEqual(changes.traits, ["Rápido"]);
  assert.deepEqual(changes.origins, ["Mutação"]);
  assert.deepEqual(changes.occupations, []);
  assert.deepEqual(changes.grants.powers, ["Voo 1"]);
  assert.deepEqual(changes.grants.traits, ["Durão"]);
  assert.deepEqual(changes.grants.tags, ["Urbano"]);
  assert.equal(L.hasChanges(changes), true);
});

test("o nome, o conceito, a imagem, o teto de Rank, os dados pessoais e as trocas também contam como mudança", () => {
  const state = emptyState();
  const w = world();
  const changed = (fn) => L.hasChanges(L.draftChanges(state, w, fn(L.newDraft(state))));

  assert.equal(changed((d) => L.setConcept(d, "name", "Aranha")), true);
  assert.equal(changed((d) => L.setConcept(d, "highConcept", "Estudante com reflexos")), true);
  assert.equal(changed((d) => L.setImage(d, "img/novo.webp")), true);
  assert.equal(changed((d) => L.setRankCap(state, d, 4)), true);
  assert.equal(changed((d) => L.setPersonal(d, "eyes", "Verdes")), true);
  // As trocas de escolhas agora saem da conta sozinhas (settleSwaps): sozinhas não são mudança a gravar.
  assert.equal(changed((d) => L.setSwaps(d, "traits", 1)), false);
  assert.equal(changed((d) => L.setSwaps(d, "points", 1)), false);
  assert.equal(changed((d) => L.setExtraPoints(d, 2)), true);
  assert.equal(changed((d) => L.setConcept(d, "name", "Novato")), false, "o mesmo nome não é mudança");

  const changes = L.draftChanges(state, w, L.setPersonal(L.setSwaps(L.newDraft(state), "points", 2), "eyes", "Verdes"));
  assert.deepEqual(changes.personal, [{ key: "eyes", from: "", to: "Verdes" }]);
  assert.deepEqual(changes.swaps.points, { from: 0, to: 2 });
});

test("itemsToAdd põe origens e ocupações antes do resto; actorUpdates só grava o que mudou", () => {
  const state = emptyState({ rank: 2, abilities: { ...ABILITIES, mle: 3 } });
  const w = world();
  let draft = L.setTargetRank(state, L.newDraft(state), 3);
  draft = pickBackground(state, w, pickBackground(state, w, draft, "occupation", "c1"), "origin", "o1");
  draft = L.togglePick(L.togglePick(L.togglePick(draft, "tags", "g1"), "traits", "t1"), "powers", "p1");
  assert.deepEqual(L.itemsToAdd(draft), ["o1", "c1", "p1", "t1", "g1"]);

  draft = L.setAbility(L.setAbility(draft, "agl", 4), "mle", 3);
  assert.deepEqual(L.actorUpdates(state, draft), { "system.attributes.rank.value": 3, "system.abilities.agl.value": 4 });
  assert.deepEqual(L.actorUpdates(state, L.newDraft(state, { rank: 2 })), {});
});

test("actorUpdates grava também nome, imagem, conceito, teto de Rank, dados pessoais, trocas e pontos extras", () => {
  const state = emptyState();
  let draft = L.newDraft(state);
  draft = L.setConcept(L.setConcept(draft, "name", "Aranha"), "highConcept", "Estudante com reflexos");
  draft = L.setImage(draft, "img/aranha.webp");
  draft = L.setRankCap(state, draft, 4);
  draft = L.setPersonal(L.setPersonal(draft, "realname", "Miguel"), "base", "Brooklyn");
  draft = L.setSwaps(L.setSwaps(draft, "traits", 1), "points", 2);
  draft = L.setExtraPoints(draft, 3);
  assert.deepEqual(L.actorUpdates(state, draft), {
    name: "Aranha",
    img: "img/aranha.webp",
    "system.rankCap": 4,
    "system.highConcept": "Estudante com reflexos",
    "system.realname": "Miguel",
    "system.base": "Brooklyn",
    "system.powerTraitSwaps": 1,
    "system.powerPointSwaps": 2,
    "system.extraPoints": 3,
  });
});

test("grantedNames lê strings, strings com nota e objetos", () => {
  assert.deepEqual(L.grantedNames({ system: { powers: ["Voo 1", "Elemental Blast (Energy)", { name: "Raio" }], traits: [], tags: null } }), {
    powers: ["Voo 1", "Elemental Blast", "Raio"],
    traits: [],
    tags: [],
  });
  assert.deepEqual(L.grantedNames(null), { powers: [], traits: [], tags: [] });
});

/* -------------------------------------------- */
/*  Rascunho guardado                           */
/* -------------------------------------------- */

/** O que o navegador guarda: o rascunho passa por JSON (sem funções, sem referências). */
const stored = (draft) => JSON.parse(JSON.stringify(draft));

test("rascunho guardado: sem nada, ou com valor torto, volta um rascunho novo e nada é retomado", () => {
  const state = emptyState();
  const w = world();
  for (const saved of [undefined, null, "texto", 7, true, []]) {
    const back = L.sanitizeDraft(state, w, saved);
    assert.equal(back.restored, false, `valor guardado ${JSON.stringify(saved)}`);
    assert.equal(back.dropped, 0);
    assert.deepEqual(back.draft, L.newDraft(state));
  }
});

test("rascunho guardado: tudo o que a pessoa tinha escolhido volta igual quando ainda vale", () => {
  const state = emptyState();
  const w = world();
  let draft = L.newDraft(state, { rank: 3 });
  draft = L.setConcept(L.setConcept(draft, "name", "Aranha"), "highConcept", "Estudante com reflexos");
  draft = L.setImage(draft, "img/aranha.webp");
  draft = L.setRankCap(state, draft, 5);
  draft = L.setAbility(L.setAbility(draft, "mle", 3), "agl", 2);
  draft = L.togglePick(L.togglePick(draft, "powers", "p1"), "powers", "p3");
  draft = L.togglePick(L.togglePick(draft, "traits", "t1"), "tags", "g1");
  draft = pickBackground(state, w, draft, "origin", "o1");
  draft = pickBackground(state, w, draft, "occupation", "c1");
  draft = L.setPersonal(L.setPersonal(draft, "realname", "Miguel"), "base", "Brooklyn");
  draft = L.setSwaps(L.setSwaps(draft, "traits", 1), "points", 2);
  draft = L.setExtraPoints(draft, 3);

  const back = L.sanitizeDraft(state, w, stored(draft));
  assert.equal(back.restored, true);
  assert.equal(back.dropped, 0);
  assert.deepEqual(back.draft, draft, "o que volta é exatamente o que foi guardado");
  assert.ok(L.hasChanges(L.draftChanges(state, w, back.draft)), "e conta como mudança a gravar");
});

test("rascunho guardado: item que sumiu do mundo, repetido ou que a ficha já tem sai, e a conta diz quantos", () => {
  const state = emptyState({ powers: [{ name: "Voo 1" }], tags: ["Mental"], origins: ["Mutação"], occupations: ["Detetive"] });
  const w = world();
  const back = L.sanitizeDraft(state, w, {
    powers: ["p1", "p1", "p3", "nao-existe"], // repetido, já tem (Voo 1) e inexistente
    traits: ["t1", "t1"],
    tags: ["g1", "g2"], // g1 (Mental) a ficha já tem
    origins: ["o1", "o2"], // o1 (Mutação) a ficha já tem
    occupations: ["c1", "c2"], // c1 (Detetive) a ficha já tem
  });
  assert.equal(back.restored, true);
  assert.deepEqual(back.draft.powers, ["p1"]);
  assert.deepEqual(back.draft.traits, ["t1"]);
  assert.deepEqual(back.draft.tags, ["g2"]);
  assert.deepEqual(back.draft.origins, ["o2"]);
  assert.deepEqual(back.draft.occupations, ["c2"]);
  assert.equal(back.dropped, 7, "p1 repetido, Voo 1, inexistente, t1 repetido, g1, o1 e c1");
});

test("rascunho guardado: Rank, teto de Rank, atributos, trocas e pontos extras voltam para dentro dos limites de hoje", () => {
  const state = emptyState({ rank: 2, abilities: { ...ABILITIES, mle: 2 } });
  const w = world();
  const back = L.sanitizeDraft(state, w, {
    rankCap: 4,
    targetRank: 6, // passa do teto guardado
    abilities: { mle: 99, agl: -99, res: "x", vig: 1.9 },
    powerTraitSwaps: 99,
    powerPointSwaps: 99,
    extraPoints: 999,
  });
  assert.equal(back.draft.rankCap, 4);
  assert.equal(back.draft.targetRank, 4, "o Rank de destino não passa do teto");
  assert.equal(back.draft.abilities.mle, 3 + 4, "atributo no teto do Rank de destino (3 + Rank)");
  assert.equal(back.draft.abilities.agl, -3, "e nunca abaixo de −3");
  assert.equal(back.draft.abilities.res, 0, "texto sem sentido fica como a ficha está");
  assert.equal(back.draft.abilities.vig, 1);
  assert.equal(back.draft.powerTraitSwaps, 16, "as trocas cabem nas escolhas de poder do Rank de destino (4 por Rank)");
  assert.equal(back.draft.powerPointSwaps, 0, "e a segunda não passa do que sobrou");
  assert.equal(back.draft.extraPoints, 60);

  const low = L.sanitizeDraft(state, w, { rankCap: 1, targetRank: 1 });
  assert.equal(low.draft.rankCap, 2, "o teto não fica abaixo do Rank que a ficha já tem");
  assert.equal(low.draft.targetRank, 2, "nem o Rank de destino");

  // um atributo que a ficha já tinha acima do teto do Rank continua podendo ficar onde estava
  const high = emptyState({ rank: 1, abilities: { ...ABILITIES, mle: 9 } });
  assert.equal(L.sanitizeDraft(high, w, { abilities: { mle: 9 } }).draft.abilities.mle, 9);
});

test("rascunho guardado: campos que faltam ou vêm tortos usam o que a ficha tem", () => {
  const state = emptyState({ name: "Novato", highConcept: "Estudante", personal: { ...emptyState().personal, realname: "Miguel" }, powerTraitSwaps: 1, extraPoints: 2 });
  const w = world();
  const back = L.sanitizeDraft(state, w, { name: 42, highConcept: null, img: {}, personal: { realname: 5, base: "Brooklyn" }, powers: "p1", traits: null });
  assert.equal(back.draft.name, "Novato");
  assert.equal(back.draft.highConcept, "Estudante");
  assert.equal(back.draft.img, state.img);
  assert.equal(back.draft.personal.realname, "Miguel", "dado pessoal torto volta ao da ficha");
  assert.equal(back.draft.personal.base, "Brooklyn");
  assert.deepEqual(back.draft.powers, []);
  assert.deepEqual(back.draft.traits, []);
  assert.equal(back.dropped, 0, "lista que não é lista não conta como escolhas perdidas");
  assert.equal(back.draft.powerTraitSwaps, 1, "troca que a ficha já tem não some quando o guardado não diz nada");
  assert.equal(back.draft.extraPoints, 2);
});

/* -------------------------------------------- */
/*  Orientação por passo                        */
/* -------------------------------------------- */

const guideInfo = (over = {}) => ({
  name: "Aranha",
  realname: "Miguel",
  origins: 1,
  occupations: 1,
  left: { points: 0, powers: 0, traits: 0 },
  blocked: 0,
  changed: true,
  personalFilled: 1,
  ...over,
});

test("a orientação de cada passo diz o que falta: tom e código", () => {
  const g = (step, over) => L.stepGuide(step, guideInfo(over));
  const is = (tone, code, n = 0) => ({ tone, code, n });

  assert.deepEqual(g("concept"), is("ok", "ok"));
  assert.deepEqual(g("concept", { name: "", realname: "" }), is("todo", "conceptBoth"));
  assert.deepEqual(g("concept", { name: "" }), is("todo", "conceptName"));
  assert.deepEqual(g("concept", { realname: "" }), is("todo", "conceptReal"));

  assert.deepEqual(g("origin"), is("ok", "ok"));
  assert.deepEqual(g("origin", { origins: 0 }), is("todo", "origin"));
  assert.deepEqual(g("occupation"), is("ok", "ok"));
  assert.deepEqual(g("occupation", { occupations: 0 }), is("todo", "occupation"));

  // as três cotas: falta 1, faltam vários, completo, passou
  for (const [step, field, one, many, over] of [
    ["traits", "traits", "traitsOne", "traitsMany", "traitsOver"],
    ["abilities", "points", "abilitiesOne", "abilitiesMany", "abilitiesOver"],
    ["powers", "powers", "powersOne", "powersMany", "powersOver"],
  ]) {
    const left = (n) => ({ points: 0, powers: 0, traits: 0, [field]: n });
    assert.deepEqual(g(step, { left: left(0) }), is("ok", "ok"), `${step}: cota cheia`);
    assert.deepEqual(g(step, { left: left(1) }), is("todo", one, 1), `${step}: falta uma`);
    assert.deepEqual(g(step, { left: left(5) }), is("todo", many, 5), `${step}: faltam vários`);
    assert.deepEqual(g(step, { left: left(-3) }), is("error", over, 3), `${step}: passou 3`);
  }

  assert.deepEqual(g("personal"), is("ok", "ok"));
  assert.deepEqual(g("personal", { personalFilled: 0 }), is("todo", "personal"), "opcional, mas a linha lembra");

  assert.deepEqual(g("review"), is("ok", "reviewOk"));
  assert.deepEqual(g("review", { changed: false }), is("todo", "reviewNothing"));
  assert.deepEqual(g("review", { blocked: 2 }), is("error", "reviewBlocked", 2));
  assert.deepEqual(g("review", { blocked: 1, changed: false }), is("error", "reviewBlocked", 1), "erro que trava vem antes de 'nada a gravar'");
  assert.deepEqual(g("inexistente"), is("ok", "ok"), "passo desconhecido não quebra");
});

test("todo código de orientação existe na lista e a lista não tem código que ninguém devolve", () => {
  const seen = new Set();
  const cases = [
    guideInfo(),
    guideInfo({ name: "", realname: "" }),
    guideInfo({ name: "" }),
    guideInfo({ realname: "" }),
    guideInfo({ origins: 0, occupations: 0, personalFilled: 0, changed: false }),
    guideInfo({ blocked: 1 }),
    ...[-2, 1, 4].map((n) => guideInfo({ left: { points: n, powers: n, traits: n } })),
  ];
  for (const step of L.WIZARD_STEPS) for (const info of cases) seen.add(L.stepGuide(step, info).code);
  assert.deepEqual([...seen].sort(), [...L.GUIDE_CODES].sort());
  assert.equal(new Set(L.GUIDE_CODES).size, L.GUIDE_CODES.length, "sem repetição");
  assert.ok(Object.isFrozen(L.GUIDE_CODES));
});

/* -------------------------------------------- */
/*  Escolhas de poder que pagam o que passou    */
/* -------------------------------------------- */

test("settleSwaps: pontos e traços além do orçamento usam as escolhas de poder, uma por uma, até o total do Rank", () => {
  const state = emptyState();
  const w = world();
  const base = L.newDraft(state);
  // Rank 1: 5 pontos, 1 traço, 4 escolhas de poder.
  assert.equal(L.settleSwaps(state, w, base), base, "nada passou: o mesmo rascunho");
  const points = L.settleSwaps(state, w, L.setAbility(L.setAbility(base, "mle", 4), "agl", 3));
  assert.deepEqual([points.powerPointSwaps, points.powerTraitSwaps], [2, 0], "7 pontos: 2 além dos 5");
  const traits = L.settleSwaps(state, w, L.togglePick(L.togglePick(base, "traits", "t1"), "traits", "t2"));
  assert.deepEqual([traits.powerPointSwaps, traits.powerTraitSwaps], [0, 1], "2 traços: 1 além do 1");
  const both = L.settleSwaps(state, w, L.togglePick(L.togglePick({ ...base, abilities: { ...base.abilities, mle: 4, agl: 4, res: 4 } }, "traits", "t1"), "traits", "t2"));
  assert.deepEqual([both.powerPointSwaps, both.powerTraitSwaps], [4, 0], "7 pontos além: as 4 escolhas vão para os pontos, nenhuma sobra para o traço");
  assert.equal(L.previewReport(state, w, both).ok, false, "o resto passa do limite");
  // Tirar o que passou devolve as escolhas.
  const back = L.settleSwaps(state, w, { ...points, abilities: { ...points.abilities, agl: 1 } });
  assert.deepEqual([back.powerPointSwaps, back.powerTraitSwaps], [0, 0]);
  // E a conta fecha: com as trocas, não sobra erro de cota.
  assert.equal(L.previewReport(state, w, points).problems.some((p) => p.code === "pointsOver"), false);
  assert.equal(L.previewReport(state, w, traits).problems.some((p) => p.code === "traitsOver"), false);
});

test("Outra origem / Outra ocupação: escolhe o traço que abre o lugar, uma vez só; sem o traço no mundo, nada muda", () => {
  const state = emptyState();
  const w = world();
  const draft = L.newDraft(state);
  assert.equal(L.slotTrait(w, "origin").id, "t3");
  assert.equal(L.slotTrait(w, "occupation").id, "t4");
  assert.equal(L.slotTrait(w, "outra"), null);
  const one = L.addBackgroundSlot(w, draft, "origin");
  assert.deepEqual(one.traits, ["t3"]);
  assert.equal(L.addBackgroundSlot(w, one, "origin"), one, "uma vez só");
  assert.equal(L.backgroundRoom(state, w, one, "origin"), 2, "agora cabem duas origens");
  const semTraco = { ...w, traits: w.traits.filter((t) => t.id !== "t4") };
  assert.equal(L.addBackgroundSlot(semTraco, draft, "occupation"), draft);
  // O traço com nota entre parênteses também serve.
  assert.equal(L.slotTrait({ ...w, traits: [{ id: "x", name: "Extraordinary Origin (Mutante)", system: {} }] }, "origin").id, "x");
});

test("Marcas, Personalidade e História: o Construtor edita como texto e a ficha recebe parágrafos", () => {
  const state = emptyState({ personal: { ...emptyState().personal, history: "Antes" } });
  let draft = L.newDraft(state);
  draft = L.setPersonal(draft, "history", "Mordido por uma aranha.\n\nVirou <herói> & tanto.");
  draft = L.setPersonal(draft, "distinguishingFeatures", "Cicatriz no queixo");
  draft = L.setPersonal(draft, "eyes", "Verdes");
  const updates = L.actorUpdates(state, draft);
  assert.equal(updates["system.history"], "<p>Mordido por uma aranha.</p><p>Virou &lt;herói&gt; &amp; tanto.</p>");
  assert.equal(updates["system.distinguishingFeatures"], "<p>Cicatriz no queixo</p>");
  assert.equal(updates["system.eyes"], "Verdes", "os outros continuam texto simples");
  assert.equal("system.personality" in updates, false, "o que não mudou não é gravado");
});
