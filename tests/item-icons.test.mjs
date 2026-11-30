/**
 * Ícones padrão dos itens: a regra de escolha, os arquivos, onde entram (item novo, importação,
 * botão, ficha) e os créditos. Roda sobre o Foundry simulado; não substitui testar no Foundry.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { loadSystem } from "./support/load-system.mjs";
import { renderTemplate, ROOT } from "./support/foundry-stub.mjs";

const sys = await loadSystem();
const { MarvelMultiverseCharacterSheet, MarvelMultiverseItemSheet } = sys.sheets;
const icons = await import("../module/helpers/item-icons.mjs");
const { applyDefaultIcons, planDefaultIcons, addIconsButton } = await import("../module/helpers/item-icons-apply.mjs");
const { importItems, parseContent, contentIcon, CONTENT_FORMAT } = await import("../module/helpers/importer.mjs");

const { ICON_ROOT, defaultIconFor, itemImage, isUnsetImage, isSystemIcon, slug, folderNamesOf } = icons;

/** Caminho do sistema (`systems/mmrpg/icons/...`) -> arquivo no disco. */
const onDisk = (path) => `${ROOT}/${path.replace("systems/mmrpg/", "")}`;

function reset() {
  game.items.clear();
  game.folders.clear();
  sys.notices.info.length = 0;
  sys.notices.error.length = 0;
  sys.notices.warn.length = 0;
}

const world = (data) => {
  const item = new CONFIG.Item.documentClass(data);
  game.items.set(item.id, item);
  return item;
};

/* -------------------------------------------- */
/*  Regra de escolha                            */
/* -------------------------------------------- */

test("cada tipo de item tem o seu ícone", () => {
  const types = ["power", "trait", "tag", "origin", "occupation", "weapon", "item", "form"];
  const paths = types.map((type) => defaultIconFor({ type }));
  assert.equal(new Set(paths).size, types.length, "um ícone diferente por tipo");
  assert.equal(defaultIconFor({ type: "power" }), `${ICON_ROOT}/padrao/poder.svg`);
  assert.equal(defaultIconFor({ type: "trait" }), `${ICON_ROOT}/padrao/traco.svg`);
  assert.equal(defaultIconFor({ type: "weapon" }), `${ICON_ROOT}/padrao/arma.svg`);
  assert.equal(defaultIconFor({ type: "form" }), `${ICON_ROOT}/padrao/forma.svg`);
});

test("tipo desconhecido cai no ícone de equipamento", () => {
  assert.equal(defaultIconFor({ type: "coisa" }), `${ICON_ROOT}/padrao/equipamento.svg`);
  assert.equal(defaultIconFor({}), `${ICON_ROOT}/padrao/equipamento.svg`);
});

test("o poder usa o ícone do conjunto, e o primeiro conjunto vale quando há vários", () => {
  assert.equal(defaultIconFor({ type: "power", powerSet: "Telepathy" }), `${ICON_ROOT}/conjuntos/telepathy.svg`);
  assert.equal(defaultIconFor({ type: "power", powerSet: "Spider-Powers" }), `${ICON_ROOT}/conjuntos/spider-powers.svg`);
  assert.equal(defaultIconFor({ type: "power", powerSet: "Magic, Telepathy" }), `${ICON_ROOT}/conjuntos/magic.svg`);
  assert.equal(defaultIconFor({ type: "power", powerSet: "Itens Icônicos" }), `${ICON_ROOT}/conjuntos/poderes-de-item-iconico.svg`);
});

test("conjunto inventado ou vazio cai no ícone de poder", () => {
  assert.equal(defaultIconFor({ type: "power", powerSet: "Conjunto Inventado" }), `${ICON_ROOT}/padrao/poder.svg`);
  assert.equal(defaultIconFor({ type: "power", powerSet: "" }), `${ICON_ROOT}/padrao/poder.svg`);
});

test("item do compêndio usa o ícone da categoria pela pasta, da mais próxima para a raiz", () => {
  assert.equal(defaultIconFor({ type: "item", folderNames: ["Regras", "Itens", "Conteúdo MMRPG"] }), `${ICON_ROOT}/categorias/regras.svg`);
  assert.equal(defaultIconFor({ type: "item", folderNames: ["Façanhas (Stunts)", "Itens"] }), `${ICON_ROOT}/categorias/facanhas-stunts.svg`);
  assert.equal(defaultIconFor({ type: "item", folderNames: ["Sedes (Headquarters)"] }), `${ICON_ROOT}/categorias/sedes-headquarters.svg`);
  assert.equal(defaultIconFor({ type: "item", folderNames: ["Vehicles"] }), `${ICON_ROOT}/categorias/veiculos.svg`);
  // a pasta mais próxima ganha da mais distante
  assert.equal(defaultIconFor({ type: "item", folderNames: ["Condições", "Regras"] }), `${ICON_ROOT}/categorias/condicoes.svg`);
});

test("item sem pasta conhecida, e tipos que não têm categoria, ficam com o ícone do tipo", () => {
  assert.equal(defaultIconFor({ type: "item", folderNames: ["Minhas coisas"] }), `${ICON_ROOT}/padrao/equipamento.svg`);
  assert.equal(defaultIconFor({ type: "item", folderNames: ["Equipamentos"] }), `${ICON_ROOT}/padrao/equipamento.svg`);
  assert.equal(defaultIconFor({ type: "weapon", folderNames: ["Itens Icônicos"] }), `${ICON_ROOT}/padrao/arma.svg`);
  assert.equal(defaultIconFor({ type: "trait", folderNames: ["Sedes (Headquarters)"] }), `${ICON_ROOT}/padrao/traco.svg`);
});

test("slug tira acento, caixa e pontuação", () => {
  assert.equal(slug("Façanhas (Stunts)"), "facanhas-stunts");
  assert.equal(slug("  Manobras de Equipe "), "manobras-de-equipe");
  assert.equal(slug(null), "");
});

test("'sem imagem' é vazio ou a sacola do Foundry; ícone do sistema e imagem da pessoa contam como imagem", () => {
  assert.ok(isUnsetImage(undefined));
  assert.ok(isUnsetImage(null));
  assert.ok(isUnsetImage(""));
  assert.ok(isUnsetImage("icons/svg/item-bag.svg"));
  assert.ok(!isUnsetImage(`${ICON_ROOT}/padrao/poder.svg`));
  assert.ok(!isUnsetImage("imagens/poderes/soco.webp"));
  assert.ok(isSystemIcon(`${ICON_ROOT}/padrao/poder.svg`));
  assert.ok(!isSystemIcon("imagens/poderes/soco.webp"));
});

test("a imagem do próprio item tem prioridade sobre qualquer ícone padrão", () => {
  assert.equal(itemImage({ type: "power", img: "imagens/poderes/soco.webp", system: { powerSet: "Magic" } }), "imagens/poderes/soco.webp");
  assert.equal(itemImage({ type: "power", img: null, system: { powerSet: "Magic" } }), `${ICON_ROOT}/conjuntos/magic.svg`);
  assert.equal(itemImage({ type: "tag", img: "icons/svg/item-bag.svg" }), `${ICON_ROOT}/padrao/tag.svg`);
});

test("os nomes das pastas sobem até a raiz e um laço não trava", () => {
  game.folders.clear();
  const root = new Folder({ name: "Raiz", type: "Item" });
  game.folders.set(root.id, root);
  const mid = new Folder({ name: "Meio", type: "Item", folder: root.id });
  game.folders.set(mid.id, mid);
  const leaf = new Folder({ name: "Folha", type: "Item", folder: mid.id });
  game.folders.set(leaf.id, leaf);
  assert.deepEqual(folderNamesOf(leaf), ["Folha", "Meio", "Raiz"]);
  assert.deepEqual(folderNamesOf(leaf.id), ["Folha", "Meio", "Raiz"]);
  assert.deepEqual(folderNamesOf(null), []);
  root.folder = leaf; // laço
  assert.deepEqual(folderNamesOf(leaf), ["Folha", "Meio", "Raiz"]);
  game.folders.clear();
});

/* -------------------------------------------- */
/*  Os arquivos                                 */
/* -------------------------------------------- */

test("todo ícone que a regra pode devolver existe, é um SVG simples e é pequeno", () => {
  const wanted = new Set();
  for (const file of Object.values(icons.TYPE_ICONS)) wanted.add(icons.iconPath("padrao", file));
  for (const key of icons.POWER_SET_ICONS) wanted.add(icons.iconPath("conjuntos", key));
  for (const file of Object.values(icons.CATEGORY_ICONS)) wanted.add(icons.iconPath("categorias", file));
  assert.equal(wanted.size, 8 + 27 + 11);
  for (const path of wanted) {
    const file = onDisk(path);
    assert.ok(existsSync(file), `falta ${path}`);
    const svg = readFileSync(file, "utf8");
    assert.match(svg, /^<svg [^>]*viewBox="0 0 64 64"/, path);
    assert.doesNotMatch(svg, /<script|onload|onclick|href=|<image|<foreignObject/i, `${path} tem algo além de desenho`);
    assert.ok(statSync(file).size < 12000, `${path} grande demais`);
  }
});

test("não sobra ícone sem uso na pasta", () => {
  const used = new Set();
  for (const file of Object.values(icons.TYPE_ICONS)) used.add(`padrao/${file}.svg`);
  for (const key of icons.POWER_SET_ICONS) used.add(`conjuntos/${key}.svg`);
  for (const file of Object.values(icons.CATEGORY_ICONS)) used.add(`categorias/${file}.svg`);
  const base = `${ROOT}/icons/default`;
  for (const dir of readdirSync(base)) {
    for (const name of readdirSync(`${base}/${dir}`)) assert.ok(used.has(`${dir}/${name}`), `${dir}/${name} não é usado`);
  }
});

test("todo conjunto de poderes do sistema tem ícone", () => {
  for (const set of Object.values(sys.MARVEL_MULTIVERSE.powersets)) {
    assert.notEqual(defaultIconFor({ type: "power", powerSet: set.label }), `${ICON_ROOT}/padrao/poder.svg`, set.label);
  }
});

test("o NOTICE credita game-icons.net, a licença e cada artista dos ícones", () => {
  const notice = readFileSync(`${ROOT}/NOTICE`, "utf8");
  assert.match(notice, /game-icons\.net/);
  assert.match(notice, /CC BY 3\.0/);
  assert.match(notice, /creativecommons\.org\/licenses\/by\/3\.0/);
  for (const artist of ["Lorc", "Delapouite", "Lord Berandas", "Skoll", "Sbed", "DarkZaitzev"]) assert.ok(notice.includes(artist), artist);
  // cada arquivo de ícone aparece na lista de autoria
  const base = `${ROOT}/icons/default`;
  for (const dir of readdirSync(base)) {
    for (const name of readdirSync(`${base}/${dir}`)) assert.ok(notice.includes(`${dir}/${name}`), `${dir}/${name} sem crédito no NOTICE`);
  }
});

/* -------------------------------------------- */
/*  Item novo                                   */
/* -------------------------------------------- */

test("item novo sem imagem nasce com o ícone do tipo, do conjunto ou da categoria", async () => {
  reset();
  const folder = await Folder.create({ name: "Regras", type: "Item" });
  const power = await Item.create({ name: "Raio", type: "power", system: { powerSet: "Telekinesis" } });
  const trait = await Item.create({ name: "Durão", type: "trait" });
  const rule = await Item.create({ name: "Cobertura", type: "item", folder: folder.id });
  const gear = await Item.create({ name: "Corda", type: "item" });
  assert.equal(power.img, `${ICON_ROOT}/conjuntos/telekinesis.svg`);
  assert.equal(trait.img, `${ICON_ROOT}/padrao/traco.svg`);
  assert.equal(rule.img, `${ICON_ROOT}/categorias/regras.svg`);
  assert.equal(gear.img, `${ICON_ROOT}/padrao/equipamento.svg`);
});

test("item novo com imagem escolhida não é mexido, nem o que já traz um ícone do sistema", async () => {
  reset();
  const own = await Item.create({ name: "Soco", type: "power", img: "imagens/poderes/soco.webp", system: { powerSet: "Basic" } });
  assert.equal(own.img, "imagens/poderes/soco.webp");
  const icon = `${ICON_ROOT}/categorias/regras.svg`;
  const copy = await Item.create({ name: "Cobertura", type: "item", img: icon });
  assert.equal(copy.img, icon, "a cópia numa ficha mantém o ícone da categoria");
});

test("item criado dentro de uma ficha também recebe o ícone", async () => {
  reset();
  const actor = new CONFIG.Actor.documentClass({ name: "Teste", type: "character" });
  const tag = await Item.create({ name: "Herói", type: "tag" }, { parent: actor });
  assert.equal(tag.img, `${ICON_ROOT}/padrao/tag.svg`);
});

/* -------------------------------------------- */
/*  Importação                                  */
/* -------------------------------------------- */

const pack = (items) => JSON.stringify({ format: CONTENT_FORMAT, version: 2, items });

test("a importação dá a cada item o ícone do conjunto ou da categoria, e a imagem do arquivo vale mais", async () => {
  reset();
  const items = [
    { type: "power", name: "Feitiço", folder: "Magic", system: { powerSet: "Magic" } },
    { type: "power", name: "Anel", folder: "Poderes de item icônico", system: { powerSet: "Itens Icônicos" } },
    { type: "item", name: "Cobertura", folder: "Regras", system: {} },
    { type: "item", name: "Moto", folder: "Veículos", system: {} },
    { type: "trait", name: "Durão", system: {} },
    { type: "tag", name: "Herói", img: "imagens/tags/heroi.webp", system: {} },
  ];
  await importItems(parseContent(pack(items)).items);
  const img = (name) => game.items.find((i) => i.name === name).img;
  assert.equal(img("Feitiço"), `${ICON_ROOT}/conjuntos/magic.svg`);
  assert.equal(img("Anel"), `${ICON_ROOT}/conjuntos/poderes-de-item-iconico.svg`);
  assert.equal(img("Cobertura"), `${ICON_ROOT}/categorias/regras.svg`);
  assert.equal(img("Moto"), `${ICON_ROOT}/categorias/veiculos.svg`);
  assert.equal(img("Durão"), `${ICON_ROOT}/padrao/traco.svg`);
  assert.equal(img("Herói"), "imagens/tags/heroi.webp");
});

test("contentIcon lê só o caminho de pastas do arquivo (a pasta mais funda primeiro)", () => {
  assert.equal(contentIcon({ type: "item", folder: "Itens Narrativos/Relíquias" }), `${ICON_ROOT}/categorias/itens-narrativos.svg`);
  assert.equal(contentIcon({ type: "item", folder: "Regras/Condições" }), `${ICON_ROOT}/categorias/condicoes.svg`);
  assert.equal(contentIcon({ type: "item" }), `${ICON_ROOT}/padrao/equipamento.svg`);
});

/* -------------------------------------------- */
/*  Botão "Aplicar ícones padrão"               */
/* -------------------------------------------- */

test("o plano só inclui itens sem imagem e escolhe o ícone certo para cada um", async () => {
  reset();
  const folder = await Folder.create({ name: "Ações", type: "Item" });
  const sem = world({ name: "Sem imagem", type: "power", img: "icons/svg/item-bag.svg", system: { powerSet: "Healing" } });
  const nula = world({ name: "Nula", type: "item", folder: folder.id });
  world({ name: "Minha", type: "power", img: "imagens/poderes/x.webp" });
  world({ name: "Já tem ícone", type: "tag", img: `${ICON_ROOT}/padrao/tag.svg` });
  const plan = planDefaultIcons(game.items);
  assert.deepEqual(
    plan.map((u) => [u._id, u.img]).sort(),
    [
      [sem.id, `${ICON_ROOT}/conjuntos/healing.svg`],
      [nula.id, `${ICON_ROOT}/categorias/acoes.svg`],
    ].sort()
  );
});

test("aplicar ícones muda só os itens sem imagem e conta o que fez", async () => {
  reset();
  const a = world({ name: "A", type: "trait" });
  const b = world({ name: "B", type: "weapon", img: "icons/svg/item-bag.svg" });
  const own = world({ name: "C", type: "tag", img: "imagens/tags/c.webp" });
  const result = await applyDefaultIcons();
  assert.deepEqual(result, { updated: 2 });
  assert.equal(a.img, `${ICON_ROOT}/padrao/traco.svg`);
  assert.equal(b.img, `${ICON_ROOT}/padrao/arma.svg`);
  assert.equal(own.img, "imagens/tags/c.webp");
  assert.match(sys.notices.info.at(-1), /2/);
  // segunda vez: nada a fazer
  assert.deepEqual(await applyDefaultIcons(), { updated: 0 });
});

test("só o Narrador aplica os ícones", async () => {
  reset();
  const item = world({ name: "A", type: "trait" });
  game.user.isGM = false;
  try {
    assert.equal(await applyDefaultIcons(), null);
    assert.ok(!item.img);
    assert.equal(sys.notices.warn.length, 1);
  } finally {
    game.user.isGM = true;
  }
});

test("a falha do banco de dados vira aviso de erro, sem travar", async () => {
  reset();
  world({ name: "A", type: "trait" });
  const original = Item.updateDocuments;
  Item.updateDocuments = async () => {
    throw new Error("banco fora");
  };
  const silence = console.error;
  console.error = () => {};
  try {
    assert.equal(await applyDefaultIcons(), null);
    assert.match(sys.notices.error.at(-1), /banco fora/);
  } finally {
    Item.updateDocuments = original;
    console.error = silence;
  }
});

function fakeDirectory() {
  globalThis.document = {
    createElement: () => ({
      classList: { list: [], add(c) { this.list.push(c); } },
      innerHTML: "",
      title: "",
      listeners: {},
      addEventListener(type, fn) { this.listeners[type] = fn; },
    }),
  };
  const actions = { children: [], append(el) { this.children.push(el); } };
  const root = {
    querySelector: (selector) => {
      if (selector === ".mmrpg-icons") return actions.children.find((c) => c.classList.list.includes("mmrpg-icons")) ?? null;
      if (selector === ".header-actions") return actions;
      return null;
    },
    prepend(el) { actions.children.unshift(el); },
  };
  return { root, actions };
}

test("o Narrador vê o botão uma vez só; jogador não vê; o clique aplica os ícones", async () => {
  reset();
  const { root, actions } = fakeDirectory();
  addIconsButton({}, root);
  addIconsButton({}, root);
  assert.equal(actions.children.length, 1);
  const button = actions.children[0];
  assert.match(button.innerHTML, /Aplicar ícones padrão/);
  assert.ok(button.title.length > 10);

  const item = world({ name: "A", type: "trait" });
  button.listeners.click({ preventDefault() {} });
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(item.img, `${ICON_ROOT}/padrao/traco.svg`);

  const other = fakeDirectory();
  game.user.isGM = false;
  try {
    addIconsButton({}, other.root);
    assert.equal(other.actions.children.length, 0);
  } finally {
    game.user.isGM = true;
  }
});

/* -------------------------------------------- */
/*  Ficha                                       */
/* -------------------------------------------- */

function sheetActor() {
  return new CONFIG.Actor.documentClass({
    name: "Teste",
    type: "character",
    system: { attributes: { rank: { value: 3 } } },
    items: [
      { name: "Raio", type: "power", system: { powerSet: "Telekinesis" } },
      { name: "Soco", type: "power", img: "imagens/poderes/soco.webp", system: { powerSet: "Basic" } },
      { name: "Durão", type: "trait" },
      { name: "Herói", type: "tag" },
      { name: "Escudo", type: "weapon" },
      { name: "Corda", type: "item" },
      { name: "Acadêmico", type: "origin" },
      { name: "Detetive", type: "occupation" },
    ],
  });
}

test("a ficha mostra a imagem de cada item: o ícone padrão, ou a imagem da pessoa", async () => {
  const sheet = new MarvelMultiverseCharacterSheet(sheetActor());
  const html = await renderTemplate(sheet.template, sheet.getData());
  const srcs = [...html.matchAll(/<img class="mm-item-icon" src="([^"]*)"/g)].map((m) => m[1]);
  assert.ok(srcs.length >= 8, `achei só ${srcs.length} imagens`);
  for (const src of [
    `${ICON_ROOT}/conjuntos/telekinesis.svg`,
    "imagens/poderes/soco.webp",
    `${ICON_ROOT}/padrao/traco.svg`,
    `${ICON_ROOT}/padrao/tag.svg`,
    `${ICON_ROOT}/padrao/arma.svg`,
    `${ICON_ROOT}/padrao/equipamento.svg`,
    `${ICON_ROOT}/padrao/origem.svg`,
    `${ICON_ROOT}/padrao/ocupacao.svg`,
  ]) {
    assert.ok(srcs.includes(src), `a ficha não mostra ${src}`);
  }
  assert.ok(!srcs.some((src) => src.includes("item-bag") || src === "" || src === "null"), "nenhuma imagem vazia ou sacola");
});

test("as imagens da ficha têm texto alternativo vazio (o nome já está ao lado)", async () => {
  const sheet = new MarvelMultiverseCharacterSheet(sheetActor());
  const html = await renderTemplate(sheet.template, sheet.getData());
  for (const tag of html.match(/<img class="mm-item-icon"[^>]*>/g)) assert.match(tag, /alt=""/);
});

test("a ficha do item mostra o ícone padrão quando o item não tem imagem", async () => {
  const power = new CONFIG.Item.documentClass({ name: "Raio", type: "power", system: { powerSet: "Weather Control" } });
  const sheet = new MarvelMultiverseItemSheet(power);
  const html = await renderTemplate(sheet.template, sheet.getData());
  assert.match(html, new RegExp(`class="profile-img" src="${ICON_ROOT}/conjuntos/weather-control\\.svg"`));
});

test("o CSS dá tamanho à imagem da lista", () => {
  const css = readFileSync(`${ROOT}/css/mmrpg.css`, "utf8");
  assert.match(css, /\.mm-item-icon\s*\{[^}]*height:\s*28px/);
});

test("na aba Construção o nome da origem e da ocupação é claro (fica sobre o vinho escuro)", () => {
  const css = readFileSync(`${ROOT}/css/mmrpg.css`, "utf8");
  assert.match(css, /\.mm-pickers \.mm-input-item h4 a\s*\{\s*color:\s*#fff2ec/);
});
