/**
 * Manobra de equipe (Livro Básico, p. 38-39): regras puras, a reunião no chat, o pagamento de Foco ou Karma,
 * a trava de uma manobra por batalha, a Redução de Dano da defensiva e os dados da janela.
 * Roda sobre o Foundry simulado (tests/support).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadSystem } from "./support/load-system.mjs";
import { ChatMessage, renderTemplate } from "./support/foundry-stub.mjs";
import { accessibilityProblems } from "./support/html.mjs";

const sys = await loadSystem();
const TM = await import("../module/helpers/team-maneuver.mjs");
const run = await import("../module/helpers/team-maneuver-run.mjs");
const view = await import("../module/helpers/team-maneuver-view.mjs");
const { ChatMessageMarvel } = await import("../module/documents/chat-message.mjs");
const { MarvelMultiverseCharacterSheet } = sys.sheets;
void MarvelMultiverseCharacterSheet;

/* -------------------------------------------- */
/*  Montagem da mesa de mentira                 */
/* -------------------------------------------- */

const gm = { id: "gm", isGM: true, isSelf: true };
const ana = { id: "ana", isGM: false };
const bia = { id: "bia", isGM: false };
const USERS = { gm, ana, bia };

/** Personagem com Rank, Foco e Karma, que o usuário `owner` pode mexer. */
function hero({ name, rank = 3, focus = 40, karma = 2, owner = null, dr = 0 } = {}) {
  const actor = new CONFIG.Actor.documentClass({
    name,
    type: "character",
    system: {
      attributes: { rank: { value: rank } },
      abilities: { mle: { value: 3 }, agl: { value: 3 }, res: { value: 3 }, vig: { value: 3 }, ego: { value: 1 }, log: { value: 1 } },
      health: { value: 60 },
      focus: { value: focus },
      karma: { value: karma },
      healthDamageReduction: dr,
    },
  });
  actor.ownerIds = owner ? [owner] : [];
  actor.hasPlayerOwner = true;
  game.actors.set(actor.id, actor);
  return actor;
}

/** Combate de mentira com as flags e a rodada. */
function fakeCombat({ id = "c1", round = 1 } = {}) {
  const flags = {};
  return {
    id,
    round,
    combatants: [],
    getFlag: (scope, key) => flags[`${scope}.${key}`],
    async setFlag(scope, key, value) {
      flags[`${scope}.${key}`] = JSON.parse(JSON.stringify(value));
      return this;
    },
  };
}

function actAs(user) {
  game.user.id = user.id;
  game.user.isGM = user.isGM;
  game.user.isSelf = true;
}

function reset() {
  game.actors.clear();
  game.messages.clear();
  game.combat = null;
  game.users = { get: (id) => USERS[id] ?? null, activeGM: gm };
  game.socket.sent.length = 0;
  game.socket.handlers = {};
  actAs(gm);
  ChatMessage.created.length = 0;
  ChatMessage.updated.length = 0;
  sys.notices.warn.length = 0;
  sys.notices.error.length = 0;
}

/** Chega o pedido que o último jogador mandou por socket ao Narrador. */
async function deliverToGm() {
  const sent = game.socket.sent.splice(0);
  actAs(gm);
  const out = [];
  for (const { data } of sent) out.push(await run.applyOp(data));
  return out;
}

/** Cria a reunião com `caller` e põe os outros personagens nela (tudo pelo Narrador). */
async function gather({ caller, others = [], type = "defensive", level = 1 }) {
  actAs(gm);
  const message = await run.postGathering({ actor: caller, type, level });
  for (const actor of others) await run.applyOp({ op: "join", messageId: message.id, actorId: actor.id, userId: "gm" });
  return message;
}

const activate = (message) => run.applyOp({ op: "activate", messageId: message.id, userId: "gm" });

/* -------------------------------------------- */
/*  Regras puras                                */
/* -------------------------------------------- */

test("o Rank médio decide o nível máximo (1-2, 3-4, 5-6) e a média quebrada é arredondada para baixo", () => {
  const cases = [[1, 1], [2, 1], [2.5, 1], [2.99, 1], [3, 2], [4, 2], [4.5, 2], [5, 3], [6, 3]];
  for (const [average, level] of cases) assert.equal(TM.maxManeuverLevel(average), level, `média ${average}`);
  for (const bad of [0, -1, NaN, undefined]) assert.equal(TM.maxManeuverLevel(bad), 0, `média ${bad}`);
  assert.equal(TM.averageRank([2, 3]), 2.5);
  assert.equal(TM.averageRank([]), 0);
  assert.equal(TM.averageRank([9, 1]), 3.5, "Rank acima de 6 conta como 6");
});

test("o custo de Foco e a Redução de Dano seguem a tabela do livro", () => {
  assert.deepEqual([1, 2, 3].map(TM.maneuverFocusCost), [5, 10, 15]);
  assert.deepEqual([1, 2, 3].map(TM.maneuverReduction), [2, 4, 8]);
  assert.equal(TM.maneuverFocusCost(9), 15, "nível fora da tabela vira o mais próximo");
  assert.equal(TM.maneuverFocusCost("x"), 5);
  assert.equal(TM.normalizeType("rally"), "rally");
  assert.equal(TM.normalizeType("nada"), "");
});

test("a reunião não aceita repetido nem entrada depois de fechada, e quem chamou a equipe não sai", () => {
  const state = TM.newGathering({ type: "offensive", level: 2, initiator: { actorId: "a", name: "A" } });
  assert.deepEqual(state.members.map((m) => m.actorId), ["a"]);
  assert.equal(TM.addMember(state, { actorId: "a", name: "A" }).reason, "duplicate");
  assert.equal(TM.addMember(state, { name: "sem id" }).reason, "invalid");
  const joined = TM.addMember(state, { actorId: "b", name: "B" });
  assert.equal(joined.ok, true);
  assert.equal(joined.state.members.length, 2);
  assert.equal(state.members.length, 1, "o estado antigo não muda");
  assert.equal(TM.removeMember(joined.state, "a").reason, "initiator");
  assert.equal(TM.removeMember(joined.state, "z").reason, "missing");
  assert.equal(TM.removeMember(joined.state, "b").state.members.length, 1);
  const closed = { ...joined.state, status: TM.STATUS.active };
  assert.equal(TM.addMember(closed, { actorId: "c", name: "C" }).reason, "closed");
  assert.equal(TM.removeMember(closed, "b").reason, "closed");
  assert.equal(TM.setChoice(closed, { type: "rally" }).type, "offensive", "reunião fechada não muda de escolha");
});

test("quem não tem Foco paga 1 de Karma; sem Karma, não paga; o limite de 5 x Rank também manda para o Karma", () => {
  assert.deepEqual(TM.planMemberPayment({ cost: 5, rank: 3, focus: 20, karma: 2 }), { method: "focus", reason: "" });
  assert.deepEqual(TM.planMemberPayment({ cost: 5, rank: 3, focus: 5, karma: 2 }), { method: "karma", reason: "low" }, "o Foco não pode ficar abaixo de 1");
  assert.deepEqual(TM.planMemberPayment({ cost: 10, rank: 1, focus: 50, karma: 1 }), { method: "karma", reason: "limit" }, "Rank 1 gasta no máximo 5 de Foco");
  assert.deepEqual(TM.planMemberPayment({ cost: 5, rank: 3, focus: 2, karma: 0 }), { method: "none", reason: "noKarma" });
});

test("a ativação confere tipo, mínimo de membros, nível pelo Rank médio e quem consegue pagar", () => {
  const base = TM.newGathering({ type: "offensive", level: 2, initiator: { actorId: "a", name: "A" } });
  const two = TM.addMember(base, { actorId: "b", name: "B" }).state;
  const actors = { a: { rank: 3, focus: 30, karma: 1 }, b: { rank: 3, focus: 30, karma: 1 } };

  assert.deepEqual(TM.planActivation({ state: base, actors }).problems, ["fewMembers"]);
  assert.deepEqual(TM.planActivation({ state: { ...two, type: "" }, actors }).problems, ["noType"]);
  const ok = TM.planActivation({ state: two, actors });
  assert.equal(ok.ok, true);
  assert.deepEqual([ok.average, ok.maxLevel, ok.cost, ok.payers], [3, 2, 10, 2]);

  const tooHigh = TM.planActivation({ state: TM.setChoice(two, { level: 3 }), actors });
  assert.deepEqual(tooHigh.problems, ["levelTooHigh"]);

  const broke = { ...actors, b: { rank: 3, focus: 1, karma: 0 } };
  assert.deepEqual(TM.planActivation({ state: two, actors: broke }).problems, ["fewPayers"]);

  const used = TM.planActivation({ state: two, actors, used: ["b"] });
  assert.deepEqual(used.problems, ["fewPayers"], "quem já usou uma manobra na batalha fica de fora");
  assert.equal(used.members.find((m) => m.actorId === "b").locked, true);
  assert.equal(TM.planActivation({ state: { ...two, status: TM.STATUS.active }, actors }).problems[0], "closed");
});

test("a trava da batalha guarda quem participou e o que usou", () => {
  assert.deepEqual(TM.usedActorIds(undefined), []);
  assert.deepEqual(TM.usedActorIds({ a: {}, b: {} }), ["a", "b"]);
  const marked = TM.markUsed({ a: { type: "rally", level: 1, round: 1 } }, ["b", "c"], { type: "offensive", level: 2, round: 3 });
  assert.deepEqual(Object.keys(marked), ["a", "b", "c"]);
  assert.deepEqual(marked.c, { type: "offensive", level: 2, round: 3 });
});

/* -------------------------------------------- */
/*  A reunião no chat                           */
/* -------------------------------------------- */

test("reunir a equipe posta o cartão com quem chamou e o botão de abrir", async () => {
  reset();
  const tony = hero({ name: "Tony", owner: "ana" });
  actAs(ana);
  const message = await run.postGathering({ actor: tony, type: "offensive", level: 1 });
  const state = run.stateOf(message);
  assert.equal(state.status, "gathering");
  assert.equal(state.initiator, tony.id);
  assert.deepEqual(state.members.map((m) => m.name), ["Tony"]);
  assert.match(message.content, /Tony/);
  assert.match(message.content, /mm-team-open/);
  assert.equal(game.messages.get(message.id), message);
  assert.equal(run.findOpenGathering(tony), message);
});

test("outro jogador entra pedindo ao Narrador, e só com personagem dele", async () => {
  reset();
  const tony = hero({ name: "Tony", owner: "ana" });
  const peter = hero({ name: "Peter", owner: "bia" });
  actAs(ana);
  const message = await run.postGathering({ actor: tony, type: "defensive", level: 1 });

  actAs(bia);
  await run.requestOp({ op: "join", messageId: message.id, actorId: peter.id });
  assert.equal(game.socket.sent.length, 1, "o jogador pede por socket");
  assert.equal(run.stateOf(message).members.length, 1, "nada muda até o Narrador aplicar");
  await deliverToGm();
  assert.deepEqual(run.stateOf(message).members.map((m) => m.name), ["Tony", "Peter"]);
  assert.match(message.content, /Peter/, "o cartão do chat também mostra o novo membro");

  // Bia não pode pôr o personagem de Ana na reunião, nem entrar duas vezes.
  const logan = hero({ name: "Logan", owner: "ana" });
  actAs(bia);
  await run.requestOp({ op: "join", messageId: message.id, actorId: logan.id });
  await run.requestOp({ op: "join", messageId: message.id, actorId: peter.id });
  const results = await deliverToGm();
  assert.deepEqual(results.map((r) => r.reason), ["notAllowed", "alreadyIn"]);
  assert.equal(run.stateOf(message).members.length, 2);
  assert.equal(sys.notices.warn.length, 2);
});

test("sem Narrador conectado o pedido do jogador avisa e não vai a lugar nenhum", async () => {
  reset();
  const tony = hero({ name: "Tony", owner: "ana" });
  actAs(ana);
  const message = await run.postGathering({ actor: tony, type: "defensive", level: 1 });
  game.users.activeGM = null;
  await run.requestOp({ op: "activate", messageId: message.id });
  assert.equal(game.socket.sent.length, 0);
  assert.equal(sys.notices.warn.length, 1);
});

test("tirar membro: o dono tira o próprio personagem e quem chamou a equipe tira os outros; os outros jogadores não", async () => {
  reset();
  const tony = hero({ name: "Tony", owner: "ana" });
  const peter = hero({ name: "Peter", owner: "bia" });
  const logan = hero({ name: "Logan", owner: "bia" });
  const message = await gather({ caller: tony, others: [peter, logan] });
  const st = () => run.stateOf(message);

  assert.equal(run.userCanRemove(ana, st(), peter.id), true, "quem chamou a equipe tira qualquer um");
  assert.equal(run.userCanRemove(bia, st(), peter.id), true, "o dono tira o próprio");
  assert.equal(run.userCanRemove(bia, st(), tony.id), false, "quem chamou a equipe só sai desfazendo a reunião");

  actAs(ana);
  await run.requestOp({ op: "leave", messageId: message.id, actorId: peter.id });
  await deliverToGm();
  assert.deepEqual(st().members.map((m) => m.name), ["Tony", "Logan"]);

  const stranger = hero({ name: "Stranger", owner: "ana" });
  actAs(bia);
  await run.requestOp({ op: "leave", messageId: message.id, actorId: stranger.id });
  const [out] = await deliverToGm();
  assert.equal(out.reason, "notAllowed");
});

test("só quem chamou a equipe (e o Narrador) muda tipo e nível ou desfaz a reunião", async () => {
  reset();
  const tony = hero({ name: "Tony", owner: "ana" });
  const peter = hero({ name: "Peter", owner: "bia" });
  const message = await gather({ caller: tony, others: [peter] });

  actAs(bia);
  await run.requestOp({ op: "choose", messageId: message.id, type: "rally", level: 2 });
  assert.equal((await deliverToGm())[0].reason, "notAllowed");
  assert.equal(run.stateOf(message).type, "defensive");

  actAs(ana);
  await run.requestOp({ op: "choose", messageId: message.id, type: "rally", level: 2 });
  await deliverToGm();
  assert.deepEqual([run.stateOf(message).type, run.stateOf(message).level], ["rally", 2]);

  await run.requestOp({ op: "cancel", messageId: message.id });
  await deliverToGm();
  assert.equal(run.stateOf(message).status, "cancelled");
  assert.doesNotMatch(message.content, /mm-team-open/, "reunião desfeita não tem mais botão de abrir");
  assert.equal(run.findOpenGathering(tony), null);
});

/* -------------------------------------------- */
/*  Ativação, custo e trava                     */
/* -------------------------------------------- */

test("ativar cobra o Foco de cada membro, marca a trava no combate e posta o cartão do efeito", async () => {
  reset();
  game.combat = fakeCombat({ round: 2 });
  const tony = hero({ name: "Tony", owner: "ana", focus: 40, karma: 2 });
  const peter = hero({ name: "Peter", owner: "bia", focus: 30, karma: 2 });
  const message = await gather({ caller: tony, others: [peter], type: "offensive", level: 2 });

  const out = await activate(message);
  assert.equal(out.ok, true);
  assert.equal(tony.system.focus.value, 30, "nível 2 custa 10 de Foco por membro");
  assert.equal(peter.system.focus.value, 20);
  assert.equal(tony.system.karma.value, 2, "quem pagou com Foco não gasta Karma");
  assert.deepEqual(Object.keys(game.combat.getFlag("mmrpg", "teamManeuver")).sort(), [tony.id, peter.id].sort());
  assert.equal(game.combat.getFlag("mmrpg", "teamManeuver")[tony.id].round, 2);
  assert.equal(run.stateOf(message).status, "active");
  assert.doesNotMatch(message.content, /mm-team-open/);

  const card = ChatMessage.created.at(-1).content;
  assert.match(card, /Ofensiva/);
  assert.match(card, /Tony/);
  assert.match(card, /10 de Foco/);
  assert.match(card, /rolar de novo todos os dados/, "o texto do efeito do nível 2 ofensivo");
  assert.equal(sys.notices.warn.length, 0);
});

test("quem não consegue pagar o Foco gasta 1 de Karma; quem não paga nada fica de fora", async () => {
  reset();
  game.combat = fakeCombat();
  const tony = hero({ name: "Tony", owner: "ana", focus: 40, karma: 2 });
  const peter = hero({ name: "Peter", owner: "bia", focus: 3, karma: 2 });
  const logan = hero({ name: "Logan", owner: "bia", focus: 2, karma: 0 });
  const message = await gather({ caller: tony, others: [peter, logan], type: "rally", level: 1 });

  const out = await activate(message);
  assert.equal(out.ok, true);
  assert.deepEqual(out.paid.map((p) => [p.name, p.method]), [["Tony", "focus"], ["Peter", "karma"]]);
  assert.equal(tony.system.focus.value, 35);
  assert.equal(peter.system.focus.value, 3, "o Foco de quem pagou com Karma não muda");
  assert.equal(peter.system.karma.value, 1);
  assert.equal(logan.system.focus.value, 2);
  assert.equal(logan.system.karma.value, 0);
  assert.equal(Object.hasOwn(game.combat.getFlag("mmrpg", "teamManeuver"), logan.id), false, "quem não pagou não fica travado");
  const card = ChatMessage.created.at(-1).content;
  assert.match(card, /Peter/);
  assert.match(card, /1 de Karma/);
  assert.match(card, /Ficam de fora[^<]*Logan/);
});

test("com menos de 2 membros que consigam pagar nada é cobrado", async () => {
  reset();
  game.combat = fakeCombat();
  const tony = hero({ name: "Tony", owner: "ana", focus: 40 });
  const peter = hero({ name: "Peter", owner: "bia", focus: 1, karma: 0 });
  const message = await gather({ caller: tony, others: [peter] });

  const out = await activate(message);
  assert.equal(out.ok, false);
  assert.equal(out.reason, "fewPayers");
  assert.equal(tony.system.focus.value, 40);
  assert.equal(run.stateOf(message).status, "gathering");
  assert.equal(game.combat.getFlag("mmrpg", "teamManeuver"), undefined);
  assert.equal(sys.notices.warn.length, 1);
});

test("o nível não passa do que o Rank médio permite", async () => {
  reset();
  game.combat = fakeCombat();
  const tony = hero({ name: "Tony", owner: "ana", rank: 2 });
  const peter = hero({ name: "Peter", owner: "bia", rank: 2 });
  const message = await gather({ caller: tony, others: [peter], level: 2 });
  const out = await activate(message);
  assert.equal(out.reason, "levelTooHigh");
  assert.equal(tony.system.focus.value, 40);
  await run.applyOp({ op: "choose", messageId: message.id, level: 1, userId: "gm" });
  assert.equal((await activate(message)).ok, true);
  assert.equal(tony.system.focus.value, 35);
});

test("cada personagem participa de uma só manobra por batalha, e a trava some com o combate", async () => {
  reset();
  game.combat = fakeCombat({ id: "c1" });
  const tony = hero({ name: "Tony", owner: "ana" });
  const peter = hero({ name: "Peter", owner: "bia" });
  const logan = hero({ name: "Logan", owner: "bia" });

  const first = await gather({ caller: tony, others: [peter], type: "rally", level: 1 });
  assert.equal((await activate(first)).ok, true);

  // Tony e Peter já usaram: uma segunda reunião com eles não passa.
  const second = await gather({ caller: tony, others: [peter, logan], type: "rally", level: 1 });
  const out = await activate(second);
  assert.equal(out.ok, false);
  assert.equal(out.plan.members.filter((m) => m.locked).length, 2);
  assert.deepEqual(run.usedThisBattle(), [tony.id, peter.id]);

  // Uma batalha nova (outro combate, sem a flag) libera todo mundo.
  game.combat = fakeCombat({ id: "c2" });
  assert.deepEqual(run.usedThisBattle(), []);
  assert.equal((await activate(second)).ok, true);
});

test("sem combate ativo a manobra ainda funciona, mas o cartão avisa que a trava não vale", async () => {
  reset();
  const tony = hero({ name: "Tony", owner: "ana" });
  const peter = hero({ name: "Peter", owner: "bia" });
  const message = await gather({ caller: tony, others: [peter], type: "offensive", level: 1 });
  assert.equal((await activate(message)).ok, true);
  assert.match(ChatMessage.created.at(-1).content, /Não há combate ativo/);
});

test("só quem chamou a equipe e o Narrador ativam", async () => {
  reset();
  game.combat = fakeCombat();
  const tony = hero({ name: "Tony", owner: "ana" });
  const peter = hero({ name: "Peter", owner: "bia" });
  const message = await gather({ caller: tony, others: [peter] });
  actAs(bia);
  await run.requestOp({ op: "activate", messageId: message.id });
  const [out] = await deliverToGm();
  assert.equal(out.reason, "notAllowed");
  assert.equal(tony.system.focus.value, 40);
});

/* -------------------------------------------- */
/*  Efeitos                                     */
/* -------------------------------------------- */

test("a defensiva dá Redução de Dano 2, 4 ou 8 de Saúde, e só a quem pagou", async () => {
  for (const [level, reduction] of [[1, 2], [2, 4]]) {
    reset();
    game.combat = fakeCombat({ round: 3 });
    const tony = hero({ name: "Tony", owner: "ana" });
    const peter = hero({ name: "Peter", owner: "bia" });
    const logan = hero({ name: "Logan", owner: "bia", focus: 1, karma: 0 });
    const message = await gather({ caller: tony, others: [peter, logan], type: "defensive", level });
    assert.equal((await activate(message)).ok, true);
    assert.equal(tony.system.healthDamageReduction, reduction, `nível ${level}`);
    assert.equal(peter.system.healthDamageReduction, reduction);
    assert.equal(logan.system.healthDamageReduction, 0, "quem não pagou fica sem o efeito");
    const [effect] = [...tony.effects];
    assert.equal(effect.getFlag("mmrpg", "teamManeuver").round, 3);
    assert.equal(effect.getFlag("mmrpg", "teamManeuver").combatId, "c1");
    assert.match(effect.name, /Defensiva/);
  }

  reset();
  game.combat = fakeCombat();
  const [a, b] = [hero({ name: "A", rank: 5, owner: "ana" }), hero({ name: "B", rank: 5, owner: "bia" })];
  const big = await gather({ caller: a, others: [b], type: "defensive", level: 3 });
  assert.equal((await activate(big)).ok, true);
  assert.equal(a.system.healthDamageReduction, 8);
});

test("a Redução de Dano da manobra não soma com a que o personagem já tem: vale a maior", async () => {
  reset();
  game.combat = fakeCombat();
  const tank = hero({ name: "Tanque", owner: "ana", dr: 3 });
  const other = hero({ name: "Outro", owner: "bia", dr: 0 });
  const message = await gather({ caller: tank, others: [other], type: "defensive", level: 1 });
  assert.equal((await activate(message)).ok, true);
  assert.equal(tank.system.healthDamageReduction, 3, "3 do personagem contra 2 da manobra: fica 3");
  assert.equal(other.system.healthDamageReduction, 2);
});

test("a ofensiva e o apoio não mudam números da ficha: a que dura a rodada vira só um efeito descritivo; a imediata fica no cartão", async () => {
  // [tipo, nível, texto do cartão, cria efeito na ficha?]
  const cases = [
    ["offensive", 1, /vantagem/, true],
    ["offensive", 2, /rolar de novo/, true],
    ["offensive", 3, /Sucesso Fantástico/, true],
    ["rally", 1, /desvantagem/, true],
    ["rally", 2, /recuperação/, false],
    ["rally", 3, /Saúde 0 e Foco 0/, false],
  ];
  for (const [type, level, text, effect] of cases) {
    reset();
    game.combat = fakeCombat();
    const tony = hero({ name: "Tony", owner: "ana", rank: 5 });
    const peter = hero({ name: "Peter", owner: "bia", rank: 5 });
    const message = await gather({ caller: tony, others: [peter], type, level });
    assert.equal((await activate(message)).ok, true, `${type} ${level}`);
    assert.equal(tony.effects.size, effect ? 1 : 0, `${type} ${level}: efeito na ficha`);
    for (const e of tony.effects) assert.deepEqual(e.changes, [], `${type} ${level}: o efeito descreve, não muda número`);
    assert.equal(tony.system.healthDamageReduction, 0);
    assert.match(ChatMessage.created.at(-1).content, text, `${type} ${level}`);
  }
});

test("o efeito defensivo sai quando a rodada passa e todos saem quando o combate acaba", async () => {
  reset();
  game.combat = fakeCombat({ round: 2 });
  const tony = hero({ name: "Tony", owner: "ana" });
  const peter = hero({ name: "Peter", owner: "bia" });
  const message = await gather({ caller: tony, others: [peter], type: "defensive", level: 1 });
  await activate(message);
  assert.equal(tony.effects.size, 1);

  await run.cleanupManeuverEffects(game.combat);
  assert.equal(tony.effects.size, 1, "na mesma rodada o efeito fica");
  assert.equal(tony.system.healthDamageReduction, 2);

  game.combat.round = 3;
  await run.cleanupManeuverEffects(game.combat);
  assert.equal(tony.effects.size, 0);
  assert.equal(peter.effects.size, 0);
  assert.equal(tony.system.healthDamageReduction, 0);

  // Combate que acaba no meio da rodada leva o efeito junto.
  game.combat.round = 4;
  const again = await gather({ caller: tony, others: [peter], type: "defensive", level: 1 });
  game.combat.setFlag("mmrpg", "teamManeuver", {});
  await activate(again);
  assert.equal(tony.effects.size, 1);
  await run.cleanupManeuverEffects(game.combat, { ended: true });
  assert.equal(tony.effects.size, 0);
});

test("o efeito de uma manobra de outro combate não é apagado pela limpeza deste", async () => {
  reset();
  game.combat = fakeCombat({ id: "c1", round: 1 });
  const tony = hero({ name: "Tony", owner: "ana" });
  const peter = hero({ name: "Peter", owner: "bia" });
  const message = await gather({ caller: tony, others: [peter], type: "defensive", level: 1 });
  await activate(message);
  await run.cleanupManeuverEffects(fakeCombat({ id: "outro", round: 9 }), { ended: true });
  assert.equal(tony.effects.size, 1);
});

/* -------------------------------------------- */
/*  A janela                                    */
/* -------------------------------------------- */

test("o rascunho mostra o custo de cada nível, trava os níveis que o Rank não alcança e só deixa reunir com tipo escolhido", () => {
  reset();
  const tony = hero({ name: "Tony", owner: "ana", rank: 3 });
  const v = view.buildManeuverView({ messageId: null, actor: tony, draft: { type: "", level: 1 }, user: ana });
  assert.equal(v.mode, "draft");
  assert.equal(v.canGather, false, "sem tipo não reúne");
  assert.equal(v.typeOptions[0].value, "", "a primeira opção pede para escolher");
  assert.deepEqual(v.levelOptions.map((o) => o.label), ["1 (5 de Foco)", "2 (10 de Foco)", "3 (15 de Foco)"]);
  assert.deepEqual(v.levelOptions.map((o) => o.disabled), [false, false, true], "Rank 3 chega ao nível 2");
  assert.equal(v.maxLevel, 2);
  assert.equal(v.members.length, 1);
  assert.equal(v.members[0].payText, "5 de Foco");
  assert.equal(v.problems.length, 1, "no rascunho só falta o tipo (os 2 membros não aparecem como problema)");

  const ready = view.buildManeuverView({ messageId: null, actor: tony, draft: { type: "offensive", level: 1 }, user: ana });
  assert.equal(ready.canGather, true);
  assert.equal(ready.canActivate, false);
});

test("a reunião mostra Rank, Foco, Karma e como cada um paga, e cada usuário só vê os botões que pode usar", async () => {
  reset();
  game.combat = fakeCombat();
  const tony = hero({ name: "Tony", owner: "ana", rank: 4, focus: 40, karma: 2 });
  const peter = hero({ name: "Peter", owner: "bia", rank: 2, focus: 3, karma: 1 });
  const message = await gather({ caller: tony, others: [peter], type: "offensive", level: 2 });
  const spare = hero({ name: "Reserva", owner: "bia" });

  const forAna = view.buildManeuverView({ messageId: message.id, actor: tony, user: ana });
  assert.equal(forAna.mode, "gathering");
  assert.equal(forAna.average, "3");
  assert.equal(forAna.maxLevel, 2);
  assert.deepEqual(forAna.members.map((m) => [m.name, m.rank, m.focus, m.karma, m.payText, m.canRemove]), [
    ["Tony", 4, 40, 2, "10 de Foco", false],
    ["Peter", 2, 3, 1, "1 de Karma", true],
  ]);
  assert.equal(forAna.canActivate, true);
  assert.equal(forAna.canCancel, true);
  assert.equal(forAna.canChoose, true);
  assert.deepEqual(forAna.joinOptions, [], "Ana não tem mais personagem para entrar");

  const forBia = view.buildManeuverView({ messageId: message.id, actor: peter, user: bia });
  assert.equal(forBia.canActivate, false, "só quem chamou a equipe ativa");
  assert.equal(forBia.canChoose, false);
  assert.equal(forBia.canCancel, false);
  assert.deepEqual(forBia.members.map((m) => m.canRemove), [false, true], "Bia tira o próprio personagem");
  assert.deepEqual(forBia.joinOptions.map((o) => o.name), ["Reserva"]);
  assert.equal(spare.id, forBia.joinOptions[0].id);

  const forGm = view.buildManeuverView({ messageId: message.id, actor: tony, user: gm });
  assert.equal(forGm.canActivate, true);
});

test("a janela mostra os problemas que impedem a ativação e se encerra depois dela", async () => {
  reset();
  game.combat = fakeCombat();
  const tony = hero({ name: "Tony", owner: "ana", rank: 2 });
  const peter = hero({ name: "Peter", owner: "bia", rank: 2 });
  const message = await gather({ caller: tony, others: [peter], type: "offensive", level: 3 });
  const blocked = view.buildManeuverView({ messageId: message.id, actor: tony, user: ana });
  assert.equal(blocked.canActivate, false);
  assert.equal(blocked.showActivate, true);
  assert.match(blocked.problems.join(" "), /Rank médio/);

  await run.applyOp({ op: "choose", messageId: message.id, level: 1, userId: "gm" });
  await activate(message);
  const done = view.buildManeuverView({ messageId: message.id, actor: tony, user: ana });
  assert.equal(done.mode, "active");
  assert.equal(done.canActivate, false);
  assert.equal(done.canGather, false);
  assert.equal(done.canCancel, false);
  assert.match(done.closedText, /ativada/);
});

test("o template da janela desenha seletores, membros, avisos e os botões certos", async () => {
  reset();
  game.combat = fakeCombat();
  const tony = hero({ name: "Tony", owner: "ana", rank: 4, focus: 40, karma: 2 });
  const peter = hero({ name: "Peter", owner: "bia", rank: 2, focus: 3, karma: 1 });
  const message = await gather({ caller: tony, others: [peter], type: "offensive", level: 2 });
  hero({ name: "Reserva", owner: "ana" });

  const html = await renderTemplate("systems/mmrpg/templates/apps/team-maneuver.hbs", view.buildManeuverView({ messageId: message.id, actor: tony, user: ana }));
  assert.match(html, /name="type"/);
  assert.match(html, /2 \(10 de Foco\)/);
  assert.match(html, /<option value="3" +disabled>/, "o nível 3 fica travado");
  assert.match(html, /Tony/);
  assert.match(html, /Peter/);
  assert.match(html, /data-action="remove" data-actor-id="[^"]+"/);
  assert.match(html, /data-action="join"/);
  assert.match(html, /data-action="activate"/);
  assert.doesNotMatch(html, /data-action="activate" disabled/);
  assert.match(html, /data-action="cancel"/);
  assert.match(html, /5 casas/);

  const draft = await renderTemplate("systems/mmrpg/templates/apps/team-maneuver.hbs", view.buildManeuverView({ messageId: null, actor: tony, draft: { type: "rally", level: 1 }, user: ana }));
  assert.match(draft, /data-action="gather"/);
  assert.doesNotMatch(draft, /data-action="activate"/);

  // Acessível: todo campo tem nome, todo botão tem tipo, nenhum id se repete (a janela e o cartão do chat).
  assert.deepEqual(accessibilityProblems(html), []);
  assert.deepEqual(accessibilityProblems(draft), []);
  assert.deepEqual(accessibilityProblems(message.content), []);
});

test("o botão do cartão do chat só liga na mensagem de reunião, sem tratá-la como rolagem", async () => {
  reset();
  const tony = hero({ name: "Tony", owner: "ana" });
  const message = await run.postGathering({ actor: tony, type: "offensive", level: 1 });
  const carrier = new ChatMessageMarvel({ content: message.content, flags: { mmrpg: { teamManeuver: run.stateOf(message) } } });

  const button = { listeners: [], addEventListener(type, fn) { this.listeners.push([type, fn]); } };
  const html = { querySelectorAll: (selector) => (selector === "button.mm-team-open" ? [button] : []), querySelector: () => null };
  carrier._enrichChatCard(html);
  assert.deepEqual(button.listeners.map(([type]) => type), ["click"]);

  // Sem a API de janelas do Foundry (como aqui) o clique só avisa, sem quebrar.
  button.listeners[0][1]({ preventDefault() {} });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(sys.notices.warn.length, 1);
});

test("a ficha tem o botão que abre a manobra de equipe ao lado do tipo e do nível", async () => {
  const fs = await import("node:fs");
  const sheet = fs.readFileSync(new URL("../templates/actor/actor-character-sheet.hbs", import.meta.url), "utf8");
  assert.match(sheet, /class="mm-team-open-sheet"/);
  const code = fs.readFileSync(new URL("../module/sheets/character-sheet.mjs", import.meta.url), "utf8");
  assert.match(code, /pick\("\.mm-team-open-sheet"\)[\s\S]*openTeamManeuver\(\{ actor: this\.actor \}\)/);
});

/* -------------------------------------------- */
/*  Quem não enxerga o personagem do outro      */
/* -------------------------------------------- */

test("o retrato do membro (Rank, Foco, Karma, imagem) acompanha a reunião e é refeito a cada mudança", async () => {
  reset();
  const tony = hero({ name: "Tony", owner: "ana", rank: 4, focus: 33, karma: 2 });
  tony.img = "icons/tony.png";
  const peter = hero({ name: "Peter", owner: "bia", rank: 2, focus: 12, karma: 1 });
  const message = await gather({ caller: tony, others: [peter] });
  const [first, second] = run.stateOf(message).members;
  assert.deepEqual(first.snap, { rank: 4, focus: 33, karma: 2, img: "icons/tony.png" });
  assert.deepEqual([second.snap.rank, second.snap.focus, second.snap.karma], [2, 12, 1]);

  // O Foco do Peter muda; na próxima mudança da reunião o retrato é refeito.
  peter.system.focus.value = 7;
  await run.applyOp({ op: "choose", messageId: message.id, level: 1, userId: "gm" });
  assert.equal(run.stateOf(message).members[1].snap.focus, 7);

  const state = TM.refreshSnaps(run.stateOf(message), { [peter.id]: { rank: 5, focus: 1, karma: 0, img: "x.png" } });
  assert.deepEqual(state.members[1].snap, { rank: 5, focus: 1, karma: 0, img: "x.png" });
  assert.deepEqual(state.members[0], run.stateOf(message).members[0], "quem não veio no mapa não muda");
});

test("o jogador que não enxerga um personagem vê o retrato guardado em vez de Rank 1 sem Foco", async () => {
  reset();
  game.combat = fakeCombat();
  const tony = hero({ name: "Tony", owner: "ana", rank: 4, focus: 40, karma: 2 });
  const peter = hero({ name: "Peter", owner: "bia", rank: 4, focus: 30, karma: 1 });
  tony.img = "icons/tony.png";
  const message = await gather({ caller: tony, others: [peter] });

  // No cliente da Bia o personagem da Ana não existe (sem permissão): só o retrato está na mensagem.
  game.actors.delete(tony.id);
  actAs(bia);
  const v = view.buildManeuverView({ messageId: message.id, actor: peter, user: bia });
  const row = v.members.find((m) => m.name === "Tony");
  assert.deepEqual([row.rank, row.focus, row.karma, row.img], [4, 40, 2, "icons/tony.png"]);
  assert.equal(row.payText, "5 de Foco");
  assert.equal(v.average, "4");
  assert.equal(v.maxLevel, 2);
  assert.equal(v.canActivate, false, "ela não manda na reunião da Ana");
  assert.equal(v.canChoose, false);
});

/* -------------------------------------------- */
/*  Pedidos por socket: quem pediu                */
/* -------------------------------------------- */

/** Liga o ouvinte do Narrador e devolve uma função que entrega um pedido como o servidor entrega. */
function socketOfGm() {
  actAs(gm);
  run.registerTeamManeuverSocket();
  return (request, ...rest) => game.socket.receive(run.SOCKET, request, ...rest);
}

test("o pedido que chega por socket vale pelo id que o Foundry acrescenta, não pelo userId escrito dentro dele", async () => {
  reset();
  const tony = hero({ name: "Tony", owner: "ana" });
  const peter = hero({ name: "Peter", owner: "bia" });
  const logan = hero({ name: "Logan", owner: "ana" });
  actAs(ana);
  const message = await run.postGathering({ actor: tony, type: "defensive", level: 1 });
  const receive = socketOfGm();

  // Bia manda o pedido dizendo que é o Narrador ("gm"): o Foundry diz que quem emitiu foi a Bia.
  await receive({ op: "join", messageId: message.id, actorId: logan.id, userId: "gm" }, "bia");
  assert.deepEqual(run.stateOf(message).members.map((m) => m.name), ["Tony"], "Bia não põe o personagem da Ana, nem se passando pelo Narrador");
  assert.equal(sys.notices.warn.length, 1);

  // Com o personagem dela, o pedido vale (e quem pediu fica registrado como a Bia).
  await receive({ op: "join", messageId: message.id, actorId: peter.id, userId: "gm" }, "bia");
  assert.deepEqual(run.stateOf(message).members.map((m) => [m.name, m.userId]), [["Tony", "ana"], ["Peter", "bia"]]);

  // Bia também não ativa nem desfaz a reunião da Ana, mesmo escrevendo "gm" no pedido.
  await receive({ op: "activate", messageId: message.id, userId: "gm" }, "bia");
  await receive({ op: "cancel", messageId: message.id, userId: "gm" }, "bia");
  assert.equal(run.stateOf(message).status, "gathering");
  assert.equal(tony.system.focus.value, 40);

  // A Ana, dona de quem chamou a equipe, desfaz.
  await receive({ op: "cancel", messageId: message.id, userId: "bia" }, "ana");
  assert.equal(run.stateOf(message).status, "cancelled");
});

test("um argumento a mais no pedido (cliente tentando se passar por outro) é recusado", async () => {
  reset();
  const tony = hero({ name: "Tony", owner: "ana" });
  const logan = hero({ name: "Logan", owner: "ana" });
  actAs(ana);
  const message = await run.postGathering({ actor: tony, type: "defensive", level: 1 });
  const receive = socketOfGm();

  // O cliente emitiu (pedido, "gm") e o servidor acrescentou o id verdadeiro: chegam dois argumentos depois do pedido.
  await receive({ op: "join", messageId: message.id, actorId: logan.id }, "gm", "bia");
  assert.equal(run.stateOf(message).members.length, 1);
  assert.equal(sys.notices.warn.length, 0, "foi ignorado, nem chegou a avisar");
});

test("sem o id do Foundry (servidor que não o acrescenta) vale o do pedido, como antes", async () => {
  reset();
  const tony = hero({ name: "Tony", owner: "ana" });
  const peter = hero({ name: "Peter", owner: "bia" });
  actAs(ana);
  const message = await run.postGathering({ actor: tony, type: "defensive", level: 1 });
  const receive = socketOfGm();
  await receive({ op: "join", messageId: message.id, actorId: peter.id, userId: "bia" });
  assert.deepEqual(run.stateOf(message).members.map((m) => m.name), ["Tony", "Peter"]);
  await receive({ op: "join", messageId: message.id, actorId: peter.id });
  assert.equal(run.stateOf(message).members.length, 2, "sem quem pediu, nada acontece");
  assert.equal(run.socketSender({ userId: "bia" }, []), "bia");
  assert.equal(run.socketSender({ userId: "bia" }, ["ana"]), "ana");
  assert.equal(run.socketSender({ userId: "bia" }, [{}]), "bia", "um argumento que não é um id não vale");
  assert.equal(run.socketSender({}, []), null);
  assert.equal(run.socketSender({ userId: "bia" }, ["ana", "gm"]), null);
});

test("só o Narrador ativo atende, e pedido sem operação ou sem mensagem é ignorado", async () => {
  reset();
  const tony = hero({ name: "Tony", owner: "ana" });
  const peter = hero({ name: "Peter", owner: "bia" });
  actAs(ana);
  const message = await run.postGathering({ actor: tony, type: "defensive", level: 1 });
  const receive = socketOfGm();

  // Outro Narrador é o ativo: este cliente não faz nada.
  game.users.activeGM = { id: "gm2", isGM: true, isSelf: false };
  await receive({ op: "join", messageId: message.id, actorId: peter.id }, "bia");
  assert.equal(run.stateOf(message).members.length, 1);

  game.users.activeGM = gm;
  await receive({ messageId: message.id, actorId: peter.id }, "bia");
  await receive({ op: "join", actorId: peter.id }, "bia");
  await receive(null, "bia");
  assert.equal(run.stateOf(message).members.length, 1);

  await receive({ op: "join", messageId: message.id, actorId: peter.id }, "bia");
  assert.equal(run.stateOf(message).members.length, 2);
});

/* -------------------------------------------- */
/*  Cobrança que falha no meio                  */
/* -------------------------------------------- */

test("um membro cuja ficha foi apagada não paga nem conta: ninguém é cobrado se sobram menos de 2", async () => {
  reset();
  game.combat = fakeCombat();
  const tony = hero({ name: "Tony", owner: "ana", focus: 40 });
  const peter = hero({ name: "Peter", owner: "bia", focus: 40 });
  const message = await gather({ caller: tony, others: [peter] });
  game.actors.delete(peter.id);

  const out = await activate(message);
  assert.equal(out.ok, false);
  assert.equal(out.reason, "fewPayers");
  assert.equal(tony.system.focus.value, 40, "o Foco do Tony não foi gasto à toa");
  assert.equal(run.stateOf(message).status, "gathering");
  assert.equal(game.combat.getFlag("mmrpg", "teamManeuver"), undefined);
  assert.equal(ChatMessage.created.length, 1, "só o cartão da reunião; não saiu o cartão da ativação");
});

test("se a cobrança falha no meio, quem já pagou recebe o que gastou de volta (Foco e Karma) e nada é ativado", async () => {
  reset();
  game.combat = fakeCombat();
  const tony = hero({ name: "Tony", owner: "ana", focus: 40, karma: 2 });
  const sombra = hero({ name: "Sombra", owner: "bia", focus: 3, karma: 2 }); // paga 1 de Karma
  const peter = hero({ name: "Peter", owner: "bia", focus: 40 });
  const message = await gather({ caller: tony, others: [sombra, peter], type: "defensive", level: 2 });
  peter.update = async () => {
    throw new Error("o banco de dados falhou");
  };

  await assert.rejects(() => activate(message), /banco de dados/);
  assert.equal(tony.system.focus.value, 40, "o Foco do Tony voltou");
  assert.equal(sombra.system.karma.value, 2, "o Karma da Sombra voltou");
  assert.equal(sombra.system.focus.value, 3);
  assert.equal(run.stateOf(message).status, "gathering", "a reunião continua aberta");
  assert.equal(game.combat.getFlag("mmrpg", "teamManeuver"), undefined, "nada ficou marcado como usado");
  assert.equal([...tony.effects].length, 0, "nenhuma Redução de Dano foi criada");
  assert.equal(ChatMessage.created.length, 1, "não saiu o cartão da ativação");
  assert.match(JSON.stringify(tony.system.activityLog), /devolvido/, "o Histórico diz que o custo voltou");
});
