/**
 * Gasto de Karma: regras puras (Livro Básico, Bad Karma do Spider-Verse, A Primeira Família de Secret Wars)
 * e o que a ficha e o cartão de rolagem fazem com elas. Roda sobre o Foundry simulado (tests/support).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadSystem } from "./support/load-system.mjs";
import { ChatMessage } from "./support/foundry-stub.mjs";

const sys = await loadSystem();
const K = await import("../module/helpers/karma.mjs");
const D = await import("../module/helpers/d616.mjs");
const vitals = await import("../module/helpers/vitals.mjs");
const { ChatMessageMarvel } = await import("../module/documents/chat-message.mjs");
const { MarvelDie } = await import("../module/dice/dietype/marvel-die.mjs");

/** Personagem de teste: Rank 3, Karma 3 (herói), com os itens pedidos. */
function hero({ name = "Herói", karma = 3, bad = 0, borrowed = 0, items = [], rank = 3 } = {}) {
  const actor = new CONFIG.Actor.documentClass({
    name,
    type: "character",
    system: {
      attributes: { rank: { value: rank } },
      abilities: { mle: { value: 4 }, agl: { value: 5 }, res: { value: 2 }, vig: { value: 1 }, ego: { value: 1 }, log: { value: 2 } },
      health: { value: 60 },
      focus: { value: 30 },
      karma: { value: karma, bad, borrowed },
    },
    items,
  });
  actor.hasPlayerOwner = true;
  game.actors.set(actor.id, actor);
  return actor;
}

function reset() {
  game.actors.clear();
  game.items.clear();
  game.user.targets.clear();
  game.user.isGM = true;
  game.settings.values.sharedKarma = false;
  game.settings.values.recoveryAddsAbility = true;
  ChatMessage.created.length = 0;
  sys.notices.warn.length = 0;
  sys.notices.error.length = 0;
}

const weirdTrait = { name: "Weird", type: "trait" };

/* -------------------------------------------- */
/*  Regras puras                                */
/* -------------------------------------------- */

test("o traço Weird é reconhecido em inglês e em português", () => {
  for (const name of ["Weird", "weird", "Estranho", "Estranha", "Weird (Spider-Verse)"]) assert.equal(K.isWeirdName(name), true, name);
  for (const name of ["Weirdo", "Strange", "Tough", "", null, undefined]) assert.equal(K.isWeirdName(name), false, String(name));
  assert.equal(K.hasWeird(["Hero", "Weird"]), true);
  assert.equal(K.hasWeird([]), false);
});

test("1 Karma por personagem por teste: o segundo só vale para quem tem Weird", () => {
  const first = K.planKarmaSpend({ available: 3, spentOnCheck: 0 });
  assert.deepEqual(first, { ok: true, source: "own", bad: 0, reason: "" });
  assert.deepEqual(K.planKarmaSpend({ available: 3, spentOnCheck: 1 }), { ok: false, source: null, bad: 0, reason: "limit" });
  assert.deepEqual(K.planKarmaSpend({ available: 3, spentOnCheck: 1, weird: true }), { ok: true, source: "own", bad: 1, reason: "" });
});

test("sem Karma, quem não é Weird não gasta; o Weird empresta até o Rank por dia", () => {
  assert.equal(K.planKarmaSpend({ available: 0 }).reason, "noKarma");
  assert.equal(K.planKarmaSpend({ available: 0, borrowedToday: 1, rank: 3 }).reason, "noKarma");
  assert.deepEqual(K.planKarmaSpend({ available: 0, weird: true, borrowedToday: 2, rank: 3 }), { ok: true, source: "borrowed", bad: 1, reason: "" });
  assert.equal(K.planKarmaSpend({ available: 0, weird: true, borrowedToday: 3, rank: 3 }).reason, "borrowLimit");
  assert.equal(K.planKarmaSpend({ available: 0, weird: true, borrowedToday: 0, rank: 0 }).ok, true, "Rank mínimo 1");
});

test("A Primeira Família: sem Karma, gasta o de outro membro; o próprio Karma vem antes", () => {
  assert.deepEqual(K.planKarmaSpend({ available: 0, shared: true, donors: 2 }), { ok: true, source: "team", bad: 0, reason: "" });
  assert.equal(K.planKarmaSpend({ available: 0, shared: true, donors: 0 }).reason, "noKarma");
  assert.equal(K.planKarmaSpend({ available: 0, shared: false, donors: 2 }).reason, "noKarma", "a manobra precisa estar valendo");
  assert.equal(K.planKarmaSpend({ available: 2, shared: true, donors: 2 }).source, "own");
  assert.equal(K.planKarmaSpend({ available: 0, shared: true, donors: 1, spentOnCheck: 1 }).reason, "limit", "continua 1 por teste");
});

test("karmaAfterSpend: o ponto próprio sai da ficha, o emprestado conta no dia, o extra cria Bad Karma", () => {
  const karma = { value: 2, bad: 0, borrowed: 0 };
  assert.deepEqual(K.karmaAfterSpend(karma, { source: "own", bad: 0 }), { value: 1, bad: 0, borrowed: 0 });
  assert.deepEqual(K.karmaAfterSpend(karma, { source: "own", bad: 1 }), { value: 1, bad: 1, borrowed: 0 });
  assert.deepEqual(K.karmaAfterSpend({ value: 0, bad: 1, borrowed: 1 }, { source: "borrowed", bad: 1 }), { value: 0, bad: 2, borrowed: 2 });
  assert.deepEqual(K.karmaAfterSpend(karma, { source: "team", bad: 0 }), { value: 2, bad: 0, borrowed: 0 }, "quem pede não perde o seu");
});

test("karmaAfterAward: o Karma ganho paga Bad Karma antes e pode passar do padrão", () => {
  assert.deepEqual(K.karmaAfterAward({ value: 3, bad: 0 }, 2), { value: 5, bad: 0, paid: 0, gained: 2 });
  assert.deepEqual(K.karmaAfterAward({ value: 1, bad: 2 }, 1), { value: 1, bad: 1, paid: 1, gained: 0 });
  assert.deepEqual(K.karmaAfterAward({ value: 1, bad: 2 }, 5), { value: 4, bad: 0, paid: 2, gained: 3 });
  assert.deepEqual(K.karmaAfterAward({ value: 1, bad: 0 }, -3), { value: 1, bad: 0, paid: 0, gained: 0 });
});

test("karmaAfterSleep: volta ao padrão, o excesso some, paga Bad Karma e não herói fica sem", () => {
  assert.deepEqual(K.karmaAfterSleep({ value: 0, max: 3, bad: 0 }), { value: 3, bad: 0, paid: 0, gained: 3, lost: 0 });
  assert.deepEqual(K.karmaAfterSleep({ value: 5, max: 3, bad: 0 }), { value: 3, bad: 0, paid: 0, gained: 0, lost: 2 });
  assert.deepEqual(K.karmaAfterSleep({ value: 1, max: 3, bad: 1 }), { value: 2, bad: 0, paid: 1, gained: 1, lost: 0 });
  assert.deepEqual(K.karmaAfterSleep({ value: 0, max: 3, bad: 5 }), { value: 0, bad: 2, paid: 3, gained: 0, lost: 0 });
  assert.deepEqual(K.karmaAfterSleep({ value: 2, max: 0, bad: 0 }), { value: 0, bad: 0, paid: 0, gained: 0, lost: 2 });
});

test("o Karma gasto num teste é contado por personagem", () => {
  assert.equal(K.karmaSpentOn({}, "a"), 0);
  assert.equal(K.karmaSpentOn(undefined, "a"), 0);
  const once = K.withKarmaSpent({}, "a");
  assert.deepEqual(once, { a: 1 });
  assert.deepEqual(K.withKarmaSpent({ karma: once }, "b"), { a: 1, b: 1 });
  assert.deepEqual(K.withKarmaSpent({ karma: once }, "a"), { a: 2 });
});

/* -------------------------------------------- */
/*  Ficha                                       */
/* -------------------------------------------- */

test("a ficha guarda Bad Karma e Karma emprestado (padrão 0)", () => {
  reset();
  const actor = hero();
  assert.equal(actor.system.karma.bad, 0);
  assert.equal(actor.system.karma.borrowed, 0);
  assert.equal(vitals.karmaState(actor).weird, false);
  assert.equal(vitals.karmaState(hero({ name: "Aranha", items: [weirdTrait] })).weird, true);
});

test("pagar o ponto de Karma tira 1 da ficha e escreve no histórico", async () => {
  reset();
  const actor = hero();
  const info = vitals.planKarma(actor, 0);
  assert.equal(info.plan.source, "own");
  const out = await vitals.payKarma(actor, info, { reason: "Edge" });
  assert.deepEqual([out.remaining, out.bad, out.badGained], [2, 0, 0]);
  assert.equal(actor.system.karma.value, 2);
  assert.match(actor.system.activityLog.at(-1).text, /Gastou 1 de Karma: 3 → 2 \(Edge\)/);
});

test("Weird: o segundo ponto no mesmo teste cria Bad Karma; sem Karma o ponto é emprestado", async () => {
  reset();
  const actor = hero({ name: "Aranha", karma: 1, items: [weirdTrait] });
  await vitals.payKarma(actor, vitals.planKarma(actor, 0));
  assert.equal(actor.system.karma.value, 0);

  const second = vitals.planKarma(actor, 1);
  assert.deepEqual([second.plan.source, second.plan.bad], ["borrowed", 1], "sem Karma sobra só o empréstimo");
  await vitals.payKarma(actor, second);
  assert.deepEqual([actor.system.karma.value, actor.system.karma.bad, actor.system.karma.borrowed], [0, 1, 1]);

  await vitals.payKarma(actor, vitals.planKarma(actor, 0));
  await vitals.payKarma(actor, vitals.planKarma(actor, 0));
  assert.equal(actor.system.karma.borrowed, 3, "até o Rank");
  assert.equal(vitals.planKarma(actor, 0).plan.reason, "borrowLimit");
  assert.equal(vitals.karmaPlanOk(vitals.planKarma(actor, 0), actor.name), false);
  assert.match(sys.notices.warn.at(-1), /Aranha/);
});

test("A Primeira Família: o ponto sai do colega com mais Karma", async () => {
  reset();
  game.settings.values.sharedKarma = true;
  const actor = hero({ name: "Sem Karma", karma: 0 });
  const rich = hero({ name: "Rico", karma: 3 });
  const poor = hero({ name: "Pobre", karma: 1 });
  const info = vitals.planKarma(actor, 0);
  assert.equal(info.plan.source, "team");
  assert.equal(info.donor, rich);
  const out = await vitals.payKarma(actor, info, {});
  assert.equal(actor.system.karma.value, 0);
  assert.equal(rich.system.karma.value, 2);
  assert.equal(poor.system.karma.value, 1);
  assert.equal(out.donor, rich);
  assert.match(rich.system.activityLog.at(-1).text, /Sem Karma/);

  game.settings.values.sharedKarma = false;
  assert.equal(vitals.planKarma(actor, 0).plan.ok, false, "desligada, não vale");
});

test("dar Karma passa do padrão, paga Bad Karma antes e avisa no chat", async () => {
  reset();
  const actor = hero({ karma: 3, bad: 1 });
  const out = await vitals.awardKarma(actor, 3, { reason: "Boa interpretação", announce: true });
  assert.deepEqual(out, { from: 3, to: 5, gained: 2, paid: 1 });
  assert.equal(actor.system.karma.value, 5, "maior que o Rank 3");
  assert.equal(actor.system.karma.bad, 0);
  assert.match(actor.system.activityLog.at(-1).text, /Ganhou 3 de Karma: 3 → 5 \(Boa interpretação\)/);
  assert.match(ChatMessage.created.at(-1).content, /ganhou/);
  assert.equal(await vitals.awardKarma(actor, 0), null);
});

test("uma consequência do Bad Karma tira 1 ponto dele", async () => {
  reset();
  const actor = hero({ bad: 2 });
  assert.deepEqual(await vitals.chargeBadKarma(actor), { from: 2, to: 1 });
  assert.equal(actor.system.karma.bad, 1);
  await vitals.chargeBadKarma(actor);
  assert.equal(await vitals.chargeBadKarma(actor), null, "sem Bad Karma não há o que cobrar");
  assert.equal(actor.system.karma.bad, 0);
});

test("boa noite de sono: Karma volta ao padrão, o excesso some, paga Bad Karma e zera o empréstimo", async () => {
  reset();
  const actor = hero({ karma: 5, bad: 0, borrowed: 2 });
  await actor.rest({ sleepHours: 8 });
  assert.equal(actor.system.karma.value, 3, "o excesso do prêmio some");
  assert.equal(actor.system.karma.borrowed, 0);

  const debtor = hero({ name: "Devedor", karma: 0, bad: 2, borrowed: 3, items: [weirdTrait] });
  await debtor.rest({ sleepHours: 8 });
  assert.deepEqual([debtor.system.karma.value, debtor.system.karma.bad, debtor.system.karma.borrowed], [1, 0, 0], "3 voltam, 2 pagam o Bad Karma");
  assert.match(debtor.system.activityLog.at(-1).text, /Boa noite de sono: Karma 0 → 1/);

  const light = hero({ name: "Leve", karma: 1, bad: 1 });
  await light.rest({ restHours: 4 });
  assert.deepEqual([light.system.karma.value, light.system.karma.bad], [1, 1], "descanso leve não mexe no Karma");
});

/* -------------------------------------------- */
/*  Recuperação com ajuda de aliado             */
/* -------------------------------------------- */

const roll = (marvel, total) => ({
  total,
  dice: [
    { total: 3, results: [{ active: true, result: 3 }] },
    { total: marvel, results: [{ active: true, result: marvel }] },
    { total: 3, results: [{ active: true, result: 3 }] },
  ],
});

test("um aliado paga o Karma e o teste usa o atributo de quem se recupera", async () => {
  reset();
  const down = hero({ name: "Caído", karma: 0 });
  const ally = hero({ name: "Aliado", karma: 2 });
  await down.update({ "system.health.value": 5 });
  let seen = null;
  down.rollAbility = async (key, options) => {
    seen = { key, options };
    return roll(4, 14);
  };
  const out = await down.recover("health", { helper: ally });
  assert.equal(out.passed, true);
  assert.equal(ally.system.karma.value, 1, "o aliado gastou");
  assert.equal(down.system.karma.value, 0);
  assert.equal(seen.key, "res");
  assert.equal(seen.options.noKarma, true, "recuperação não aceita Karma para re-rolar");
  assert.match(seen.options.flavorExtra, /Aliado/);
  assert.equal(down.system.health.value, 5 + 4 * 3 + 2);
  assert.match(ally.system.activityLog.at(-1).text, /ajudando Caído/);
});

test("sem Karma nem aliado a recuperação não rola; a própria recuperação também recusa o Karma no teste", async () => {
  reset();
  const down = hero({ name: "Caído", karma: 0 });
  let calls = 0;
  down.rollAbility = async (key, options) => {
    calls++;
    assert.equal(options.noKarma, true);
    return roll(4, 14);
  };
  assert.equal(await down.recover("health"), null);
  assert.equal(calls, 0);

  const ally = hero({ name: "Aliado", karma: 0 });
  assert.equal(await down.recover("focus", { helper: ally }), null);
  assert.equal(calls, 0);

  const fine = hero({ name: "Inteiro", karma: 1 });
  fine.rollAbility = down.rollAbility;
  await fine.recover("health", { helper: null });
  assert.equal(calls, 1);
});

/* -------------------------------------------- */
/*  Cartão de rolagem                           */
/* -------------------------------------------- */

/** Uma mensagem de rolagem d616 de mentira, com dados {d6, dM, d6} e os pedaços que o botão de Karma usa. */
function message({ dice = [2, 5, 4], marvel = null, flags = {}, speaker, whisper = [] } = {}) {
  const { PoolTerm } = foundry.dice.terms;
  const die = (value) => ({ results: [{ result: value, active: true }] });
  const marvelDie = Object.create(MarvelDie.prototype);
  marvelDie.results = [{ result: marvel ?? dice[1], active: true }];
  const left = die(dice[0]);
  const right = die(dice[2]);
  const pool = new PoolTerm();
  pool.rolls = [{ dice: [left], terms: [left] }, { dice: [marvelDie], terms: [marvelDie] }, { dice: [right], terms: [right] }];
  const total = dice[0] + (marvel === 1 ? 6 : dice[1]) + dice[2];

  const msg = Object.create(ChatMessageMarvel.prototype);
  const store = { mmrpg: { roll: { ability: "mle", ...flags } } };
  Object.assign(msg, { rolls: [{ terms: [pool], total }], isAuthor: true, whisper, speaker: {} });
  msg.getFlag = (scope, key) => key.split(".").reduce((o, k) => o?.[k], store[scope]);
  Object.defineProperty(msg, "speakerActor", { value: speaker });
  msg.calls = [];
  msg._retroDie = async (input) => {
    msg.calls.push(input);
    if (input.karma) store.mmrpg.roll.karma = K.withKarmaSpent(store.mmrpg.roll, input.karma.actorId);
    return { kept: "rolled", before: 2, after: 6, delta: 4, beforeFace: 2, afterFace: 6, total: total + 4 };
  };
  msg.store = store;
  return msg;
}

test("Edge de Karma: re-rola o pior dado, gasta 1 Karma e marca quem gastou na mensagem", async () => {
  reset();
  const actor = hero();
  const msg = message({ dice: [2, 5, 4], speaker: actor });
  await msg._handleKarmaButton("edge");
  assert.equal(msg.calls.length, 1);
  assert.deepEqual([msg.calls[0].action, msg.calls[0].dieIndex, msg.calls[0].karma.actorId], ["edge", 0, actor.id]);
  assert.equal(actor.system.karma.value, 2);
  assert.equal(K.karmaSpentOn(msg.store.mmrpg.roll, actor.id), 1);
  const note = ChatMessage.created.at(-1).content;
  assert.match(note, /Herói/);
  assert.match(note, /Karma restante: 2/);
});

test("o segundo Edge de Karma de quem não é Weird é recusado e não gasta Karma", async () => {
  reset();
  const actor = hero();
  const msg = message({ speaker: actor });
  await msg._handleKarmaButton("edge");
  await msg._handleKarmaButton("edge");
  assert.equal(msg.calls.length, 1);
  assert.equal(actor.system.karma.value, 2);
  assert.match(sys.notices.warn.at(-1), /já gastou 1 Karma/);
});

test("Weird gasta outro Karma no mesmo teste e fica com Bad Karma", async () => {
  reset();
  const actor = hero({ name: "Aranha", items: [weirdTrait] });
  const msg = message({ speaker: actor });
  await msg._handleKarmaButton("edge");
  await msg._handleKarmaButton("edge");
  assert.equal(msg.calls.length, 2);
  assert.equal(actor.system.karma.value, 1);
  assert.equal(actor.system.karma.bad, 1);
  assert.equal(K.karmaSpentOn(msg.store.mmrpg.roll, actor.id), 2);
});

test("se a mensagem não atualiza, o Karma não é gasto", async () => {
  reset();
  const actor = hero();
  const msg = message({ speaker: actor });
  msg._retroDie = async () => null;
  await msg._handleKarmaButton("edge");
  assert.equal(actor.system.karma.value, 3);
  assert.equal(ChatMessage.created.length, 0);
});

test("recuperação com Karma não aceita Karma para re-rolar", async () => {
  reset();
  const actor = hero();
  const msg = message({ speaker: actor, flags: { noKarma: true } });
  await msg._handleKarmaButton("edge");
  assert.equal(msg.calls.length, 0);
  assert.equal(actor.system.karma.value, 3);
  assert.match(sys.notices.warn.at(-1), /Recuperação/);
});

test("Edge de Karma sem Karma avisa; só quem rolou (ou o Narrador) usa", async () => {
  reset();
  const broke = hero({ karma: 0 });
  const msg = message({ speaker: broke });
  await msg._handleKarmaButton("edge");
  assert.equal(msg.calls.length, 0);
  assert.match(sys.notices.warn.at(-1), /sem Karma/);

  game.user.isGM = false;
  const other = message({ speaker: hero() });
  other.isAuthor = false;
  await other._handleKarmaButton("edge");
  assert.equal(other.calls.length, 0);
  assert.match(sys.notices.warn.at(-1), /Só quem fez a rolagem/);
});

test("Trouble de Karma: só o Narrador, no melhor dado, gastando o Karma do alvo", async () => {
  reset();
  const attacker = hero({ name: "Vilão", karma: 0 });
  const target = hero({ name: "Alvo", karma: 2 });
  game.user.targets.add({ actor: target });
  const msg = message({ dice: [3, 5, 6], speaker: attacker });
  await msg._handleKarmaButton("trouble");
  assert.equal(msg.calls.length, 1);
  assert.deepEqual([msg.calls[0].action, msg.calls[0].dieIndex, msg.calls[0].karma.actorId], ["trouble", 2, target.id]);
  assert.equal(target.system.karma.value, 1);
  assert.equal(attacker.system.karma.value, 0, "o atacante não paga nada");
  assert.match(ChatMessage.created.at(-1).content, /Trouble/);

  game.user.isGM = false;
  const blocked = message({ speaker: attacker });
  await blocked._handleKarmaButton("trouble");
  assert.equal(blocked.calls.length, 0);
  assert.match(sys.notices.warn.at(-1), /Só o Narrador/);
});

test("Trouble de Karma mira o dado Marvel quando o M é o melhor, e o 6, M, 6 ignora Trouble", async () => {
  reset();
  const attacker = hero({ name: "Vilão" });
  const target = hero({ name: "Alvo" });
  game.user.targets.add({ actor: target });
  const withM = message({ dice: [6, 1, 3], marvel: 1, speaker: attacker });
  await withM._handleKarmaButton("trouble");
  assert.equal(withM.calls[0].dieIndex, 1);

  const supreme = message({ dice: [6, 1, 6], marvel: 1, speaker: attacker });
  await supreme._handleKarmaButton("trouble");
  assert.equal(supreme.calls.length, 0);
  assert.equal(target.system.karma.value, 2, "o Karma do alvo não foi gasto");
  assert.match(sys.notices.warn.at(-1), /ignora Trouble/);
});

test("o mesmo alvo não gasta 2 Karma no mesmo teste; outro alvo pode", async () => {
  reset();
  const attacker = hero({ name: "Vilão" });
  const first = hero({ name: "Primeiro" });
  const second = hero({ name: "Segundo" });
  const msg = message({ speaker: attacker });
  game.user.targets.add({ actor: first });
  await msg._handleKarmaButton("trouble");
  await msg._handleKarmaButton("trouble");
  assert.equal(msg.calls.length, 1, "o segundo clique no mesmo alvo é recusado");
  assert.equal(first.system.karma.value, 2);

  game.user.targets.clear();
  game.user.targets.add({ actor: second });
  await msg._handleKarmaButton("trouble");
  assert.equal(msg.calls.length, 2);
  assert.equal(second.system.karma.value, 2);
});

test("Trouble de Karma sem alvo marcado escolhe entre os personagens dos jogadores, sem o atacante", async () => {
  reset();
  const attacker = hero({ name: "Vilão" });
  const msg = message({ speaker: attacker });
  await msg._handleKarmaButton("trouble");
  assert.equal(msg.calls.length, 0);
  assert.match(sys.notices.warn.at(-1), /Marque o alvo/);

  const lone = hero({ name: "Único" });
  await msg._handleKarmaButton("trouble");
  assert.equal(msg.calls.length, 1, "com um só candidato, é ele (o diálogo cai no primeiro da lista)");
  assert.equal(msg.calls[0].karma.actorId, lone.id);
});

test("dado Marvel sem resultado ou rolagem que não é d616 não quebra o botão de Karma", async () => {
  reset();
  const actor = hero();
  const msg = message({ speaker: actor });
  msg.rolls = [{ terms: [], total: 3 }];
  assert.equal(await msg._handleKarmaButton("edge"), null);
  assert.equal(actor.system.karma.value, 3);
});

test("D.worstDieIndex escolhe o dado que o Edge de Karma sugere", () => {
  const dice = (a, m, b) => [{ results: [{ result: a, active: true }] }, { results: [{ result: m, active: true }] }, { results: [{ result: b, active: true }] }];
  assert.equal(D.worstDieIndex(dice(2, 5, 4)), 0);
  assert.equal(D.worstDieIndex(dice(5, 5, 4)), 2);
});

/* -------------------------------------------- */
/*  Ficha: Dar Karma, Bad Karma, empréstimo     */
/* -------------------------------------------- */

const { MarvelMultiverseCharacterSheet } = sys.sheets;
const { renderTemplate } = await import("./support/foundry-stub.mjs");
const { makeRoot, FakeElement, eventOn } = await import("./support/fake-dom.mjs");

const vitalButton = (dataset) => {
  const el = new FakeElement({ tag: "button", classes: ["mm-vital"], dataset });
  el.closest = (sel) => (sel === ".mm-vital" ? el : null);
  return el;
};
const settle = () => new Promise((r) => setTimeout(r, 5));

async function sheetHtml(actor) {
  const sheet = new MarvelMultiverseCharacterSheet(actor);
  return renderTemplate(sheet.template, sheet.getData());
}

test("a aba Combate só mostra Bad Karma e empréstimo para quem tem Weird ou Bad Karma", async () => {
  reset();
  const plain = await sheetHtml(hero());
  assert.ok(!plain.includes("mm-karma-extra"), "personagem comum não vê o bloco");

  const weird = await sheetHtml(hero({ name: "Aranha", items: [weirdTrait], borrowed: 1 }));
  assert.match(weird, /mm-karma-extra/);
  assert.match(weird, /Emprestado hoje: <b>1\/3<\/b>/);
  assert.match(weird, /Bad Karma: <b>0<\/b>/);
  assert.ok(!weird.includes('data-action="charge"'), "sem Bad Karma não há o que cobrar");

  const indebted = await sheetHtml(hero({ bad: 2 }));
  assert.match(indebted, /Bad Karma: <b>2<\/b>/);
  assert.match(indebted, /data-action="charge"/);
});

test("o botão Dar Karma é do Narrador", async () => {
  reset();
  assert.match(await sheetHtml(hero()), /data-action="give"/);
  game.user.isGM = false;
  assert.ok(!(await sheetHtml(hero())).includes('data-action="give"'));
});

test("os botões da ficha: Ganhar passa do padrão, Cobrou tira Bad Karma, Dar Karma abre o diálogo", async () => {
  reset();
  const actor = hero({ karma: 3, bad: 2 });
  const sheet = new MarvelMultiverseCharacterSheet(actor);
  const root = makeRoot();
  sheet.activateListeners(root);
  const click = (el) => root.fire("click", eventOn(el));

  click(vitalButton({ action: "heal", pool: "karma" }));
  await settle();
  assert.deepEqual([actor.system.karma.value, actor.system.karma.bad], [3, 1], "o ponto pagou Bad Karma antes");
  click(vitalButton({ action: "heal", pool: "karma" }));
  await settle();
  assert.deepEqual([actor.system.karma.value, actor.system.karma.bad], [3, 0], "o segundo pagou o resto da dívida");
  click(vitalButton({ action: "heal", pool: "karma" }));
  await settle();
  assert.deepEqual([actor.system.karma.value, actor.system.karma.bad], [4, 0], "e depois passa do Rank 3");

  const debtor = hero({ name: "Devedor", bad: 1 });
  const root2 = makeRoot();
  new MarvelMultiverseCharacterSheet(debtor).activateListeners(root2);
  root2.fire("click", eventOn(vitalButton({ action: "charge", pool: "karma" })));
  await settle();
  assert.equal(debtor.system.karma.bad, 0);
  assert.match(ChatMessage.created.at(-1).content, /consequência/);

  const other = hero({ name: "Outro", karma: 1 });
  const DialogV2 = foundry.applications.api.DialogV2;
  DialogV2.prompt = async () => ({ amount: 2, reason: "Discurso inspirador", scope: "all" });
  try {
    click(vitalButton({ action: "give", pool: "karma" }));
    await settle();
    assert.equal(other.system.karma.value, 3, "todos os personagens dos jogadores ganharam");
    assert.equal(actor.system.karma.value, 6, "4 + 2");
    assert.match(other.system.activityLog.at(-1).text, /Discurso inspirador/);
  } finally {
    delete DialogV2.prompt;
  }
});

test("os diálogos devolvem undefined sem DialogV2.prompt e o formulário lido quando existe", async () => {
  const dialogs = await import("../module/helpers/karma-dialogs.mjs");
  const DialogV2 = foundry.applications.api.DialogV2;
  assert.equal(await dialogs.askKarmaDie({ dice: [], defaultIndex: 0 }), undefined);
  assert.equal(await dialogs.askKarmaAward({ name: "X" }), undefined);

  let seen = null;
  DialogV2.prompt = async (options) => {
    seen = options;
    const elements = { die: { value: "2" }, who: { value: "abc" } };
    return options.ok.callback({}, { form: { elements } });
  };
  try {
    const die = await dialogs.askKarmaDie({
      dice: [0, 1, 2].map((index) => ({ index, name: `dado ${index}`, value: "3" })),
      defaultIndex: 1,
      note: "Aviso <b>",
    });
    assert.equal(die, 2);
    assert.match(seen.content, /type="radio" name="die" value="1" checked/);
    assert.match(seen.content, /Aviso &lt;b&gt;/, "o aviso é escapado");
    assert.equal(await dialogs.askKarmaTarget({ candidates: [{ id: "abc", name: "Alvo", karma: 2 }] }), "abc");
    assert.match(seen.content, /Alvo \(Karma 2\)/);
    assert.equal(await dialogs.askRecoveryPayer({ name: "Caído", selfKarma: 0, helpers: [{ id: "abc", name: "Aliado", karma: 2 }] }), "abc");
  } finally {
    delete DialogV2.prompt;
  }
});

test("a chave de texto de cada Karma.* existe em pt-BR e en", async () => {
  const fs = await import("node:fs");
  const read = (f) => JSON.parse(fs.readFileSync(new URL(`../lang/${f}.json`, import.meta.url), "utf8")).MARVEL_MULTIVERSE;
  const [pt, en] = [read("pt-BR"), read("en")];
  const flat = (obj, prefix = "") => Object.entries(obj).flatMap(([k, v]) => (v && typeof v === "object" ? flat(v, `${prefix}${k}.`) : [`${prefix}${k}`]));
  assert.deepEqual(flat(pt.Karma).sort(), flat(en.Karma).sort());
  for (const key of ["Settings.sharedKarma.name", "Settings.sharedKarma.hint", "History.karmaAward", "History.badKarma", "History.karmaSleep", "Warn.supremeNoTrouble", "Combat.KarmaGain"]) {
    const get = (l) => key.split(".").reduce((o, k) => o?.[k], l);
    assert.ok(get(pt) && get(en), key);
  }

  // Toda chave MARVEL_MULTIVERSE.Karma.* que o código chama existe no idioma.
  const sources = ["module/documents/chat-message.mjs", "module/helpers/vitals.mjs", "module/helpers/karma-dialogs.mjs", "templates/dice/roll.hbs", "templates/actor/parts/actor-combat.hbs", "mmrpg.mjs"];
  const used = new Set();
  for (const file of sources) {
    const text = fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
    for (const m of text.matchAll(/MARVEL_MULTIVERSE\.Karma\.([A-Za-z.]+)/g)) used.add(m[1].replace(/\.$/, ""));
  }
  const missing = [...used].filter((key) => {
    const get = (l) => key.split(".").reduce((o, k) => o?.[k], l.Karma);
    return !(get(pt) !== undefined && get(en) !== undefined);
  });
  // Chaves montadas em tempo de execução (Karma.die.N, Karma.no.<motivo>, Karma.Reason.<motivo>) são conferidas pelos pais.
  assert.deepEqual(missing.filter((k) => !["no", "die", "Reason"].includes(k)), []);
});
