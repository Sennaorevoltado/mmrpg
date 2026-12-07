/**
 * Ficha automática: Saúde, Foco, Karma e Corrida calculados, dano, cura, Foco, Karma, recuperação,
 * descanso, condições, histórico, construção, biblioteca de poderes, exportar e importar o personagem.
 * Roda sobre o Foundry simulado (tests/support): confere o código e os dados, não substitui testar no Foundry.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadSystem } from "./support/load-system.mjs";
import { ChatMessage, renderTemplate } from "./support/foundry-stub.mjs";
import { FakeElement, makeRoot, eventOn } from "./support/fake-dom.mjs";

const sys = await loadSystem();
const { MarvelMultiverseCharacterSheet } = sys.sheets;
const vitals = await import("../module/helpers/vitals.mjs");
const io = await import("../module/helpers/character-io.mjs");
const data = await import("../module/helpers/sheet-data.mjs");

/** Personagem em modo automático (sem Saúde nem Foco digitados). */
function hero(system = {}, items = []) {
  const base = {
    attributes: { rank: { value: 3 } },
    abilities: { mle: { value: 4 }, agl: { value: 5 }, res: { value: 2 }, vig: { value: 1 }, ego: { value: 1 }, log: { value: 2 } },
    health: { value: 60 },
    focus: { value: 30 },
    karma: { value: 3 },
  };
  // Mistura um nível de cada vez: `abilities: { mle: ... }` muda só o Corpo a Corpo.
  const merged = { ...base };
  for (const [key, value] of Object.entries(system)) {
    const plain = value && typeof value === "object" && !Array.isArray(value) && base[key] && typeof base[key] === "object";
    merged[key] = plain ? Object.fromEntries([...new Set([...Object.keys(base[key]), ...Object.keys(value)])].map((k) => [k, value[k] && base[key][k] && typeof value[k] === "object" ? { ...base[key][k], ...value[k] } : (k in value ? value[k] : base[key][k])])) : value;
  }
  return new CONFIG.Actor.documentClass({ name: "Aranha de Teste", type: "character", system: merged, items });
}

function reset() {
  game.items.clear();
  ChatMessage.created.length = 0;
  sys.notices.warn.length = 0;
  sys.notices.info.length = 0;
  sys.notices.error.length = 0;
  game.settings.values.recoveryAddsAbility = true;
  game.settings.values.battleMultiplier = 30;
  delete globalThis.prompt;
}

const settle = () => new Promise((r) => setTimeout(r, 5));

/** Uma rolagem d616 de mentira: d6, dado Marvel, d6 e total. */
function fakeRoll({ marvel = 4, total = 14, d1 = 3, d2 = 3 } = {}) {
  const fantastic = marvel === "m";
  const face = (value) => ({ total: value, results: [{ active: true, result: value }] });
  return {
    total,
    dice: [face(d1), { total: fantastic ? 6 : marvel, results: [{ active: true, result: fantastic ? 1 : marvel }] }, face(d2)],
  };
}

/* -------------------------------------------- */
/*  Valores calculados                          */
/* -------------------------------------------- */

test("modo automático: Saúde, Foco, Karma, Corrida e defesas saem dos atributos e do Rank", () => {
  reset();
  const actor = hero();
  const s = actor.system;
  assert.equal(s.autoResources, true);
  assert.equal(s.health.max, 60, "Resiliência 2 x 30");
  assert.equal(s.focus.max, 30, "Vigilância 1 x 30");
  assert.equal(s.karma.max, 3, "Karma = Rank");
  assert.equal(s.movement.run.value, 6, "5 + 1 por 5 de Agilidade");
  assert.equal(s.movement.climb.value, 3);
  assert.equal(s.abilities.mle.defense, 14);
  assert.equal(s.abilities.mle.damageMultiplier, 3);
  assert.equal(s.attributes.init.value, 1);
});

test("o multiplicador da mesa muda Saúde e Foco", () => {
  reset();
  game.settings.values.battleMultiplier = 40;
  const actor = hero();
  assert.equal(actor.system.health.max, 80);
  assert.equal(actor.system.focus.max, 40);
});

test("Resiliência ou Vigilância zero ou negativa: Saúde e Foco ficam em 10", () => {
  reset();
  const actor = hero({ abilities: { res: { value: -1 }, vig: { value: 0 } } });
  assert.equal(actor.system.health.max, 10);
  assert.equal(actor.system.focus.max, 10);
});

test("fichas antigas, com Saúde e Foco digitados, continuam manuais", () => {
  reset();
  const actor = hero({ health: { value: 40, max: 50 }, focus: { value: 10, max: 12 }, karma: { value: 1, max: 4 } });
  assert.equal(actor.system.autoResources, false);
  assert.equal(actor.system.health.max, 50);
  assert.equal(actor.system.focus.max, 12);
  assert.equal(actor.system.karma.max, 4);
});

test("NPC começa manual e personagem sem Karma (não herói) tem Karma máximo 0", () => {
  reset();
  const npc = new CONFIG.Actor.documentClass({ name: "Capanga", type: "npc", system: { health: { value: 40, max: 90 } } });
  assert.equal(npc.system.autoResources, false);
  assert.equal(npc.system.health.max, 90);
  assert.equal(hero({ heroic: false }).system.karma.max, 0);
});

test("ligar o cálculo automático em ficha manual passa a calcular", async () => {
  reset();
  const actor = hero({ health: { value: 40, max: 50 } });
  assert.equal(actor.system.health.max, 50);
  await actor.update({ "system.autoResources": true });
  assert.equal(actor.system.health.max, 60);
});

test("forma que sobe atributo e Saúde: o cálculo automático acompanha o valor final", async () => {
  reset();
  const actor = hero();
  const [suit] = await actor.createEmbeddedDocuments("Item", [
    {
      name: "Armadura",
      type: "form",
      system: { changes: [{ key: "system.health.max", type: "add", value: "20" }, { key: "system.abilities.res.value", type: "upgrade", value: "6" }] },
    },
  ]);
  await actor.setFormActive(suit, true, { announce: false });
  // Base 60 + (6 - 2) x 30 de Resiliência + 20 da forma.
  assert.equal(actor.system.abilities.res.value, 6);
  assert.equal(actor.system.health.max, 200);
  await actor.setFormActive(suit, false, { announce: false });
  assert.equal(actor.system.health.max, 60);
});

test("Sturdy N dá Redução de Dano de Saúde N; vale o maior, não a soma", () => {
  reset();
  const actor = hero({}, [{ name: "Sturdy 1", type: "power" }, { name: "Sturdy 3", type: "power" }, { name: "Mighty 5", type: "power" }]);
  assert.equal(actor.system.healthDamageReduction, 3);
  assert.equal(hero().system.healthDamageReduction, 0);
});

test("condições que mexem em números: Cego anda pela metade, Inconsciente tem todas as defesas em 10", async () => {
  reset();
  const actor = hero();
  assert.equal(actor.system.movement.run.value, 6);
  await actor.setCondition("blinded", true);
  assert.equal(actor.system.movement.run.value, 3);
  await actor.setCondition("unconscious", true);
  assert.equal(actor.system.movement.run.value, 0);
  assert.equal(actor.system.abilities.mle.defense, 10);
  assert.equal(actor.system.abilities.agl.defense, 10);
  await actor.setCondition("unconscious", false);
  await actor.setCondition("blinded", false);
  assert.equal(actor.system.abilities.mle.defense, 14);
});

/* -------------------------------------------- */
/*  Dano, cura, Foco, Karma                     */
/* -------------------------------------------- */

test("dano tira Saúde e registra no histórico", async () => {
  reset();
  const actor = hero();
  const out = await actor.applyDamage(15, "health", { source: "Rinoceronte" });
  assert.deepEqual(out, { from: 60, to: 45 });
  assert.equal(actor.system.health.value, 45);
  const last = actor.system.activityLog.at(-1);
  assert.equal(last.type, "damage");
  assert.equal(last.delta, -15);
  assert.match(last.text, /15.*Saúde.*60.*45.*Rinoceronte/);
  assert.equal(await actor.applyDamage(0), null, "dano zero não faz nada");
  assert.equal(await actor.applyDamage(-5), null);
});

test("Saúde abaixo de 1 deixa Inconsciente; no negativo do máximo, Morto; curar desliga", async () => {
  reset();
  const actor = hero();
  await actor.applyDamage(60);
  assert.equal(actor.system.health.value, 0);
  assert.ok(actor.statuses.has("unconscious"));
  assert.ok(!actor.statuses.has("killed"));

  await actor.applyDamage(60);
  assert.equal(actor.system.health.value, -60);
  assert.ok(actor.statuses.has("killed"));
  assert.ok(!actor.statuses.has("unconscious"), "Morto substitui Inconsciente");

  await actor.update({ "system.health.value": 10 });
  await vitals.syncVitalConditions(actor);
  assert.ok(!actor.statuses.has("killed") && !actor.statuses.has("unconscious"));
});

test("Foco no zero deixa Desmoralizado; no negativo do máximo, Abalado", async () => {
  reset();
  const actor = hero();
  await actor.applyDamage(30, "focus");
  assert.equal(actor.system.focus.value, 0);
  assert.ok(actor.statuses.has("demoralized"));
  await actor.applyDamage(30, "focus");
  assert.ok(actor.statuses.has("shattered"));
  assert.ok(!actor.statuses.has("demoralized"));
});

test("editar a Saúde direto na ficha também liga e desliga a condição", async () => {
  reset();
  const actor = hero();
  await actor.update({ "system.health.value": -5 });
  await settle();
  assert.ok(actor.statuses.has("unconscious"));
  await actor.update({ "system.health.value": 20 });
  await settle();
  assert.ok(!actor.statuses.has("unconscious"));
});

test("cura não passa do máximo e quem está no negativo sobe a partir dele", async () => {
  reset();
  const actor = hero({ health: { value: -10 } });
  assert.deepEqual(await actor.heal("health", 25), { from: -10, to: 15 });
  assert.deepEqual(await actor.heal("health", 500), { from: 15, to: 60 });
  assert.deepEqual(await actor.heal("health", 5), { from: 60, to: 60 }, "já cheio: nada muda");
  assert.equal(actor.system.activityLog.filter((h) => h.type === "heal").length, 2, "só registra o que mudou");
  await actor.heal("karma", 5);
  assert.equal(actor.system.karma.value, 3);
});

test("gastar Foco: limite de 5 x Rank por vez e nunca abaixo de 1", async () => {
  reset();
  const actor = hero(); // Rank 3: limite 15; Foco 30
  assert.equal(await actor.spendFocus(16), false);
  assert.match(sys.notices.warn.at(-1), /16.*15/);
  assert.equal(actor.system.focus.value, 30, "nada foi gasto");
  assert.equal(await actor.spendFocus(15, { reason: "Descarga" }), true);
  assert.equal(actor.system.focus.value, 15);
  assert.equal(await actor.spendFocus(15), false, "deixaria o Foco em 0");
  assert.match(sys.notices.warn.at(-1), /abaixo de 1/);
  assert.equal(await actor.spendFocus(14), true);
  assert.equal(actor.system.focus.value, 1);
  assert.match(actor.system.activityLog.find((h) => h.type === "focus").text, /Descarga/);
});

test("gastar Karma: um por vez, sem Karma não gasta", async () => {
  reset();
  const actor = hero({ karma: { value: 1 } });
  assert.equal(await actor.spendKarma(), true);
  assert.equal(actor.system.karma.value, 0);
  assert.equal(await actor.spendKarma(), false);
  assert.match(sys.notices.warn.at(-1), /Sem Karma/);
});

/* -------------------------------------------- */
/*  Poderes com custo de Foco                   */
/* -------------------------------------------- */

test("usar poder com custo de Foco gasta o Foco antes de mostrar o cartão", async () => {
  reset();
  const actor = hero();
  const [power] = await actor.createEmbeddedDocuments("Item", [{ name: "Descarga", type: "power", system: { focusCost: 4, description: "<p>Raio.</p>" } }]);
  await power.roll();
  assert.equal(actor.system.focus.value, 26);
  assert.equal(ChatMessage.created.length, 1);
});

test("poder caro demais: não gasta e não mostra o cartão", async () => {
  reset();
  const actor = hero({ focus: { value: 3 } });
  const [power] = await actor.createEmbeddedDocuments("Item", [{ name: "Cósmico", type: "power", system: { focusCost: 10 } }]);
  await power.roll();
  assert.equal(actor.system.focus.value, 3);
  assert.equal(ChatMessage.created.length, 0);
});

test("poder de custo variável pergunta quanto gastar (mínimo o custo base)", async () => {
  reset();
  const actor = hero();
  const [power] = await actor.createEmbeddedDocuments("Item", [{ name: "Voo", type: "power", system: { focusCost: 2, focusVariable: true } }]);
  globalThis.prompt = () => "6";
  await power.roll();
  assert.equal(actor.system.focus.value, 24);
  globalThis.prompt = () => "1";
  await power.roll();
  assert.equal(actor.system.focus.value, 22, "paga pelo menos o custo base");
  globalThis.prompt = () => null;
  await power.roll();
  assert.equal(actor.system.focus.value, 22, "cancelar não gasta");
});

/* -------------------------------------------- */
/*  Recuperação e descanso                      */
/* -------------------------------------------- */

test("recuperação com Karma de Saúde: gasta 1 de Karma e recupera dado Marvel x Rank (+ atributo, conforme a mesa)", async () => {
  reset();
  const actor = hero({ health: { value: 10 } });
  actor.rollAbility = async () => fakeRoll({ marvel: 4, total: 14 });
  const out = await actor.recover("health");
  assert.equal(out.passed, true);
  assert.equal(out.amount, 4 * 3 + 2, "4 x Rank 3 + Resiliência 2");
  assert.equal(actor.system.health.value, 10 + 14);
  assert.equal(actor.system.karma.value, 2);

  game.settings.values.recoveryAddsAbility = false;
  await actor.update({ "system.health.value": 10 });
  const out2 = await actor.recover("health");
  assert.equal(out2.amount, 12, "sem somar o atributo");
});

test("recuperação com Sucesso Fantástico dobra; falhar no teste gasta o Karma e não recupera", async () => {
  reset();
  const actor = hero({ focus: { value: 5 } });
  actor.rollAbility = async () => fakeRoll({ marvel: "m", total: 20 });
  const ok = await actor.recover("focus");
  assert.equal(ok.amount, (6 * 3 + 1) * 2, "(6 x 3 + Vigilância 1) x 2");

  actor.rollAbility = async () => fakeRoll({ marvel: 2, total: 8 });
  const fail = await actor.recover("health");
  assert.deepEqual(fail, { passed: false, amount: 0 });
  assert.equal(actor.system.karma.value, 1, "o Karma foi gasto");
  assert.match(ChatMessage.created.at(-1).content, /não conseguiu/);
});

test("recuperação sem Karma não rola nada", async () => {
  reset();
  const actor = hero({ karma: { value: 0 } });
  let rolled = false;
  actor.rollAbility = async () => {
    rolled = true;
    return fakeRoll();
  };
  assert.equal(await actor.recover("health"), null);
  assert.equal(rolled, false);
});

test("descanso: Rank por hora leve, o dobro por hora de sono; 8 h de sono devolvem o Karma", async () => {
  reset();
  const actor = hero({ health: { value: 10 }, focus: { value: 5 }, karma: { value: 0 } });
  await actor.rest({ restHours: 2 });
  assert.equal(actor.system.health.value, 16);
  assert.equal(actor.system.focus.value, 11);
  assert.equal(actor.system.karma.value, 0, "descanso leve não devolve Karma");
  await actor.rest({ sleepHours: 8 });
  assert.equal(actor.system.health.value, 60, "16 + 48 passa do máximo e para nele");
  assert.equal(actor.system.focus.value, 30);
  assert.equal(actor.system.karma.value, 3, "uma noite de sono devolve o Karma");
  assert.match(ChatMessage.created.at(-1).content, /descansou/);
});

test("restaurar tudo enche as reservas e tira as condições de Saúde e Foco", async () => {
  reset();
  const actor = hero({ health: { value: -70 }, focus: { value: -40 }, karma: { value: 0 } });
  await vitals.syncVitalConditions(actor);
  assert.ok(actor.statuses.has("killed") && actor.statuses.has("shattered"));
  await actor.restoreAll();
  assert.equal(actor.system.health.value, 60);
  assert.equal(actor.system.focus.value, 30);
  assert.equal(actor.system.karma.value, 3);
  assert.equal(actor.statuses.size, 0);
  assert.equal(actor.system.activityLog.at(-1).type, "rest");
});

/* -------------------------------------------- */
/*  Condições e fim de turno                    */
/* -------------------------------------------- */

test("ligar, desligar e alternar uma condição; condição desconhecida é ignorada", async () => {
  reset();
  const actor = hero();
  assert.equal(await actor.setCondition("stunned", true), true);
  assert.ok(actor.statuses.has("stunned"));
  assert.equal(await actor.setCondition("stunned", true), false, "já ligada");
  assert.equal(await actor.setCondition("stunned"), true, "sem valor alterna");
  assert.ok(!actor.statuses.has("stunned"));
  assert.equal(await actor.setCondition("inventada", true), false);
  assert.deepEqual(actor.system.activityLog.map((h) => h.type), ["condition", "condition"]);
});

test("fim de turno: Em Chamas e Sangrando tiram 5 cada, menos 5 por nível de Sturdy", async () => {
  reset();
  const actor = hero();
  await actor.setCondition("ablaze", true);
  await actor.setCondition("bleeding", true);
  assert.equal(await vitals.applyTurnEndDamage(actor), 10);
  assert.equal(actor.system.health.value, 50);

  const tough = hero({}, [{ name: "Sturdy 1", type: "power" }]);
  await tough.setCondition("ablaze", true);
  await tough.setCondition("bleeding", true);
  assert.equal(await vitals.applyTurnEndDamage(tough), 5);

  const safe = hero({}, [{ name: "Sturdy 2", type: "power" }]);
  await safe.setCondition("ablaze", true);
  assert.equal(await vitals.applyTurnEndDamage(safe), 0);
  assert.equal(safe.system.health.value, 60);
});

test("a rolagem lembra a Desvantagem de quem está Desmoralizado", async () => {
  reset();
  const actor = hero();
  await actor.setCondition("demoralized", true);
  let flavor = "";
  CONFIG.Dice.MarvelMultiverseRoll = class {
    constructor() {
      this.total = 12;
      this.dice = fakeRoll().dice;
    }
    async toMessage(message) {
      flavor = message.flavor;
    }
  };
  await actor.rollAbility("mle");
  assert.match(flavor, /Trouble.*Desmoralizado/);
  assert.equal(actor.system.activityLog.at(-1).type, "roll");
});

/* -------------------------------------------- */
/*  Histórico                                   */
/* -------------------------------------------- */

test("limpar o histórico", async () => {
  reset();
  const actor = hero();
  await actor.applyDamage(5);
  assert.ok(actor.system.activityLog.length > 0);
  await actor.clearHistory();
  assert.equal(actor.system.activityLog.length, 0);
});

test("o histórico mostra da linha mais nova para a mais antiga, com tipo e variação", async () => {
  reset();
  const actor = hero();
  await actor.applyDamage(5);
  await actor.heal("health", 5);
  const rows = data.historyRows(actor.system.activityLog);
  assert.equal(rows[0].type, "heal");
  assert.equal(rows[0].deltaText, "+5");
  assert.equal(rows[1].deltaText, "-5");
  assert.equal(rows[1].typeLabel, "Dano");
  assert.deepEqual(data.historyRows(undefined), []);
});

/* -------------------------------------------- */
/*  Construção                                  */
/* -------------------------------------------- */

test("relatório de construção da ficha: pontos, cotas e problemas em português", async () => {
  reset();
  const actor = hero({ abilities: { mle: { value: 7 } } }, [
    { name: "Mighty 3", type: "power", system: { powerSet: "Super-Strength", minRank: 4, prereqPowers: ["Mighty 2"] } },
  ]);
  const report = data.buildSummary(actor);
  // 18 pontos gastos no Rank 3 (15): os 3 a mais saem das escolhas de poder que sobram, como no Construtor.
  assert.equal(report.points.spent, 7 + 5 + 2 + 1 + 1 + 2);
  assert.equal(report.points.allowed, 18);
  assert.equal(report.points.fromPicks, 3);
  const texts = report.messages.map((m) => m.text);
  assert.ok(!texts.some((t) => /passam .* ponto/.test(t)), texts.join(" | "));
  assert.ok(texts.some((t) => /Melee está em 7.*teto 6/.test(t)));
  assert.ok(texts.some((t) => /Mighty 3: falta Rank 4/.test(t)));
  assert.ok(!texts.some((t) => /falta o poder Mighty 2/.test(t)), "Mighty 3 já traz o Mighty 2");
  assert.equal(report.powers.used, 3, "Mighty 3 vale três escolhas (1, 2 e 3)");
  assert.equal(report.ok, false);

  // Sem escolhas de poder que sobrem, o que passa fica como erro.
  const greedy = hero({ abilities: { mle: { value: 6 }, agl: { value: 6 }, res: { value: 6 }, vig: { value: 6 }, ego: { value: 6 }, log: { value: 6 } } }, []);
  const over = data.buildSummary(greedy);
  assert.equal(over.points.fromPicks, 12, "as 12 escolhas do Rank 3 viraram pontos");
  assert.ok(over.points.left < 0, "e ainda passa");
  assert.ok(over.messages.some((m) => /passam \d+ ponto/.test(m.text)));
});

test("a construção confere os atributos escolhidos, não os que uma forma ligada mudou", async () => {
  reset();
  const actor = hero();
  const [suit] = await actor.createEmbeddedDocuments("Item", [
    { name: "Armadura", type: "form", system: { changes: [{ key: "system.abilities.mle.value", type: "add", value: "9" }] } },
  ]);
  await actor.setFormActive(suit, true, { announce: false });
  assert.equal(actor.system.abilities.mle.value, 13);
  const report = data.buildSummary(actor);
  assert.equal(report.points.spent, 15);
  assert.equal(report.problems.length, 0);
});

/* -------------------------------------------- */
/*  Ficha: botões e abas                        */
/* -------------------------------------------- */

function wire(actor) {
  const sheet = new MarvelMultiverseCharacterSheet(actor);
  const root = makeRoot();
  sheet.activateListeners(root);
  return { sheet, root };
}

/** Botão de mentira com os dados e o campo de quantidade ao lado. */
function button(dataset, { amount = "" } = {}) {
  const field = { value: amount };
  const card = { querySelector: (sel) => (sel === ".mm-amount" ? field : null) };
  const el = new FakeElement({ tag: "button", classes: ["mm-vital"], dataset });
  el.closest = (sel) => (sel === ".mm-vital" ? el : sel === ".mm-pool" ? card : null);
  return { el, field };
}

test("aba Combate: os botões aplicam dano, cura, Foco, Karma, descanso e restauração", async () => {
  reset();
  const actor = hero();
  const { root } = wire(actor);
  const click = (el) => root.fire("click", eventOn(el));

  const dmg = button({ action: "damage", pool: "health" }, { amount: "12" });
  click(dmg.el);
  await settle();
  assert.equal(actor.system.health.value, 48);
  assert.equal(dmg.field.value, "", "o campo limpa depois de usar");

  click(button({ action: "heal", pool: "health" }, { amount: "5" }).el);
  await settle();
  assert.equal(actor.system.health.value, 53);

  click(button({ action: "spend", pool: "focus" }, { amount: "6" }).el);
  await settle();
  assert.equal(actor.system.focus.value, 24);

  click(button({ action: "heal", pool: "focus" }, { amount: "100" }).el);
  await settle();
  assert.equal(actor.system.focus.value, 30);

  click(button({ action: "spend", pool: "karma" }).el);
  await settle();
  assert.equal(actor.system.karma.value, 2);
  click(button({ action: "heal", pool: "karma" }).el);
  await settle();
  assert.equal(actor.system.karma.value, 3);

  await actor.applyDamage(30); // 53 - 30 = 23
  click(button({ action: "rest", hours: "2" }).el);
  await settle();
  assert.equal(actor.system.health.value, 23 + 6, "2 horas de descanso leve = 2 x Rank 3");

  await actor.applyDamage(30);
  click(button({ action: "restore" }).el);
  await settle();
  assert.equal(actor.system.health.value, 60);
});

test("aba Combate: sem quantidade digitada, pergunta; cancelar não muda nada", async () => {
  reset();
  const actor = hero();
  const { root } = wire(actor);
  globalThis.prompt = () => "9";
  root.fire("click", eventOn(button({ action: "damage", pool: "health" }).el));
  await settle();
  assert.equal(actor.system.health.value, 51);
  globalThis.prompt = () => null;
  root.fire("click", eventOn(button({ action: "damage", pool: "health" }).el));
  await settle();
  assert.equal(actor.system.health.value, 51);
});

test("aba Condições: o botão liga e desliga a condição", async () => {
  reset();
  const actor = hero();
  const { root } = wire(actor);
  const toggle = new FakeElement({ tag: "button", classes: ["mm-condition-toggle"], dataset: { condition: "stunned" } });
  root.fire("click", eventOn(toggle));
  await settle();
  assert.ok(actor.statuses.has("stunned"));
  root.fire("click", eventOn(toggle));
  await settle();
  assert.ok(!actor.statuses.has("stunned"));
});

test("construção: adicionar uma origem do mundo concede traços e tags de graça; o poder dela gasta escolha", async () => {
  reset();
  await Item.create({ name: "Weird Science", type: "trait" });
  await Item.create({ name: "Heroic", type: "tag" });
  const origin = await Item.create({
    name: "Weird Science",
    type: "origin",
    system: { traits: [{ name: "Weird" }, { name: "Tough" }], tags: [{ name: "Heroic" }], powers: [{ name: "Spider-Sense" }] },
  });
  const actor = hero();
  await new MarvelMultiverseCharacterSheet(actor)._addWorldItem(origin.id, null);

  const names = (type) => actor.items.filter((i) => i.type === type).map((i) => i.name).sort();
  assert.deepEqual(names("origin"), ["Weird Science"]);
  assert.deepEqual(names("trait"), ["Tough", "Weird"]);
  assert.deepEqual(names("tag"), ["Heroic"]);
  assert.deepEqual(names("power"), ["Spider-Sense"]);
  assert.ok(actor.items.filter((i) => i.type !== "origin").every((i) => i.getFlag("mmrpg", "granted") === "origin"));

  const report = data.buildSummary(actor);
  assert.equal(report.traits.used, 0, "traços da origem não gastam escolha");
  assert.equal(report.powers.used, 1, "poder da origem gasta escolha (Livro Básico, p. 51)");
});

test("construção: ficha importada sem marcas de concessão reconhece os traços da origem e da ocupação pelo nome", async () => {
  reset();
  const actor = hero({ attributes: { rank: { value: 4 } } }, [
    { name: "Symbiote: Venom", type: "origin", system: { traits: [{ name: "Anathema" }, { name: "Berserker" }, { name: "Symbiotic Spider Blinder" }], powers: [{ name: "Wallcrawling" }] } },
    { name: "Military", type: "occupation", system: { traits: [{ name: "Battle Ready" }, { name: "Connections: Military" }, { name: "Situational Awareness" }] } },
    ...["Anathema: Extreme Heat/ Extreme Sonics", "Battle Ready", "Beguiling", "Berserker", "Combat Expert", "Connections: Military", "Determination", "Fearless", "Situational Awareness", "Symbiotic Spider-Blinder"].map((name) => ({ name, type: "trait" })),
    { name: "Wallcrawling", type: "power", system: { powerSet: "Spider-Powers" } },
  ]);
  const report = data.buildSummary(actor);
  assert.equal(report.traits.used, 4, "Agent Anti-Venom: 10 traços, 6 da origem e da ocupação, 4 do Rank");
  assert.ok(!report.problems.some((p) => p.code === "traitsOver"));
  assert.equal(report.powers.used, 1, "o poder da origem gasta escolha");
});

test("adicionar um poder do mundo cria o poder na ficha", async () => {
  reset();
  const power = await Item.create({ name: "Mighty 1", type: "power", system: { powerSet: "Super-Strength" } });
  const actor = hero();
  await new MarvelMultiverseCharacterSheet(actor)._addWorldItem(power.id, null);
  assert.deepEqual(actor.items.filter((i) => i.type === "power").map((i) => i.name), ["Mighty 1"]);
  assert.equal(data.buildSummary(actor).powers.used, 1);
});

test("a ficha mostra as abas novas com os números calculados e sem texto vazando", async () => {
  reset();
  await Item.create({ name: "Mighty 1", type: "power", system: { powerSet: "Super-Strength" } });
  await Item.create({ name: "Estudante", type: "occupation" });
  const actor = hero({}, [
    { name: "Soco", type: "power", system: { ability: "mle", attack: true, focusCost: 2 } },
    { name: "Pistola (Pistol)", type: "weapon", system: { ability: "agl", attack: true, kind: "ranged", range: "10", damageMultiplierBonus: "+1" } },
  ]);
  await actor.applyDamage(15, "health", { source: "Teste" });
  await actor.setCondition("bleeding", true);
  const sheet = new MarvelMultiverseCharacterSheet(actor);
  const html = await renderTemplate(sheet.template, sheet.getData());

  assert.equal(sys.missingKeys.size, 0, [...sys.missingKeys].join(", "));
  assert.ok(!/undefined|\[object/.test(html), "sem undefined nem [object Object] na tela");
  assert.ok(!html.includes("MARVEL_MULTIVERSE."), "sem chave de idioma à mostra");
  // Cabeçalho: valores calculados aparecem como texto e não como campo digitável.
  assert.match(html, /class="mm-max-auto"[^>]*>60</);
  assert.match(html, /class="mm-max-auto"[^>]*>30</);
  assert.ok(!html.includes('name="system.health.max"'));
  assert.match(html, /class="mm-of"[^>]*>\/ 3</);
  // Combate.
  assert.match(html, /class="mm-pool -health -ok"/);
  assert.match(html, /<strong>45<\/strong><small>\/ 60<\/small>/);
  assert.match(html, /M x 3 \+ 4/);
  assert.match(html, /Soco[\s\S]*Pistola \(Pistol\)/);
  // Condições: Sangrando ligada, 20 botões.
  assert.equal((html.match(/class="mm-condition-toggle"/g) ?? []).length, 20);
  assert.match(html, /mm-condition -on" data-condition="bleeding"/);
  assert.match(html, /Dano no fim do turno: 5/);
  // Histórico.
  assert.match(html, /mm-history-row -damage/);
  // Construção: a aba saiu; a barra do Construtor mostra a conferência.
  assert.ok(!html.includes('data-tab="build"'), "sem aba Construção");
  assert.match(html, /class="mm-levelup-check -ok"/, "construção sem avisos");
  assert.ok(html.includes("Conferência: tudo certo"));
  // Combate: como as reservas são calculadas.
  assert.ok(html.includes('name="system.autoResources"') && html.includes('name="system.heroic"'));
});

test("ficha em modo manual mostra os campos de máximo digitáveis", async () => {
  reset();
  const actor = hero({ health: { value: 40, max: 50 }, focus: { value: 10, max: 12 }, karma: { value: 1, max: 4 } });
  const sheet = new MarvelMultiverseCharacterSheet(actor);
  const html = await renderTemplate(sheet.template, sheet.getData());
  assert.match(html, /name="system.health.max" value="50"/);
  assert.match(html, /name="system.focus.max" value="12"/);
  assert.match(html, /name="system.karma.max" value="4"/);
  assert.ok(!html.includes("mm-max-auto"));
});

/* -------------------------------------------- */
/*  Exportar e importar                         */
/* -------------------------------------------- */

test("exportar e importar o personagem leva dados, itens, efeitos, formas ligadas e histórico", async () => {
  reset();
  const source = hero({ codename: "Aranha", realname: "Fulano" }, [
    { name: "Mighty 1", type: "power", system: { powerSet: "Super-Strength", focusCost: 2 } },
    { name: "Durão", type: "trait" },
    { name: "Armadura", type: "form", system: { kind: "suit", changes: [{ key: "system.health.max", type: "add", value: "20" }], powers: [{ name: "Flight 1" }] } },
  ]);
  await source.setFormActive(source.forms[0], true, { announce: false });
  await source.applyDamage(10);
  assert.equal(source.system.health.max, 80);

  const file = JSON.parse(JSON.stringify(io.exportCharacter(source)));
  assert.equal(file.format, "mmrpg-character");
  assert.ok(!file.actor.effects.some((e) => e.flags?.mmrpg?.formId), "o efeito da forma não vai no arquivo: ele é refeito");
  assert.ok(file.actor.items.every((i) => !("_id" in i)));

  const target = new CONFIG.Actor.documentClass({ name: "Vazio", type: "character" });
  const parsed = io.parseCharacter(JSON.stringify(file));
  const result = await io.importCharacter(target, parsed);
  assert.equal(result.items, source.items.size);
  assert.equal(target.name, "Aranha de Teste");
  assert.equal(target.system.codename, "Aranha");
  assert.equal(target.system.abilities.agl.value, 5);
  assert.deepEqual(target.items.filter((i) => i.type !== "form").map((i) => i.name).sort(), ["Durão", "Flight 1", "Mighty 1"].sort());
  assert.ok(target.forms[0].system.active, "a forma que estava ligada volta ligada");
  assert.equal(target.system.health.max, 80, "o efeito da forma foi refeito");
  assert.equal(target.system.health.value, source.system.health.value);
  assert.ok(target.system.activityLog.some((h) => h.type === "damage"), "o histórico veio junto");
  assert.ok(target.system.activityLog.some((h) => h.type === "note"), "e a importação foi registrada");
});

test("importar mantém o nome atual se pedido e não duplica itens ao importar duas vezes", async () => {
  reset();
  const source = hero({}, [{ name: "Durão", type: "trait" }]);
  const parsed = io.parseCharacter(JSON.stringify(io.exportCharacter(source)));
  const target = new CONFIG.Actor.documentClass({ name: "Meu Nome", type: "character" });
  await io.importCharacter(target, parsed, { keepName: true });
  await io.importCharacter(target, parsed, { keepName: true });
  assert.equal(target.name, "Meu Nome");
  assert.equal(target.items.size, 1);
});

test("arquivo que não é de personagem é recusado com mensagem clara", () => {
  const fail = (text) => {
    try {
      io.parseCharacter(text);
    } catch (err) {
      return err.i18n;
    }
    return null;
  };
  assert.equal(fail("não é json"), "MARVEL_MULTIVERSE.Character.BadFile");
  assert.equal(fail("{}"), "MARVEL_MULTIVERSE.Character.NotCharacter");
  assert.equal(fail(JSON.stringify({ format: "mmrpg-content", items: [] })), "MARVEL_MULTIVERSE.Character.NotCharacter");
  assert.equal(fail(JSON.stringify({ format: "mmrpg-character", actor: { name: "", type: "character" } })), "MARVEL_MULTIVERSE.Character.NotCharacter");
  assert.equal(fail(JSON.stringify({ format: "mmrpg-character", actor: { name: "X", type: "vehicle" } })), "MARVEL_MULTIVERSE.Character.NotCharacter");
  const ok = io.parseCharacter(JSON.stringify({ format: "mmrpg-character", actor: { name: "X", type: "npc", items: [{ name: "A", type: "trait" }, { nome: "sem tipo" }, null] } }));
  assert.equal(ok.items.length, 1);
  assert.equal(ok.skipped, 2);
});

test("o registro de atividade não toma o lugar do texto da biografia", async () => {
  reset();
  const actor = hero({ history: "<p>Picado por uma aranha.</p>" });
  await actor.applyDamage(5);
  assert.equal(actor.system.history, "<p>Picado por uma aranha.</p>");
  assert.ok(Array.isArray(actor.system.activityLog));
  const sheet = new MarvelMultiverseCharacterSheet(actor);
  const html = await renderTemplate(sheet.template, sheet.getData());
  assert.match(html, /Picado por uma aranha/);
});

/* -------------------------------------------- */
/*  Personagem de teste (arquivo de exemplo)    */
/* -------------------------------------------- */

test("o personagem de teste do repositório importa e fecha as contas da construção", async () => {
  reset();
  const { readFileSync } = await import("node:fs");
  const text = readFileSync(new URL("./fixtures/personagem-teste.mmrpg.json", import.meta.url), "utf8");
  const target = new CONFIG.Actor.documentClass({ name: "Vazio", type: "character" });
  const result = await io.importCharacter(target, io.parseCharacter(text));
  assert.equal(result.skipped, 0);

  assert.equal(target.name, "Aranha de Teste (Spider-Hero)");
  assert.equal(target.system.attributes.rank.value, 3);
  assert.equal(target.system.health.max, 60);
  assert.equal(target.system.health.value, 48, "levou 12 de dano");
  assert.equal(target.system.focus.value, 25, "gastou 5 de Foco");
  assert.equal(target.system.karma.max, 3);
  assert.equal(target.system.movement.run.value, 6);
  assert.equal(target.system.healthDamageReduction, 1, "Sturdy 1");

  const report = data.buildSummary(target);
  assert.equal(report.ok, true, report.messages.map((m) => m.text).join(" | "));
  assert.deepEqual(report.points, { allowed: 15, spent: 15, left: 0, fromPicks: 0, extra: 0 });
  assert.equal(report.powers.used, 11, "só os 11 poderes escolhidos; os da origem não contam");
  assert.ok(target.items.some((i) => i.type === "origin") && target.items.some((i) => i.type === "occupation"));

  // O livro mesmo (descrições) não vai no arquivo de teste.
  assert.ok(target.items.contents.every((i) => !i.system.description || i.system.description.length < 60));
});

test("construção: concessão específica não cobre outro tipo do mesmo traço", () => {
  const key = data.grantKey("Anathema: Extreme Heat/ Extreme Sonics (nota)");
  assert.deepEqual(key, { full: "anathemaextremeheatextremesonics", base: "anathema", specific: true });
  const actor = hero({}, [
    { name: "Military", type: "occupation", system: { traits: [{ name: "Connections: Military" }] } },
    { name: "Connections: Police", type: "trait" },
    { name: "Connections: Military", type: "trait" },
  ]);
  assert.equal(data.buildSummary(actor).traits.used, 1, "a de Police gasta escolha; a de Military vem da ocupação");
});

test("construção: poder de item icônico ou de nave (marca de concessão) não gasta escolha; Tech Reliance vem com o item", () => {
  reset();
  const actor = hero({ attributes: { rank: { value: 3 } } }, [
    { name: "Iconic Item: Widow's Bite", type: "power", system: { powerSet: "Basic" } },
    { name: "Mighty 3", type: "power", system: { powerSet: "Basic" }, flags: { mmrpg: { granted: "iconic" } } },
    { name: "Blink", type: "power", system: { powerSet: "Teleportation" }, flags: { mmrpg: { granted: "item" } } },
    { name: "Tech Reliance", type: "trait" },
    { name: "Fearless", type: "trait" },
  ]);
  const report = data.buildSummary(actor);
  assert.equal(report.powers.used, 1, "só o Iconic Item conta");
  assert.equal(report.traits.used, 1, "Tech Reliance vem com o item icônico");
});
