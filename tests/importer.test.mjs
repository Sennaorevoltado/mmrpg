import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { loadSystem, sampleCharacter } from "./support/load-system.mjs";

const sys = await loadSystem();
const { parseContent, folderPath, importItems, importContent, addImportButton, fillPatch, isEmptyValue, CONTENT_FORMAT, ITEM_TYPES } = await import(
  "../module/helpers/importer.mjs"
);
const { MarvelMultiverseCharacterSheet, MarvelMultiverseItemSheet } = sys.sheets;

const pack = (items, extra = {}) => JSON.stringify({ format: CONTENT_FORMAT, version: 2, items, ...extra });
const file = (text, name = "conteudo.json") => ({ name, text: async () => text });

function reset() {
  game.items.clear();
  game.folders.clear();
  sys.notices.info.length = 0;
  sys.notices.error.length = 0;
  sys.notices.warn.length = 0;
  sys.dialogs.length = 0;
  sys.dialogAnswer.value = true;
}

/* -------------------------------------------- */
/*  Leitura do arquivo                          */
/* -------------------------------------------- */

test("arquivo que não é JSON é recusado com a mensagem de arquivo ilegível", () => {
  assert.throws(() => parseContent("{não é json"), (err) => err.i18n === "MARVEL_MULTIVERSE.Import.BadFile");
});

test("JSON de outro formato é recusado", () => {
  assert.throws(() => parseContent(JSON.stringify({ format: "outra-coisa", items: [] })), (err) => err.i18n === "MARVEL_MULTIVERSE.Import.NotContent");
  assert.throws(() => parseContent(JSON.stringify([1, 2])), (err) => err.i18n === "MARVEL_MULTIVERSE.Import.NotContent");
  assert.throws(() => parseContent("null"), (err) => err.i18n === "MARVEL_MULTIVERSE.Import.NotContent");
});

test("arquivo sem itens aproveitáveis é recusado", () => {
  assert.throws(() => parseContent(pack([])), (err) => err.i18n === "MARVEL_MULTIVERSE.Import.Empty");
  assert.throws(() => parseContent(pack([{ type: "power" }, { name: "x", type: "naoexiste" }])), (err) => err.i18n === "MARVEL_MULTIVERSE.Import.Empty");
});

test("itens inválidos são contados e os bons seguem", () => {
  const { items, skipped } = parseContent(
    pack([
      { type: "power", name: "  Raio  ", system: { cost: "5" } },
      { type: "naoexiste", name: "Ruim" },
      { type: "trait", name: "" },
      { type: "tag", name: "Herói", system: "texto solto" },
      { type: "tag", name: "Vilão" },
    ])
  );
  assert.deepEqual(
    items.map((i) => [i.type, i.name]),
    [
      ["power", "Raio"],
      ["tag", "Vilão"],
    ]
  );
  assert.equal(skipped, 3);
  assert.deepEqual(items[1].system, {}, "sem system vira objeto vazio");
});

test("o caminho de pastas vai da raiz ao tipo e às subpastas do arquivo", () => {
  const typeName = (t) => `tipo-${t}`;
  assert.deepEqual(folderPath({ type: "power", folder: "Magic/Chaos" }, "Raiz", typeName), ["Raiz", "tipo-power", "Magic", "Chaos"]);
  assert.deepEqual(folderPath({ type: "tag", folder: "" }, "Raiz", typeName), ["Raiz", "tipo-tag"]);
  assert.deepEqual(folderPath({ type: "item", folder: " A / / B " }, "Raiz", typeName), ["Raiz", "tipo-item", "A", "B"]);
});

/* -------------------------------------------- */
/*  Importação                                  */
/* -------------------------------------------- */

const mini = [
  { type: "power", name: "Raio", folder: "Elemental Control", system: { powerSet: "Elemental Control", cost: "5 de Foco" } },
  { type: "power", name: "Feitiço", folder: "Magic/Chaos", system: { powerSet: "Magic" } },
  { type: "trait", name: "Durão", system: { restriction: "x" } },
];

test("importa os itens, cria as pastas aninhadas e deixa cada item na sua pasta", async () => {
  reset();
  const result = await importItems(parseContent(pack(mini)).items);
  assert.deepEqual(result, { created: 3, updated: 0, skipped: 0 });

  const names = game.folders.contents.map((f) => f.name).sort();
  assert.deepEqual(names, ["Chaos", "Conteúdo MMRPG", "Elemental Control", "Magic", "Poderes", "Traços"]);

  const chaos = game.folders.find((f) => f.name === "Chaos");
  assert.equal(chaos.folder.name, "Magic");
  assert.equal(chaos.folder.folder.name, "Poderes");
  assert.equal(chaos.folder.folder.folder.name, "Conteúdo MMRPG");

  const raio = game.items.find((i) => i.name === "Raio");
  assert.equal(raio.folder.name, "Elemental Control");
  assert.equal(raio.system.cost, "5 de Foco");
  assert.equal(game.items.find((i) => i.name === "Feitiço").folder, chaos);
  assert.equal(game.items.find((i) => i.name === "Durão").folder.name, "Traços");
});

test("importar duas vezes não duplica itens nem pastas", async () => {
  reset();
  await importItems(parseContent(pack(mini)).items);
  const folders = game.folders.size;
  const second = await importItems(parseContent(pack(mini)).items);
  assert.deepEqual(second, { created: 0, updated: 0, skipped: 3 });
  assert.equal(game.items.size, 3);
  assert.equal(game.folders.size, folders);
});

test("fillPatch só preenche o que está vazio no item e nunca troca o que a pessoa escreveu", () => {
  assert.ok(isEmptyValue("") && isEmptyValue(0) && isEmptyValue(false) && isEmptyValue([]) && isEmptyValue({}) && isEmptyValue(null));
  assert.ok(!isEmptyValue("a") && !isEmptyValue(2) && !isEmptyValue(true) && !isEmptyValue(["x"]));

  const current = { img: "", system: { ability: "", attack: false, attackTarget: "", cost: "5 de Foco", note: "minha" } };
  const entry = { system: { ability: "ego", attack: true, attackTarget: "agl", cost: "10 de Foco", note: "do arquivo", blank: "" } };
  assert.deepEqual(fillPatch(current, entry), { "system.ability": "ego", "system.attack": true, "system.attackTarget": "agl" });
  assert.deepEqual(fillPatch({ system: { ability: "mle" } }, { system: { ability: "ego" } }), {}, "campo preenchido fica como está");
  assert.deepEqual(fillPatch({ system: {} }, { system: { ability: "" } }), {}, "vazio no arquivo não apaga nem preenche");
  assert.deepEqual(fillPatch({ system: {} }, {}), {});
});

test("fillPatch troca a imagem só quando ela ainda é a padrão", () => {
  const mine = "worlds/meu/heroi.png";
  const icon = "systems/mmrpg/icons/default/padrao/poder.svg";
  const file = "systems/mmrpg/icons/default/padrao/poder.svg";
  assert.deepEqual(fillPatch({ img: "icons/svg/item-bag.svg", system: {} }, { img: mine, system: {} }), { img: mine });
  assert.deepEqual(fillPatch({ img: icon, system: {} }, { img: mine, system: {} }), { img: mine }, "o ícone do sistema cede à imagem do arquivo");
  assert.deepEqual(fillPatch({ img: "worlds/meu/outra.png", system: {} }, { img: mine, system: {} }), {}, "imagem escolhida pela pessoa nunca é trocada");
  assert.deepEqual(fillPatch({ img: icon, system: {} }, { img: file, system: {} }), {}, "mesma imagem: nada a fazer");
  assert.deepEqual(fillPatch({ img: icon, system: {} }, { system: {} }), {}, "arquivo sem imagem não mexe na imagem");
});

test("importar de novo completa os campos vazios dos itens que já existem, sem mexer no resto", async () => {
  reset();
  const first = [
    { type: "power", name: "Raio", folder: "Magic", system: { powerSet: "Magic", cost: "5 de Foco", effect: "<p>Original.</p>" } },
    { type: "power", name: "Soco", folder: "Magic", system: { powerSet: "Magic" } },
    { type: "power", name: "Escudo", folder: "Magic", system: { powerSet: "Magic" } },
  ];
  await importItems(parseContent(pack(first)).items);

  // A pessoa mexeu num campo do Raio.
  const raio = game.items.find((i) => i.name === "Raio");
  raio.updateSource({ "system.cost": "7 de Foco" });

  const second = [
    { type: "power", name: "Raio", folder: "Magic", system: { powerSet: "Magic", cost: "5 de Foco", effect: "<p>Outro texto.</p>", ability: "ego", attack: true, attackTarget: "agl", attackKind: "ranged", damageType: "health" } },
    { type: "power", name: "Soco", folder: "Magic", system: { powerSet: "Magic", ability: "mle", attack: true, attackTarget: "mle", attackKind: "close", damageType: "health" } },
    { type: "power", name: "Escudo", folder: "Magic", system: { powerSet: "Magic" } },
    { type: "power", name: "Novo", folder: "Magic", system: { powerSet: "Magic" } },
  ];
  const result = await importItems(parseContent(pack(second)).items);
  assert.deepEqual(result, { created: 1, updated: 2, skipped: 1 });
  assert.equal(game.items.size, 4);

  assert.equal(raio.system.ability, "ego");
  assert.equal(raio.system.attack, true);
  assert.equal(raio.system.attackTarget, "agl");
  assert.equal(raio.system.cost, "7 de Foco", "o que a pessoa mudou fica");
  assert.equal(raio.system.effect, "<p>Original.</p>", "texto já preenchido não é trocado");
  const soco = game.items.find((i) => i.name === "Soco");
  assert.deepEqual([soco.system.ability, soco.system.attack, soco.system.attackKind], ["mle", true, "close"]);

  // Uma terceira vez não muda mais nada.
  assert.deepEqual(await importItems(parseContent(pack(second)).items), { created: 0, updated: 0, skipped: 4 });
});

test("formas (armaduras, formas alternativas, transformações) entram na pasta Formas, com o que concedem", async () => {
  reset();
  const form = {
    type: "form",
    name: "Armadura de Teste",
    folder: "Armaduras de Batalha/Perfil do Tony",
    system: {
      kind: "suit",
      rank: { mode: "set", value: 4 },
      changes: [{ key: "system.health.max", type: "add", value: "20", priority: null }],
      powers: [{ name: "Flight 2" }, { name: "Elemental Blast", note: "Energy" }],
      traits: [{ name: "Tech Reliance" }],
      tags: [{ name: "Extreme Appearance", note: "Flashy" }],
    },
  };
  assert.ok(ITEM_TYPES.includes("form"));
  const parsed = parseContent(pack([form]));
  assert.equal(parsed.skipped, 0);
  assert.deepEqual(await importItems(parsed.items), { created: 1, updated: 0, skipped: 0 });

  const item = game.items.find((i) => i.name === "Armadura de Teste");
  assert.equal(item.type, "form");
  assert.equal(item.system.kind, "suit");
  assert.equal(item.system.active, false);
  assert.deepEqual(item.system.rank.toObject?.() ?? item.system.rank, { mode: "set", value: 4 });
  assert.equal(item.system.powers.length, 2);
  assert.equal(item.folder.name, "Perfil do Tony");
  assert.equal(item.folder.folder.name, "Armaduras de Batalha");
  assert.equal(item.folder.folder.folder.name, "Formas");
  assert.equal(item.folder.folder.folder.folder.name, "Conteúdo MMRPG");
});

test("o fluxo completo pergunta antes, importa e avisa o resultado", async () => {
  reset();
  const result = await importContent({ file: file(pack(mini), "meu-grupo.json") });
  assert.deepEqual(result, { created: 3, updated: 0, skipped: 0 });
  assert.equal(sys.dialogs.length, 1);
  assert.match(sys.dialogs[0].content, /Importar 3 itens de "meu-grupo\.json"/);
  assert.deepEqual(sys.notices.info, ["Importando conteúdo... pode levar um instante.", "Importação concluída: 3 criados, 0 completados, 0 sem mudança."]);
});

test("se o Narrador recusar, nada é criado", async () => {
  reset();
  sys.dialogAnswer.value = false;
  assert.equal(await importContent({ file: file(pack(mini)) }), null);
  assert.equal(game.items.size, 0);
  assert.equal(game.folders.size, 0);
});

test("arquivo ruim mostra erro e não pergunta nada", async () => {
  reset();
  assert.equal(await importContent({ file: file("isto não é json") }), null);
  assert.equal(sys.dialogs.length, 0);
  assert.equal(sys.notices.error.length, 1);
  assert.match(sys.notices.error[0], /Não foi possível ler o arquivo/);

  assert.equal(await importContent({ file: file(JSON.stringify({ format: "x", items: [] })) }), null);
  assert.equal(sys.notices.error.at(-1), "Este arquivo não é um arquivo de conteúdo deste sistema.");
});

test("só o Narrador importa", async () => {
  reset();
  game.user.isGM = false;
  try {
    assert.equal(await importContent({ file: file(pack(mini)) }), null);
    assert.deepEqual(sys.notices.warn, ["Só o Narrador pode importar conteúdo."]);
    assert.equal(game.items.size, 0);
  } finally {
    game.user.isGM = true;
  }
});

test("o nome do arquivo é escapado na pergunta", async () => {
  reset();
  await importContent({ file: file(pack(mini), '<img src=x onerror="alert(1)">.json') });
  assert.ok(!sys.dialogs[0].content.includes("<img"));
});

/* -------------------------------------------- */
/*  Botão na aba Itens                          */
/* -------------------------------------------- */

function fakeDirectory({ withActions = true } = {}) {
  const made = [];
  globalThis.document = {
    createElement: () => {
      const el = {
        classList: { list: [], add(c) { this.list.push(c); } },
        innerHTML: "",
        listeners: {},
        addEventListener(type, fn) { this.listeners[type] = fn; },
        set type(v) { this._type = v; },
      };
      made.push(el);
      return el;
    },
  };
  const actions = { children: [], append(el) { this.children.push(el); } };
  const root = {
    querySelector: (selector) => {
      if (selector === ".mmrpg-import") return actions.children.find((c) => c.classList.list.includes("mmrpg-import")) ?? null;
      if (selector === ".header-actions") return withActions ? actions : null;
      return null;
    },
    prepend(el) { actions.children.unshift(el); },
  };
  return { root, actions, made };
}

test("o Narrador vê o botão de importar e ele não aparece duas vezes", () => {
  const { root, actions } = fakeDirectory();
  addImportButton({}, root);
  addImportButton({}, root);
  assert.equal(actions.children.length, 1);
  assert.match(actions.children[0].innerHTML, /Importar conteúdo/);
  assert.ok(actions.children[0].classList.list.includes("mmrpg-import"));
});

test("jogadores não veem o botão", () => {
  const { root, actions } = fakeDirectory();
  game.user.isGM = false;
  try {
    addImportButton({}, root);
    assert.equal(actions.children.length, 0);
  } finally {
    game.user.isGM = true;
  }
});

test("sem a área de ações conhecida o botão ainda entra na janela", () => {
  const { root, actions } = fakeDirectory({ withActions: false });
  addImportButton({}, root);
  assert.equal(actions.children.length, 1);
});

/* -------------------------------------------- */
/*  Origens e ocupações com notas               */
/* -------------------------------------------- */

test("a nota da concessão entra no nome do item criado", async () => {
  reset();
  game.items.set("w1", new CONFIG.Item.documentClass({ name: "Connections", type: "trait", system: { description: "<p>contatos</p>", multiple: true } }));
  const actor = sampleCharacter();
  const sheet = new MarvelMultiverseCharacterSheet(actor);
  await sheet._grantItems([{ name: "Connections", note: "Criminal" }, { name: "Connections", note: "Police" }, { name: "Fearless" }], "trait");
  const names = actor.items.contents.map((i) => i.name).sort();
  assert.deepEqual(names, ["Connections (Criminal)", "Connections (Police)", "Fearless"]);
  assert.equal(actor.items.find((i) => i.name === "Connections (Police)").system.description, "<p>contatos</p>");
});

test("soltar a mesma origem de novo não repete as concessões com nota", async () => {
  reset();
  const actor = sampleCharacter();
  const sheet = new MarvelMultiverseCharacterSheet(actor);
  const origin = { name: "Vampiro", type: "origin", system: { traits: [{ name: "Weakness", note: "Silver/Wood" }] } };
  await sheet._onDropItemCreate(structuredClone(origin), {});
  await sheet._onDropItemCreate(structuredClone(origin), {});
  assert.deepEqual(actor.items.contents.map((i) => i.name).sort(), ["Vampiro", "Weakness (Silver/Wood)"]);
});

test("a ficha da origem mostra as concessões com a nota", () => {
  const item = new CONFIG.Item.documentClass({
    name: "Vampiro",
    type: "origin",
    system: { traits: [{ name: "Weakness", note: "Silver" }, { name: "Monster" }], tags: ["Deceased"] },
  });
  const sheet = new MarvelMultiverseItemSheet(item);
  const context = sheet.getData();
  const byKey = Object.fromEntries(context.grants.map((g) => [g.key, g.text]));
  assert.equal(byKey.traits, "Weakness (Silver), Monster");
  assert.equal(byKey.tags, "Deceased");
  assert.equal(byKey.powers, undefined);
});

/* -------------------------------------------- */
/*  Conteúdo real do grupo (só roda onde o arquivo existe)  */
/* -------------------------------------------- */

const REAL = process.env.MMRPG_CONTEUDO ?? new URL("../../mmrpg-privado/conteudo-mmrpg.privado.json", import.meta.url).pathname;
const hasReal = existsSync(REAL);

test("o conteúdo privado do grupo é aceito pelo sistema", { skip: !hasReal && "arquivo privado não está nesta máquina" }, async () => {
  reset();
  const text = readFileSync(REAL, "utf8");
  const parsed = parseContent(text);
  assert.equal(parsed.skipped, 0, "nenhum item inválido");
  assert.ok(parsed.items.every((i) => ITEM_TYPES.includes(i.type)));

  const cfg = CONFIG.MARVEL_MULTIVERSE;
  const setLabels = new Set(Object.values(cfg.powersets).map((s) => s.label));
  const abilities = new Set(Object.keys(cfg.abilities));

  // Cada item vira um documento válido.
  for (const entry of parsed.items) {
    const doc = new CONFIG.Item.documentClass({ name: entry.name, type: entry.type, system: entry.system });
    assert.equal(doc.name, entry.name);
    if (entry.type === "power") {
      // Alguns poderes pertencem a dois conjuntos ("Martial Arts, Super-Strength").
      for (const part of doc.system.powerSet.split(",").map((p) => p.trim())) {
        assert.ok(setLabels.has(part), `${entry.name}: conjunto ${doc.system.powerSet}`);
      }
      if (doc.system.ability) assert.ok(abilities.has(doc.system.ability), `${entry.name}: atributo ${doc.system.ability}`);
      if (doc.system.attackTarget) assert.ok(abilities.has(doc.system.attackTarget), `${entry.name}: alvo ${doc.system.attackTarget}`);
      if (doc.system.damageType) assert.ok(doc.system.damageType in cfg.damageTypes, `${entry.name}: dano ${doc.system.damageType}`);
      assert.ok(["", "ranged", "close"].includes(doc.system.attackKind), entry.name);
      assert.ok(["", "edge", "trouble", "normal"].includes(doc.system.attackEdgeMode), entry.name);
    }
  }

  // Tudo o que origens e ocupações concedem existe no arquivo (senão a ficha criaria um item vazio).
  const have = new Set(parsed.items.map((i) => `${i.type}:${i.name}`));
  const missing = [];
  for (const entry of parsed.items.filter((i) => ["origin", "occupation"].includes(i.type))) {
    for (const [field, type] of [["tags", "tag"], ["traits", "trait"], ["powers", "power"]]) {
      for (const grant of entry.system[field] ?? []) {
        if (!have.has(`${type}:${grant.name}`)) missing.push(`${entry.name} -> ${type}:${grant.name}`);
      }
    }
  }
  assert.deepEqual(missing, [], "concessões sem item correspondente");

  // Formas: o que concedem existe no arquivo, salvo itens que o resumo do grupo não traz.
  const KNOWN_ABSENT = new Set(["power:Salvation", "power:Summonable", "power:Mysterium", "power:Iconic Item", "power:Warp Portal", "trait:Symbiotic Spider-Blinder"]);
  const forms = parsed.items.filter((i) => i.type === "form");
  // O arquivo completo do livro não traz formas; o arquivo do grupo, se for este, traz.
  const absent = new Set();
  for (const entry of forms) {
    for (const [field, type] of [["tags", "tag"], ["traits", "trait"], ["powers", "power"]]) {
      for (const grant of entry.system[field] ?? []) {
        if (!have.has(`${type}:${grant.name}`) && !KNOWN_ABSENT.has(`${type}:${grant.name}`)) absent.add(`${entry.name} -> ${type}:${grant.name}`);
      }
    }
  }
  assert.deepEqual([...absent], [], "formas concedem itens que não existem no arquivo");

  // Nomes não se repetem dentro do mesmo tipo.
  const seen = new Set();
  for (const i of parsed.items) {
    const key = `${i.type}:${i.name}:${i.folder}`;
    assert.ok(!seen.has(key), `repetido: ${key}`);
    seen.add(key);
  }

  // E a importação inteira funciona de ponta a ponta.
  const result = await importItems(parsed.items);
  assert.equal(result.created, parsed.items.length);
  assert.equal(game.items.size, parsed.items.length);

  // Cada forma liga e desliga numa ficha sem erro, e desligar devolve o personagem ao que era.
  const hero = sampleCharacter();
  const formKinds = new Set();
  for (const entry of forms) {
    const [form] = await hero.createEmbeddedDocuments("Item", [{ name: entry.name, type: "form", system: structuredClone(entry.system) }]);
    formKinds.add(form.system.kind);
    assert.ok(["suit", "alternate", "transformation"].includes(form.system.kind), `${entry.name}: categoria ${form.system.kind}`);
    assert.ok(["none", "set", "add"].includes(form.system.rank.mode), `${entry.name}: Rank ${form.system.rank.mode}`);

    const rankBefore = hero.system.attributes.rank.value;
    assert.equal(await hero.setFormActive(form, true, { announce: false }), true, entry.name);
    assert.equal(form.system.active, true);
    if (form.system.rank.mode === "set") assert.ok(hero.system.attributes.rank.value >= form.system.rank.value, `${entry.name}: Rank`);
    if (form.system.rank.mode === "add") assert.equal(hero.system.attributes.rank.value, rankBefore + form.system.rank.value, `${entry.name}: Rank somado`);
    for (const change of form.system.changes) assert.notEqual(foundry.utils.getProperty(hero, change.key), undefined, `${entry.name}: ${change.key}`);

    await hero.setFormActive(form, false, { announce: false });
    assert.equal(hero.system.attributes.rank.value, rankBefore, `${entry.name}: Rank volta`);
    assert.equal(hero.effects.size, 0, `${entry.name}: efeito sai`);
    assert.deepEqual([...new Set(hero.items.map((i) => i.type))], ["form"], `${entry.name}: concessões saem`);
    await hero.deleteEmbeddedDocuments("Item", [form.id]);
  }
  if (forms.length) assert.deepEqual([...formKinds].sort(), ["alternate", "suit", "transformation"], "as três categorias aparecem no conteúdo");

  // Soltar uma origem com concessões numa ficha cria tudo com o texto do conteúdo importado.
  const vampire = game.items.find((i) => i.type === "origin" && i.name === "Monstrous: Vampire");
  if (vampire) {
    const actor = sampleCharacter();
    const sheet = new MarvelMultiverseCharacterSheet(actor);
    await sheet._onDropItemCreate(vampire.toObject ? vampire.toObject() : { name: vampire.name, type: "origin", system: vampire.system }, {});
    const created = actor.items.contents.map((i) => `${i.type}:${i.name}`);
    assert.ok(created.includes("trait:Weakness (Silver/Wood)"), created.join(", "));
    const weakness = actor.items.find((i) => i.name === "Weakness (Silver/Wood)");
    assert.ok(weakness.system.description.length > 20, "veio com a descrição do conteúdo");
  }
});

/* -------------------------------------------- */
/*  Fichas prontas (personagens)                */
/* -------------------------------------------- */

const { importActors, actorItems, uploadAssets, ACTOR_TYPES } = await import("../module/helpers/importer.mjs");

const hero = (extra = {}) => ({
  type: "character",
  name: "Abomination (Emil Blonsky)",
  folder: "Livro Básico/Vilões",
  system: { attributes: { rank: { value: 5 } }, abilities: { mle: { value: 8 }, res: { value: 8 } }, heroic: false, freeEdit: true },
  items: [
    { type: "power", name: "Mighty 3" },
    { type: "trait", name: "Connections: Espionage", from: "Connections" },
    { type: "power", name: "Elemental Blast", system: { element: "fire", isElemental: true } },
    { type: "tag", name: "Tag Que Não Existe" },
  ],
  ...extra,
});

function resetActors() {
  reset();
  game.actors.clear();
  game.packs.clear();
  const store = foundry.applications.apps.FilePicker.implementation.storage;
  store.dirs = new Set([""]);
  store.files.clear();
  store.failUpload = false;
}

/** O compêndio das fichas e o caminho de pastas (dentro dele) de um personagem. */
const fichasPack = () => game.packs.get("world.mmrpg-fichas-prontas");
function folderChain(doc) {
  const chain = [];
  for (let f = doc.folder; f; f = f.folder) chain.unshift(f.name);
  return chain;
}

test("arquivo com personagens: só personagens também vale, e cada personagem e item é conferido", () => {
  const { items, actors, skipped } = parseContent(
    JSON.stringify({
      format: CONTENT_FORMAT,
      version: 3,
      actors: [
        hero(),
        { type: "vehicle", name: "Quinjet" },
        { type: "character", name: "" },
        { type: "npc", name: "Capanga", system: [] },
        { type: "npc", name: "Agente", items: [{ type: "power", name: "Mighty 1" }, { type: "carro", name: "x" }, { type: "tag" }, null] },
      ],
    })
  );
  assert.equal(items.length, 0);
  assert.deepEqual(ACTOR_TYPES, ["character", "npc"]);
  assert.deepEqual(actors.map((a) => [a.type, a.name]), [["character", "Abomination (Emil Blonsky)"], ["npc", "Agente"]]);
  assert.equal(skipped, 3, "tipo desconhecido, sem nome e sistema que não é objeto");
  assert.deepEqual(actors[1].items, [{ type: "power", name: "Mighty 1", from: "", system: {} }], "itens sem tipo ou nome válidos saem");
  assert.equal(actors[0].items[1].from, "Connections");
  assert.throws(() => parseContent(JSON.stringify({ format: CONTENT_FORMAT, actors: [] })), (err) => err.i18n === "MARVEL_MULTIVERSE.Import.Empty");
});

test("arquivo com personagens: dos itens, só a marca de concessão passa (e só um nome simples)", () => {
  const { actors } = parseContent(
    JSON.stringify({
      format: CONTENT_FORMAT,
      version: 3,
      actors: [
        {
          type: "character",
          name: "Cable",
          items: [
            { type: "power", name: "Blink", flags: { mmrpg: { granted: "item" }, outro: { x: 1 } } },
            { type: "power", name: "Teleport 2", flags: { mmrpg: { granted: "<script>" } } },
            { type: "power", name: "Mighty 1" },
          ],
        },
      ],
    })
  );
  assert.deepEqual(actors[0].items[0].flags, { mmrpg: { granted: "item" } });
  assert.equal(actors[0].items[1].flags, undefined);
  assert.equal(actors[0].items[2].flags, undefined);
});

test("importar fichas prontas: vão para o compêndio Fichas prontas (pasta MMRPG Content), com as pastas coloridas do livro, itens copiados do mundo e sem duplicar", async () => {
  resetActors();
  const make = async (type, name, system) => Item.create({ type, name, system });
  await make("power", "Mighty 3", { powerSet: "Basic", effect: "Dano com Melee +3." });
  await make("trait", "Connections", { description: "Conhece gente." });
  await make("power", "Elemental Blast", { powerSet: "Elemental Control", effect: "Rajada." });

  const result = await importActors([hero()], { folderColors: { "Livro Básico": "#b3121f" } });
  assert.deepEqual(result, { created: 1, skipped: 0, missing: 1, pack: "world.mmrpg-fichas-prontas" });
  const pack = fichasPack();
  assert.ok(pack, "o compêndio foi criado");
  assert.equal(pack.documentName, "Actor");
  assert.equal(pack.title, "Fichas prontas");
  assert.equal(pack.folder?.name, "MMRPG Content", "na pasta de compêndios do conteúdo, como no vídeo");
  assert.equal(pack.folder?.type, "Compendium");
  assert.equal(game.actors.size, 0, "nada na aba Personagens");
  const actor = pack.docs.find((a) => a.name === "Abomination (Emil Blonsky)");
  assert.ok(actor);
  assert.deepEqual(folderChain(actor), ["Livro Básico", "Vilões"], "pastas do livro dentro do compêndio");
  assert.equal(actor.folder.folder.color, "#b3121f", "a pasta do livro tem a cor do arquivo");
  assert.equal(actor.system.attributes.rank.value, 5);
  assert.equal(actor.system.abilities.mle.value, 8);
  assert.equal(actor.system.freeEdit, true, "ficha pronta não trava no Construtor");
  const byName = (n) => actor.items.find((i) => i.name === n);
  assert.equal(byName("Mighty 3").system.effect, "Dano com Melee +3.", "o poder vem com o texto do mundo");
  assert.equal(byName("Connections: Espionage").system.description, "Conhece gente.", "nome com nota copia o item base");
  assert.equal(byName("Elemental Blast").system.element, "fire", "o elemento da ficha entra por cima do item do mundo");
  assert.equal(byName("Elemental Blast").system.effect, "Rajada.");
  assert.ok(byName("Tag Que Não Existe"), "o que o mundo não tem vira item só com o nome");
  assert.equal(game.items.contents.length, 3, "os itens do mundo não mudam");

  pack.locked = true;
  const again = await importActors([hero()]);
  assert.deepEqual(again, { created: 0, skipped: 1, missing: 0, pack: "world.mmrpg-fichas-prontas" }, "na mesma pasta, não cria de novo");
  assert.equal(pack.locked, false, "o compêndio trancado é destrancado para receber as fichas");
  assert.equal(pack.docs.filter((a) => a.name === "Abomination (Emil Blonsky)").length, 1);
  assert.equal(game.folders.filter((f) => f.type === "Compendium").length, 1, "a pasta MMRPG Content não se repete");
});

test("sem compêndios (Foundry antigo), as fichas vão para a pasta Fichas prontas da aba Personagens", async () => {
  resetActors();
  await Item.create({ type: "power", name: "Mighty 3", system: {} });
  const packs = game.packs;
  delete game.packs;
  try {
    const result = await importActors([hero()]);
    assert.equal(result.pack, null);
    assert.equal(result.created, 1);
    const actor = game.actors.find((a) => a.name === "Abomination (Emil Blonsky)");
    assert.deepEqual(folderChain(actor), ["Fichas prontas", "Livro Básico", "Vilões"]);
  } finally {
    game.packs = packs;
  }
});

test("imagens no arquivo: conferidas, enviadas para mmrpg-fichas-prontas e usadas no retrato e no token", async () => {
  resetActors();
  const png = "data:image/png;base64,iVBORw0KGgo=";
  const parsed = parseContent(
    JSON.stringify({
      format: CONTENT_FORMAT,
      version: 3,
      assets: {
        "core/abomination.png": png,
        "../fora.png": png,
        "core/script.js": png,
        "core/nao-e-imagem.webp": "data:text/html;base64,PGI+",
      },
      folderColors: { "Livro Básico": "#b3121f", Ruim: "vermelho" },
      actors: [hero({ img: "core/abomination.png" })],
    })
  );
  assert.deepEqual(Object.keys(parsed.assets), ["core/abomination.png"], "só nomes de imagem simples, sem subir pasta, e só data URL de imagem");
  assert.equal(parsed.skipped, 3);
  assert.deepEqual(parsed.folderColors, { "Livro Básico": "#b3121f" });

  const sent = await uploadAssets(parsed.assets);
  assert.deepEqual([sent.uploaded, sent.existing, sent.failed], [1, 0, 0]);
  assert.equal(sent.paths.get("core/abomination.png"), "mmrpg-fichas-prontas/core/abomination.png");
  const store = foundry.applications.apps.FilePicker.implementation.storage;
  assert.ok(store.files.has("mmrpg-fichas-prontas/core/abomination.png"));
  assert.equal(store.files.get("mmrpg-fichas-prontas/core/abomination.png").type, "image/png");
  const twice = await uploadAssets(parsed.assets);
  assert.deepEqual([twice.uploaded, twice.existing], [0, 1], "a imagem que já está lá não sobe de novo");

  await importActors(parsed.actors, { images: sent.paths });
  const actor = fichasPack().docs.contents[0];
  assert.equal(actor.img, "mmrpg-fichas-prontas/core/abomination.png");
  assert.equal(actor.prototypeToken.texture.src, "mmrpg-fichas-prontas/core/abomination.png", "o token usa o mesmo retrato");
});

test("imagem que não sobe não impede a ficha: fica a imagem padrão e o aviso diz quantas faltaram", async () => {
  resetActors();
  foundry.applications.apps.FilePicker.implementation.storage.failUpload = true;
  const text = JSON.stringify({
    format: CONTENT_FORMAT,
    version: 3,
    assets: { "core/abomination.png": "data:image/png;base64,iVBORw0KGgo=" },
    actors: [hero({ img: "core/abomination.png" })],
  });
  const result = await importContent({ file: file(text, "fichas.json") });
  assert.deepEqual(result.images, { uploaded: 0, existing: 0, failed: 1 });
  const actor = fichasPack().docs.contents[0];
  assert.ok(actor, "a ficha foi criada");
  assert.notEqual(actor.img, "core/abomination.png", "não aponta para uma imagem que não existe");
  assert.match(sys.notices.warn.join(" "), /1 imagens não foram enviadas/);
  assert.match(sys.notices.info.join(" "), /Enviando 1 imagens/);
  assert.deepEqual([...sys.missingKeys], []);
});

test("actorItems: nome exato primeiro, depois o item base; maiúsculas não importam", () => {
  const index = new Map([
    ["power\u0000mighty 1", { toObject: () => ({ _id: "x", name: "Mighty 1", type: "power", folder: "f", sort: 5, system: { effect: "a" } }) }],
    ["tag\u0000enemy", { toObject: () => ({ _id: "y", name: "Enemy", type: "tag", system: { description: "b" } }) }],
  ]);
  const { data, missing } = actorItems(
    [
      { type: "power", name: "MIGHTY 1", from: "", system: {} },
      { type: "tag", name: "Enemy: Killmonger", from: "Enemy", system: {} },
      { type: "power", name: "Voo", from: "", system: { minRank: 1 } },
    ],
    index
  );
  assert.deepEqual(data[0], { name: "MIGHTY 1", type: "power", system: { effect: "a" } }, "sem id, pasta nem ordem do item do mundo");
  assert.equal(data[1].name, "Enemy: Killmonger");
  assert.equal(data[1].system.description, "b");
  assert.deepEqual(missing, ["power: Voo"]);
  assert.equal(data[2].system.minRank, 1);
});

test("importar um arquivo com itens e personagens: os itens primeiro, e as fichas copiam o que acabou de entrar", async () => {
  resetActors();
  const text = JSON.stringify({
    format: CONTENT_FORMAT,
    version: 3,
    items: [
      { type: "power", name: "Mighty 3", system: { effect: "Forte." } },
      { type: "trait", name: "Connections" },
      { type: "power", name: "Elemental Blast" },
      { type: "tag", name: "Tag Que Não Existe" },
    ],
    actors: [hero()],
  });
  const result = await importContent({ file: file(text, "fichas.json") });
  assert.equal(result.created, 4);
  assert.deepEqual(result.actors, { created: 1, skipped: 0, missing: 0, pack: "world.mmrpg-fichas-prontas" });
  assert.match(sys.dialogs.at(-1).content, /Importar 4 itens[^<]*<br><br>Criar 1 personagens de "fichas\.json" no compêndio "Fichas prontas"/);
  assert.equal(fichasPack().docs.contents[0].items.find((i) => i.name === "Mighty 3").system.effect, "Forte.");
  assert.match(sys.notices.info.at(-1), /Fichas prontas: 1 personagens criados no compêndio "Fichas prontas"/);
  assert.deepEqual([...sys.missingKeys], []);
});

test("o botão Importar conteúdo também aparece na aba Personagens", () => {
  const hook = readFileSync(new URL("../mmrpg.mjs", import.meta.url), "utf8");
  assert.match(hook, /renderActorDirectory[\s\S]{0,200}addImportButton\(app, html\)/);
});

test("ficha pronta de tamanho Grande chega com o efeito de tamanho (Defesas -1, Corrida +1), como se o tamanho fosse escolhido na ficha", async () => {
  resetActors();
  await Item.create({ type: "power", name: "Mighty 3", system: {} });
  const big = hero({ system: { ...hero().system, size: "big", abilities: { mle: { value: 8 }, agl: { value: 3 }, res: { value: 8 } } } });
  const average = hero({ name: "Médio", system: { ...hero().system, size: "average" } });
  await importActors([big, average]);
  const pack = fichasPack();
  const abom = pack.docs.find((a) => a.name === "Abomination (Emil Blonsky)");
  const [effect] = abom.effects.contents;
  assert.ok(effect, "o efeito de tamanho foi criado");
  assert.equal(effect.flags.mmrpg.sizeEffect, "big", "com a marca que a ficha usa para trocar o tamanho depois");
  abom.prepareData();
  assert.equal(abom.system.abilities.mle.defense, 17, "Corpo a Corpo 8: 18 - 1 (como no livro)");
  assert.equal(abom.system.abilities.agl.defense, 12, "Agilidade 3: 13 - 1");
  assert.equal(pack.docs.find((a) => a.name === "Médio").effects.size, 0, "Médio não ganha efeito");
});
