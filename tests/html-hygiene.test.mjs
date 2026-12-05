/**
 * Higiene do HTML e acessibilidade de tudo o que o sistema desenha: ficha de personagem e de NPC, as oito fichas de item e
 * cada passo do Construtor. Confere id e nome de campo repetidos (o formulário do Foundry grava só o último campo de um
 * nome), imagem sem `alt`, botão sem `type` (num formulário ele envia a ficha), manipulador de evento escrito no HTML,
 * campo sem nome e barra com largura inválida. A ajuda em tempo de execução (rótulos ligados aos campos, teclado nos
 * links-botão) é testada em tests/a11y.test.mjs.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadSystem, sampleCharacter } from "./support/load-system.mjs";
import { renderTemplate } from "./support/foundry-stub.mjs";
import { accessibilityProblems, elementsOf, parseHtml } from "./support/html.mjs";

const sys = await loadSystem();
const { MarvelMultiverseCharacterSheet, MarvelMultiverseNPCSheet, MarvelMultiverseItemSheet } = sys.sheets;
const L = await import("../module/helpers/levelup.mjs");
const view = await import("../module/helpers/levelup-view.mjs");

const ITEM_TYPES = ["power", "trait", "tag", "origin", "occupation", "weapon", "item", "form"];

function seedWorld() {
  game.items.clear();
  const make = (name, type, system = {}) => {
    const item = new CONFIG.Item.documentClass({ name, type, system });
    game.items.set(item.id, item);
    return item;
  };
  make("Flight 1", "power", { powerSet: "Flight" });
  make("Evasion 1", "power", { powerSet: "Basic" });
  make("Sneaky", "trait");
  make("Mentor", "tag");
  make("Mutant", "origin", { traits: ["Sneaky"], tags: ["Mentor"], powers: ["Flight 1"] });
  make("Spy", "occupation");
}

const ITEMS = [
  { name: "Flight 1", type: "power", system: { powerSet: "Flight" } },
  { name: "Evasion 1", type: "power", system: { powerSet: "Basic", ability: "agl", attack: true } },
  { name: "Sneaky", type: "trait" },
  { name: "Mentor", type: "tag" },
  { name: "Mutant", type: "origin" },
  { name: "Spy", type: "occupation" },
  { name: "Sword", type: "weapon", system: { ability: "mle", attack: true } },
  { name: "Rope", type: "item", system: { quantity: 2 } },
  { name: "Armadura", type: "form", system: { kind: "suit", changes: [{ key: "system.health.max", type: "add", value: "20" }], powers: [{ name: "Flight 2" }] } },
];

async function renderSheet(Sheet, actor) {
  const sheet = new Sheet(actor);
  return renderTemplate(sheet.template, sheet.getData());
}

test("ficha de personagem: sem id nem campo repetido, imagem sem alt, botão sem type ou campo sem nome", async () => {
  seedWorld();
  const html = await renderSheet(MarvelMultiverseCharacterSheet, sampleCharacter({ items: ITEMS }));
  assert.deepEqual(accessibilityProblems(html), []);
});

test("ficha de personagem travada (personagem novo) também está em ordem", async () => {
  seedWorld();
  const actor = new CONFIG.Actor.documentClass({ name: "Novato", type: "character", items: ITEMS });
  const html = await renderSheet(MarvelMultiverseCharacterSheet, actor);
  assert.deepEqual(accessibilityProblems(html), []);
});

test("ficha de NPC: o mesmo, e as barras de Saúde e Foco têm largura", async () => {
  seedWorld();
  const npc = new CONFIG.Actor.documentClass({ name: "Capanga", type: "npc", system: { health: { value: 30, max: 60 }, focus: { value: 10, max: 10 } }, items: ITEMS });
  const html = await renderSheet(MarvelMultiverseNPCSheet, npc);
  assert.deepEqual(accessibilityProblems(html), []);
  const widths = elementsOf(parseHtml(html))
    .filter((el) => el.tag === "i" && /width/.test(el.attrs.style ?? ""))
    .map((el) => el.attrs.style.trim());
  assert.ok(widths.includes("width: 50%"), `a barra de Saúde (30 de 60) fica com metade da largura: ${widths}`);
  assert.ok(widths.includes("width: 100%"), `a barra de Foco (10 de 10) fica cheia: ${widths}`);
});

for (const type of ITEM_TYPES) {
  test(`ficha de item (${type}): imagem com alt, campos com nome e sem repetição`, async () => {
    seedWorld();
    const item = new CONFIG.Item.documentClass({ name: `Exemplo ${type}`, type });
    const html = await renderSheet(MarvelMultiverseItemSheet, item);
    assert.deepEqual(accessibilityProblems(html), []);
    assert.match(html, new RegExp(`<img class="profile-img"[^>]*alt="Exemplo ${type}"`), "a imagem do item leva o nome dele");
  });
}

test("Construtor: cada passo está em ordem, e os campos de número e de busca têm nome", async () => {
  seedWorld();
  const actor = new CONFIG.Actor.documentClass({ name: "Novato", type: "character" });
  const state = view.captureState(actor);
  for (const step of L.WIZARD_STEPS) {
    const data = view.buildWizardView({ state, world: view.loadWorld(), draft: L.newDraft(state), step });
    const html = await renderTemplate("systems/mmrpg/templates/actor/levelup.hbs", data);
    assert.deepEqual(accessibilityProblems(html), [], `passo ${step}`);
    if (step === "abilities") {
      for (const el of elementsOf(parseHtml(html)).filter((e) => e.tag === "button" && e.attrs["data-action"] === "adjust")) {
        assert.match(el.attrs["aria-label"], /^[\p{L}-]+: [−+]1$/u, `o botão de ajuste diz de qual atributo é: ${el.attrs["aria-label"]}`);
      }
    }
  }
});

test("o verificador acha o que deve achar", () => {
  const bad = `<form><img src="a.png"><button>Ir</button><input name="x"/><input name="x"/><span id="k"></span><span id="k"></span>
    <label for="nada">Rótulo</label><input type="text" name="solto"/><i style="width: %"></i><a onclick="f()">a</a></form>`;
  const problems = accessibilityProblems(bad).join("\n");
  for (const expected of [/img sem alt/, /button sem type/, /campo repetido: x/, /id repetido: k/, /label for="nada" sem alvo/, /campo sem nome/, /largura inválida/, /manipulador no HTML/]) {
    assert.match(problems, expected);
  }
  const good = `<form><div class="mm-styled-field"><label class="mm-styled-label">Nome</label><div><input name="a"/></div></div>
    <label>Marca <input type="checkbox" name="b"/></label><input name="c" aria-label="Cê"/><label for="d">D</label><input id="d" name="d"/>
    <img src="a.png" alt=""><button type="button">Ir</button><i style="width: 40%"></i></form>`;
  assert.deepEqual(accessibilityProblems(good), []);
  // duas caixas com dois campos na mesma caixa: o rótulo não sabe qual nomear
  assert.match(accessibilityProblems(`<div class="mm-styled-field"><label>Faixa</label><input name="min"/><input name="max"/></div>`).join(), /campo sem nome/);
});
