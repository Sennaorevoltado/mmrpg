/**
 * Trama Sinistra na mesa: os vilões do mundo, pontos e equipe na ficha, o gasto (quem paga, o efeito, o cartão no chat), os efeitos
 * de uma rodada e o lembrete na rolagem. Roda sobre o Foundry simulado (tests/support): confere o código e os dados, não
 * substitui testar no Foundry.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadSystem } from "./support/load-system.mjs";
import { ChatMessage } from "./support/foundry-stub.mjs";

const sys = await loadSystem();
const run = await import("../module/helpers/sinister-plot-run.mjs");
const fx = await import("../module/helpers/sinister-plot-effects.mjs");
const { forceMarvelM } = await import("../module/documents/chat-message.mjs");
const { MarvelDie } = await import("../module/dice/dietype/marvel-die.mjs");

const gm = { id: "gm", isGM: true };
const ana = { id: "ana", isGM: false };

const L = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));
const P = (key, data) => L(`MARVEL_MULTIVERSE.SinisterPlot.${key}`, data);

function actAs(user) {
  game.user.id = user.id;
  game.user.isGM = user.isGM;
}

function reset() {
  game.actors.clear();
  game.messages.clear();
  ChatMessage.created.length = 0;
  sys.notices.warn.length = 0;
  sys.notices.info.length = 0;
  sys.notices.error.length = 0;
  sys.missingKeys.clear();
  game.combat = undefined;
  actAs(gm);
}

/** Um vilão (NPC) do mundo. */
function villain({ name = "Thanos", rank = 6, points = 4, team = "", tags = ["Villainous"], health = 100, focus = 100, mine = true } = {}) {
  const actor = new CONFIG.Actor.documentClass({
    name,
    type: "npc",
    items: tags.map((tag) => ({ name: tag, type: "tag" })),
    system: {
      attributes: { rank: { value: rank } },
      abilities: { mle: { value: 5 }, agl: { value: 2 }, res: { value: 5 }, vig: { value: 4 }, ego: { value: 3 }, log: { value: 3 } },
      health: { value: health, max: 150 },
      focus: { value: focus, max: 120 },
      sinisterPlot: { points, team },
    },
  });
  if (!mine) Object.defineProperty(actor, "isOwner", { get: () => false });
  game.actors.set(actor.id, actor);
  return actor;
}

function hero({ name = "Capitão", rank = 4, mine = true } = {}) {
  const actor = new CONFIG.Actor.documentClass({
    name,
    type: "character",
    system: { attributes: { rank: { value: rank } }, abilities: { mle: { value: 4 }, agl: { value: 3 }, res: { value: 3 }, vig: { value: 2 }, ego: { value: 1 }, log: { value: 1 } } },
  });
  if (!mine) Object.defineProperty(actor, "isOwner", { get: () => false });
  game.actors.set(actor.id, actor);
  return actor;
}

const pointsOf = (actor) => actor.system.sinisterPlot.points;
const cards = () => ChatMessage.created.map((message) => message.content ?? "");
const flagsOf = (actor) => [...actor.effects].map((effect) => effect.getFlag("mmrpg", "sinisterPlot")).filter(Boolean);

/* -------------------------------------------- */
/*  Dados na ficha                              */
/* -------------------------------------------- */

test("a ficha de NPC e a de personagem guardam os pontos e a equipe da Trama Sinistra, começando em 0 e sem equipe", () => {
  reset();
  for (const type of ["npc", "character"]) {
    const actor = new CONFIG.Actor.documentClass({ name: "Qualquer", type });
    assert.deepEqual(actor.system.sinisterPlot, { points: 0, team: "" }, type);
  }
});

/* -------------------------------------------- */
/*  Os vilões do mundo                          */
/* -------------------------------------------- */

test("villainOf lê tag, Rank, pontos (até o Rank), equipe e se pode agir", () => {
  reset();
  const thanos = villain({ rank: 6, points: 4, team: " Ordem Negra " });
  const v = run.villainOf(thanos);
  assert.deepEqual({ name: v.name, rank: v.rank, villain: v.villain, able: v.able, points: v.points, max: v.max, team: v.team }, { name: "Thanos", rank: 6, villain: true, able: true, points: 4, max: 6, team: "Ordem Negra" });
  assert.equal(run.villainOf(villain({ name: "Lacaio", rank: 2, points: 5 })).points, 2, "mais pontos que o Rank: vale o Rank");
  assert.equal(run.villainOf(villain({ name: "Sem tag", tags: [] })).villain, false);
  assert.equal(run.villainOf(villain({ name: "Vilão BR", tags: ["Vilão"] })).villain, true, "a tag traduzida também vale");
});

test("vilão inconsciente não pode agir com os pontos", async () => {
  reset();
  const thanos = villain();
  await thanos.toggleStatusEffect("unconscious", { active: true });
  assert.equal(run.villainOf(thanos).able, false);
});

test("worldVillains lista só quem tem a tag, em ordem de nome, e ignora sedes", () => {
  reset();
  villain({ name: "Zemo" });
  villain({ name: "Abutre" });
  villain({ name: "Sem tag", tags: [] });
  hero({ name: "Heroi" });
  const hq = new CONFIG.Actor.documentClass({ name: "Sede", type: "headquarters" });
  game.actors.set(hq.id, hq);
  assert.deepEqual(run.worldVillains().map((v) => v.name), ["Abutre", "Zemo"]);
  assert.deepEqual(run.worldNpcsWithoutTag().map((a) => a.name), ["Sem tag"]);
});

/* -------------------------------------------- */
/*  Pontos, equipe e tag                        */
/* -------------------------------------------- */

test("setPlotPoints e fillPlotPoints respeitam 1 ponto por Rank", async () => {
  reset();
  const thanos = villain({ rank: 6, points: 0 });
  assert.equal(await run.setPlotPoints(thanos, 9), 6);
  assert.equal(pointsOf(thanos), 6);
  assert.equal(await run.setPlotPoints(thanos, -2), 0);
  assert.equal(pointsOf(thanos), 0);
  const minion = villain({ name: "Lacaio", rank: 2, points: 0 });
  await run.fillPlotPoints(minion);
  assert.equal(pointsOf(minion), 2);
});

test("quem não é dono da ficha não mexe nos pontos, na equipe nem na tag", async () => {
  reset();
  const thanos = villain({ points: 3, mine: false });
  assert.equal(await run.setPlotPoints(thanos, 1), null);
  assert.equal(await run.setPlotTeam(thanos, "Ordem"), null);
  assert.equal(await run.addVillainTag(villain({ name: "Outro", tags: [], mine: false })), null);
  assert.equal(pointsOf(thanos), 3);
  assert.equal(sys.notices.warn.length, 3);
  assert.equal(sys.notices.warn[0], P("Warn.notAllowed", { name: "Thanos" }));
});

test("setPlotTeam apara o nome da equipe", async () => {
  reset();
  const thanos = villain();
  assert.equal(await run.setPlotTeam(thanos, "  Ordem Negra "), "Ordem Negra");
  assert.equal(thanos.system.sinisterPlot.team, "Ordem Negra");
  assert.equal(await run.setPlotTeam(thanos, ""), "");
});

test("addVillainTag dá a tag uma vez só", async () => {
  reset();
  const lacaio = villain({ name: "Lacaio", tags: [] });
  const item = await run.addVillainTag(lacaio);
  assert.equal(item.name, "Villainous");
  assert.equal(item.type, "tag");
  assert.equal(run.villainOf(lacaio).villain, true);
  assert.equal(await run.addVillainTag(lacaio), null, "já tem: nada a fazer");
  assert.equal([...lacaio.items].filter((i) => i.type === "tag").length, 1);
});

/* -------------------------------------------- */
/*  Gastar: o que acontece com os pontos        */
/* -------------------------------------------- */

test("gastar desconta os pontos, avisa no chat com o nome do vilão e diz quantos sobram", async () => {
  reset();
  const thanos = villain({ points: 5 });
  const out = await run.spendPlot(thanos, "action");
  assert.equal(out.ok, true);
  assert.equal(out.cost, 2);
  assert.equal(pointsOf(thanos), 3);
  assert.equal(ChatMessage.created.length, 1);
  const card = cards()[0];
  assert.match(card, /class="mm-plot-card"/);
  assert.ok(card.includes("<b>Thanos</b>"));
  assert.ok(card.includes(P("Chat.spent", { cost: 2 })));
  assert.ok(card.includes(P("Effect.action.name")));
  assert.ok(card.includes(P("Effect.action.text")));
  assert.ok(card.includes(P("Chat.left", { name: "Thanos", left: 3 })));
  assert.ok(!card.includes(P("Chat.paidBy")), "pagou sozinho: não precisa dizer quem pagou");
  assert.equal(ChatMessage.created[0].speaker.alias ?? "Thanos", "Thanos");
});

test("gastar mais do que tem avisa o que falta e não mexe em nada", async () => {
  reset();
  const thanos = villain({ points: 1 });
  const out = await run.spendPlot(thanos, "refill");
  assert.deepEqual(out, { ok: false, reason: "short" });
  assert.equal(pointsOf(thanos), 1);
  assert.equal(ChatMessage.created.length, 0);
  assert.deepEqual(sys.notices.warn, [P("Warn.short", { missing: 3, cost: 4 })]);
});

test("sem a tag Villainous ou inconsciente, o vilão não gasta", async () => {
  reset();
  const lacaio = villain({ name: "Lacaio", tags: [], points: 3 });
  assert.deepEqual(await run.spendPlot(lacaio, "trouble"), { ok: false, reason: "notVillain" });
  const caido = villain({ name: "Caído", points: 3 });
  await caido.toggleStatusEffect("unconscious", { active: true });
  assert.deepEqual(await run.spendPlot(caido, "trouble"), { ok: false, reason: "down" });
  assert.equal(pointsOf(lacaio), 3);
  assert.equal(pointsOf(caido), 3);
  assert.deepEqual(sys.notices.warn, [P("Warn.notVillain", { name: "Lacaio" }), P("Warn.down", { name: "Caído" })]);
  assert.equal(ChatMessage.created.length, 0);
});

test("efeito que não existe é recusado sem aviso de custo", async () => {
  reset();
  const thanos = villain();
  assert.deepEqual(await run.spendPlot(thanos, "teleporte"), { ok: false, reason: "effect" });
  assert.equal(pointsOf(thanos), 4);
});

test("a equipe paga o que falta: os pontos do vilão primeiro, depois os de quem tem mais; o cartão diz quem pagou", async () => {
  reset();
  const thanos = villain({ name: "Thanos", points: 1, team: "Ordem Negra" });
  const maw = villain({ name: "Ebony Maw", rank: 4, points: 2, team: "ordem negra" });
  const corvus = villain({ name: "Corvus Glaive", rank: 4, points: 3, team: "Ordem Negra" });
  villain({ name: "Outro", points: 4, team: "Outra equipe" });
  const out = await run.spendPlot(thanos, "marvel");
  assert.equal(out.ok, true);
  assert.deepEqual(out.parts.map((p) => [p.name, p.take]), [["Thanos", 1], ["Corvus Glaive", 2]]);
  assert.deepEqual([pointsOf(thanos), pointsOf(corvus), pointsOf(maw)], [0, 1, 2]);
  const card = cards()[0];
  assert.ok(card.includes(`${P("Chat.paidBy")}: Thanos 1, Corvus Glaive 2`));
  assert.ok(card.includes(P("Chat.left", { name: "Thanos", left: 3 })), "restam 1 + 2 dos aliados em pé");
});

test("equipe inconsciente não empresta pontos", async () => {
  reset();
  const thanos = villain({ points: 1, team: "T" });
  const maw = villain({ name: "Maw", rank: 4, points: 4, team: "T" });
  await maw.toggleStatusEffect("unconscious", { active: true });
  const out = await run.spendPlot(thanos, "edge");
  assert.equal(out.ok, false);
  assert.equal(pointsOf(maw), 4);
  assert.equal(pointsOf(thanos), 1);
});

test("com 'juntar' desligado a equipe não paga", async () => {
  reset();
  const thanos = villain({ points: 1, team: "T" });
  villain({ name: "Maw", rank: 4, points: 4, team: "T" });
  assert.equal((await run.spendPlot(thanos, "edge", { pooled: false })).ok, false);
  assert.equal((await run.spendPlot(thanos, "edge", { pooled: true })).ok, true);
});

test("um jogador dono de um vilão gasta os próprios pontos, mas não os de aliados que ele não controla", async () => {
  reset();
  actAs(ana);
  const mine = villain({ name: "Meu", points: 1, team: "T", mine: true });
  villain({ name: "Dele", rank: 4, points: 4, team: "T", mine: false });
  assert.equal((await run.spendPlot(mine, "edge")).ok, false, "precisaria dos pontos de quem não é dele");
  assert.deepEqual(sys.notices.warn.at(-1), P("Warn.notAllowed", { name: "Meu" }));
  mine.system.sinisterPlot.points = 3;
  assert.equal((await run.spendPlot(mine, "edge")).ok, true);
  assert.equal(pointsOf(mine), 1);
});

/* -------------------------------------------- */
/*  Efeitos de ficha                            */
/* -------------------------------------------- */

test("Trouble: o oponente escolhido fica com um efeito de uma rodada; o cartão diz quem", async () => {
  reset();
  const thanos = villain({ points: 3 });
  const cap = hero();
  const out = await run.spendPlot(thanos, "trouble", { target: cap });
  assert.equal(out.ok, true);
  assert.equal(pointsOf(thanos), 2);
  const effects = [...cap.effects];
  assert.equal(effects.length, 1);
  assert.equal(effects[0].name, P("Status.trouble.name"));
  assert.deepEqual({ effect: flagsOf(cap)[0].effect, by: flagsOf(cap)[0].by, round: flagsOf(cap)[0].round, combatId: flagsOf(cap)[0].combatId }, { effect: "trouble", by: "Thanos", round: 0, combatId: null });
  assert.ok(cards()[0].includes(P("Chat.troubleOn", { name: "Capitão" })));
  assert.equal(fx.plotRollState(cap).trouble?.id, effects[0].id);
});

test("Trouble sem alvo, ou num alvo que o usuário não controla, só avisa no chat (os pontos são gastos)", async () => {
  reset();
  const thanos = villain({ points: 3 });
  assert.equal((await run.spendPlot(thanos, "trouble")).ok, true);
  assert.ok(cards()[0].includes(P("Chat.troubleAny")));
  const foreign = hero({ name: "Alheio", mine: false });
  assert.equal((await run.spendPlot(thanos, "trouble", { target: foreign })).ok, true);
  assert.equal(foreign.effects.size, 0);
  assert.equal(pointsOf(thanos), 1);
});

test("Trouble aceita o endereço do alvo (o formulário manda o endereço)", async () => {
  reset();
  const thanos = villain({ points: 3 });
  const cap = hero();
  sys.REGISTRY.set(cap.uuid, cap);
  assert.equal((await run.spendPlot(thanos, "trouble", { target: cap.uuid })).ok, true);
  assert.equal(cap.effects.size, 1);
});

test("um vilão não dá Trouble a si mesmo", async () => {
  reset();
  const thanos = villain({ points: 3 });
  await run.spendPlot(thanos, "trouble", { target: thanos });
  assert.equal(thanos.effects.size, 0);
  assert.ok(cards()[0].includes(P("Chat.troubleAny")));
});

test("Edge: o vilão fica com um efeito de uma rodada, e gastar de novo troca o efeito em vez de empilhar", async () => {
  reset();
  const thanos = villain({ points: 6 });
  await run.spendPlot(thanos, "edge");
  await run.spendPlot(thanos, "edge");
  assert.equal(thanos.effects.size, 1);
  assert.equal(flagsOf(thanos)[0].effect, "edge");
  assert.equal(pointsOf(thanos), 2);
  assert.ok(fx.plotRollState(thanos).edge);
});

test("Reação e ação extras só ficam no chat: nenhum efeito na ficha", async () => {
  reset();
  const thanos = villain({ points: 6 });
  await run.spendPlot(thanos, "reaction");
  await run.spendPlot(thanos, "action");
  assert.equal(thanos.effects.size, 0);
  assert.equal(pointsOf(thanos), 2);
  assert.equal(ChatMessage.created.length, 2);
});

test("Saúde ou Foco cheios: enche a reserva pedida e só ela", async () => {
  reset();
  const thanos = villain({ points: 6, health: 20, focus: 30 });
  await run.spendPlot(thanos, "refill", { pool: "focus" });
  assert.equal(thanos.system.focus.value, 120);
  assert.equal(thanos.system.health.value, 20);
  const other = villain({ name: "Outro", points: 6, health: 20, focus: 30 });
  await run.spendPlot(other, "refill", { pool: "bogus" });
  assert.equal(other.system.health.value, 150, "reserva inválida vira Saúde");
  assert.equal(other.system.focus.value, 30);
});

test("Recomeço total: Saúde e Foco cheios e todas as condições saem (inclusive o Exausto)", async () => {
  reset();
  const thanos = villain({ points: 6, health: 20, focus: 30 });
  await thanos.toggleStatusEffect("stunned", { active: true });
  await thanos.toggleStatusEffect("prone", { active: true });
  await thanos.update({ "system.exhaustion": 2 });
  await thanos.toggleStatusEffect("exhausted", { active: true });
  const out = await run.spendPlot(thanos, "reset");
  assert.equal(out.ok, true);
  assert.equal(pointsOf(thanos), 0);
  assert.equal(thanos.system.health.value, 150);
  assert.equal(thanos.system.focus.value, 120);
  assert.deepEqual([...thanos.statuses], []);
  assert.equal(thanos.system.exhaustion, 0);
});

test("Recuperação grátis: o teste não gasta Karma e a condição escolhida sai", async () => {
  reset();
  const thanos = villain({ points: 3 });
  await thanos.toggleStatusEffect("stunned", { active: true });
  await thanos.toggleStatusEffect("prone", { active: true });
  const calls = [];
  const original = thanos.rollAbility;
  thanos.rollAbility = async (key, options) => {
    calls.push({ key, options });
    return { total: 9, dice: [] };
  };
  try {
    const out = await run.spendPlot(thanos, "recovery", { pool: "focus", condition: "stunned" });
    assert.equal(out.ok, true);
  } finally {
    thanos.rollAbility = original;
  }
  assert.deepEqual(calls.map((c) => c.key), ["vig"], "Foco usa Vigilância");
  assert.equal(calls[0].options.noKarma, true);
  assert.deepEqual([...thanos.statuses], ["prone"]);
  assert.equal(thanos.system.karma.value, 0, "nenhum Karma foi gasto (e o vilão não tinha)");
  assert.ok(cards().some((card) => card.includes(P("Chat.conditionOff", { name: L("MARVEL_MULTIVERSE.Condition.stunned.name") }))));
});

test("Recuperação grátis ignora uma condição que o vilão não tem", async () => {
  reset();
  const thanos = villain({ points: 3 });
  thanos.rollAbility = async () => ({ total: 5, dice: [] });
  const out = await run.spendPlot(thanos, "recovery", { pool: "health", condition: "poisoned" });
  assert.equal(out.ok, true);
  assert.ok(!cards().some((card) => card.includes(L("MARVEL_MULTIVERSE.Condition.poisoned.name"))), "nenhuma condição foi tirada");
  assert.equal(cards().filter((card) => card.includes("mm-plot-card")).length, 1);
});

test("se o efeito falha, os pontos voltam para quem pagou", async () => {
  reset();
  const thanos = villain({ points: 2, team: "T" });
  const maw = villain({ name: "Maw", rank: 4, points: 2, team: "T" });
  const real = thanos.createEmbeddedDocuments;
  thanos.createEmbeddedDocuments = async () => {
    throw new Error("falha de mentira");
  };
  await assert.rejects(() => run.spendPlot(thanos, "edge"), /falha de mentira/);
  thanos.createEmbeddedDocuments = real;
  assert.deepEqual([pointsOf(thanos), pointsOf(maw)], [2, 2]);
  assert.equal(ChatMessage.created.length, 0);
});

/* -------------------------------------------- */
/*  Efeitos: quando acabam                      */
/* -------------------------------------------- */

test("plotEffectExpired: uma rodada que passou, o combate que acabou, e o M só com o combate", () => {
  const trouble = { effect: "trouble", round: 2, combatId: "c1" };
  assert.equal(fx.plotEffectExpired(trouble, { round: 2, combatId: "c1" }), false);
  assert.equal(fx.plotEffectExpired(trouble, { round: 3, combatId: "c1" }), true);
  assert.equal(fx.plotEffectExpired(trouble, { round: 3, combatId: "outro" }), false, "efeito de outro combate não é deste");
  assert.equal(fx.plotEffectExpired(trouble, { round: 2, combatId: "c1", ended: true }), true);
  const marvel = { effect: "marvel", round: 1, combatId: "c1" };
  assert.equal(fx.plotEffectExpired(marvel, { round: 9, combatId: "c1" }), false);
  assert.equal(fx.plotEffectExpired(marvel, { round: 9, combatId: "c1", ended: true }), true);
  assert.equal(fx.plotEffectExpired(null, { round: 9, combatId: "c1" }), false);
  assert.equal(fx.plotEffectExpired({ effect: "edge", round: 0, combatId: null }, { round: 1, combatId: null }), true, "sem combate: tudo é do 'combate' nulo");
});

test("cleanupPlotEffects tira os efeitos vencidos e deixa os outros", async () => {
  reset();
  game.combat = { id: "c1", round: 2 };
  const thanos = villain({ points: 9 });
  await run.spendPlot(thanos, "edge");
  await run.spendPlot(thanos, "marvel");
  game.combat = { id: "c1", round: 3 };
  await fx.cleanupPlotEffects(game.combat);
  assert.deepEqual(flagsOf(thanos).map((f) => f.effect), ["marvel"], "Edge de uma rodada saiu; o M espera a rolagem");
  await fx.cleanupPlotEffects(game.combat, { ended: true });
  assert.equal(thanos.effects.size, 0);
});

test("efeitos de outros sistemas e de outros combates não são tocados pela limpeza", async () => {
  reset();
  game.combat = { id: "c1", round: 1 };
  const thanos = villain({ points: 9 });
  await run.spendPlot(thanos, "edge");
  await thanos.createEmbeddedDocuments("ActiveEffect", [{ name: "Outro", flags: { mmrpg: { downtime: { activity: "x" } } } }]);
  game.combat = { id: "c2", round: 5 };
  await fx.cleanupPlotEffects(game.combat);
  assert.equal(thanos.effects.size, 2, "o Edge era do combate c1");
  game.combat = { id: "c1", round: 5 };
  await fx.cleanupPlotEffects(game.combat);
  assert.deepEqual([...thanos.effects].map((e) => e.name), ["Outro"]);
});

/* -------------------------------------------- */
/*  O lembrete na rolagem                       */
/* -------------------------------------------- */

class FakeRoll {
  static sent = [];
  static valid = true;
  constructor(formula, data) {
    this.formula = formula;
    this.data = data;
    this._total = 10;
  }
  get total() {
    return this._total;
  }
  async evaluate() {
    return this;
  }
  async toMessage(message, options) {
    FakeRoll.sent.push({ formula: this.formula, message, options });
  }
}

async function rolling(fn) {
  const original = CONFIG.Dice.MarvelMultiverseRoll;
  CONFIG.Dice.MarvelMultiverseRoll = FakeRoll;
  FakeRoll.sent.length = 0;
  try {
    await fn();
  } finally {
    CONFIG.Dice.MarvelMultiverseRoll = original;
  }
}

test("a rolagem do vilão lembra do Edge da Trama Sinistra, e a do alvo, do Trouble", async () => {
  reset();
  await rolling(async () => {
    const thanos = villain({ points: 6 });
    const cap = hero();
    await run.spendPlot(thanos, "edge");
    await run.spendPlot(thanos, "trouble", { target: cap });
    await thanos.rollAbility("mle");
    await cap.rollAbility("mle");
    const [villainRoll, heroRoll] = FakeRoll.sent;
    assert.ok(villainRoll.message.flavor.includes(P("Roll.edge")));
    assert.ok(!villainRoll.message.flavor.includes(L("MARVEL_MULTIVERSE.trouble")));
    assert.ok(heroRoll.message.flavor.includes(`<b>${L("MARVEL_MULTIVERSE.trouble")}</b>: ${P("Roll.trouble")}`));
    assert.ok(!heroRoll.message.flavor.includes(P("Roll.edge")));
  });
});

/** Um grupo {d6, dM, d6} que o código do cartão reconhece (PoolTerm de verdade e MarvelDie). */
function d616Roll(first, marvel, second, bonus = 0) {
  const { PoolTerm } = foundry.dice.terms;
  const mk = (Die, face) => {
    const die = new Die({ number: 1, faces: 6 });
    die.results = [{ result: face, active: true }];
    die.modifiers = [];
    return die;
  };
  const dice = [mk(foundry.dice.terms.Die, first), mk(MarvelDie, marvel), mk(foundry.dice.terms.Die, second)];
  const pool = new PoolTerm();
  pool.terms = ["1d6", "1dm", "1d6"];
  pool.rolls = dice.map((die) => ({ dice: [die], terms: [die], _formula: "1d6" }));
  const sum = dice.reduce((total, die) => total + (die instanceof MarvelDie && die.results[0].result === 1 ? 6 : die.results[0].result), 0);
  const roll = {
    terms: [pool],
    _total: sum + bonus,
    _formula: `{1d6,1dm,1d6}+${bonus}`,
    get total() {
      return this._total;
    },
    get formula() {
      return this._formula;
    },
  };
  return { roll, pool, dice };
}

test("forceMarvelM vira o dado Marvel em M e soma a diferença no total", () => {
  const { roll, pool, dice } = d616Roll(3, 2, 4, 5);
  assert.equal(roll._total, 3 + 2 + 4 + 5);
  const out = forceMarvelM(roll);
  assert.deepEqual(out, { changed: true, total: 3 + 6 + 4 + 5 });
  assert.equal(roll._total, 18);
  const active = dice[1].results.filter((r) => r.active && !r.discarded);
  assert.equal(active.length, 1);
  assert.equal(active[0].result, 1, "a face M do dado Marvel");
  assert.equal(pool.rolls[1]._formula, "2dmkh");
});

test("forceMarvelM não muda nada se o dado já é M, e recusa rolagem que não é d616", () => {
  const { roll } = d616Roll(3, 1, 4);
  const before = roll._total;
  assert.deepEqual(forceMarvelM(roll), { changed: false, total: before });
  assert.equal(forceMarvelM({ terms: [], total: 5 }), null);
  assert.equal(forceMarvelM(undefined), null);
});

test("o efeito 'dado Marvel vira M' é usado na próxima rolagem do vilão: vira M, avisa e some", async () => {
  reset();
  const thanos = villain({ points: 3 });
  await run.spendPlot(thanos, "marvel");
  assert.ok(fx.plotRollState(thanos).marvel);
  const fake = d616Roll(2, 3, 2, 5);
  await rolling(async () => {
    class Forced extends FakeRoll {
      constructor(formula, data) {
        super(formula, data);
        this.terms = fake.roll.terms;
        this._total = fake.roll._total;
        this._formula = fake.roll._formula;
      }
    }
    CONFIG.Dice.MarvelMultiverseRoll = Forced;
    await thanos.rollAbility("mle");
    const sent = FakeRoll.sent[0];
    assert.ok(sent.message.flavor.includes(P("Roll.marvel")));
  });
  assert.equal(fx.plotRollState(thanos).marvel, null, "o efeito foi gasto");
  assert.equal(fake.dice[1].results.filter((r) => r.active && !r.discarded)[0].result, 1);
});

test("o efeito de M não se gasta numa rolagem que não é d616", async () => {
  reset();
  const thanos = villain({ points: 3 });
  await run.spendPlot(thanos, "marvel");
  await rolling(async () => {
    await thanos.rollAbility("mle");
    assert.ok(!FakeRoll.sent[0].message.flavor.includes(P("Roll.marvel")));
  });
  assert.ok(fx.plotRollState(thanos).marvel, "o efeito continua, esperando uma rolagem d616");
});

test("nenhum texto da Trama Sinistra ficou sem tradução", () => {
  assert.deepEqual([...sys.missingKeys], []);
});
