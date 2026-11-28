import { test } from "node:test";
import assert from "node:assert/strict";
import { loadSystem, sampleCharacter } from "./support/load-system.mjs";
import { renderTemplate } from "./support/foundry-stub.mjs";
import { balanceProblems, leakedText } from "./support/html.mjs";
import { FakeElement, makeRoot, eventOn } from "./support/fake-dom.mjs";

const sys = await loadSystem();
const { MarvelMultiverseCharacterSheet, MarvelMultiverseNPCSheet, MarvelMultiverseItemSheet } = sys.sheets;
const { FORM_OTHER_STATS, formStatDefs } = await import("../module/helpers/forms.mjs");
const { joinChanges, splitChanges, takeStatFields } = await import("../module/helpers/form-data.mjs");
const { askNewForm } = await import("../module/helpers/form-dialog.mjs");
const { formChangeNeedsRefresh, onUpdateForm } = await import("../module/helpers/form-hooks.mjs");
const { defenseOf } = await import("../module/helpers/rules.mjs");

const ABILITIES = Object.keys(CONFIG.MARVEL_MULTIVERSE.abilities);
const DEFS = formStatDefs(ABILITIES);
const tick = () => new Promise((resolve) => setTimeout(resolve));
const click = (root, el) => root.fire("click", eventOn(el));

async function addForm(actor, name, system = {}) {
  const [item] = await actor.createEmbeddedDocuments("Item", [{ name, type: "form", system }]);
  return item;
}

async function renderForm(item) {
  const sheet = new MarvelMultiverseItemSheet(item);
  return { sheet, html: await renderTemplate(sheet.template, sheet.getData()) };
}

/* -------------------------------------------- */
/*  Linhas da tabela                            */
/* -------------------------------------------- */

test("a tabela tem uma linha por atributo (valor e Defesa) e por reserva, sem repetir campo", () => {
  assert.equal(DEFS.length, ABILITIES.length * 2 + FORM_OTHER_STATS.length);
  assert.equal(new Set(DEFS.map((d) => d.id)).size, DEFS.length, "ids únicos");
  assert.equal(new Set(DEFS.map((d) => d.key)).size, DEFS.length, "campos únicos");
  for (const ability of ABILITIES) {
    assert.equal(DEFS.find((d) => d.id === ability).key, `system.abilities.${ability}.value`);
    const defense = DEFS.find((d) => d.id === `${ability}Def`);
    assert.equal(defense.key, `system.abilities.${ability}.defense`);
    assert.equal(defense.forceType, "add", "a Defesa só soma");
  }
  assert.deepEqual(
    FORM_OTHER_STATS.map((s) => s.key),
    ["system.health.max", "system.focus.max", "system.healthDamageReduction", "system.focusDamageReduction", "system.movement.run.value", "system.attributes.init.value"]
  );
});

test("os campos da tabela existem no personagem", () => {
  const actor = sampleCharacter();
  for (const { key } of DEFS) assert.notEqual(foundry.utils.getProperty(actor, key), undefined, `${key} não existe`);
});

test("separar e juntar as alterações: o que está na tabela volta para ela, o resto fica na lista avançada", () => {
  const changes = [
    { key: "system.abilities.res.value", type: "upgrade", value: "3" },
    { key: "system.abilities.mle.defense", type: "add", value: "1" },
    { key: "system.health.max", type: "add", value: "10" },
    { key: "system.reach", type: "add", value: "1" },
    { key: "system.abilities.res.value", type: "add", value: "5" }, // repetida: fica na lista avançada
    { key: "system.abilities.agl.defense", type: "multiply", value: "2" }, // Defesa só soma: fica na lista avançada
    { key: "system.abilities.vig.value", type: "add", value: "1", priority: 30 }, // com prioridade própria
  ];
  const { stats, extra } = splitChanges(changes, DEFS);
  assert.deepEqual(stats, {
    res: { type: "upgrade", value: "3" },
    mleDef: { type: "add", value: "1" },
    healthMax: { type: "add", value: "10" },
  });
  assert.deepEqual(extra.map((c) => c.key), ["system.reach", "system.abilities.res.value", "system.abilities.agl.defense", "system.abilities.vig.value"]);
  assert.equal(extra.at(-1).priority, 30);

  const joined = joinChanges(stats, extra, DEFS);
  assert.deepEqual(
    joined.map((c) => [c.key, c.type, c.value]),
    [
      ["system.abilities.mle.defense", "add", "1"],
      ["system.abilities.res.value", "upgrade", "3"],
      ["system.health.max", "add", "10"],
      ["system.reach", "add", "1"],
      ["system.abilities.res.value", "add", "5"],
      ["system.abilities.agl.defense", "multiply", "2"],
      ["system.abilities.vig.value", "add", "1"],
    ]
  );
  // Separar de novo dá o mesmo resultado (nada se perde nem se duplica).
  assert.deepEqual(splitChanges(joined, DEFS).stats, stats);
  assert.equal(splitChanges(joined, DEFS).extra.length, extra.length);
});

test("linha em branco ou que não é número não vira alteração; a Defesa sempre soma", () => {
  const joined = joinChanges(
    {
      mle: { type: "add", value: "" },
      agl: { type: "add", value: "abc" },
      res: { type: "upgrade", value: " 3 " },
      resDef: { type: "multiply", value: "+2" },
      vig: { type: "xpto", value: "1.5" },
      naoExiste: { type: "add", value: "9" },
    },
    [],
    DEFS
  );
  assert.deepEqual(
    joined.map((c) => [c.key, c.type, c.value]),
    [
      ["system.abilities.res.value", "upgrade", "3"],
      ["system.abilities.res.defense", "add", "2"],
      ["system.abilities.vig.value", "add", "1.5"],
    ]
  );
});

test("o formulário envia a tabela achatada ou em objeto, e os campos saem dos dados", () => {
  const flat = { name: "X", "mmStat.mle.type": "add", "mmStat.mle.value": "2", "mmStat.mleDef.value": "1" };
  assert.deepEqual(takeStatFields(flat), { mle: { type: "add", value: "2" }, mleDef: { value: "1" } });
  assert.deepEqual(Object.keys(flat), ["name"]);

  const nested = { system: { kind: "suit" }, mmStat: { res: { type: "upgrade", value: "3" } } };
  assert.deepEqual(takeStatFields(nested), { res: { type: "upgrade", value: "3" } });
  assert.deepEqual(nested, { system: { kind: "suit" } });

  assert.equal(takeStatFields({ name: "X", "system.kind": "suit" }), null);
  assert.equal(takeStatFields(null), null);
});

/* -------------------------------------------- */
/*  Ficha da forma                              */
/* -------------------------------------------- */

test("a tabela mostra os atributos com nomes normais e nenhum caminho técnico", async () => {
  const actor = sampleCharacter();
  const form = await addForm(actor, "Forma de Gelo", {
    kind: "alternate",
    changes: [
      { key: "system.abilities.res.value", type: "upgrade", value: "3" },
      { key: "system.abilities.mle.defense", type: "add", value: "1" },
      { key: "system.health.max", type: "add", value: "10" },
    ],
  });
  const { html } = await renderForm(form);

  assert.deepEqual(leakedText(html), []);
  assert.deepEqual(balanceProblems(html), []);
  assert.deepEqual([...sys.missingKeys], []);

  const tables = [...html.matchAll(/<table[\s\S]*?<\/table>/g)].map((m) => m[0]);
  assert.equal(tables.length, 2);
  assert.ok(tables.every((t) => !t.includes("system.")), "nenhum caminho técnico dentro das tabelas");
  assert.equal((html.match(/<tr class="mm-stat-row">/g) ?? []).length, ABILITIES.length + FORM_OTHER_STATS.length);
  for (const label of ["Corpo a Corpo", "Agilidade", "Resiliência", "Vigilância", "Ego", "Lógica", "Saúde máxima", "Foco máximo", "Iniciativa"]) {
    assert.ok(tables.join("").includes(label), label);
  }

  // Valores preenchidos aparecem na linha certa; o resto fica em branco.
  assert.match(html, /name="mmStat\.res\.type"[\s\S]*?<option value="upgrade" selected>Pelo menos<\/option>/);
  assert.match(html, /name="mmStat\.res\.value" value="3"/);
  assert.match(html, /name="mmStat\.mleDef\.value" value="1"/);
  assert.match(html, /name="mmStat\.healthMax\.value" value="10"/);
  assert.match(html, /name="mmStat\.agl\.value" value=""/);
  // Nomes das operações em português simples.
  for (const text of ["Somar", "Definir como", "Pelo menos", "No máximo", "Multiplicar"]) assert.ok(html.includes(`>${text}</option>`), text);
  // Lista avançada recolhida, e o nome do token e a dica na aba Forma.
  assert.match(html, /<details class="mm-advanced">/);
  assert.match(html, /name="system\.tokenName"/);
  assert.ok(html.includes("Nome do token enquanto ligada"));
});

test("a lista avançada abre sozinha quando há campo fora da tabela", async () => {
  const actor = sampleCharacter();
  const form = await addForm(actor, "Forma", { changes: [{ key: "system.reach", type: "add", value: "1" }] });
  const { html } = await renderForm(form);
  assert.match(html, /<details class="mm-advanced" open>/);
  assert.match(html, /name="system\.changes\.0\.key" value="system\.reach"/);
});

test("enviar a ficha monta a lista de alterações com a tabela e a lista avançada", async () => {
  const actor = sampleCharacter();
  const form = await addForm(actor, "Forma");
  const sheet = new MarvelMultiverseItemSheet(form);
  sheet.__submit = {
    name: "Forma",
    "mmStat.mle.type": "add",
    "mmStat.mle.value": "2",
    "mmStat.mleDef.value": "1",
    "mmStat.res.type": "upgrade",
    "mmStat.res.value": "3",
    "mmStat.healthMax.type": "add",
    "mmStat.healthMax.value": "",
    "mmStat.agl.type": "add",
    "mmStat.agl.value": "abc",
    "system.changes.0.key": "system.reach",
    "system.changes.0.type": "add",
    "system.changes.0.value": "1",
    "system.changes.0.priority": "",
  };
  const data = sheet._getSubmitData();
  assert.deepEqual(
    data["system.changes"].map((c) => [c.key, c.type, c.value]),
    [
      ["system.abilities.mle.value", "add", "2"],
      ["system.abilities.mle.defense", "add", "1"],
      ["system.abilities.res.value", "upgrade", "3"],
      ["system.reach", "add", "1"],
    ]
  );
  assert.ok(!Object.keys(data).some((k) => k.startsWith("mmStat") || k.startsWith("system.changes.")));

  // Sem nenhuma linha preenchida nem avançada, a lista fica vazia (esvaziar a tabela apaga as alterações).
  const empty = new MarvelMultiverseItemSheet(form);
  empty.__submit = { name: "Forma", "mmStat.mle.type": "add", "mmStat.mle.value": "" };
  assert.deepEqual(empty._getSubmitData()["system.changes"], []);
});

test("forma montada pela tabela liga e muda atributos, Defesa e Saúde; desligar volta tudo", async () => {
  const actor = sampleCharacter({ system: { autoResources: true } });
  const form = await addForm(actor, "Forma de Pedra");
  const sheet = new MarvelMultiverseItemSheet(form);
  sheet.__submit = {
    "mmStat.mle.type": "add",
    "mmStat.mle.value": "2",
    "mmStat.mleDef.value": "1",
    "mmStat.res.type": "add",
    "mmStat.res.value": "2",
    "mmStat.run.type": "add",
    "mmStat.run.value": "-1",
  };
  await form.update(sheet._getSubmitData());

  const before = {
    mle: actor.system.abilities.mle.value,
    defense: actor.system.abilities.mle.defense,
    health: actor.system.health.max,
    run: actor.system.movement.run.value,
  };
  await actor.setFormActive(form, true);
  assert.equal(actor.system.abilities.mle.value, before.mle + 2);
  assert.equal(actor.system.abilities.mle.defense, before.defense + defenseOf(before.mle + 2) - defenseOf(before.mle) + 1);
  assert.equal(actor.system.health.max, before.health + 60, "Resiliência +2 dá +60 de Saúde");
  assert.equal(actor.system.movement.run.value, before.run - 1);

  await actor.setFormActive(form, false);
  assert.equal(actor.system.abilities.mle.value, before.mle);
  assert.equal(actor.system.health.max, before.health);
});

/* -------------------------------------------- */
/*  Nome do token                               */
/* -------------------------------------------- */

function fakeToken(name, src) {
  return {
    name,
    texture: { src },
    async update(changes) {
      if ("name" in changes) this.name = changes.name;
      if ("texture.src" in changes) this.texture.src = changes["texture.src"];
    },
  };
}

test("o nome do token troca com a forma e volta; token renomeado à mão não é mexido", async () => {
  const actor = sampleCharacter();
  actor.prototypeToken.name = "Bobby";
  actor.prototypeToken.texture = { src: "bobby.png" };
  const main = fakeToken("Bobby", "bobby.png");
  const custom = fakeToken("Sentinela 1", "bobby.png");
  actor.tokens = [main, custom];
  const ice = await addForm(actor, "Forma de Gelo", { kind: "alternate", tokenName: "Homem de Gelo" });
  const fire = await addForm(actor, "Forma de Fogo", { kind: "transformation", tokenName: "Tocha Humana" });

  await actor.setFormActive(ice, true);
  assert.equal(actor.prototypeToken.name, "Homem de Gelo");
  assert.equal(main.name, "Homem de Gelo");
  assert.equal(custom.name, "Sentinela 1", "nome digitado à mão fica");
  assert.equal(actor.name, "Teste Silva", "o nome da ficha não muda");

  // A forma ligada mais recente que tiver nome vale; ao desligá-la, volta a anterior.
  await actor.setFormActive(fire, true);
  assert.equal(main.name, "Tocha Humana");
  await actor.setFormActive(fire, false);
  assert.equal(main.name, "Homem de Gelo");

  // Renomeado à mão enquanto a forma está ligada: desligar não desfaz o que o jogador escreveu.
  main.name = "Gelinho";
  await actor.setFormActive(ice, false);
  assert.equal(main.name, "Gelinho");
  assert.equal(actor.prototypeToken.name, "Bobby");
  assert.equal(actor.getFlag("mmrpg", "formBase"), undefined, "nada guardado depois de voltar ao normal");
});

test("forma sem nome de token não mexe no nome nem na imagem dos tokens", async () => {
  const actor = sampleCharacter();
  actor.prototypeToken.name = "Bobby";
  const main = fakeToken("Bobby", "outra.png");
  actor.tokens = [main];
  const form = await addForm(actor, "Armadura", { kind: "suit", rank: { mode: "add", value: 1 } });
  await actor.setFormActive(form, true);
  await actor.setFormActive(form, false);
  assert.equal(main.name, "Bobby");
  assert.equal(main.texture.src, "outra.png");
  assert.equal(actor.getFlag("mmrpg", "formBase"), undefined);
});

test("um registro antigo (sem a imagem aplicada) ainda restaura a imagem do token", async () => {
  const actor = sampleCharacter();
  actor.prototypeToken.texture = { src: "forma.png" };
  const main = fakeToken("Teste Silva", "forma.png");
  actor.tokens = [main];
  await actor.setFlag("mmrpg", "formBase", { img: "heroi.png", token: "heroi-token.png" });
  await addForm(actor, "Forma", { kind: "alternate", active: false });
  await actor.setFormActive((await addForm(actor, "Outra", { kind: "suit", token: "x.png" })), true);
  await actor.setFormActive(actor.forms.find((f) => f.name === "Outra"), false);
  assert.equal(main.texture.src, "heroi-token.png");
});

/* -------------------------------------------- */
/*  Nova forma e duplicar                       */
/* -------------------------------------------- */

function stubPrompt(answer) {
  const api = foundry.applications.api.DialogV2;
  const seen = [];
  api.prompt = async (options) => {
    seen.push(options);
    if (answer === null) return null;
    const elements = {
      formName: { value: ` ${answer.name} ` },
      formKind: { value: answer.kind },
      formTokenName: { value: ` ${answer.tokenName} ` },
    };
    return options.ok.callback(null, { form: { elements } });
  };
  return { seen, restore: () => delete api.prompt };
}

function spyOnRender() {
  const proto = CONFIG.Item.documentClass.prototype;
  const rendered = [];
  Object.defineProperty(proto, "sheet", {
    configurable: true,
    set() {
      Object.defineProperty(this, "sheet", { configurable: true, writable: true, value: { render: () => rendered.push(this.name) } });
    },
  });
  return { rendered, restore: () => delete proto.sheet };
}

test("o botão + pergunta nome, categoria e nome do token, cria a forma e abre a ficha dela", async () => {
  const actor = sampleCharacter();
  const sheet = new MarvelMultiverseCharacterSheet(actor);
  const root = makeRoot();
  sheet.activateListeners(root);
  const prompt = stubPrompt({ name: "Forma de Gelo", kind: "alternate", tokenName: "Homem de Gelo" });
  const spy = spyOnRender();
  try {
    click(root, new FakeElement({ tag: "a", classes: ["item-create"], dataset: { type: "form", kind: "suit" } }));
    await tick();
    await tick();
  } finally {
    prompt.restore();
    spy.restore();
  }
  const created = actor.forms.at(0);
  assert.equal(created.name, "Forma de Gelo");
  assert.equal(created.system.kind, "alternate");
  assert.equal(created.system.tokenName, "Homem de Gelo");
  assert.equal(created.system.active, false);
  assert.deepEqual(spy.rendered, ["Forma de Gelo"], "a ficha da forma abre para preencher os valores");

  // O diálogo sugere a categoria do botão clicado e lista as três.
  const html = prompt.seen[0].content;
  assert.match(html, /<option value="suit" selected>Armadura<\/option>/);
  assert.ok(html.includes('<option value="alternate">') && html.includes('<option value="transformation">'));
  assert.equal(prompt.seen[0].window.title, "Nova forma");
});

test("nome em branco no diálogo usa o nome padrão; cancelar não cria nada", async () => {
  const actor = sampleCharacter();
  const sheet = new MarvelMultiverseCharacterSheet(actor);
  const root = makeRoot();
  sheet.activateListeners(root);
  const button = () => new FakeElement({ tag: "a", classes: ["item-create"], dataset: { type: "form", kind: "transformation" } });

  let prompt = stubPrompt({ name: "", kind: "transformation", tokenName: "" });
  try {
    click(root, button());
    await tick();
    await tick();
  } finally {
    prompt.restore();
  }
  assert.equal(actor.forms.length, 1);
  assert.equal(actor.forms[0].name, "Novo: Forma");
  assert.equal(actor.forms[0].system.tokenName, "");

  prompt = stubPrompt(null);
  try {
    click(root, button());
    await tick();
    await tick();
  } finally {
    prompt.restore();
  }
  assert.equal(actor.forms.length, 1, "cancelar não cria forma");
});

test("sem o diálogo disponível a forma é criada com o nome padrão", async () => {
  assert.equal(await askNewForm({ kind: "suit" }), undefined);
});

test("duplicar copia a forma desligada, com os mesmos valores e concessões", async () => {
  const actor = sampleCharacter();
  const ice = await addForm(actor, "Forma de Gelo", {
    kind: "alternate",
    tokenName: "Homem de Gelo",
    rank: { mode: "add", value: 1 },
    changes: [{ key: "system.abilities.res.value", type: "add", value: "1" }],
    powers: [{ name: "Elemental Blast", note: "Cold" }],
  });
  await actor.setFormActive(ice, true);
  const sheet = new MarvelMultiverseCharacterSheet(actor);
  const root = makeRoot();
  sheet.activateListeners(root);
  const row = new FakeElement({ tag: "li", classes: ["item"], dataset: { itemId: ice.id } });
  click(root, new FakeElement({ tag: "a", classes: ["item-control", "form-duplicate"], parent: row }));
  await tick();
  await tick();

  assert.equal(actor.forms.length, 2);
  const copy = actor.forms.find((f) => f.id !== ice.id);
  assert.equal(copy.name, "Forma de Gelo (cópia)");
  assert.equal(copy.system.active, false);
  assert.equal(copy.system.activatedAt, 0);
  assert.equal(copy.system.kind, "alternate");
  assert.equal(copy.system.tokenName, "Homem de Gelo");
  assert.deepEqual(copy.system.changes.map((c) => c.key), ["system.abilities.res.value"]);
  assert.deepEqual(copy.system.powers.map((p) => p.name), ["Elemental Blast"]);
  assert.equal(ice.system.active, true, "a original continua como estava");
  assert.equal(actor.effects.filter((e) => e.getFlag("mmrpg", "formId") === copy.id).length, 0, "a cópia não liga sozinha");
});

test("duplicar um id que não é forma não faz nada", async () => {
  const actor = sampleCharacter();
  const [trait] = await actor.createEmbeddedDocuments("Item", [{ name: "T", type: "trait" }]);
  const sheet = new MarvelMultiverseCharacterSheet(actor);
  assert.equal(await sheet._duplicateForm(trait.id), null);
  assert.equal(await sheet._duplicateForm("nao-existe"), null);
  assert.equal(actor.items.size, 1);
});

/* -------------------------------------------- */
/*  Cabeçalho                                   */
/* -------------------------------------------- */

for (const [label, Sheet, type] of [["personagem", MarvelMultiverseCharacterSheet, "character"], ["NPC", MarvelMultiverseNPCSheet, "npc"]]) {
  test(`ficha de ${label}: o cabeçalho mostra a forma ligada e o nome do token`, async () => {
    const actor = sampleCharacter({ type });
    const ice = await addForm(actor, "Forma de Gelo", { kind: "alternate", tokenName: "Homem de Gelo" });
    await addForm(actor, "Armadura", { kind: "suit" });

    let sheet = new Sheet(actor);
    let html = await renderTemplate(sheet.template, sheet.getData());
    assert.ok(!html.includes("mm-active-forms"), "nada ligado, nada no cabeçalho");

    await actor.setFormActive(ice, true);
    sheet = new Sheet(actor);
    html = await renderTemplate(sheet.template, sheet.getData());
    assert.deepEqual(leakedText(html), []);
    assert.deepEqual(balanceProblems(html), []);
    assert.match(html, /class="mm-active-forms"/);
    assert.ok(html.includes("Forma ligada:"));
    assert.match(html, /<span class="mm-chip">Forma de Gelo → Homem de Gelo<\/span>/);
    assert.ok(!/mm-chip">Armadura/.test(html), "só a forma ligada aparece");
  });
}

test("a aba Formas traz o botão de duplicar em cada forma", async () => {
  const actor = sampleCharacter();
  await addForm(actor, "A");
  await addForm(actor, "B", { kind: "alternate" });
  const sheet = new MarvelMultiverseCharacterSheet(actor);
  const html = await renderTemplate(sheet.template, sheet.getData());
  assert.equal((html.match(/form-duplicate/g) ?? []).length, 2);
  assert.ok(html.includes('title="Duplicar forma"'));
});

test("mudar o nome do token de uma forma ligada refaz a forma, e o token acompanha", async () => {
  assert.equal(formChangeNeedsRefresh({ system: { tokenName: "Outro" } }), true);

  const actor = sampleCharacter();
  actor.prototypeToken.name = "Bobby";
  const main = fakeToken("Bobby", "bobby.png");
  actor.tokens = [main];
  const ice = await addForm(actor, "Forma de Gelo", { kind: "alternate", tokenName: "Homem de Gelo" });
  await actor.setFormActive(ice, true);
  assert.equal(main.name, "Homem de Gelo");

  await ice.update({ "system.tokenName": "Gelo Vivo" });
  await onUpdateForm(ice, { system: { tokenName: "Gelo Vivo" } }, {}, undefined);
  assert.equal(main.name, "Gelo Vivo");
  assert.equal(actor.prototypeToken.name, "Gelo Vivo");

  await actor.setFormActive(ice, false);
  assert.equal(main.name, "Bobby");
});

