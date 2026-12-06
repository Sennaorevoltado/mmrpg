/**
 * Sedes (Headquarters) na mesa: o tipo de ator, o intervalo (começar, escolher a atividade, encerrar), o que cada atividade deixa
 * na ficha (Edge grátis, cura de descanso dobrada, reforço das Medidas de Segurança), o quadro da ficha, as ações da ficha
 * e a ficha desenhada nos vários estados. Roda sobre o Foundry simulado (tests/support): confere o código e os dados, não
 * substitui testar no Foundry.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { loadSystem } from "./support/load-system.mjs";
import { ChatMessage, renderTemplate } from "./support/foundry-stub.mjs";
import { FakeElement, eventOn, makeRoot } from "./support/fake-dom.mjs";
import { accessibilityProblems, balanceProblems, leakedText, nestedAnchors, parseHtml } from "./support/html.mjs";

const sys = await loadSystem();
const catalog = await import("../module/helpers/headquarters-catalog.mjs");
const rules = await import("../module/helpers/headquarters.mjs");
const fx = await import("../module/helpers/headquarters-effects.mjs");
const run = await import("../module/helpers/headquarters-run.mjs");
const viewMod = await import("../module/helpers/headquarters-view.mjs");
const { MarvelMultiverseHeadquartersSheet } = sys.sheets;

/* -------------------------------------------- */
/*  Mesa de mentira                             */
/* -------------------------------------------- */

const gm = { id: "gm", isGM: true };
const ana = { id: "ana", isGM: false };

const L = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));
const H = (key, data) => L(`MARVEL_MULTIVERSE.Headquarters.${key}`, data);

function actAs(user) {
  game.user.id = user.id;
  game.user.isGM = user.isGM;
}

function reset() {
  game.actors.clear();
  game.messages.clear();
  ChatMessage.created.length = 0;
  ChatMessage.updated.length = 0;
  sys.notices.warn.length = 0;
  sys.notices.info.length = 0;
  sys.notices.error.length = 0;
  sys.dialogs.length = 0;
  sys.dialogAnswer.value = true;
  actAs(gm);
}

/** Um personagem do mundo (Rank 3 por padrão; Saúde 10 e Foco 5 para o descanso ter o que curar). */
function hero({ name = "Aranha", rank = 3, karma = 3, health = 10, focus = 5, items = [], mine = true } = {}) {
  const actor = new CONFIG.Actor.documentClass({
    name,
    type: "character",
    items,
    system: {
      attributes: { rank: { value: rank } },
      abilities: { mle: { value: 4 }, agl: { value: 5 }, res: { value: 2 }, vig: { value: 1 }, ego: { value: 1 }, log: { value: 2 } },
      health: { value: health },
      focus: { value: focus },
      karma: { value: karma },
    },
  });
  // Para um jogador, só os personagens dele são dele (o simulador deixa todo mundo dono; aqui o teste desfaz isso).
  if (!mine) Object.defineProperty(actor, "isOwner", { get: () => false });
  game.actors.set(actor.id, actor);
  return actor;
}

const traitList = (...ids) => ids.map((id) => ({ id, count: 1, note: "" }));

/** Uma sede do mundo. */
function makeHq(system = {}, name = "Mansão de Teste") {
  const hq = new CONFIG.Actor.documentClass({ name, type: "headquarters", system });
  game.actors.set(hq.id, hq);
  return hq;
}

/** Roda `fn` com `Date.now` parado (o intervalo usa a hora para dar nome a si mesmo). */
async function atTime(ms, fn) {
  const real = Date.now;
  Date.now = () => ms;
  try {
    return await fn();
  } finally {
    Date.now = real;
  }
}

const T1 = 1_800_000_000_000;
const T2 = 1_800_000_900_000;
const open = (hq, time = T1) => atTime(time, () => run.startDowntime(hq));
const pick = (hq, actor, id, roll = 3) => run.participate(hq, actor, id, { roll: async () => roll });
const cards = () => ChatMessage.created.map((message) => message.content ?? "");
const lastCard = () => ChatMessage.created.at(-1);
const mmFlags = (message) => message?.flags?.mmrpg ?? {};
const ownEffects = (actor) => fx.downtimeEffects(actor);

/** Uma rolagem de mentira para o `rollAbility` (como em check.test.mjs). */
class FakeRoll {
  static sent = [];
  constructor(formula, data) {
    this.formula = formula;
    this.data = data;
  }
  async toMessage(message, options) {
    FakeRoll.sent.push({ formula: this.formula, message, options });
  }
}

function withFakeRoll(fn) {
  return async () => {
    const original = CONFIG.Dice.MarvelMultiverseRoll;
    CONFIG.Dice.MarvelMultiverseRoll = FakeRoll;
    FakeRoll.sent.length = 0;
    try {
      await fn();
    } finally {
      CONFIG.Dice.MarvelMultiverseRoll = original;
    }
  };
}

/** Roda `fn` com o `Roll` do Foundry trocado por um que sempre tira `total` e anota o que mandou ao chat. */
async function withD6(total, fn) {
  const sent = [];
  const RealRoll = globalThis.Roll;
  globalThis.Roll = class {
    constructor(formula) {
      this.formula = formula;
      this.total = total;
    }
    async evaluate() {
      return this;
    }
    async toMessage(message, options) {
      sent.push({ formula: this.formula, message, options });
    }
  };
  try {
    await fn(sent);
  } finally {
    globalThis.Roll = RealRoll;
  }
  return sent;
}

/* -------------------------------------------- */
/*  O tipo de ator                              */
/* -------------------------------------------- */

test("a sede é um tipo de ator registrado, com dados válidos e vazios por padrão", () => {
  reset();
  const manifest = JSON.parse(fs.readFileSync(new URL("../system.json", import.meta.url), "utf8"));
  assert.ok("headquarters" in manifest.documentTypes.Actor, "o system.json lista o tipo headquarters");
  assert.ok(CONFIG.Actor.dataModels.headquarters);

  const hq = makeHq();
  assert.deepEqual(hq.system.validate(), []);
  assert.equal(hq.system.rank, 0);
  assert.deepEqual(hq.system.traits, []);
  assert.deepEqual(hq.system.tags, []);
  assert.deepEqual(hq.system.members, []);
  assert.equal(hq.system.damage, 0);
  assert.equal(hq.system.downtime.id, "");
  assert.equal(hq.system.squatting, false);
  assert.equal(hq.system.prisoners, false);
  assert.equal(hq.system.funding.kind, "");
});

test("os dados da sede aceitam traços, tags, equipe e financiamento; uma lista nova troca a antiga", async () => {
  reset();
  const hq = makeHq({
    traits: [{ id: "security-active", count: 2, note: "lasers" }, { id: "kitchen", count: 1, note: "" }],
    tags: [{ id: "high-tech", note: "" }],
    funding: { kind: "corporate", source: "Stark" },
  });
  assert.deepEqual(hq.system.validate(), []);
  assert.equal(hq.system.traits[0].count, 2);
  assert.equal(hq.system.funding.kind, "corporate");

  await hq.update({ "system.traits": [{ id: "armory", count: 1, note: "" }] });
  assert.deepEqual(hq.system.traits.map((t) => t.id), ["armory"], "a lista nova substitui a antiga inteira");
});

/* -------------------------------------------- */
/*  Começar e encerrar o intervalo              */
/* -------------------------------------------- */

test("só o Narrador começa o intervalo: o jogador recebe um aviso e nada muda", async () => {
  reset();
  const hq = makeHq({ traits: traitList("kitchen") });
  actAs(ana);
  assert.equal(await run.startDowntime(hq), null);
  assert.equal(hq.system.downtime.id, "");
  assert.equal(run.downtimeOpen(hq), false);
  assert.equal(sys.notices.warn.at(-1), H("Warn.notAllowed"));
  assert.equal(ChatMessage.created.length, 0);
});

test("começar o intervalo abre a escolha, dá nome ao intervalo e conta no chat com a marca da sede", async () => {
  reset();
  const hq = makeHq({ traits: traitList("kitchen") });
  const id = await open(hq);
  assert.equal(id, `dt-${T1.toString(36)}`);
  assert.equal(hq.system.downtime.id, id);
  assert.equal(hq.system.downtime.startedAt, T1);
  assert.equal(run.downtimeOpen(hq), true);

  const card = lastCard();
  assert.deepEqual(mmFlags(card), { hq: hq.uuid, downtime: id });
  assert.ok(card.content.includes(H("Card.started", { hq: hq.name })));
  assert.ok(card.content.includes(H("Card.startedHint", { karma: rules.DOWNTIME_KARMA })));
  assert.deepEqual(leakedText(card.content), []);
  assert.deepEqual(balanceProblems(card.content), []);
});

test("um novo intervalo tira o que o anterior deixou, em quem estiver, e não mexe nas outras sedes", async () => {
  reset();
  const doc = hero({ name: "Doutora" });
  const outsider = hero({ name: "Visitante" });
  const hq = makeHq({ traits: traitList("kitchen", "library"), members: [doc.uuid, outsider.uuid] }, "Mansão");
  const other = makeHq({ traits: traitList("kitchen"), members: [doc.uuid] }, "Torre");

  await open(hq, T1);
  await open(other, T1);
  assert.equal(await pick(hq, doc, "kitchen"), true);
  assert.equal(await pick(hq, outsider, "library"), true);
  assert.equal(await pick(other, doc, "kitchen"), true);
  assert.equal(fx.downtimeEffects(doc).length, 2, "uma de cada sede");

  // O visitante saiu da equipe, mas o efeito dele ainda está na ficha dele.
  await hq.update({ "system.members": [doc.uuid] });
  await open(hq, T2);

  assert.deepEqual(fx.downtimeEffects(doc, hq.uuid), [], "a Mansão limpou o que era dela");
  assert.deepEqual(fx.downtimeEffects(outsider, hq.uuid), [], "até em quem já saiu da equipe");
  assert.equal(fx.downtimeEffects(doc, other.uuid).length, 1, "o efeito da Torre continua");
  assert.equal(hq.system.downtime.id, `dt-${T2.toString(36)}`);
});

test("uma sede destruída não abre intervalo", async () => {
  reset();
  const hq = makeHq({ traits: traitList("kitchen"), damage: 2 });
  assert.equal(run.hqDamageStatus(hq), "destroyed");
  assert.equal(await open(hq), null);
  assert.equal(hq.system.downtime.id, "");
  assert.equal(sys.notices.warn.at(-1), H("Warn.destroyed"));
  assert.equal(ChatMessage.created.length, 0);
});

test("encerrar o intervalo: só o Narrador; tira a cura dobrada e deixa o Edge grátis e o reforço até o próximo", async () => {
  reset();
  const a = hero({ name: "Ana" });
  const b = hero({ name: "Beto" });
  const c = hero({ name: "Cris" });
  const hq = makeHq({ traits: traitList("kitchen", "medical-bay", "security-active"), members: [a.uuid, b.uuid, c.uuid] });
  const id = await open(hq);
  await pick(hq, a, "kitchen");
  await pick(hq, b, "medical-bay");
  await pick(hq, c, "security-active");

  actAs(ana);
  assert.equal(await run.endDowntime(hq), false);
  assert.equal(sys.notices.warn.at(-1), H("Warn.notAllowed"));
  assert.equal(hq.system.downtime.id, id, "o intervalo continua aberto");

  actAs(gm);
  ChatMessage.created.length = 0;
  assert.equal(await run.endDowntime(hq), true);
  assert.equal(hq.system.downtime.id, "");
  assert.equal(hq.system.downtime.startedAt, T1, "a hora de início fica");
  assert.equal(fx.downtimeEffects(b, hq.uuid).length, 0, "a cura dobrada acabou");
  assert.equal(fx.downtimeEffects(a, hq.uuid).length, 1, "o Edge grátis fica até o próximo intervalo");
  assert.equal(fx.downtimeEffects(c, hq.uuid).length, 1, "o reforço da segurança fica até o próximo intervalo");
  assert.deepEqual(mmFlags(lastCard()), { hq: hq.uuid, downtimeEnded: true });
  assert.ok(lastCard().content.includes(H("Card.ended", { hq: hq.name })));

  // Sem intervalo aberto não há o que encerrar.
  ChatMessage.created.length = 0;
  assert.equal(await run.endDowntime(hq), false);
  assert.equal(ChatMessage.created.length, 0);
});

test("encerrar com prisioneiros e ninguém vigiando as celas avisa da fuga (TN 20)", async () => {
  reset();
  const a = hero({ name: "Ana" });
  const hq = makeHq({ traits: traitList("holding-cells", "kitchen"), prisoners: true, members: [a.uuid] });

  await open(hq, T1);
  await pick(hq, a, "kitchen");
  await run.endDowntime(hq);
  assert.ok(lastCard().content.includes(H("Card.escape", { tn: rules.ESCAPE_TN })), "ninguém ficou nas celas");
  assert.ok(lastCard().content.includes('class="-warn"'));

  await open(hq, T2);
  await pick(hq, a, "holding-cells");
  await run.endDowntime(hq);
  assert.ok(!lastCard().content.includes('class="-warn"'), "alguém vigiou as celas");

  // Sem prisioneiros também não há aviso.
  const quiet = makeHq({ traits: traitList("holding-cells"), prisoners: false }, "Sem presos");
  await open(quiet, T1);
  await run.endDowntime(quiet);
  assert.ok(!lastCard().content.includes('class="-warn"'));
});

/* -------------------------------------------- */
/*  Escolher a atividade                        */
/* -------------------------------------------- */

test("escolher a Cozinha paga 1 de Karma, rola 1d6 de verdade e deixa Edge grátis em Resiliência", async () => {
  reset();
  const a = hero({ name: "Ana", karma: 3 });
  const hq = makeHq({ traits: traitList("kitchen"), members: [a.uuid] });
  const id = await open(hq);
  const flavors = [];

  const done = await run.participate(hq, a, "kitchen", {
    roll: async (actor, flavor) => {
      assert.equal(actor, a);
      flavors.push(flavor);
      return 4;
    },
  });
  assert.equal(done, true);
  assert.equal(a.system.karma.value, 2, "o intervalo custa 1 de Karma");
  assert.deepEqual(flavors, [H("Card.edgeRoll", { hq: hq.name, activity: run.activityName("kitchen") })]);

  const [effect] = fx.downtimeEffects(a, hq.uuid);
  const info = fx.downtimeInfo(effect);
  assert.deepEqual(
    { activity: info.activity, trait: info.trait, kind: info.kind, ability: info.ability, attacksOnly: info.attacksOnly, remaining: info.remaining, total: info.total },
    { activity: "kitchen", trait: "kitchen", kind: "edge", ability: "res", attacksOnly: false, remaining: 4, total: 4 }
  );
  assert.equal(info.downtimeId, id);
  assert.equal(info.hq, hq.uuid);
  assert.equal(info.hqName, hq.name);
  assert.equal(effect.img, "icons/svg/d6-grey.svg");
  assert.ok(effect.name.includes(run.activityName("kitchen")) && effect.name.includes(hq.name));
  assert.ok(effect.description.includes(H("edgeLeft", { left: 4, total: 4 })), "a descrição conta os Edges que restam");

  // O cartão do chat conta o que foi escolhido e quanto custou, na voz do personagem.
  const card = lastCard();
  assert.deepEqual(mmFlags(card), { hq: hq.uuid, downtime: id, activity: "kitchen" });
  assert.equal(card.speaker.actor, a.id);
  assert.ok(card.content.includes(H("Card.chose", { name: a.name, activity: run.activityName("kitchen"), hq: hq.name })));
  assert.ok(card.content.includes(H("Card.edge", { count: 4, ability: L(CONFIG.MARVEL_MULTIVERSE.abilities.res) })));
  assert.ok(card.content.includes(H("Card.cost", { karma: 1 })));
  assert.deepEqual(leakedText(card.content), []);
  assert.deepEqual(balanceProblems(card.content), []);
  assert.equal(a.system.activityLog.at(-1).type, "rest");
  assert.ok(a.system.activityLog.at(-1).text.includes(hq.name));
});

test("o 1d6 do Edge fica entre 1 e 6, mesmo que a rolagem diga outra coisa", async () => {
  reset();
  const hq = makeHq({ traits: traitList("kitchen") });
  await open(hq);
  for (const [roll, want] of [[9, 6], [0, 1], [-3, 1], [6, 6], [1, 1]]) {
    const a = hero({ name: `Teste ${roll}` });
    await hq.update({ "system.members": [...hq.system.members, a.uuid] });
    assert.equal(await pick(hq, a, "kitchen", roll), true);
    assert.equal(fx.downtimeInfo(fx.downtimeEffects(a)[0]).remaining, want, `rolagem ${roll}`);
  }
});

test("o 1d6 padrão sai no chat como uma rolagem de verdade, com o nome da sede e da atividade", async () => {
  reset();
  const a = hero({ name: "Ana" });
  const hq = makeHq({ traits: traitList("library"), members: [a.uuid] });
  await open(hq);

  const sent = await withD6(5, async () => {
    assert.equal(await run.participate(hq, a, "library"), true);
  });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].formula, "1d6");
  assert.equal(sent[0].message.flavor, H("Card.edgeRoll", { hq: hq.name, activity: run.activityName("library") }));
  assert.equal(fx.downtimeInfo(fx.downtimeEffects(a)[0]).remaining, 5);
});

test("cada personagem escolhe uma atividade por intervalo; num intervalo novo escolhe outra", async () => {
  reset();
  const a = hero({ name: "Ana", karma: 3 });
  const hq = makeHq({ traits: traitList("kitchen", "library"), members: [a.uuid] });
  await open(hq, T1);
  assert.equal(await pick(hq, a, "kitchen"), true);
  assert.equal(run.participationProblem(hq, a, "library"), "alreadyIn");
  assert.equal(await pick(hq, a, "library"), false);
  assert.equal(sys.notices.warn.at(-1), H("Warn.alreadyIn"));
  assert.equal(a.system.karma.value, 2, "a segunda tentativa não cobra Karma");
  assert.equal(fx.downtimeEffects(a).length, 1);

  await open(hq, T2);
  assert.equal(fx.downtimeEffects(a).length, 0, "o intervalo novo limpou o anterior");
  assert.equal(await pick(hq, a, "library"), true);
  assert.equal(a.system.karma.value, 1);
  assert.equal(fx.downtimeInfo(fx.downtimeEffects(a)[0]).activity, "library");
});

test("quem não pode escolher é barrado antes de pagar: sem intervalo, sem equipe, sem dono, atividade que a sede não tem, destruída", async () => {
  reset();
  const mine = hero({ name: "Minha" });
  const theirs = hero({ name: "Dela", mine: false });
  const stranger = hero({ name: "Estranho" });
  const hq = makeHq({ traits: traitList("kitchen"), members: [mine.uuid, theirs.uuid] });

  // Sem intervalo aberto.
  assert.equal(run.participationProblem(hq, mine, "kitchen"), "noDowntime");

  await open(hq);
  assert.equal(run.participationProblem(hq, mine, "kitchen"), null);
  assert.equal(run.participationProblem(hq, stranger, "kitchen"), "notMember");
  assert.equal(run.participationProblem(hq, null, "kitchen"), "notMember");
  assert.equal(run.participationProblem(hq, mine, "library"), "unknownActivity", "a sede não tem Biblioteca");
  assert.equal(run.participationProblem(hq, mine, "inventado"), "unknownActivity");
  // O Narrador escolhe por qualquer um; o jogador só pelo próprio personagem.
  assert.equal(run.participationProblem(hq, theirs, "kitchen"), null);
  actAs(ana);
  assert.equal(run.participationProblem(hq, mine, "kitchen"), null);
  assert.equal(run.participationProblem(hq, theirs, "kitchen"), "notYours");
  actAs(gm);

  const before = { mine: mine.system.karma.value, theirs: theirs.system.karma.value };
  actAs(ana);
  const cases = [
    [theirs, "kitchen", "notYours"],
    [stranger, "kitchen", "notMember"],
    [mine, "library", "unknownActivity"],
  ];
  for (const [actor, activity, code] of cases) {
    sys.notices.warn.length = 0;
    assert.equal(await pick(hq, actor, activity), false, code);
    assert.equal(sys.notices.warn.at(-1), H(`Warn.${code}`), code);
  }
  actAs(gm);
  assert.deepEqual({ mine: mine.system.karma.value, theirs: theirs.system.karma.value }, before, "nenhuma tentativa barrada cobrou Karma");
  assert.equal(ownEffects(mine).length + ownEffects(theirs).length + ownEffects(stranger).length, 0);

  // Sem intervalo e sede destruída.
  await run.endDowntime(hq);
  assert.equal(await pick(hq, mine, "kitchen"), false);
  assert.equal(sys.notices.warn.at(-1), H("Warn.noDowntime"));
  await open(hq, T2);
  await hq.update({ "system.damage": 2 });
  assert.equal(run.participationProblem(hq, mine, "kitchen"), "destroyed");
  assert.equal(await pick(hq, mine, "kitchen"), false);
  assert.equal(sys.notices.warn.at(-1), H("Warn.destroyed"));
});

test("o jogador escolhe pelo próprio personagem e só mexe nele (Karma e efeito), nunca na sede", async () => {
  reset();
  const mine = hero({ name: "Minha", karma: 3 });
  const hq = makeHq({ traits: traitList("training-center"), members: [mine.uuid] });
  await open(hq);
  const hqBefore = JSON.stringify(hq.toObject());

  actAs(ana);
  assert.equal(await pick(hq, mine, "training-center:melee", 2), true);
  assert.equal(JSON.stringify(hq.toObject()), hqBefore, "a ficha da sede ficou como estava");
  assert.equal(mine.system.karma.value, 2);
  assert.equal(fx.downtimeEffects(mine, hq.uuid).length, 1);
});

test("sem Karma não há intervalo: nada é criado e o cartão não sai", async () => {
  reset();
  const broke = hero({ name: "Sem Karma", karma: 0 });
  const hq = makeHq({ traits: traitList("kitchen"), members: [broke.uuid] });
  await open(hq);
  ChatMessage.created.length = 0;
  sys.notices.warn.length = 0;

  assert.equal(await pick(hq, broke, "kitchen"), false);
  assert.equal(sys.notices.warn.at(-1), L("MARVEL_MULTIVERSE.Vitals.noKarma"));
  assert.equal(ownEffects(broke).length, 0);
  assert.equal(ChatMessage.created.length, 0);
  assert.equal(broke.system.karma.value, 0);
});

test("cada uma das 19 atividades vira o efeito certo na ficha, com nome, texto e cartão sem texto vazando", async () => {
  reset();
  const everyTrait = traitList(...catalog.HQ_TRAITS.map((t) => t.id));
  const hq = makeHq({ traits: everyTrait });
  await open(hq);
  const ICON = { edge: "icons/svg/d6-grey.svg", rest: "icons/svg/heal.svg", security: "icons/svg/shield.svg", note: "icons/svg/aura.svg" };

  assert.equal(catalog.HQ_ACTIVITY_IDS.length, 19);
  for (const id of catalog.HQ_ACTIVITY_IDS) {
    const activity = catalog.activityById(id);
    const member = hero({ name: `Membro ${id}` });
    await hq.update({ "system.members": [...hq.system.members, member.uuid] });
    ChatMessage.created.length = 0;

    assert.equal(await pick(hq, member, id, 5), true, id);
    const effect = fx.downtimeEffects(member, hq.uuid)[0];
    const info = fx.downtimeInfo(effect);
    assert.equal(info.activity, id, id);
    assert.equal(info.trait, activity.trait, id);
    assert.equal(info.kind, activity.kind, id);
    assert.equal(effect.img, ICON[activity.kind], id);
    assert.equal(info.text, run.activityText(id), id);
    assert.ok(effect.description.includes(Handlebars.escapeExpression(run.activityText(id))), `${id}: a descrição traz o texto da atividade`);
    if (activity.kind === "edge") {
      assert.equal(info.ability, activity.ability, id);
      assert.equal(info.attacksOnly, !!activity.attacksOnly, id);
      assert.equal(info.remaining, 5, id);
    } else {
      assert.equal(info.remaining, undefined, `${id}: só o Edge conta o que resta`);
    }
    if (activity.kind === "rest") assert.equal(info.pool, activity.pool, id);

    const card = cards().join("");
    assert.deepEqual(leakedText(card), [], id);
    assert.deepEqual(balanceProblems(card), [], id);
    assert.ok(!run.activityName(id).includes("MARVEL_MULTIVERSE"), `${id}: nome traduzido`);
    assert.ok(!run.activityText(id).includes("MARVEL_MULTIVERSE"), `${id}: texto traduzido`);
  }
  assert.deepEqual([...sys.missingKeys], []);
});

/* -------------------------------------------- */
/*  Edge grátis na rolagem                      */
/* -------------------------------------------- */

test("o Edge grátis cai um a um e o efeito sai no último", async () => {
  reset();
  const a = hero({ name: "Ana" });
  const hq = makeHq({ traits: traitList("library"), members: [a.uuid] });
  await open(hq);
  await pick(hq, a, "library", 2);
  const effect = () => fx.downtimeEffects(a)[0];

  assert.equal(await fx.consumeDowntimeEdge(a, { ability: "mle" }), null, "outro atributo não usa");
  assert.equal(fx.downtimeInfo(effect()).remaining, 2);

  const first = await fx.consumeDowntimeEdge(a, { ability: "log" });
  assert.equal(first.left, 1);
  assert.equal(first.name, effect().name);
  assert.equal(fx.downtimeInfo(effect()).remaining, 1);
  assert.ok(effect().description.includes(H("edgeLeft", { left: 1, total: 2 })), "a descrição acompanha o contador");
  assert.equal(fx.downtimeInfo(effect()).text, run.activityText("library"), "o texto da atividade não se perde");

  const last = await fx.consumeDowntimeEdge(a, { ability: "log" });
  assert.equal(last.left, 0);
  assert.equal(fx.downtimeEffects(a).length, 0, "o último Edge tira o efeito");
  assert.equal(await fx.consumeDowntimeEdge(a, { ability: "log" }), null);
});

test("rolar o atributo gasta o Edge grátis e o cartão da rolagem avisa; a recuperação não gasta", withFakeRoll(async () => {
  reset();
  const a = hero({ name: "Ana" });
  const hq = makeHq({ traits: traitList("library", "kitchen"), members: [a.uuid] });
  await open(hq);
  await pick(hq, a, "library", 3);

  await a.rollAbility("log", { noKarma: true });
  assert.equal(fx.downtimeInfo(fx.downtimeEffects(a)[0]).remaining, 3, "a recuperação nunca usa o Edge do intervalo");
  assert.ok(!FakeRoll.sent.at(-1).message.flavor.includes(L("MARVEL_MULTIVERSE.Headquarters.edgeUsed", { left: 2, name: fx.downtimeEffects(a)[0].name })));

  await a.rollAbility("mle");
  assert.equal(fx.downtimeInfo(fx.downtimeEffects(a)[0]).remaining, 3, "outro atributo não usa");

  const name = fx.downtimeEffects(a)[0].name;
  await a.rollAbility("log");
  assert.equal(fx.downtimeInfo(fx.downtimeEffects(a)[0]).remaining, 2);
  assert.ok(FakeRoll.sent.at(-1).message.flavor.includes(fx.edgeNote({ left: 2, name })), "o cartão lembra do Edge grátis");

  await a.rollAbility("log");
  await a.rollAbility("log");
  assert.equal(fx.downtimeEffects(a).length, 0);
  await a.rollAbility("log");
  assert.ok(!/Edge/.test(FakeRoll.sent.at(-1).message.flavor.replace(L("MARVEL_MULTIVERSE.edgeMode.edge"), "")), "sem Edge grátis, sem aviso");
}));

test("o Edge do Centro de Treinamento só vale em ataques (poder, arma ou tipo de dano), não em testes comuns", withFakeRoll(async () => {
  reset();
  const a = hero({ name: "Ana" });
  const hq = makeHq({ traits: traitList("training-center"), members: [a.uuid] });
  await open(hq);
  await pick(hq, a, "training-center:melee", 4);
  const left = () => fx.downtimeInfo(fx.downtimeEffects(a)[0]).remaining;

  await a.rollAbility("mle");
  await a.rollAbility("mle", { kind: "noncom" });
  assert.equal(left(), 4, "um teste comum de Corpo a Corpo não usa");

  await a.rollAbility("mle", { damageType: "health" });
  assert.equal(left(), 3, "o ataque com tipo de dano usa");

  await a.rollAbility("mle", { kind: "noncom", damageType: "health" });
  assert.equal(left(), 3, "fora de combate não é ataque");
}));

test("o Edge de outra sede ou de outro intervalo também vale enquanto o efeito estiver na ficha", withFakeRoll(async () => {
  reset();
  const a = hero({ name: "Ana", karma: 5 });
  const mansion = makeHq({ traits: traitList("library"), members: [a.uuid] }, "Mansão");
  const tower = makeHq({ traits: traitList("kitchen"), members: [a.uuid] }, "Torre");
  await open(mansion, T1);
  await open(tower, T1);
  await pick(mansion, a, "library", 1);
  await pick(tower, a, "kitchen", 1);

  await a.rollAbility("log");
  await a.rollAbility("res");
  assert.equal(fx.downtimeEffects(a).length, 0, "cada Edge gasto no atributo dele");
}));

/* -------------------------------------------- */
/*  Cura de descanso dobrada                    */
/* -------------------------------------------- */

test("Enfermaria e Consultório de Terapia dobram a cura de descanso de Saúde e de Foco, só até o intervalo acabar", async () => {
  reset();
  const doc = hero({ name: "Doutora", health: 10, focus: 5, karma: 3 });
  const hq = makeHq({ traits: traitList("medical-bay", "therapy-office"), members: [doc.uuid] });

  assert.deepEqual(fx.restMultipliers(doc), { health: 1, focus: 1, sources: [] });
  await open(hq);
  await pick(hq, doc, "medical-bay");
  assert.deepEqual(fx.restMultipliers(doc), { health: 2, focus: 1, sources: ["medical-bay"] });

  await doc.rest({ restHours: 2 });
  assert.equal(doc.system.health.value, 22, "Rank 3 × 2 h × 2 = 12");
  assert.equal(doc.system.focus.value, 11, "o Foco curou o normal (6)");
  assert.ok(lastCard().content.includes(H("restBonus", { health: 12, focus: 6 })), "o cartão do descanso conta o bônus");

  await run.endDowntime(hq);
  assert.deepEqual(fx.restMultipliers(doc), { health: 1, focus: 1, sources: [] });
  await doc.rest({ restHours: 2 });
  assert.equal(doc.system.health.value, 28, "voltou ao normal");
  assert.ok(!lastCard().content.includes(H("restBonus", { health: 6, focus: 6 })));
});

test("só um efeito de cura de Saúde ou de Foco dobra o descanso; marcas estranhas são ignoradas", async () => {
  reset();
  const a = hero({ name: "Ana" });
  const flag = (info) => ({ name: "x", flags: { mmrpg: { downtime: { hq: "Actor.h", downtimeId: "d", ...info } } } });
  await a.createEmbeddedDocuments("ActiveEffect", [
    flag({ activity: "kitchen", kind: "edge", pool: "health" }),
    flag({ activity: "medical-bay", kind: "rest", pool: "sources" }),
    flag({ activity: "medical-bay", kind: "rest", pool: "toString" }),
    flag({ activity: "medical-bay", kind: "rest" }),
  ]);
  assert.deepEqual(fx.restMultipliers(a), { health: 1, focus: 1, sources: [] });
  assert.equal(fx.downtimeInfo({ getFlag: () => "texto" }), null, "uma marca que não é objeto não vale");
  assert.equal(fx.downtimeInfo({ getFlag: () => ({ kind: "rest" }) }), null, "sem atividade também não");
  assert.equal(fx.downtimeInfo(null), null);
});

test("a Terapia dobra só o Foco, e quem faz as duas coisas em intervalos diferentes não soma", async () => {
  reset();
  const a = hero({ name: "Ana", health: 10, focus: 5 });
  const b = hero({ name: "Beto", health: 10, focus: 5 });
  const hq = makeHq({ traits: traitList("therapy-office", "medical-bay"), members: [a.uuid, b.uuid] });
  await open(hq);
  await pick(hq, a, "therapy-office");
  await pick(hq, b, "medical-bay");

  assert.deepEqual(fx.restMultipliers(a), { health: 1, focus: 2, sources: ["therapy-office"] });
  await a.rest({ restHours: 1 });
  assert.equal(a.system.health.value, 13, "Saúde +3");
  assert.equal(a.system.focus.value, 11, "Foco +6");

  // Dois efeitos de cura da mesma reserva não passam do dobro.
  await b.createEmbeddedDocuments("ActiveEffect", [
    { name: "outro", flags: { mmrpg: { downtime: { hq: hq.uuid, downtimeId: "x", activity: "medical-bay", kind: "rest", pool: "health" } } } },
  ]);
  assert.equal(fx.restMultipliers(b).health, 2);
});

/* -------------------------------------------- */
/*  Medidas de Segurança                        */
/* -------------------------------------------- */

test("cada membro que reforça as Medidas de Segurança soma +2 de TN até o próximo intervalo (teto 25)", async () => {
  reset();
  const [a, b, c] = ["Ana", "Beto", "Cris"].map((name) => hero({ name }));
  const hq = makeHq({
    traits: [{ id: "security-active", count: 1, note: "" }, { id: "security-passive", count: 3, note: "" }],
    members: [a.uuid, b.uuid, c.uuid],
  });
  await open(hq);
  assert.deepEqual(run.securityNow(hq), { "security-active": 15, "security-passive": 19 }, "sem reforço: 15 + 2 por seleção a mais");

  await pick(hq, a, "security-active");
  assert.deepEqual(fx.securityBoosts([a, b, c], hq.uuid), { "security-active": 1, "security-passive": 0 });
  assert.equal(run.securityNow(hq)["security-active"], 17);
  assert.ok(lastCard().content.includes(H("Card.security", { tn: 17 })), "o cartão diz o TN de agora");

  await pick(hq, b, "security-active");
  await pick(hq, c, "security-passive");
  assert.deepEqual(run.securityNow(hq), { "security-active": 19, "security-passive": 21 });

  // O reforço passa para o intervalo seguinte só até a sede o limpar.
  await run.endDowntime(hq);
  assert.equal(run.securityNow(hq)["security-active"], 19, "continua até o próximo intervalo");
  await open(hq, T2);
  assert.deepEqual(run.securityNow(hq), { "security-active": 15, "security-passive": 19 });

  // O teto é 25, por mais gente que reforce.
  const crowd = Array.from({ length: 6 }, (_, i) => hero({ name: `Reforço ${i}` }));
  await hq.update({ "system.members": crowd.map((m) => m.uuid) });
  for (const member of crowd) await pick(hq, member, "security-passive");
  assert.equal(run.securityNow(hq)["security-passive"], 25);
});

test("só conta como reforço o efeito de segurança das Medidas de Segurança (outras marcas são ignoradas)", async () => {
  reset();
  const a = hero({ name: "Ana" });
  const flag = (info) => ({ name: "x", flags: { mmrpg: { downtime: { hq: "Actor.h", downtimeId: "d", ...info } } } });
  await a.createEmbeddedDocuments("ActiveEffect", [
    flag({ activity: "security-active", kind: "note" }),
    flag({ activity: "toString", kind: "security" }),
    flag({ activity: "constructor", kind: "security" }),
    flag({ activity: "kitchen", kind: "security" }),
  ]);
  assert.deepEqual(fx.securityBoosts([a], "Actor.h"), { "security-active": 0, "security-passive": 0 });
  await a.createEmbeddedDocuments("ActiveEffect", [flag({ activity: "security-passive", kind: "security" })]);
  assert.deepEqual(fx.securityBoosts([a, null, undefined], "Actor.h"), { "security-active": 0, "security-passive": 1 });
  assert.deepEqual(fx.securityBoosts(undefined, "Actor.h"), { "security-active": 0, "security-passive": 0 });
});

test("as sedes só contam o reforço dos próprios efeitos (o de outra sede não entra)", async () => {
  reset();
  const a = hero({ name: "Ana" });
  const hq = makeHq({ traits: traitList("security-active"), members: [a.uuid] }, "Mansão");
  const other = makeHq({ traits: traitList("security-active"), members: [a.uuid] }, "Torre");
  await open(hq, T1);
  await open(other, T1);
  await pick(other, a, "security-active");
  assert.deepEqual(fx.securityBoosts([a], hq.uuid), { "security-active": 0, "security-passive": 0 });
  assert.deepEqual(fx.securityBoosts([a], other.uuid), { "security-active": 1, "security-passive": 0 });
});

/* -------------------------------------------- */
/*  Quem participa                              */
/* -------------------------------------------- */

test("participation lista quem já escolheu e o que, na ordem dos membros", async () => {
  reset();
  const a = hero({ name: "Ana" });
  const b = hero({ name: "Beto" });
  const c = hero({ name: "Cris" });
  const hq = makeHq({ traits: traitList("kitchen", "library"), members: [a.uuid, b.uuid, c.uuid] });
  const id = await open(hq);
  await pick(hq, c, "library");
  await pick(hq, a, "kitchen");

  const list = run.participation(hq);
  assert.deepEqual(list.map((row) => [row.actor.name, row.info.activity, row.current]), [["Ana", "kitchen", true], ["Cris", "library", true]]);

  await run.endDowntime(hq);
  await atTime(T2, () => hq.update({ "system.downtime": { id: "dt-velho", startedAt: T2 } }));
  assert.equal(run.participation(hq).every((row) => row.current === false), true, "os de um intervalo antigo não contam como atuais");
  assert.notEqual(id, "dt-velho");
});

test("a sede de um UUID que não existe mais não quebra a lista de membros", async () => {
  reset();
  const a = hero({ name: "Ana" });
  const hq = makeHq({ members: [a.uuid, "Actor.fantasma", "Item.errado", ""].filter(Boolean) });
  assert.deepEqual(run.memberActors(hq).map((m) => m.name), ["Ana"]);
  assert.equal(run.actorFromUuid("Actor.fantasma"), null);
  assert.equal(run.actorFromUuid(""), null);
  assert.equal(run.actorFromUuid(undefined), null);
  assert.equal(run.actorRank(a), 3);
  assert.equal(run.actorRank(null), 0);
});

/* -------------------------------------------- */
/*  Uma sede do livro                           */
/* -------------------------------------------- */

test("aplicar uma sede do livro põe traços, tags, financiamento e Rank e guarda equipe, dano e texto", async () => {
  reset();
  const a = hero({ name: "Ana" });
  const hq = makeHq({ members: [a.uuid], damage: 2, description: "<p>Notas</p>", location: "Nova York", traits: traitList("kitchen") });

  assert.equal(await run.applyProfile(hq, "avengers-tower"), true);
  const profile = catalog.profileById("avengers-tower");
  assert.equal(hq.system.rank, profile.rank);
  assert.deepEqual(hq.system.traits.map((t) => [t.id, t.count]), profile.traits.map((t) => [t.id, t.count]));
  assert.deepEqual(hq.system.tags.map((t) => t.id), profile.tags.map((t) => t.id));
  assert.equal(hq.system.funding.kind, "corporate");
  assert.equal(hq.system.funding.source, "Stark Enterprises");
  assert.deepEqual(hq.system.members, [a.uuid]);
  assert.equal(hq.system.damage, 2);
  assert.equal(hq.system.description, "<p>Notas</p>");
  assert.equal(hq.system.location, "Nova York");
  assert.equal(run.usedTraits(hq), 18);
  assert.deepEqual(hq.system.validate(), []);

  assert.equal(await run.applyProfile(hq, "nao-existe"), false);
  assert.equal(hq.system.rank, profile.rank, "um perfil desconhecido não muda nada");
});

test("as seis sedes do livro aplicadas passam na conferência do livro, sem erro", async () => {
  reset();
  for (const profile of catalog.HQ_PROFILES) {
    const hq = makeHq({}, profile.name);
    await run.applyProfile(hq, profile.id);
    const view = viewMod.buildHeadquartersView(hq);
    assert.deepEqual(view.problems.errors, [], profile.id);
    assert.equal(view.capacity.used, view.capacity.total >= view.capacity.used ? view.capacity.used : -1, profile.id);
    assert.ok(view.capacity.left >= 0, `${profile.id}: cabe no Rank ${profile.rank}`);
  }
});

/* -------------------------------------------- */
/*  O quadro da ficha                           */
/* -------------------------------------------- */

const view = (hq) => viewMod.buildHeadquartersView(hq);

test("o Rank da equipe sai da média dos membros e define quantos traços cabem", () => {
  reset();
  const a = hero({ name: "Ana", rank: 3 });
  const b = hero({ name: "Beto", rank: 4 });
  const hq = makeHq({ members: [a.uuid, b.uuid] });
  let v = view(hq);
  assert.equal(v.rank.auto, 4, "média 3,5 arredonda para cima");
  assert.equal(v.rank.value, 4);
  assert.equal(v.rank.isManual, false);
  assert.equal(v.capacity.total, 12);
  assert.equal(v.memberCount, 2);
  assert.equal(v.rank.options.length, 7);
  assert.equal(v.rank.options.find((o) => o.selected).value, 0);

  hq.updateSource({ "system.rank": 2 });
  v = view(hq);
  assert.equal(v.rank.value, 2);
  assert.equal(v.rank.manual, 2);
  assert.equal(v.rank.isManual, true);
  assert.equal(v.capacity.total, 6);
  assert.equal(v.rank.options.find((o) => o.selected).value, 2);

  const empty = view(makeHq());
  assert.equal(empty.rank.value, 1, "sem equipe vale o Rank 1");
  assert.equal(empty.capacity.total, 3);
  assert.equal(empty.hasMembers, false);
});

test("a capacidade mostra o que sobra e o tom (ok, cheio, estourado)", () => {
  reset();
  const base = { rank: 1 };
  const ok = view(makeHq({ ...base, traits: traitList("kitchen") }));
  assert.deepEqual([ok.capacity.used, ok.capacity.left, ok.capacity.tone, ok.capacity.pct], [1, 2, "ok", 33]);
  const full = view(makeHq({ ...base, traits: traitList("kitchen", "library", "dock") }));
  assert.deepEqual([full.capacity.left, full.capacity.tone, full.capacity.pct], [0, "full", 100]);
  const over = view(makeHq({ ...base, traits: traitList("kitchen", "library", "dock", "armory") }));
  assert.deepEqual([over.capacity.left, over.capacity.tone, over.capacity.pct], [-1, "over", 100]);
  assert.deepEqual(over.problems.errors.map((p) => p.code), ["overCapacity"]);
  assert.equal(over.problems.hasErrors, true);
  assert.equal(over.problems.ok, false);
});

test("os problemas do livro viram texto: erros (capacidade, máximo, desconhecido, incompatível) e avisos", () => {
  reset();
  const v = view(
    makeHq({
      rank: 1,
      traits: [{ id: "security-active", count: 3, note: "" }, { id: "inventado", count: 1, note: "" }],
      tags: [{ id: "cozy", note: "" }, { id: "roomy", note: "" }, { id: "arcane", note: "" }, { id: "high-tech", note: "" }, { id: "isolated-location", note: "" }, { id: "tag-fantasma", note: "" }],
      prisoners: true,
      members: [],
    })
  );
  const errors = v.problems.errors.map((p) => p.code);
  assert.ok(errors.includes("unknownTrait") && errors.includes("unknownTag") && errors.includes("incompatible"), errors.join(","));
  const warnings = v.problems.warnings.map((p) => p.code);
  for (const code of ["isolatedTransport", "arcaneHighTech", "prisonersNoCells", "noMembers"]) assert.ok(warnings.includes(code), code);

  for (const problem of [...v.problems.errors, ...v.problems.warnings]) {
    assert.ok(problem.text && !problem.text.includes("MARVEL_MULTIVERSE"), `${problem.code}: texto traduzido`);
    assert.deepEqual(leakedText(problem.text), [], problem.code);
  }
  // Os nomes das tags em choque aparecem no texto.
  const clash = v.problems.errors.find((p) => p.code === "incompatible").text;
  assert.ok(clash.includes(viewMod.tagName("cozy")) && clash.includes(viewMod.tagName("roomy")), clash);
  assert.equal(v.tags.find((t) => t.id === "cozy").clash, true);
  assert.equal(v.tags.find((t) => t.id === "arcane").clash, false);
});

test("a sede sem dinheiro por trás avisa, a menos que um membro tenha Rich, Patron ou Powerful, ou seja ocupação irregular", () => {
  reset();
  const poor = hero({ name: "Pobre" });
  const hq = makeHq({ members: [poor.uuid] });
  assert.ok(view(hq).problems.warnings.some((p) => p.code === "noFunding"));

  const rich = hero({ name: "Rico", items: [{ name: "Rich", type: "tag" }] });
  const funded = makeHq({ members: [poor.uuid, rich.uuid] });
  assert.ok(!view(funded).problems.warnings.some((p) => p.code === "noFunding"));

  const squat = makeHq({ members: [poor.uuid], squatting: true });
  assert.ok(!view(squat).problems.warnings.some((p) => p.code === "noFunding"), "ocupação irregular não precisa de financiamento");
});

test("as escolhas de traço e de tag vêm marcadas: já tem, está cheio, em choque", () => {
  reset();
  const v = view(makeHq({ rank: 2, traits: [{ id: "security-active", count: 3, note: "" }, ...traitList("kitchen")], tags: [{ id: "cozy", note: "" }] }));
  const trait = (id) => v.traitChoices.find((c) => c.id === id);
  assert.equal(v.traitChoices.length, catalog.HQ_TRAITS.length);
  assert.equal(trait("security-active").disabled, true, "Medidas de Segurança chegaram a 3");
  assert.equal(trait("security-active").reason, H("choiceHave"));
  assert.equal(trait("library").disabled, false, "ainda sobram 2 dos 6 traços do Rank 2");
  assert.equal(trait("security-passive").disabled, false);

  const full = view(makeHq({ rank: 1, traits: traitList("kitchen", "library", "dock") }));
  assert.ok(full.traitChoices.every((c) => c.disabled), "cheio: nenhum traço novo");
  assert.equal(full.traitChoices.find((c) => c.id === "armory").reason, H("choiceFull"));

  const tag = (id) => v.tagChoices.find((c) => c.id === id);
  assert.equal(tag("cozy").disabled, true);
  assert.equal(tag("cozy").reason, H("choiceHave"));
  assert.equal(tag("roomy").disabled, true, "o livro não deixa Cozy com Roomy");
  assert.equal(tag("roomy").reason, H("choiceClash", { tag: viewMod.tagName("cozy") }));
  assert.equal(tag("high-tech").disabled, false);
});

test("o estado do dano: ok, seriamente danificada, destruída; com semanas de reparo", () => {
  reset();
  const traits = traitList("kitchen", "library", "dock");
  const states = [[0, "ok", 0], [2, "ok", 2], [3, "serious", 3], [5, "serious", 5], [6, "destroyed", 6], [9, "destroyed", 9]];
  for (const [damage, status, weeks] of states) {
    const v = view(makeHq({ traits, damage }));
    assert.equal(v.status.id, status, `dano ${damage}`);
    assert.equal(v.damage.status, status);
    assert.equal(v.damage.weeks, weeks);
    assert.equal(v.damage.serious, 3);
    assert.equal(v.damage.destroyed, 6);
    assert.ok(v.status.label && v.status.text && !v.status.label.includes("MARVEL_MULTIVERSE"), status);
    assert.equal(v.downtime.destroyed, status === "destroyed");
  }
  assert.equal(view(makeHq({ traits, damage: 3 })).damage.pct, 50);
  assert.equal(view(makeHq({ traits, damage: 99 })).damage.pct, 100);
});

test("os membros aparecem com Rank, Karma, o que escolheram e se esta tela pode escolher por eles", async () => {
  reset();
  const mine = hero({ name: "Minha", rank: 2, karma: 4 });
  const theirs = hero({ name: "Dela", rank: 5, karma: 1, mine: false });
  const hq = makeHq({ traits: traitList("kitchen", "library"), members: [mine.uuid, theirs.uuid, "Actor.sumiu"] });

  // Sem intervalo: ninguém escolhe.
  let v = view(hq);
  assert.deepEqual(v.members.map((m) => [m.name, m.rank, m.karma ?? null, m.canChoose]), [["Minha", 2, 4, false], ["Dela", 5, 1, false], ["Actor.sumiu", 0, null, false]]);
  assert.equal(v.members[2].missing, true);
  assert.equal(v.members[0].missing, false);
  assert.equal(v.memberCount, 2, "só os que existem contam para o Rank");

  await open(hq);
  actAs(ana);
  v = view(hq);
  assert.equal(v.isGM, false);
  assert.deepEqual(v.members.map((m) => [m.name, m.mine, m.canChoose]), [["Minha", true, true], ["Dela", false, false], ["Actor.sumiu", false, false]]);

  actAs(gm);
  v = view(hq);
  assert.deepEqual(v.members.map((m) => m.canChoose), [true, true, false], "o Narrador escolhe por todos");

  await pick(hq, mine, "kitchen", 4);
  v = view(hq);
  const row = v.members[0];
  assert.equal(row.canChoose, false, "já escolheu neste intervalo");
  assert.equal(row.activity.name, run.activityName("kitchen"));
  assert.equal(row.activity.kind, "edge");
  assert.equal(row.activity.kindLabel, H("ActivityKind.edge"));
  assert.equal(row.activity.current, true);
  assert.deepEqual([row.activity.left, row.activity.total], [4, 4]);

  await fx.consumeDowntimeEdge(mine, { ability: "res" });
  assert.equal(view(hq).members[0].activity.left, 3);

  await run.endDowntime(hq);
  const ended = view(hq).members[0];
  assert.equal(ended.activity.current, false, "depois de encerrar já não é do intervalo atual");
  assert.equal(ended.canChoose, false, "sem intervalo aberto ninguém escolhe");
});

test("o quadro do intervalo: atividades oferecidas, segurança de agora, prisioneiros e quem pode começar ou encerrar", async () => {
  reset();
  const a = hero({ name: "Ana" });
  const hq = makeHq({
    traits: [{ id: "security-active", count: 2, note: "" }, ...traitList("holding-cells", "kitchen", "training-center")],
    members: [a.uuid],
    prisoners: true,
  });

  let v = view(hq);
  assert.deepEqual(v.downtime.activities.map((x) => x.id), ["holding-cells", "kitchen", "security-active", "training-center:melee", "training-center:schooling"].sort((x, y) => catalogOrder(x) - catalogOrder(y)));
  assert.equal(v.downtime.none, false);
  assert.equal(v.downtime.open, false);
  assert.equal(v.downtime.canStart, true);
  assert.equal(v.downtime.canEnd, false);
  assert.deepEqual(v.downtime.security.map((s) => [s.id, s.count, s.base, s.now, s.boosts]), [["security-active", 2, 17, 17, 0]]);
  assert.deepEqual(v.downtime.prisoners, { show: true, monitored: false });
  const noCells = view(makeHq({ traits: traitList("kitchen"), prisoners: true }));
  assert.equal(noCells.downtime.prisoners.show, false, "sem Celas de Contenção não há quem vigiar");
  assert.ok(noCells.problems.warnings.some((p) => p.code === "prisonersNoCells"));

  await open(hq);
  await pick(hq, a, "holding-cells");
  v = view(hq);
  assert.equal(v.downtime.open, true);
  assert.equal(v.downtime.canStart, true);
  assert.equal(v.downtime.canEnd, true);
  assert.equal(v.downtime.prisoners.monitored, true, "alguém ficou nas celas");

  const row = v.traits.find((t) => t.id === "security-active");
  assert.deepEqual([row.security.base, row.security.now, row.security.boosts], [17, 17, 0]);
  assert.equal(row.security.tip, H("securityTip", { base: 17, boosts: 0, now: 17 }));
  assert.equal(v.traits.find((t) => t.id === "kitchen").security, undefined);

  actAs(ana);
  v = view(hq);
  assert.equal(v.downtime.canStart, false, "o jogador não começa nem encerra o intervalo");
  assert.equal(v.downtime.canEnd, false);

  assert.equal(view(makeHq()).downtime.none, true, "sem traços não há atividade");
});

/** Posição de uma atividade na ordem do catálogo (os traços vêm na ordem do catálogo, não na ordem escolhida). */
function catalogOrder(id) {
  return catalog.HQ_ACTIVITY_IDS.indexOf(id);
}

test("na ficha da sede, o reforço de segurança conta só o que foi feito nela", async () => {
  reset();
  const a = hero({ name: "Ana" });
  const mansion = makeHq({ traits: traitList("security-active"), members: [a.uuid] }, "Mansão");
  const tower = makeHq({ traits: traitList("security-active"), members: [a.uuid] }, "Torre");
  await open(mansion, T1);
  await open(tower, T1);
  await pick(tower, a, "security-active");

  const inMansion = view(mansion);
  assert.equal(inMansion.traits[0].security.boosts, 0);
  assert.equal(inMansion.downtime.security[0].boosts, 0);
  assert.equal(inMansion.downtime.security[0].now, 15);
  const inTower = view(tower);
  assert.equal(inTower.traits[0].security.boosts, 1);
  assert.equal(inTower.downtime.security[0].now, 17);
});

test("a lista de personagens para a equipe tira os que já são membros e ordena por nome", () => {
  reset();
  const zed = hero({ name: "Zed" });
  const abe = hero({ name: "Abe" });
  const mia = hero({ name: "Mia" });
  const npc = new CONFIG.Actor.documentClass({ name: "Capanga", type: "npc", system: {} });
  game.actors.set(npc.id, npc);
  const hq = makeHq({ members: [mia.uuid] });
  const v = view(hq);
  assert.deepEqual(v.memberChoices.map((c) => c.name), ["Abe", "Zed"], "só personagens, sem a Mia e sem o NPC nem a própria sede");
  assert.ok(zed && abe);
});

test("os traços da lista levam nome, nome em inglês, texto e atividades traduzidos, e as tags também", () => {
  reset();
  const v = view(makeHq({ traits: traitList(...catalog.HQ_TRAITS.map((t) => t.id)), tags: catalog.HQ_TAGS.map((t) => ({ id: t.id, note: "" })) }));
  assert.equal(v.traits.length, 18);
  for (const trait of v.traits) {
    assert.equal(trait.known, true, trait.id);
    assert.ok(trait.name && trait.text && trait.english, trait.id);
    assert.ok(!trait.name.includes("MARVEL_MULTIVERSE") && !trait.text.includes("MARVEL_MULTIVERSE"), trait.id);
    assert.ok(trait.activities.length >= 1 && trait.activities.every((a) => a.name && a.text && a.kindLabel), trait.id);
  }
  assert.equal(v.tags.length, 18);
  for (const tag of v.tags) {
    assert.equal(tag.known, true, tag.id);
    assert.ok(tag.name && tag.text && tag.english, tag.id);
    assert.ok(!tag.name.includes("MARVEL_MULTIVERSE") && !tag.text.includes("MARVEL_MULTIVERSE"), tag.id);
  }
  // Um traço ou uma tag que o catálogo não conhece aparece pelo id, sem quebrar.
  const odd = view(makeHq({ traits: traitList("inventado"), tags: [{ id: "fantasma", note: "" }] }));
  assert.deepEqual([odd.traits[0].known, odd.traits[0].name, odd.traits[0].activities], [false, "inventado", []]);
  assert.deepEqual([odd.tags[0].known, odd.tags[0].name], [false, "fantasma"]);
});

test("os perfis e o financiamento aparecem na ficha só quando fazem sentido", () => {
  reset();
  const none = view(makeHq());
  assert.equal(none.profiles.length, 6);
  assert.ok(none.profiles.every((p) => p.summary && !p.summary.includes("MARVEL_MULTIVERSE")));
  assert.equal(none.funding.show, false);

  const funded = view(makeHq({ tags: [{ id: "outside-funding", note: "" }], funding: { kind: "governmental", source: "ONU" } }));
  assert.equal(funded.funding.show, true);
  assert.equal(funded.funding.kind, "governmental");
  assert.equal(funded.funding.source, "ONU");
  assert.equal(funded.funding.kinds.find((k) => k.selected).value, "governmental");
  assert.equal(none.funding.kinds.find((k) => k.selected).value, "");
});

/* -------------------------------------------- */
/*  Ações da ficha                              */
/* -------------------------------------------- */

const sheetOf = (hq) => new MarvelMultiverseHeadquartersSheet(hq);
const readOnly = (sheet) => Object.defineProperty(sheet, "isEditable", { get: () => false });

test("traços: escolher, repetir (Medidas de Segurança até 3), tirar uma ou todas, e a capacidade manda", async () => {
  reset();
  const hq = makeHq({ rank: 1 });
  const sheet = sheetOf(hq);

  assert.equal(await sheet.addTrait("inventado"), false);
  assert.equal(await sheet.addTrait("kitchen"), true);
  assert.equal(await sheet.addTrait("kitchen"), false, "Cozinha não repete");
  assert.equal(await sheet.addTrait("security-active"), true);
  assert.equal(await sheet.addTrait("security-active"), true, "a segunda seleção cabe (3 traços no Rank 1)");
  assert.deepEqual(hq.system.traits.map((t) => [t.id, t.count]), [["kitchen", 1], ["security-active", 2]]);

  sys.notices.warn.length = 0;
  assert.equal(await sheet.addTrait("library"), false, "3 traços usados: cheio");
  assert.equal(await sheet.addTrait("security-active"), false);
  assert.equal(sys.notices.warn.at(-1), H("Warn.capacityFull"));
  assert.equal(rules.countTraits(hq.system.traits), 3);

  assert.equal(await sheet.removeTrait("security-active", { all: false }), true);
  assert.deepEqual(hq.system.traits.map((t) => [t.id, t.count]), [["kitchen", 1], ["security-active", 1]]);
  assert.equal(await sheet.removeTrait("security-active", { all: false }), true, "a última repetição tira o traço");
  assert.deepEqual(hq.system.traits.map((t) => t.id), ["kitchen"]);
  assert.equal(await sheet.removeTrait("security-active"), false, "não tem mais");
  assert.equal(await sheet.removeTrait("kitchen"), true);
  assert.deepEqual(hq.system.traits, []);
});

test("traços: o máximo de cada um vale, e o Rank da equipe define a capacidade", async () => {
  reset();
  const a = hero({ name: "Ana", rank: 4 });
  const hq = makeHq({ members: [a.uuid] });
  const sheet = sheetOf(hq);
  for (let i = 0; i < 3; i++) assert.equal(await sheet.addTrait("security-passive"), true);
  assert.equal(await sheet.addTrait("security-passive"), false, "máximo 3, mesmo com capacidade de sobra (12)");
  assert.equal(hq.system.traits[0].count, 3);
  assert.deepEqual(hq.system.validate(), []);
  assert.equal(sheet._rank(), 4);
});

test("tags: escolher, não repetir, não juntar as que o livro proíbe, tirar e anotar", async () => {
  reset();
  const hq = makeHq();
  const sheet = sheetOf(hq);

  assert.equal(await sheet.addTag("fantasma"), false);
  assert.equal(await sheet.addTag("cozy"), true);
  assert.equal(await sheet.addTag("cozy"), false, "já tem");
  sys.notices.warn.length = 0;
  assert.equal(await sheet.addTag("roomy"), false);
  assert.equal(sys.notices.warn.at(-1), H("Warn.tagClash", { tag: viewMod.tagName("cozy") }));
  assert.equal(await sheet.addTag("high-tech"), true);
  assert.deepEqual(hq.system.tags.map((t) => t.id), ["cozy", "high-tech"]);

  assert.equal(await sheet.setNote("tags", "high-tech", "IA da casa: F.R.I.D.A.Y."), true);
  assert.equal(hq.system.tags.find((t) => t.id === "high-tech").note, "IA da casa: F.R.I.D.A.Y.");
  assert.equal(hq.system.tags.find((t) => t.id === "cozy").note, "", "a outra anotação não mudou");

  assert.equal(await sheet.removeTag("cozy"), true);
  assert.equal(await sheet.addTag("roomy"), true, "tirada a Cozy, a Roomy cabe");
  assert.deepEqual(hq.system.tags.map((t) => t.id), ["high-tech", "roomy"]);
});

test("anotar um traço mexe só nele", async () => {
  reset();
  const hq = makeHq({ traits: [{ id: "dock", count: 1, note: "" }, { id: "hangar", count: 1, note: "velha" }] });
  const sheet = sheetOf(hq);
  assert.equal(await sheet.setNote("traits", "dock", "subsolo"), true);
  assert.deepEqual(hq.system.traits.map((t) => [t.id, t.note]), [["dock", "subsolo"], ["hangar", "velha"]]);
  assert.equal(await sheet.setNote("traits", "hangar", 42), true);
  assert.equal(hq.system.traits[1].note, "42", "a anotação é sempre texto");
});

test("equipe: pôr, não repetir, tirar; arrastar um personagem para a ficha o põe, mas NPC e outros tipos não", async () => {
  reset();
  const a = hero({ name: "Ana" });
  const b = hero({ name: "Beto" });
  const npc = new CONFIG.Actor.documentClass({ name: "Capanga", type: "npc", system: {} });
  game.actors.set(npc.id, npc);
  const hq = makeHq();
  const sheet = sheetOf(hq);

  assert.equal(await sheet.addMember(a.uuid), true);
  assert.equal(await sheet.addMember(a.uuid), false, "já está");
  assert.equal(await sheet.addMember("Actor.fantasma"), false);
  assert.equal(await sheet.addMember(""), false);
  assert.deepEqual(hq.system.members, [a.uuid]);

  assert.equal(await sheet._onDropActor({}, { uuid: b.uuid }), true);
  assert.equal(await sheet._onDropActor({}, { uuid: npc.uuid }), false, "só personagens de jogadores");
  assert.equal(await sheet._onDropActor({}, { uuid: hq.uuid }), false);
  assert.equal(await sheet._onDropActor({}, {}), false);
  assert.deepEqual(hq.system.members, [a.uuid, b.uuid]);

  assert.equal(await sheet.removeMember(a.uuid), true);
  assert.deepEqual(hq.system.members, [b.uuid]);
});

test("uma sede do livro só entra depois da confirmação", async () => {
  reset();
  const hq = makeHq({ traits: traitList("kitchen") });
  const sheet = sheetOf(hq);

  sys.dialogAnswer.value = false;
  assert.equal(await sheet.chooseProfile("helicarrier"), false);
  assert.deepEqual(hq.system.traits.map((t) => t.id), ["kitchen"], "recusou: nada muda");
  assert.equal(sys.dialogs.length, 1);

  sys.dialogAnswer.value = true;
  assert.equal(await sheet.chooseProfile("helicarrier"), true);
  assert.equal(hq.system.rank, 6);
  assert.equal(rules.countTraits(hq.system.traits), 18);
  assert.equal(await sheet.chooseProfile("inventada"), false);
  assert.equal(sys.dialogs.length, 2, "um perfil desconhecido nem pergunta");

  const dialog = sys.dialogs[0];
  assert.equal(dialog.window.title, H("Sheet.profileConfirmTitle"));
  assert.ok(dialog.content.includes(catalog.profileById("helicarrier").name));
});

test("dano: mais e menos uma rodada, sem passar de zero", async () => {
  reset();
  const hq = makeHq({ traits: traitList("kitchen", "library") });
  const sheet = sheetOf(hq);
  await sheet.changeDamage(-1);
  assert.equal(hq.system.damage, 0);
  await sheet.changeDamage(1);
  await sheet.changeDamage(1);
  assert.equal(hq.system.damage, 2);
  assert.equal(run.hqDamageStatus(hq), "serious");
  await sheet.changeDamage(-1);
  assert.equal(hq.system.damage, 1);
  await sheet.changeDamage(-5);
  assert.equal(hq.system.damage, 0);
});

test("escolher a atividade pela ficha paga o Karma do membro e desenha a ficha de novo", async () => {
  reset();
  const a = hero({ name: "Ana", karma: 3 });
  const hq = makeHq({ traits: traitList("recreation-room"), members: [a.uuid] });
  const sheet = sheetOf(hq);
  let renders = 0;
  sheet.render = () => {
    renders += 1;
  };
  await open(hq);

  assert.equal(await sheet.chooseActivity(a.uuid, ""), false, "sem escolha não faz nada");
  assert.equal(await sheet.chooseActivity("Actor.fantasma", "recreation-room"), false);
  assert.equal(renders, 0);
  await withD6(4, async () => {
    assert.equal(await sheet.chooseActivity(a.uuid, "recreation-room"), true);
  });
  assert.equal(a.system.karma.value, 2);
  assert.equal(renders, 1);
  assert.equal(fx.downtimeInfo(fx.downtimeEffects(a)[0]).ability, "ego");
});

test("jogador que só vê a sede: a lista e o botão da atividade voltam a funcionar; o resto continua desligado", async () => {
  reset();
  const { CHOOSE_CONTROLS } = await import("../module/sheets/headquarters-sheet.mjs");
  const a = hero({ name: "Ana" });
  const hq = makeHq({ traits: traitList("kitchen"), members: [a.uuid] });
  const controls = () => [{ disabled: true }, { disabled: true }];
  const wireWith = (sheet, list) => {
    const root = makeRoot();
    root.querySelectorAll = (selector) => (selector === CHOOSE_CONTROLS ? list : []);
    sheet.activateListeners(root);
    return list;
  };
  const viewer = wireWith(readOnly(sheetOf(hq)), controls());
  assert.deepEqual(viewer.map((el) => el.disabled), [false, false]);
  const editor = wireWith(sheetOf(hq), controls());
  assert.deepEqual(editor.map((el) => el.disabled), [true, true], "quem edita a sede não precisa: o Foundry não desligou nada");

  // A marcação: os dois controles levam o que o seletor procura (a lista e o botão "choose").
  await open(hq);
  actAs(ana);
  const html = await draw(hq);
  assert.match(html, /<select class="mm-hq-select" data-hq-choose="/);
  assert.match(html, /<button type="button" data-hq-action="choose" data-id="/);
  actAs(gm);
});

test("sem permissão de edição, nenhuma ação muda a sede e todas avisam", async () => {
  reset();
  const a = hero({ name: "Ana" });
  const hq = makeHq({ traits: traitList("kitchen"), tags: [{ id: "cozy", note: "" }], members: [a.uuid], damage: 1 });
  const sheet = readOnly(sheetOf(hq));
  const before = JSON.stringify(hq.toObject());

  const attempts = [
    () => sheet.addTrait("library"),
    () => sheet.removeTrait("kitchen"),
    () => sheet.addTag("high-tech"),
    () => sheet.removeTag("cozy"),
    () => sheet.setNote("traits", "kitchen", "x"),
    () => sheet.addMember(hero({ name: "Outra" }).uuid),
    () => sheet.removeMember(a.uuid),
    () => sheet.chooseProfile("helicarrier"),
    () => sheet.changeDamage(1),
  ];
  for (const attempt of attempts) {
    sys.notices.warn.length = 0;
    assert.equal(await attempt(), false);
    assert.equal(sys.notices.warn.at(-1), H("Warn.notAllowed"));
  }
  sys.notices.warn.length = 0;
  assert.equal(await sheet._onDropActor({}, { uuid: a.uuid }), false, "arrastar para uma ficha que não se pode editar");
  assert.equal(sys.notices.warn.at(-1), H("Warn.notAllowed"), "e a ficha diz por quê");
  assert.equal(JSON.stringify(hq.toObject()), before);
  assert.equal(sys.dialogs.length, 0, "nem chegou a perguntar");
});

/* -------------------------------------------- */
/*  Botões da ficha                             */
/* -------------------------------------------- */

/**
 * Liga a ficha a uma raiz de mentira. `fields` diz o que cada lista de escolha da ficha tem escolhido: `trait`, `tag`, `member`,
 * `profile` (as listas de cima) e `choose:<uuid do membro>` (a atividade na linha de cada membro).
 */
function wire(hq, fields = {}) {
  const sheet = sheetOf(hq);
  sheet.render = async () => sheet;
  const root = makeRoot();
  root.querySelector = (selector) => {
    const found = /\[data-hq-select="([^"]+)"\]/.exec(selector);
    return found && found[1] in fields ? { value: fields[found[1]] } : null;
  };
  root.querySelectorAll = (selector) =>
    selector === "[data-hq-choose]"
      ? Object.entries(fields)
          .filter(([key]) => key.startsWith("choose:"))
          .map(([key, value]) => ({ dataset: { hqChoose: key.slice("choose:".length) }, value }))
      : [];
  sheet.activateListeners(root);
  const click = async (action, id = "") => {
    const el = new FakeElement({ tag: "button", dataset: { hqAction: action, ...(id ? { id } : {}) } });
    root.fire("click", eventOn(el));
    await new Promise((resolve) => setImmediate(resolve));
    return el;
  };
  return { sheet, root, click };
}

test("os botões da ficha chamam a ação certa", async () => {
  reset();
  const a = hero({ name: "Ana", karma: 3 });
  const hq = makeHq({ traits: traitList("kitchen"), members: [a.uuid] });
  const selects = { trait: "library", tag: "cozy", member: hero({ name: "Beto" }).uuid, profile: "avengers-academy" };
  const { click } = wire(hq, selects);

  await click("trait-add");
  assert.deepEqual(hq.system.traits.map((t) => t.id), ["kitchen", "library"]);
  await click("tag-add");
  assert.deepEqual(hq.system.tags.map((t) => t.id), ["cozy"]);
  await click("member-add");
  assert.equal(hq.system.members.length, 2);
  await click("member-remove", a.uuid);
  assert.equal(hq.system.members.length, 1);
  await click("tag-remove", "cozy");
  assert.deepEqual(hq.system.tags, []);
  await click("trait-remove", "library");
  assert.deepEqual(hq.system.traits.map((t) => t.id), ["kitchen"]);

  await click("damage-more");
  await click("damage-more");
  await click("damage-less");
  assert.equal(hq.system.damage, 1);

  await click("profile-apply");
  assert.equal(hq.system.rank, catalog.profileById("avengers-academy").rank);
});

test("os botões repetir e tirar uma vez só mexem nas Medidas de Segurança", async () => {
  reset();
  const hq = makeHq({ rank: 3, traits: [{ id: "security-active", count: 1, note: "" }] });
  const { click } = wire(hq);
  await click("trait-more", "security-active");
  await click("trait-more", "security-active");
  assert.equal(hq.system.traits[0].count, 3);
  await click("trait-more", "security-active");
  assert.equal(hq.system.traits[0].count, 3, "máximo 3");
  await click("trait-less", "security-active");
  assert.equal(hq.system.traits[0].count, 2);
});

test("os botões do intervalo: começar e encerrar (só o Narrador) e escolher a atividade da lista", async () => {
  reset();
  const a = hero({ name: "Ana", karma: 3 });
  const hq = makeHq({ traits: traitList("kitchen"), members: [a.uuid] });
  const { click } = wire(hq, { [`choose:${hq.system.members[0]}`]: "kitchen" });

  actAs(ana);
  await click("downtime-start");
  assert.equal(hq.system.downtime.id, "", "o jogador não começa");
  assert.equal(sys.notices.warn.at(-1), H("Warn.notAllowed"));

  actAs(gm);
  await click("downtime-start");
  assert.ok(hq.system.downtime.id.startsWith("dt-"));

  await withD6(3, () => click("choose", a.uuid));
  assert.equal(fx.downtimeEffects(a, hq.uuid).length, 1);
  assert.equal(fx.downtimeInfo(fx.downtimeEffects(a, hq.uuid)[0]).activity, "kitchen");

  await click("downtime-end");
  assert.equal(hq.system.downtime.id, "");
});

test("botão desabilitado, clique fora dos botões e ação desconhecida não fazem nada", async () => {
  reset();
  const hq = makeHq({ traits: traitList("kitchen") });
  const { root, click } = wire(hq, { trait: "library" });

  const disabled = new FakeElement({ tag: "button", dataset: { hqAction: "damage-more" } });
  disabled.disabled = true;
  root.fire("click", eventOn(disabled));
  root.fire("click", eventOn(new FakeElement({ tag: "div", dataset: { hqAction: "damage-more" } })));
  await click("nao-existe");
  await click("trait-add", "");
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(hq.system.damage, 1 - 1);
  assert.deepEqual(hq.system.traits.map((t) => t.id), ["kitchen", "library"], "só o trait-add valeu");
  assert.equal(sys.notices.error.length, 0);
});

/* -------------------------------------------- */
/*  A ficha desenhada                           */
/* -------------------------------------------- */

/** O texto que um elemento mostra (para conferir que um botão tem nome). */
function textOf(node) {
  return (node.children ?? []).map((child) => (child.tag ? textOf(child) : (child.text ?? ""))).join("");
}

async function draw(hq) {
  const sheet = sheetOf(hq);
  const html = await renderTemplate(sheet.template, sheet.getData());
  return html;
}

function assertClean(html, label) {
  assert.deepEqual(leakedText(html), [], `${label}: texto de chave ou valor indefinido apareceu`);
  assert.deepEqual(balanceProblems(html), [], `${label}: marcas fora de ordem`);
  assert.deepEqual(nestedAnchors(html), [], `${label}: <a> dentro de <a>`);
  assert.deepEqual(accessibilityProblems(html), [], `${label}: acessibilidade`);
  assert.deepEqual([...sys.missingKeys], [], `${label}: chaves de idioma que faltam`);
}

test("a ficha de uma sede vazia desenha sem texto vazando, com as quatro abas", async () => {
  reset();
  const hq = makeHq();
  const sheet = sheetOf(hq);
  assert.equal(sheet.template, "systems/mmrpg/templates/actor/actor-headquarters-sheet.hbs");
  const html = await draw(hq);
  assertClean(html, "vazia");
  for (const tab of ["traits", "team", "downtime", "notes"]) assert.ok(html.includes(`data-tab="${tab}"`), `aba ${tab}`);
  assert.ok(html.includes('name="name"'), "o nome da sede é um campo");
  assert.ok(html.includes('name="system.location"'));
  assert.ok(html.includes('data-hq-select="profile"'), "a lista de sedes do livro");
});

test("a ficha de uma sede do livro, com equipe e intervalo aberto, desenha completa", async () => {
  reset();
  const [a, b] = ["Ana", "Beto"].map((name) => hero({ name, karma: 4 }));
  const hq = makeHq({ members: [a.uuid, b.uuid] }, "Mansão dos Vingadores");
  await run.applyProfile(hq, "avengers-mansion");
  await open(hq);
  await pick(hq, a, "library", 4);
  await pick(hq, b, "security-active");

  const html = await draw(hq);
  assertClean(html, "mansão");
  assert.ok(html.includes("Mansão dos Vingadores"));
  for (const action of ["trait-add", "tag-add", "member-add", "profile-apply", "downtime-start", "downtime-end", "damage-more", "damage-less"]) {
    assert.ok(html.includes(`data-hq-action="${action}"`), action);
  }
  const tree = parseHtml(html);
  const start = tree.querySelector('button[data-hq-action="downtime-start"]');
  const end = tree.querySelector('button[data-hq-action="downtime-end"]');
  assert.equal(start.hasAttribute("disabled"), false);
  assert.equal(end.hasAttribute("disabled"), false, "com o intervalo aberto dá para encerrar");
  assert.ok(html.includes(H("Sheet.downtimeRestart")), "aberto, o botão de começar vira recomeçar");
  assert.ok(!html.includes(`data-hq-choose="${a.uuid}"`), "quem já escolheu não tem lista de escolha");
  for (const trait of catalog.profileById("avengers-mansion").traits) assert.ok(html.includes(`data-hq-trait-note="${trait.id}"`), `anotação de ${trait.id}`);

  // Cada botão de ação tem o tipo certo e um nome que o leitor de tela entende.
  const buttons = parseHtml(html).querySelectorAll("button[data-hq-action]");
  assert.ok(buttons.length > 10);
  for (const button of buttons) {
    assert.equal(button.attrs.type, "button", button.attrs["data-hq-action"]);
    assert.ok(button.attrs["aria-label"] || button.attrs.title || /\S/.test(textOf(button)), `botão sem nome: ${button.attrs["data-hq-action"]}`);
  }
});

test("para o jogador a ficha não traz os botões do Narrador e deixa escolher só por quem é dele", async () => {
  reset();
  const mine = hero({ name: "Minha", karma: 3 });
  const theirs = hero({ name: "Dela", mine: false });
  const hq = makeHq({ traits: traitList("kitchen"), members: [mine.uuid, theirs.uuid] });
  await open(hq);

  actAs(ana);
  const html = await draw(hq);
  assertClean(html, "jogador");
  assert.ok(!html.includes('data-hq-action="downtime-start"') && !html.includes('data-hq-action="downtime-end"'));
  assert.ok(html.includes(`data-hq-choose="${mine.uuid}"`), "pode escolher pela própria personagem");
  assert.ok(!html.includes(`data-hq-choose="${theirs.uuid}"`), "não pelas dos outros");

  actAs(gm);
  const gmHtml = await draw(hq);
  assertClean(gmHtml, "narrador");
  assert.ok(gmHtml.includes('data-hq-action="downtime-end"'));
  assert.ok(gmHtml.includes(`data-hq-choose="${theirs.uuid}"`), "o Narrador escolhe por qualquer um");
});

test("sem intervalo o Narrador pode começar um; com a sede destruída nenhum botão do intervalo vale", async () => {
  reset();
  const hq = makeHq({ traits: traitList("kitchen", "library") });
  const buttons = (html) => {
    const tree = parseHtml(html);
    return { start: tree.querySelector('button[data-hq-action="downtime-start"]'), end: tree.querySelector('button[data-hq-action="downtime-end"]') };
  };

  let html = await draw(hq);
  assertClean(html, "fechado");
  let { start, end } = buttons(html);
  assert.equal(start.hasAttribute("disabled"), false);
  assert.equal(end.hasAttribute("disabled"), true, "não há intervalo para encerrar");
  assert.ok(html.includes(H("Sheet.downtimeStart")));
  assert.ok(!html.includes(H("Sheet.downtimeRestart")));

  await hq.update({ "system.damage": 4 });
  html = await draw(hq);
  assertClean(html, "destruída");
  ({ start, end } = buttons(html));
  assert.equal(start.hasAttribute("disabled"), true, "uma sede destruída não abre intervalo");
  assert.equal(end.hasAttribute("disabled"), true);
  assert.ok(html.includes(H("Damage.destroyedText")), "a ficha conta o que 'destruída' quer dizer");
});

test("a ficha mostra os erros e avisos do livro: capacidade estourada, tags em choque, financiamento, prisioneiros", async () => {
  reset();
  const hq = makeHq({
    rank: 1,
    traits: traitList("kitchen", "library", "dock", "armory"),
    tags: [{ id: "mobile", note: "" }, { id: "stationary", note: "" }, { id: "outside-funding", note: "" }],
    funding: { kind: "private", source: "Mecenas" },
    prisoners: true,
    squatting: true,
  });
  const html = await draw(hq);
  assertClean(html, "problemas");
  const v = view(hq);
  for (const problem of [...v.problems.errors, ...v.problems.warnings]) assert.ok(html.includes(Handlebars.escapeExpression(problem.text)), problem.code);
  assert.ok(html.includes('name="system.funding.source"'), "Outside Funding pede a fonte");
  assert.ok(html.includes('value="Mecenas"'));
});

test("a ficha põe os textos digitados com segurança: HTML nas anotações e no nome não vira marca", async () => {
  reset();
  const evil = '<img src=x onerror="alert(1)">';
  const hq = makeHq(
    {
      location: evil,
      traits: [{ id: "dock", count: 1, note: evil }],
      tags: [{ id: "high-tech", note: evil }],
      funding: { kind: "private", source: evil },
    },
    evil
  );
  const html = await draw(hq);
  assert.ok(!html.includes("<img src=x"), "nenhuma marca nova saiu do texto digitado");
  assert.deepEqual(accessibilityProblems(html), []);
  assert.deepEqual(balanceProblems(html), []);
});

test("a ficha desenha em inglês também, sem chave faltando", async () => {
  reset();
  const english = await loadSystem({ lang: "en" });
  const a = hero({ name: "Ana", karma: 3 });
  const hq = makeHq({ members: [a.uuid] }, "Avengers Mansion");
  await run.applyProfile(hq, "avengers-mansion");
  await open(hq);
  await pick(hq, a, "library", 2);
  const sheet = new english.sheets.MarvelMultiverseHeadquartersSheet(hq);
  const html = await renderTemplate(sheet.template, sheet.getData());
  assert.deepEqual(leakedText(html), []);
  assert.deepEqual(balanceProblems(html), []);
  assert.deepEqual([...english.missingKeys], []);
  assert.ok(html.includes("Library"), "o nome em inglês do traço");
  assert.ok(!html.includes("Biblioteca"));
});

/* -------------------------------------------- */
/*  Idiomas                                     */
/* -------------------------------------------- */

const lang = (file) => JSON.parse(fs.readFileSync(new URL(`../lang/${file}.json`, import.meta.url), "utf8")).MARVEL_MULTIVERSE.Headquarters;

/** Achata o objeto de idioma em `chave.com.pontos → texto`. */
function flat(object, prefix = "", out = {}) {
  for (const [key, value] of Object.entries(object)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === "object") flat(value, path, out);
    else out[path] = value;
  }
  return out;
}

const placeholders = (text) => [...String(text).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");

test("idiomas: as mesmas chaves e os mesmos marcadores {…} no português e no inglês", () => {
  const pt = flat(lang("pt-BR"));
  const en = flat(lang("en"));
  assert.deepEqual(Object.keys(pt).sort(), Object.keys(en).sort());
  for (const key of Object.keys(pt)) {
    assert.ok(String(pt[key]).trim() && String(en[key]).trim(), `${key}: texto vazio`);
    assert.equal(placeholders(pt[key]), placeholders(en[key]), `${key}: marcadores diferentes`);
  }
});

test("idiomas: todo traço, tag, atividade, tipo, problema, aviso e estado do dano tem texto nos dois idiomas", () => {
  for (const [name, table] of [["pt-BR", flat(lang("pt-BR"))], ["en", flat(lang("en"))]]) {
    const has = (key) => assert.ok(String(table[key] ?? "").trim(), `${name}: falta ${key}`);
    for (const trait of catalog.HQ_TRAITS) {
      has(`Trait.${trait.id}.name`);
      has(`Trait.${trait.id}.text`);
    }
    for (const id of catalog.HQ_ACTIVITY_IDS) {
      has(run.activityNameKey(id).replace("MARVEL_MULTIVERSE.Headquarters.", ""));
      has(run.activityTextKey(id).replace("MARVEL_MULTIVERSE.Headquarters.", ""));
    }
    for (const tag of catalog.HQ_TAGS) {
      has(`Tag.${tag.id}.name`);
      has(`Tag.${tag.id}.text`);
    }
    for (const kind of Object.values(catalog.ACTIVITY_KINDS)) has(`ActivityKind.${kind}`);
    for (const code of [...rules.PROBLEM_CODES.errors, ...rules.PROBLEM_CODES.warnings]) has(`Problem.${code}`);
    for (const code of run.WARN_CODES) has(`Warn.${code}`);
    for (const state of rules.DAMAGE_STATES) {
      has(`Damage.${state}`);
      has(`Damage.${state}Text`);
    }
    for (const kind of ["", ...catalog.FUNDING_KINDS]) has(kind ? `Funding.${kind}` : "Funding.none");
    for (const key of ["edge", "edgeAttacks", "rest", "security", "started", "startedHint", "ended", "escape", "chose", "cost", "edgeRoll"]) has(`Card.${key}`);
  }
});

test("idiomas: os nomes em inglês do catálogo são os do idioma inglês (o que a ficha mostra ao lado do nome)", () => {
  const en = flat(lang("en"));
  for (const trait of catalog.HQ_TRAITS) assert.equal(en[`Trait.${trait.id}.name`], trait.name, trait.id);
  for (const tag of catalog.HQ_TAGS) assert.equal(en[`Tag.${tag.id}.name`], tag.name, tag.id);
});

test("o idioma do tipo e da ficha existe: nome do tipo de ator e da ficha nos dois idiomas", () => {
  for (const file of ["pt-BR", "en"]) {
    const all = JSON.parse(fs.readFileSync(new URL(`../lang/${file}.json`, import.meta.url), "utf8"));
    assert.ok(all.TYPES.Actor.headquarters, `${file}: TYPES.Actor.headquarters`);
    assert.ok(all.MARVEL_MULTIVERSE.SheetLabels.Headquarters, `${file}: SheetLabels.Headquarters`);
  }
});
