/**
 * Aba Ataques e Foco extra: os poderes "X ou mais de Foco" (o que mais Foco faz em cada um), o pagamento com o
 * valor escolhido na ficha, o bônus de dano que vai da rolagem para o cartão de dano, o efeito do Anger, a cura do
 * Do This All Day, os dados da aba e o desenho da ficha de personagem e de NPC.
 * Roda sobre o Foundry simulado (tests/support): confere o código e os dados, não substitui testar no Foundry.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadSystem, sampleCharacter } from "./support/load-system.mjs";
import { ChatMessage, renderTemplate } from "./support/foundry-stub.mjs";
import { FakeElement, eventOn, makeRoot } from "./support/fake-dom.mjs";

const sys = await loadSystem();
const { MarvelMultiverseCharacterSheet, MarvelMultiverseNPCSheet } = sys.sheets;
const FB = await import("../module/helpers/focus-boost.mjs");
const { payPowerCost, payPowerFocus } = await import("../module/helpers/vitals.mjs");
const { attackTab } = await import("../module/helpers/sheet-data.mjs");
const { buildDamageCard, ChatMessageMarvel } = await import("../module/documents/chat-message.mjs");
const { MarvelDie } = await import("../module/dice/dietype/marvel-die.mjs");

const named = (actor, name) => actor.items.find((i) => i.name === name);
const L = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));

function reset() {
  ChatMessage.created.length = 0;
  sys.notices.warn.length = 0;
  game.user.targets = new Set();
  delete foundry.applications.api.DialogV2.prompt;
}

/** Poderes do livro, como o compêndio os traz. */
const POWERS = {
  focusedStrike: { name: "Focused Strike", type: "power", system: { ability: "mle", attack: true, attackTarget: "mle", damageType: "health", cost: "10 ou mais de Foco", focusCost: 10, focusVariable: true, action: "Padrão" } },
  elementalBlast: { name: "Elemental Blast (Fogo)", type: "power", system: { ability: "agl", attack: true, attackTarget: "agl", damageType: "health", cost: "5 ou mais de Foco", focusCost: 5, focusVariable: true, attackEdgeMode: "edge", range: "10 casas" } },
  ricoShield: { name: "Rico-Shield", type: "power", system: { ability: "agl", attack: true, attackTarget: "agl", damageType: "health", cost: "10 de Foco", focusCost: 10 } },
  shieldBash: { name: "Shield Bash", type: "power", system: { ability: "mle", attack: true, attackTarget: "mle", damageType: "health" } },
  anger: { name: "Anger", type: "power", system: { cost: "10 ou mais de Foco", focusCost: 10, focusVariable: true, action: "Padrão" } },
  doThis: { name: "Do This All Day", type: "power", system: { cost: "5 ou mais de Foco", focusCost: 5, focusVariable: true, action: "Reação" } },
  healing: { name: "Healing Hands", type: "power", system: { cost: "10 ou mais de Foco", focusCost: 10, focusVariable: true } },
  // Item antigo do mundo: só o texto do custo, sem os campos novos.
  oldSmash: { name: "Smash", type: "power", system: { ability: "mle", attack: true, cost: "5+ Focus" } },
};

/** Sam Wilson (Rank 4, Foco 120) com os ataques e os poderes de Foco variável. */
function hero(items = Object.values(POWERS), system = {}) {
  return new CONFIG.Actor.documentClass({
    name: "Captain America (Sam Wilson)",
    type: "character",
    system: {
      attributes: { rank: { value: 4 } },
      abilities: { mle: { value: 4 }, agl: { value: 4 }, res: { value: 3 }, vig: { value: 3 }, ego: { value: 2 }, log: { value: 2 } },
      health: { value: 50, max: 90 },
      focus: { value: 120, max: 120 },
      ...system,
    },
    items,
  });
}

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

/* -------------------------------------------- */
/*  Regras                                      */
/* -------------------------------------------- */

test("quais poderes melhoram com mais Foco: os do livro pelo nome, os outros pelo texto do dano", () => {
  assert.deepEqual(FB.focusBoost(POWERS.focusedStrike), { kind: "damage", per: 2, min: 10 });
  assert.equal(FB.focusBoost(POWERS.elementalBlast).min, 5, "o nome com parênteses (o elemento) também vale");
  assert.equal(FB.focusBoost(POWERS.oldSmash).kind, "damage", "item antigo sem os campos novos");
  assert.equal(FB.focusBoost(POWERS.anger).kind, "anger");
  assert.equal(FB.focusBoost(POWERS.healing).pool, "health");
  assert.equal(FB.focusBoost({ name: "Soothing Touch", type: "power", system: {} }).pool, "focus");
  assert.equal(FB.focusBoost(POWERS.ricoShield), null, "custo fixo");
  assert.equal(FB.focusBoost(POWERS.shieldBash), null);
  assert.equal(FB.focusBoost({ name: "Smash", type: "weapon", system: {} }), null, "só poderes");

  const homebrew = { name: "Raio Caseiro", type: "power", system: { focusCost: 6, focusVariable: true, effect: "<p>Adiciona +1 ao bônus de dano de Ego para cada 2 pontos de Foco gastos.</p>" } };
  assert.deepEqual(FB.focusBoost(homebrew), { kind: "damage", per: 2, min: 6 });
  const english = { name: "Homebrew", type: "power", system: { cost: "4 or more Focus", effect: "Add +1 to their Melee damage bonus for every 2 Focus spent." } };
  assert.equal(FB.focusBoost(english)?.kind, "damage");
  const other = { name: "Powerful Hex", type: "power", system: { cost: "5 ou mais de Foco", focusCost: 5, focusVariable: true, effect: "Usa outro poder." } };
  assert.equal(FB.focusBoost(other), null, "custo variável que não muda o resultado");
});

test("o que o Foco faz: +1 no dano a cada 2; Anger a cada 10; curas e Brace ponto a ponto", () => {
  const damage = FB.focusBoost(POWERS.focusedStrike);
  assert.deepEqual(FB.boostResult(damage, 10), { damageBonus: 5 });
  assert.deepEqual(FB.boostResult(damage, 13), { damageBonus: 6 });
  assert.deepEqual(FB.boostResult(FB.focusBoost(POWERS.anger), 25), { steps: 2, meleeBonus: 30, logicPenalty: 4 });
  assert.deepEqual(FB.boostResult(FB.focusBoost(POWERS.doThis), 7), { heal: 14, pool: "health" });
  assert.deepEqual(FB.boostResult(FB.focusBoost({ name: "Brace for Impact", type: "power", system: {} }), 9), { ignore: 9 });
  assert.equal(FB.boostSummary(damage, 20), "+10 no dano");
  assert.equal(FB.boostSummary(FB.focusBoost(POWERS.healing), 12), "o alvo recupera 12 de Saúde");
  assert.equal(FB.boostRule(damage), "+1 no bônus de dano a cada 2 de Foco gastos");
});

test("faixa do Foco: do mínimo do poder até 5 x Rank; Rank X falível até 100", () => {
  const boost = FB.focusBoost(POWERS.focusedStrike);
  assert.deepEqual(FB.focusRange(hero([]), boost), { min: 10, max: 20 });
  assert.deepEqual(FB.focusRange(hero([], { attributes: { rank: { value: 1 } } }), boost), { min: 10, max: 10 }, "mínimo acima do limite");
  assert.deepEqual(FB.focusRange(hero([], { rankX: { enabled: true } }), boost), { min: 10, max: 100 });
});

/* -------------------------------------------- */
/*  Pagamento                                   */
/* -------------------------------------------- */

test("pagar com o Foco escolhido na ficha: não pergunta, respeita o mínimo e devolve o que gastou", async () => {
  reset();
  const actor = hero();
  foundry.applications.api.DialogV2.prompt = async () => assert.fail("não devia perguntar");
  assert.equal(await payPowerFocus(actor, named(actor, "Focused Strike"), { amount: 16 }), 16);
  assert.equal(actor.system.focus.value, 104);
  assert.equal(await payPowerFocus(actor, named(actor, "Focused Strike"), { amount: 3 }), 10, "abaixo do mínimo vale o mínimo");
  assert.equal(actor.system.focus.value, 94);
  assert.equal(await payPowerFocus(actor, named(actor, "Focused Strike"), { amount: 21 }), false, "passa de 5 x Rank");
  assert.equal(actor.system.focus.value, 94);
  assert.equal(await payPowerFocus(actor, named(actor, "Rico-Shield"), { amount: 18 }), 10, "custo fixo ignora o valor");
  assert.equal(await payPowerFocus(actor, named(actor, "Shield Bash")), 0);
  assert.equal(await payPowerCost(actor, named(actor, "Shield Bash")), true);
});

test("sem valor da ficha, o poder de Foco variável pergunta (como antes); cancelar não gasta", async () => {
  reset();
  const actor = hero();
  let asked = null;
  foundry.applications.api.DialogV2.prompt = async (options) => {
    asked = options.content;
    return 12;
  };
  assert.equal(await payPowerFocus(actor, named(actor, "Smash")), 12, "item antigo: mínimo 5 pela tabela");
  assert.match(asked, /mínimo 5/);
  foundry.applications.api.DialogV2.prompt = async () => null;
  assert.equal(await payPowerCost(actor, named(actor, "Smash")), false);
  assert.equal(actor.system.focus.value, 108);
});

/* -------------------------------------------- */
/*  Rolagem e cartão de dano                    */
/* -------------------------------------------- */

test("atacar com Foco extra: o bônus vai na rolagem (cartão e flags) e no cartão do poder", async () => {
  reset();
  const actor = hero();
  await rolling(() => named(actor, "Focused Strike").roll({ focus: 20 }));
  assert.equal(actor.system.focus.value, 100);
  const [sent] = FakeRoll.sent;
  assert.equal(sent.options.flags.damageBonus, 10);
  assert.equal(sent.options.flags.focusSpent, 20);
  assert.match(sent.message.flavor, /Foco 20: \+10 no dano/);
  assert.match(ChatMessage.created[0].content, /Foco gasto:<\/b> 20 &middot; \+10 no dano/);

  // Sem Foco extra (custo fixo), nada muda na rolagem.
  await rolling(() => named(actor, "Rico-Shield").roll());
  assert.equal(FakeRoll.sent[0].options.flags.damageBonus, undefined);
});

/** Um grupo {d6, dM, d6} que o código do cartão reconhece. */
function d616(first, marvel, second) {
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
  return { terms: [pool], total: first + marvel + second };
}

const text = (html) => html.replaceAll("&#x3D;", "=");

test("cartão de dano soma o bônus de Foco e o do efeito, com a conta escrita", async () => {
  reset();
  const html = text(
    buildDamageCard({
      attackerName: "Sam",
      abilityName: "Corpo a Corpo",
      abilityScore: 4,
      typeName: "Saúde",
      damageType: "health",
      marvelValue: 3,
      fantastic: false,
      multiplier: 4,
      bonuses: [{ value: 10, label: "20 de Foco gasto" }, { value: 0, label: "nada" }],
    })
  );
  assert.match(html, /<span class="mm-damage-amount">26<\/span>/);
  assert.match(html, /Dado Marvel 3 × 4 \+ Corpo a Corpo 4 \+ bônus 10 = 26/);
  assert.match(html, /Bônus de dano: \+10 \(20 de Foco gasto\)\./);
  assert.doesNotMatch(html, /nada/);

  // Pelo botão do cartão da rolagem: o Foco gasto (flag) e o Anger (efeito na ficha) entram juntos.
  const actor = hero();
  await FB.applyAngerEffect(actor, named(actor, "Anger"), 10, FB.boostResult(FB.focusBoost(POWERS.anger), 10));
  const message = Object.create(ChatMessageMarvel.prototype);
  Object.defineProperty(message, "speakerActor", { value: actor });
  message.rolls = [d616(2, 3, 2)];
  message.flags = { mmrpg: { roll: { ability: "mle", kind: "ability", damageType: "health", itemId: named(actor, "Focused Strike").id, focusSpent: 12, damageBonus: 6 } } };
  await message._handleDamageChatButton();
  const card = text(ChatMessage.created.at(-1).content);
  // 3 x 4 + (4 + 6 + 15) = 37
  assert.match(card, /<span class="mm-damage-amount">37<\/span>/, card);
  assert.match(card, /\+6 \(12 de Foco gasto\), \+15 \(efeito na ficha\)/);
});

test("Anger vira efeito na ficha (dano de Corpo a Corpo e Defesa de Lógica) e usar de novo troca o efeito", async () => {
  reset();
  const actor = hero();
  const anger = named(actor, "Anger");
  await rolling(() => anger.roll({ focus: 20 }));
  assert.equal(actor.system.focus.value, 100);
  assert.equal(actor.system.abilities.mle.damageBonus, 30);
  assert.equal(actor.system.abilities.log.defense, 12 - 4);
  assert.equal(actor.system.abilities.log.value, 2, "o valor da Lógica não muda (a ficha não grava o número alterado)");
  const [effect] = actor.effects.contents;
  assert.equal(effect.name, "Anger (20 de Foco)");
  assert.match(effect.description, /use −4/);

  await rolling(() => anger.roll({ focus: 10 }));
  assert.equal(actor.effects.contents.length, 1, "troca, não acumula");
  assert.equal(actor.system.abilities.mle.damageBonus, 15);
});

test("Do This All Day cura 2 de Saúde por Foco; Healing Hands só avisa quanto o alvo recupera", async () => {
  reset();
  const actor = hero();
  await rolling(() => named(actor, "Do This All Day").roll({ focus: 15 }));
  assert.equal(actor.system.focus.value, 105);
  assert.equal(actor.system.health.value, 80);
  await rolling(() => named(actor, "Healing Hands").roll({ focus: 12 }));
  assert.equal(actor.system.health.value, 80, "cura o alvo, não quem usa");
  assert.match(ChatMessage.created.at(-1).content, /o alvo recupera 12 de Saúde/);
  assert.equal(FakeRoll.sent.length, 0, "nenhum dos dois rola ataque");
});

/* -------------------------------------------- */
/*  A aba                                       */
/* -------------------------------------------- */

test("dados da aba: ataques básicos, ataques com teste, Defesa, dano e custo; Foco extra com a faixa", () => {
  reset();
  const actor = hero();
  const tab = attackTab(actor);
  assert.deepEqual(tab.attacks.slice(0, 2).map((a) => a.basic), ["mle", "agl"]);
  const strike = tab.attacks.find((a) => a.name === "Focused Strike");
  assert.equal(strike.abilityValue, "+4");
  assert.equal(strike.defense, L(CONFIG.MARVEL_MULTIVERSE.abilities.mle));
  assert.equal(strike.mult, 4);
  assert.equal(strike.base, 4);
  assert.deepEqual({ ...strike.boost, rule: undefined, summary: undefined }, { kind: "damage", per: 2, min: 10, max: 20, value: 10, rule: undefined, summary: undefined });
  assert.equal(strike.boost.summary, "+5 no dano");
  const rico = tab.attacks.find((a) => a.name === "Rico-Shield");
  assert.equal(rico.cost, "10");
  assert.equal(rico.boost, null);
  assert.equal(tab.attacks.find((a) => a.name.startsWith("Elemental Blast")).edge, true);
  assert.deepEqual(tab.focusPowers.map((p) => p.name), ["Anger", "Do This All Day", "Healing Hands"]);
  assert.equal(tab.focusLine, "Foco: 120/120 · até 20 por vez (5 × Rank).");
});

test("ficha de personagem: a aba Ataques com o campo de Foco; NPC mostra o mesmo quadro", async () => {
  reset();
  const actor = hero();
  const sheet = new MarvelMultiverseCharacterSheet(actor);
  const html = await renderTemplate(sheet.template, sheet.getData());
  assert.match(html, /<a class="item" data-tab="attacks">Ataques<\/a>/);
  assert.match(html, /data-tab="attacks">\s*<div class="mm-attacks-tab">/);
  assert.match(html, /class="mm-attack-focus" value="10" min="10" max="20"/);
  assert.match(html, /data-mult="4" data-base="4">M × 4 \+ 4</);
  assert.equal((html.match(/class="mm-attack-use"/g) ?? []).length, 2 + 5 + 3, "2 básicos, 5 ataques, 3 de Foco variável");
  assert.ok(!html.includes("Nenhuma arma nem poder de ataque"), "a lista saiu da aba Combate");

  const npc = new CONFIG.Actor.documentClass({ name: "Capanga", type: "npc", system: { attributes: { rank: { value: 2 } } }, items: [POWERS.shieldBash] });
  const npcSheet = new MarvelMultiverseNPCSheet(npc);
  const npcHtml = await renderTemplate(npcSheet.template, npcSheet.getData());
  assert.match(npcHtml, /mm-npc-attacks/);
  assert.match(npcHtml, /Shield Bash/);
});

test("botão Atacar: usa o Foco digitado na linha; ataque básico rola o atributo como ataque", async () => {
  reset();
  const actor = hero();
  const sheet = new MarvelMultiverseCharacterSheet(actor);
  const root = makeRoot();
  sheet.activateListeners(root);

  const used = [];
  const strike = named(actor, "Focused Strike");
  strike.roll = async (options) => used.push(options);
  const input = { min: "10", max: "20", value: "18" };
  const row = new FakeElement({ tag: "li", classes: ["mm-attack-row"], dataset: { itemId: strike.id } });
  row.querySelector = (selector) => (selector === ".mm-attack-focus" ? input : null);
  const button = new FakeElement({ tag: "button", classes: ["mm-attack-use"], parent: row });
  root.fire("click", eventOn(button));
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(used, [{ ask: false, focus: 18 }]);

  const rolled = [];
  actor.rollAbility = async (key, options) => rolled.push([key, options]);
  const basic = new FakeElement({ tag: "li", classes: ["mm-attack-row"], dataset: { basic: "agl" } });
  basic.querySelector = () => null;
  root.fire("click", eventOn(new FakeElement({ tag: "button", classes: ["mm-attack-use"], parent: basic })));
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(rolled, [["agl", { damageType: "health", ask: false }]]);
});

test("Mighty, Accuracy, Discipline e Brilliance somam no multiplicador de dano e nos testes fora de combate", async () => {
  reset();
  const R = await import("../module/helpers/rules.mjs");
  assert.deepEqual(R.powerAbilityBonus(["Mighty 1", "Mighty 3", "Accuracy 2", "Brilliance 1", "Discipline 4", "Sturdy 2", "Flight 2"]), { mle: 3, agl: 2, log: 1, ego: 4 });
  // Capitão América (Sam Wilson), Cataclysm of Kang: Corpo a Corpo 5 com Mighty 1 = +6 fora de combate e M x 5.
  const actor = hero([{ name: "Mighty 1", type: "power", system: {} }, POWERS.shieldBash], { abilities: { mle: { value: 5 }, agl: { value: 5 }, res: { value: 3 }, vig: { value: 3 }, ego: { value: 2 }, log: { value: 2 } } });
  assert.equal(actor.system.abilities.mle.damageMultiplier, 5);
  assert.equal(actor.system.abilities.mle.noncom, 6);
  assert.equal(actor.system.abilities.agl.damageMultiplier, 4);
  assert.equal(actor.system.abilities.agl.noncom, 5);
  const bash = attackTab(actor).attacks.find((a) => a.name === "Shield Bash");
  assert.equal(`M × ${bash.mult} + ${bash.base}`, "M × 5 + 5");
});

test("Defesas como no livro: Spider-Sense +2 em Agilidade; Brawling, Evasion, Integrity e Wisdom usam a maior das duas", async () => {
  const R = await import("../module/helpers/rules.mjs");
  const make = (pairs) => Object.fromEntries(Object.entries(pairs).map(([k, v]) => [k, { defense: v }]));
  // Homem-Aranha (Peter Parker), Livro Básico: Agilidade 7 -> 17 + 2 = 19; Evasion leva o Corpo a Corpo a 19; Integrity, o Ego a 14.
  const peter = make({ mle: 15, agl: 17, res: 13, vig: 13, ego: 10, log: 14 });
  R.applyDefensePowers(peter, ["Spider-Sense", "Evasion", "Integrity"]);
  assert.deepEqual([peter.mle.defense, peter.agl.defense, peter.ego.defense, peter.log.defense], [19, 19, 14, 14]);
  // Abominável: Grande (17 e 12) com Brawling -> Agilidade 17.
  const abom = make({ mle: 17, agl: 12, ego: 13, log: 14 });
  R.applyDefensePowers(abom, ["Brawling"]);
  assert.equal(abom.agl.defense, 17);
  assert.equal(abom.mle.defense, 17);
  // Brawling e Evasion juntos: as duas ficam com a maior, sem depender da ordem.
  const both = make({ mle: 12, agl: 15 });
  R.applyDefensePowers(both, ["Evasion", "Brawling"]);
  assert.deepEqual([both.mle.defense, both.agl.defense], [15, 15]);
  const wis = make({ ego: 16, log: 11 });
  R.applyDefensePowers(wis, ["wisdom"]);
  assert.equal(wis.log.defense, 16, "o nome em minúsculas também vale");
});

test("Voo com tamanho natural (traço Unusual Size): maior que o Médio voa como Grande, menor como Pequeno", async () => {
  const M = await import("../module/helpers/movement.mjs");
  assert.equal(M.flightSizeAdjust("average"), 0);
  assert.equal(M.flightSizeAdjust("big"), 1);
  assert.equal(M.flightSizeAdjust("gargantuan"), 1);
  assert.equal(M.flightSizeAdjust("small"), -1);
  assert.equal(M.flightSizeAdjust("microscopic"), -1);
  assert.equal(M.flightSizeAdjust("???"), 0);
  // Thanos (Livro Básico): Grande, Patamar 6, Flight 2 -> Voo 36 (Corrida 5 + 1).
  const thanos = hero([{ name: "Flight 2", type: "power", system: {} }], { size: "big", attributes: { rank: { value: 6 } }, abilities: { mle: { value: 8 }, agl: { value: 3 }, res: { value: 8 }, vig: { value: 4 }, ego: { value: 5 }, log: { value: 6 } } });
  assert.equal(thanos.system.movement.flight.value, 36);
});
