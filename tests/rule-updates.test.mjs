/**
 * Regras que as expansões mudaram em relação ao Livro Básico (v1.12.0):
 *  - Atordoado: Desvantagem em ação padrão e reação, sem ação de movimento (antes: sem ações);
 *  - teia (Spider-Verse) e escudo arremessado (Secret Wars e Avengers): nota "Regra atualizada" no poder;
 *  - iniciativa Fantástica e Fantástica suprema (6M6): aviso no cartão da iniciativa.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { loadSystem } from "./support/load-system.mjs";
import { ChatMessage, renderTemplate } from "./support/foundry-stub.mjs";
import { accessibilityProblems } from "./support/html.mjs";

const sys = await loadSystem();
const R = await import("../module/helpers/rules.mjs");
const D = await import("../module/helpers/d616.mjs");
const U = await import("../module/helpers/rule-updates.mjs");
const { ChatMessageMarvel, poolDice } = await import("../module/documents/chat-message.mjs");
const { MarvelMultiverseItemSheet } = sys.sheets;

const lang = (name) => JSON.parse(fs.readFileSync(new URL(`../lang/${name}.json`, import.meta.url), "utf8")).MARVEL_MULTIVERSE;

/* -------------------------------------------- */
/*  Atordoado                                   */
/* -------------------------------------------- */

test("Atordoado (regra nova): Desvantagem e sem movimento, mas ainda age; Abalado continua sem ações", () => {
  const stunned = R.conditionEffects(["stunned"]);
  assert.equal(stunned.speed, "zero", "nenhuma ação de movimento");
  assert.equal(stunned.disadvantage, true, "Desvantagem em ação padrão e reação");
  assert.deepEqual(stunned.disadvantageFrom, ["stunned"]);
  assert.equal(stunned.noActions, false, "a regra antiga dizia sem ações");
  assert.equal(stunned.endsConcentration, true);

  // Abalado (Foco no negativo) segue o texto do Livro Básico: sem ações.
  assert.equal(R.conditionEffects(["shattered"]).noActions, true);
  // Inconsciente e Paralisado também não mudaram.
  assert.equal(R.conditionEffects(["unconscious"]).noActions, true);
  assert.equal(R.conditionEffects(["paralyzed"]).noActions, true);
});

test("a Desvantagem diz de qual condição vem, na ordem das condições", () => {
  assert.deepEqual(R.conditionEffects(["stunned", "demoralized"]).disadvantageFrom, ["demoralized", "stunned"]);
  assert.deepEqual(R.conditionEffects(["prone"]).disadvantageFrom, []);
});

test("o texto de Atordoado descreve a regra nova, em português e em inglês", () => {
  const pt = lang("pt-BR").Condition.stunned.text;
  const en = lang("en").Condition.stunned.text;
  assert.match(pt, /Desvantagem em ação padrão e em reação/);
  assert.match(pt, /nenhuma ação de movimento/);
  assert.match(pt, /Ataques contra ele têm Vantagem/);
  assert.doesNotMatch(pt, /Sem ações/);
  assert.match(en, /Trouble on standard actions and reactions/);
  assert.match(en, /no movement actions/);
  assert.doesNotMatch(en, /No actions/);
});

class FakeRoll {
  static sent = [];
  async toMessage(message, options) {
    FakeRoll.sent.push({ message, options });
  }
}

test("o teste de quem está Atordoado lembra a Desvantagem no cartão, sem dizer 'sem ações'", async () => {
  const original = CONFIG.Dice.MarvelMultiverseRoll;
  CONFIG.Dice.MarvelMultiverseRoll = FakeRoll;
  FakeRoll.sent.length = 0;
  try {
    const actor = new CONFIG.Actor.documentClass({ name: "Peter", type: "character", system: { abilities: { agl: { value: 3 } } } });
    await actor.setCondition("stunned", true);
    await actor.rollAbility("agl");
    const flavor = FakeRoll.sent.at(-1).message.flavor;
    assert.match(flavor, /Trouble<\/b>: Atordoado/);
    assert.doesNotMatch(flavor, /Sem ações/);

    await actor.setCondition("demoralized", true);
    await actor.rollAbility("agl");
    assert.match(FakeRoll.sent.at(-1).message.flavor, /Trouble<\/b>: Desmoralizado, Atordoado/);
  } finally {
    CONFIG.Dice.MarvelMultiverseRoll = original;
  }
});

/* -------------------------------------------- */
/*  Notas "Regra atualizada" nos poderes        */
/* -------------------------------------------- */

const power = (name, type = "power") => ({ name, type });

test("as notas valem para os poderes de teia e de escudo arremessado, sem depender de acento, caixa ou hífen", () => {
  for (const name of ["Webcasting", "webgrabbing", "WEBTRAPPING", "Web-casting"]) assert.deepEqual(U.ruleUpdateIds(power(name)), ["webbing"], name);
  for (const name of ["Hurled Shield Bash", "hurled shield block", "Hurled Shield Deflection", "Rico-Shield", "Rico Shield"]) {
    assert.deepEqual(U.ruleUpdateIds(power(name)), ["thrownShield"], name);
  }
});

test("as notas não aparecem em outros poderes, nem em itens que não são poderes", () => {
  for (const name of ["Webslinging", "Webgliding", "Shield 1", "Shield Bash", "Iron Fist", ""]) assert.deepEqual(U.ruleUpdateIds(power(name)), [], name);
  assert.deepEqual(U.ruleUpdateIds(power("Webcasting", "trait")), []);
  assert.deepEqual(U.ruleUpdateIds(power("Webcasting", "weapon")), []);
  assert.deepEqual(U.ruleUpdateIds(null), []);
});

test("toda atualização tem texto e fonte nos dois idiomas, e cada poder pertence a uma só", () => {
  const seen = new Set();
  for (const update of U.RULE_UPDATES) {
    for (const name of update.powers) {
      assert.ok(!seen.has(name.toLowerCase()), `${name} em duas atualizações`);
      seen.add(name.toLowerCase());
    }
    for (const code of ["pt-BR", "en"]) {
      const text = lang(code).RuleUpdate[update.id];
      assert.ok(text?.text?.length > 40, `${code}: ${update.id}.text`);
      assert.ok(text?.book, `${code}: ${update.id}.book`);
    }
  }
  for (const code of ["pt-BR", "en"]) assert.ok(lang(code).RuleUpdate.title, `${code}: RuleUpdate.title`);
});

test("os números da teia e do escudo estão no texto (NA 16, +2 até 22, 10 para enredar de novo, 1 hora; volta no turno seguinte)", () => {
  const pt = lang("pt-BR").RuleUpdate;
  assert.match(pt.webbing.text, /é 16 \(e não 20\)/);
  assert.match(pt.webbing.text, /\+2 à NA, até 22/);
  assert.match(pt.webbing.text, /exige 10/);
  assert.match(pt.webbing.text, /1 hora/);
  assert.match(pt.webbing.text, /Vantagem para rompê-la/);
  assert.match(pt.thrownShield.text, /início do próximo turno/);
  const en = lang("en").RuleUpdate;
  assert.match(en.webbing.text, /TN to escape or break webbing is 16 \(not 20\)/);
  assert.match(en.webbing.text, /\+2 to the TN, up to 22/);
  assert.match(en.thrownShield.text, /start of the thrower's next turn/);
});

test("usar um poder de teia põe a nota no cartão do chat; um poder comum não", async () => {
  ChatMessage.created.length = 0;
  const actor = new CONFIG.Actor.documentClass({
    name: "Peter",
    type: "character",
    items: [
      { name: "Webcasting", type: "power", system: { powerSet: "Spider-Powers", effect: "<p>Libertar-se exige NA 20.</p>" } },
      { name: "Hurled Shield Bash", type: "power", system: { powerSet: "Shield Bearer", effect: "<p>O escudo retorna.</p>" } },
      { name: "Soco Forte", type: "power", system: { powerSet: "Basic", effect: "<p>Um soco.</p>" } },
    ],
  });
  const [web, shield, punch] = actor.items.contents;

  await web.roll();
  let card = ChatMessage.created.at(-1).content;
  assert.match(card, /class="mm-rule-update" role="note"/);
  assert.match(card, /<b>Regra atualizada<\/b> <small>\(Spider-Verse, cap\. 10\)<\/small>/);
  assert.match(card, /NA 20/, "o texto do poder continua como veio do conteúdo");
  assert.match(card, /é 16 \(e não 20\)/);
  assert.deepEqual(accessibilityProblems(card), []);

  await shield.roll();
  card = ChatMessage.created.at(-1).content;
  assert.match(card, /Secret Wars e Avengers/);
  assert.match(card, /início do próximo turno/);

  await punch.roll();
  assert.doesNotMatch(ChatMessage.created.at(-1).content, /mm-rule-update/);
});

test("a ficha do poder mostra a nota depois do Efeito, só nos poderes afetados", async () => {
  const web = new CONFIG.Item.documentClass({ name: "Webtrapping", type: "power", system: { powerSet: "Spider-Powers", effect: "<p>Teia.</p>" } });
  const sheet = new MarvelMultiverseItemSheet(web);
  const data = sheet.getData();
  assert.equal(data.ruleUpdates.length, 1);
  assert.equal(data.ruleUpdates[0].id, "webbing");
  const html = await renderTemplate(sheet.template, data);
  assert.match(html, /<aside class="mm-rule-update" role="note" aria-label="Regra atualizada">/);
  assert.match(html, /1 hora/);
  assert.ok(html.indexOf("system.effect") < html.indexOf("mm-rule-update"), "a nota vem depois do campo Efeito");
  assert.deepEqual(accessibilityProblems(html), []);

  const plain = new CONFIG.Item.documentClass({ name: "Soco Forte", type: "power", system: { powerSet: "Basic" } });
  const other = new MarvelMultiverseItemSheet(plain);
  assert.deepEqual(other.getData().ruleUpdates, []);
  assert.doesNotMatch(await renderTemplate(other.template, other.getData()), /mm-rule-update/);
});

test("a nota de um poder com HTML no nome não vira marcação", async () => {
  ChatMessage.created.length = 0;
  const actor = new CONFIG.Actor.documentClass({ name: "A", type: "character", items: [{ name: "Webcasting", type: "power" }] });
  await actor.items.contents[0].roll();
  assert.doesNotMatch(ChatMessage.created.at(-1).content, /<script|onerror/i);
});

/* -------------------------------------------- */
/*  Iniciativa Fantástica                       */
/* -------------------------------------------- */

const face = (result, extra = {}) => ({ result, active: true, ...extra });
const dice = (a, m, b) => [{ results: [face(a)] }, { results: [m === 1 ? face(1, { count: 6 }) : face(m)] }, { results: [face(b)] }];

test("initiativeBonus: 6M6 é supremo, M com outros dados é Fantástico, o resto não dá nada", () => {
  assert.equal(D.initiativeBonus(D.summarizeD616(dice(6, 1, 6))), "supreme");
  assert.equal(D.initiativeBonus(D.summarizeD616(dice(3, 1, 6))), "fantastic");
  assert.equal(D.initiativeBonus(D.summarizeD616(dice(6, 6, 6))), null, "6 no dado Marvel não é o M");
  assert.equal(D.initiativeBonus(D.summarizeD616(dice(2, 4, 5))), null);
  assert.equal(D.initiativeBonus(null), null);
});

/** Um cartão de mentira: só as peças que `_decorateRollCard` toca. */
function fakeCard() {
  const placed = [];
  const anchor = { before: (node) => placed.push(node) };
  const html = {
    querySelector: (selector) => (selector === ".mm-roll-foot" ? anchor : null),
    querySelectorAll: () => [],
  };
  return { html, placed };
}

function decorate({ initiative, faces }) {
  const original = globalThis.document;
  globalThis.document = { createElement: () => ({ className: "", textContent: "", classList: { add() {} } }) };
  try {
    const list = dice(...faces);
    const pool = { rolls: list.map((die) => ({ dice: [{ results: die.results, number: 1, modifiers: [] }] })) };
    const message = new ChatMessageMarvel({ flags: initiative ? { core: { initiativeRoll: true } } : {} });
    const card = fakeCard();
    message._decorateRollCard(card.html, pool);
    return card.placed;
  } finally {
    globalThis.document = original;
  }
}

test("o cartão da iniciativa lembra a rodada bônus (Fantástico) e o dado que vira M (6M6)", () => {
  assert.ok(ChatMessageMarvel, "a classe do cartão está no pacote");
  const noteOf = (placed) => placed.find((n) => n.className === "mm-initiative-note")?.textContent;

  const fantastic = decorate({ initiative: true, faces: [3, 1, 4] });
  assert.equal(noteOf(fantastic), lang("pt-BR").Roll.initiativeFantastic);

  const supreme = decorate({ initiative: true, faces: [6, 1, 6] });
  assert.equal(noteOf(supreme), lang("pt-BR").Roll.initiativeSupreme);
  assert.match(noteOf(supreme), /6M6/);

  assert.equal(noteOf(decorate({ initiative: true, faces: [3, 5, 4] })), undefined, "sem Fantástico, sem aviso");
  assert.equal(noteOf(decorate({ initiative: false, faces: [6, 1, 6] })), undefined, "teste de ação comum não é iniciativa");
});

test("os avisos da iniciativa existem nos dois idiomas", () => {
  for (const code of ["pt-BR", "en"]) {
    assert.ok(lang(code).Roll.initiativeFantastic, `${code}: Roll.initiativeFantastic`);
    assert.match(lang(code).Roll.initiativeSupreme, /6M6/, `${code}: Roll.initiativeSupreme`);
  }
});

test("poolDice continua lendo o grupo de três dados usado pelo aviso", () => {
  const list = dice(1, 2, 3);
  const pool = { rolls: list.map((die) => ({ dice: [{ results: die.results }] })) };
  assert.equal(poolDice(pool).length, 3);
});
