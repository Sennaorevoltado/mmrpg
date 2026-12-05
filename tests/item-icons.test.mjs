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

const names = await import("../module/helpers/item-icon-names.mjs");

const { ICON_ROOT, defaultIconFor, itemImage, isUnsetImage, isSystemIcon, slug, folderNamesOf } = icons;
const { NAME_ICONS, NAME_ICON_GROUPS, FORM_ICON_GROUP, FORM_KIND_ICONS, iconFileFor, nameWords } = names;

/** Caminho do sistema (`systems/mmrpg/icons/...`) -> arquivo no disco. */
const onDisk = (path) => `${ROOT}/${path.replace("systems/mmrpg/", "")}`;

/** Todos os arquivos de `icons/default/` que a regra pode devolver, como `grupo/arquivo.svg`. */
function wantedFiles() {
  const wanted = new Set();
  for (const file of Object.values(icons.TYPE_ICONS)) wanted.add(`padrao/${file}.svg`);
  for (const key of icons.POWER_SET_ICONS) wanted.add(`conjuntos/${key}.svg`);
  for (const file of Object.values(icons.CATEGORY_ICONS)) wanted.add(`categorias/${file}.svg`);
  for (const [type, rows] of Object.entries(NAME_ICONS)) for (const [file] of rows) wanted.add(`${NAME_ICON_GROUPS[type]}/${file}.svg`);
  for (const file of Object.values(FORM_KIND_ICONS)) wanted.add(`${FORM_ICON_GROUP}/${file}.svg`);
  return wanted;
}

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
/*  Ícone pelo nome                             */
/* -------------------------------------------- */

const at = (group, file) => `${ICON_ROOT}/${group}/${file}.svg`;

test("cada coisa conhecida tem o ícone do seu nome, em inglês ou em português", () => {
  assert.equal(defaultIconFor({ type: "power", name: "Flight" }), at("poderes", "flight"));
  assert.equal(defaultIconFor({ type: "power", name: "Voo" }), at("poderes", "flight"));
  assert.equal(defaultIconFor({ type: "power", name: "Evasão" }), at("poderes", "evasion"));
  assert.equal(defaultIconFor({ type: "trait", name: "Sneaky" }), at("tracos", "sneaky"));
  assert.equal(defaultIconFor({ type: "tag", name: "Heroico" }), at("tags", "heroic"));
  assert.equal(defaultIconFor({ type: "origin", name: "Mutante" }), at("origens", "mutant"));
  assert.equal(defaultIconFor({ type: "occupation", name: "Detetive" }), at("ocupacoes", "investigator"));
  assert.equal(defaultIconFor({ type: "occupation", name: "Soldier" }), at("ocupacoes", "military"));
  assert.equal(defaultIconFor({ type: "weapon", name: "Escudo" }), at("armas", "shield"));
  assert.equal(defaultIconFor({ type: "item", name: "Corda" }), at("equipamentos", "rope"));
});

test("o nome não liga para maiúsculas, acento, espaço, plural nem número de nível", () => {
  for (const name of ["flight", "FLIGHT", "  Flight  ", "Flight 2", "Flight 10", "Voo 3", "VOO"]) {
    assert.equal(iconFileFor("power", name), "flight", name);
  }
  assert.equal(iconFileFor("item", "Handcuff"), "handcuffs");
  assert.equal(iconFileFor("item", "Handcuffs"), "handcuffs");
  assert.equal(iconFileFor("item", "Algemas"), "handcuffs");
  assert.equal(iconFileFor("origin", "Mutant (External)"), "mutant-external");
});

test("vale o nome com mais palavras: 'Group Flight' não vira 'Flight', 'Connections: Police' não vira 'Connections'", () => {
  assert.equal(iconFileFor("power", "Group Flight"), "group-flight");
  assert.equal(iconFileFor("power", "Voo em Grupo"), "group-flight");
  assert.equal(iconFileFor("power", "Flight"), "flight");
  assert.equal(iconFileFor("trait", "Connections: Police"), "connections-police");
  assert.equal(iconFileFor("trait", "Conexões: Polícia"), "connections-police");
  assert.equal(iconFileFor("trait", "Connections"), "connections");
});

test("nome desconhecido, vazio ou de outro tipo não acha ícone pelo nome", () => {
  assert.equal(iconFileFor("power", "Poder inventado"), null);
  assert.equal(iconFileFor("power", ""), null);
  assert.equal(iconFileFor("power", null), null);
  assert.equal(iconFileFor("power", undefined), null);
  assert.equal(iconFileFor("form", "Flight"), null, "a forma não tem tabela de nomes");
  assert.equal(iconFileFor("power", "Handcuff"), null, "algemas são equipamento, não poder");
  assert.deepEqual([...nameWords("The Power of the Mind 3")].sort(), ["mind", "power"]);
});

test("o ícone do nome vale mais que o do conjunto; sem nome conhecido, o conjunto vale; sem os dois, o do tipo", () => {
  assert.equal(defaultIconFor({ type: "power", name: "Flight", powerSet: "Magic" }), at("poderes", "flight"));
  assert.equal(defaultIconFor({ type: "power", name: "Raio", powerSet: "Magic" }), at("conjuntos", "magic"));
  assert.equal(defaultIconFor({ type: "power", name: "Raio" }), at("padrao", "poder"));
  assert.equal(defaultIconFor({ type: "trait", name: "Durão Inventado" }), at("padrao", "traco"));
  assert.equal(defaultIconFor({ type: "item", name: "Coisa Qualquer" }), at("padrao", "equipamento"));
});

test("item de uma categoria (regra, veículo...) fica com o ícone da categoria; sem categoria usa o do nome", () => {
  assert.equal(defaultIconFor({ type: "item", name: "Rope", folderNames: ["Regras"] }), at("categorias", "regras"));
  assert.equal(defaultIconFor({ type: "item", name: "Rope", folderNames: ["Veículos", "Itens"] }), at("categorias", "veiculos"));
  assert.equal(defaultIconFor({ type: "item", name: "Rope", folderNames: ["Equipamentos"] }), at("equipamentos", "rope"));
  assert.equal(defaultIconFor({ type: "item", name: "Rope", folderNames: ["Minhas coisas"] }), at("equipamentos", "rope"));
  assert.equal(defaultIconFor({ type: "item", name: "Rope" }), at("equipamentos", "rope"));
});

test("a forma tem o ícone do seu tipo: traje, forma alternativa ou transformação", () => {
  assert.equal(defaultIconFor({ type: "form", kind: "suit" }), at("formas", "suit"));
  assert.equal(defaultIconFor({ type: "form", kind: "alternate" }), at("formas", "alternate"));
  assert.equal(defaultIconFor({ type: "form", kind: "transformation" }), at("formas", "transformation"));
  assert.equal(defaultIconFor({ type: "form", kind: "outra" }), at("padrao", "forma"));
  assert.equal(defaultIconFor({ type: "form" }), at("padrao", "forma"));
  assert.equal(new Set(Object.values(FORM_KIND_ICONS)).size, 3);
});

test("a tabela de nomes: cada nome leva ao arquivo da própria linha, sem repetição nem nome engolido por outro", () => {
  for (const [type, rows] of Object.entries(NAME_ICONS)) {
    const files = new Set();
    for (const [file, ...aliases] of rows) {
      assert.ok(!files.has(file), `${type}/${file} aparece em duas linhas`);
      files.add(file);
      assert.ok(aliases.length > 0, `${type}/${file} sem nome`);
      for (const alias of aliases) assert.equal(iconFileFor(type, alias), file, `${type}: "${alias}" deveria levar a ${file}`);
    }
  }
});

test("a tabela cobre o livro: tantas linhas por tipo quanto itens conhecidos", () => {
  const floor = { power: 300, trait: 70, tag: 50, origin: 35, occupation: 15, weapon: 35, item: 30 };
  for (const [type, min] of Object.entries(floor)) assert.ok(NAME_ICONS[type].length >= min, `${type}: só ${NAME_ICONS[type].length} linhas`);
  assert.deepEqual(Object.keys(NAME_ICONS).sort(), Object.keys(NAME_ICON_GROUPS).sort());
});

/* -------------------------------------------- */
/*  Os arquivos                                 */
/* -------------------------------------------- */

test("todo ícone que a regra pode devolver existe, é um SVG simples e é pequeno", () => {
  const wanted = wantedFiles();
  const basics = [...wanted].filter((path) => /^(padrao|conjuntos|categorias)\//.test(path));
  assert.equal(basics.length, 8 + 27 + 11);
  assert.ok(wanted.size > 600, `só ${wanted.size} ícones`);
  for (const path of wanted) {
    const file = `${ROOT}/icons/default/${path}`;
    assert.ok(existsSync(file), `falta ${path}`);
    const svg = readFileSync(file, "utf8");
    assert.match(svg, /^<svg [^>]*viewBox="0 0 64 64"/, path);
    assert.doesNotMatch(svg, /<script|onload|onclick|href=|<image|<foreignObject/i, `${path} tem algo além de desenho`);
    assert.ok(statSync(file).size < 12000, `${path} grande demais`);
  }
});

test("não sobra ícone sem uso na pasta", () => {
  const used = wantedFiles();
  const base = `${ROOT}/icons/default`;
  for (const dir of readdirSync(base)) {
    for (const name of readdirSync(`${base}/${dir}`)) assert.ok(used.has(`${dir}/${name}`), `${dir}/${name} não é usado`);
  }
});

test("dentro de uma pasta, nenhum ícone repete o desenho de outro", () => {
  const base = `${ROOT}/icons/default`;
  for (const dir of readdirSync(base)) {
    const seen = new Map();
    for (const name of readdirSync(`${base}/${dir}`)) {
      const svg = readFileSync(`${base}/${dir}/${name}`, "utf8");
      // o desenho é o que fica dentro do grupo do glifo; a moldura é igual em todos
      const glyph = svg.match(/<g [^>]*fill="[^"]*">([\s\S]*)<\/g>/)?.[1];
      assert.ok(glyph && /<path d="[Mm][^"]{12,}"/.test(glyph), `${dir}/${name} sem desenho`);
      assert.ok(!seen.has(glyph), `${dir}/${name} repete o desenho de ${dir}/${seen.get(glyph)}`);
      seen.set(glyph, name);
    }
  }
});

test("cada tipo tem uma moldura da sua cor, e todos os ícones de um tipo usam a mesma", () => {
  const base = `${ROOT}/icons/default`;
  const frameOf = (path) => readFileSync(`${base}/${path}`, "utf8").match(/<rect x="1\.5"[^>]*stroke="(#[0-9a-f]{6})"/i)?.[1];
  const colors = {};
  for (const [type, rows] of Object.entries(NAME_ICONS)) {
    const group = NAME_ICON_GROUPS[type];
    const own = new Set(rows.map(([file]) => frameOf(`${group}/${file}.svg`)));
    assert.equal(own.size, 1, `${group}: molduras diferentes ${[...own]}`);
    colors[group] = [...own][0];
  }
  assert.ok(Object.values(colors).every(Boolean), "moldura sem cor");
  // poderes, traços, tags, origens e ocupações se distinguem de relance pela cor da moldura
  const distinct = ["poderes", "tracos", "tags", "origens", "ocupacoes"].map((group) => colors[group]);
  assert.equal(new Set(distinct).size, distinct.length, `cores repetidas: ${distinct}`);
});

test("todo conjunto de poderes do sistema tem ícone", () => {
  for (const set of Object.values(sys.MARVEL_MULTIVERSE.powersets)) {
    assert.notEqual(defaultIconFor({ type: "power", powerSet: set.label }), `${ICON_ROOT}/padrao/poder.svg`, set.label);
  }
});

/** As linhas de autoria do NOTICE: `grupo/arquivo.svg   ícone-original (Artista)`. */
function noticeCredits(notice) {
  const credits = new Map();
  for (const line of notice.split("\n")) {
    const m = line.match(/^ {2}([a-z]+\/[a-z0-9-]+\.svg) +([a-z0-9-]+) \((.+)\)$/);
    if (m) credits.set(m[1], { original: m[2], artist: m[3] });
  }
  return credits;
}

test("o NOTICE credita game-icons.net, a licença, a modificação e cada artista dos ícones", () => {
  const notice = readFileSync(`${ROOT}/NOTICE`, "utf8");
  assert.match(notice, /game-icons\.net/);
  assert.match(notice, /CC BY 3\.0/);
  assert.match(notice, /creativecommons\.org\/licenses\/by\/3\.0/);
  assert.match(notice, /recolorid/i, "diz que os desenhos foram modificados");
  assert.match(notice, /Icons made by /);

  const credits = noticeCredits(notice);
  const artists = new Set([...credits.values()].map((c) => c.artist));
  for (const artist of ["Lorc", "Delapouite", "Lord Berandas", "Skoll", "Sbed", "DarkZaitzev"]) assert.ok(artists.has(artist), artist);
  const madeBy = notice.match(/Icons made by (.+?) \(https:\/\/game-icons\.net\)/)?.[1] ?? "";
  const listed = notice.split("Artistas:")[1]?.split("Quem fez cada ícone")[0] ?? "";
  for (const artist of artists) {
    assert.ok(madeBy.includes(artist), `${artist} fora da linha "Icons made by"`);
    assert.ok(listed.includes(`- ${artist}`), `${artist} fora da lista de artistas`);
  }
});

test("o NOTICE tem uma linha de autoria para cada arquivo de ícone, e nenhuma sobrando", () => {
  const credits = noticeCredits(readFileSync(`${ROOT}/NOTICE`, "utf8"));
  const base = `${ROOT}/icons/default`;
  const onDiskFiles = new Set();
  for (const dir of readdirSync(base)) for (const name of readdirSync(`${base}/${dir}`)) onDiskFiles.add(`${dir}/${name}`);
  for (const file of onDiskFiles) assert.ok(credits.has(file), `${file} sem crédito no NOTICE`);
  for (const file of credits.keys()) assert.ok(onDiskFiles.has(file), `${file} tem crédito mas não existe`);
  assert.equal(credits.size, onDiskFiles.size);
});

test("no NOTICE, dentro de uma pasta, cada desenho original de game-icons.net aparece uma vez só", () => {
  const seen = new Map();
  for (const [file, { original, artist }] of noticeCredits(readFileSync(`${ROOT}/NOTICE`, "utf8"))) {
    const key = `${file.split("/")[0]}\u0000${artist}/${original}`;
    assert.ok(!seen.has(key), `${file} usa o mesmo desenho de ${seen.get(key)}`);
    seen.set(key, file);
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
  const gear = await Item.create({ name: "Coisa Qualquer", type: "item" });
  assert.equal(power.img, `${ICON_ROOT}/conjuntos/telekinesis.svg`);
  assert.equal(trait.img, `${ICON_ROOT}/padrao/traco.svg`);
  assert.equal(rule.img, `${ICON_ROOT}/categorias/regras.svg`);
  assert.equal(gear.img, `${ICON_ROOT}/padrao/equipamento.svg`);
});

test("item novo conhecido pelo nome ganha o ícone do próprio nome", async () => {
  reset();
  const flight = await Item.create({ name: "Flight", type: "power", system: { powerSet: "Magic" } });
  const shield = await Item.create({ name: "Escudo", type: "weapon" });
  const rope = await Item.create({ name: "Corda", type: "item" });
  const spy = await Item.create({ name: "Espião", type: "occupation" });
  const suit = await Item.create({ name: "Armadura Mark 1", type: "form", system: { kind: "suit" } });
  assert.equal(flight.img, at("poderes", "flight"), "o nome vale mais que o conjunto");
  assert.equal(shield.img, at("armas", "shield"));
  assert.equal(rope.img, at("equipamentos", "rope"));
  assert.equal(spy.img, at("ocupacoes", "spy"));
  assert.equal(suit.img, at("formas", "suit"));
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

test("renomear um item com ícone automático troca o ícone pelo do novo nome", async () => {
  reset();
  // um poder novo nasce no conjunto Basic: sem nome conhecido, o ícone é o do conjunto
  const power = await Item.create({ name: "Poder novo", type: "power" });
  assert.equal(power.img, at("conjuntos", "basic"));
  await power.update({ name: "Flight" });
  assert.equal(power.img, at("poderes", "flight"));
  await power.update({ name: "Voo em Grupo" });
  assert.equal(power.img, at("poderes", "group-flight"));
  await power.update({ name: "Qualquer coisa" });
  assert.equal(power.img, at("conjuntos", "basic"), "nome desconhecido volta ao ícone do conjunto");

  const trait = await Item.create({ name: "Traço novo", type: "trait" });
  assert.equal(trait.img, at("padrao", "traco"));
  await trait.update({ name: "Sneaky" });
  assert.equal(trait.img, at("tracos", "sneaky"));
  await trait.update({ name: "Traço outra vez" });
  assert.equal(trait.img, at("padrao", "traco"), "e o traço, sem conjunto, volta ao ícone do tipo");
});

test("um item sem imagem (sacola do Foundry) também ganha o ícone ao ser renomeado", async () => {
  reset();
  const item = world({ name: "Coisa", type: "item", img: "icons/svg/item-bag.svg" });
  await item.update({ name: "Rope" });
  assert.equal(item.img, at("equipamentos", "rope"));
});

test("mudar o conjunto de poderes ou o tipo de forma atualiza o ícone automático", async () => {
  reset();
  const power = await Item.create({ name: "Raio", type: "power", system: { powerSet: "Telekinesis" } });
  assert.equal(power.img, at("conjuntos", "telekinesis"));
  await power.update({ "system.powerSet": "Magic" });
  assert.equal(power.img, at("conjuntos", "magic"));
  const form = await Item.create({ name: "Traje", type: "form", system: { kind: "suit" } });
  assert.equal(form.img, at("formas", "suit"));
  await form.update({ "system.kind": "transformation" });
  assert.equal(form.img, at("formas", "transformation"));
});

test("mover o item para a pasta de uma categoria (e de volta) troca o ícone automático", async () => {
  reset();
  const folder = await Folder.create({ name: "Regras", type: "Item" });
  const item = await Item.create({ name: "Cobertura", type: "item" });
  assert.equal(item.img, at("padrao", "equipamento"));
  await item.update({ folder: folder.id });
  assert.equal(item.img, at("categorias", "regras"));
  await item.update({ folder: null });
  assert.equal(item.img, at("padrao", "equipamento"));
});

test("a imagem da pessoa nunca é trocada ao renomear, e uma imagem enviada no mesmo update vale mais", async () => {
  reset();
  const own = await Item.create({ name: "Soco", type: "power", img: "imagens/poderes/soco.webp" });
  await own.update({ name: "Flight", "system.powerSet": "Magic" });
  assert.equal(own.img, "imagens/poderes/soco.webp");

  const auto = await Item.create({ name: "Poder novo", type: "power" });
  await auto.update({ name: "Flight", img: "imagens/meu-voo.webp" });
  assert.equal(auto.img, "imagens/meu-voo.webp");
});

test("um update que não mexe no que decide o ícone não toca na imagem", async () => {
  reset();
  const power = await Item.create({ name: "Flight", type: "power" });
  const before = power.img;
  const changes = { system: { cost: "2 Focus" } };
  await power._preUpdate(changes, {}, game.user.id);
  assert.ok(!("img" in changes), "o update não ganha uma imagem sem motivo");
  await power.update({ "system.cost": "2 Focus" });
  assert.equal(power.img, before);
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

test("a importação dá o ícone do nome (inglês ou português) antes do conjunto, e a imagem do arquivo vale mais", async () => {
  reset();
  const items = [
    { type: "power", name: "Flight", system: { powerSet: "Magic" } },
    { type: "power", name: "Voo em Grupo", system: { powerSet: "Magic" } },
    { type: "power", name: "Poder Sem Nome Conhecido", system: { powerSet: "Magic" } },
    { type: "power", name: "Evasion", img: "imagens/poderes/evasao.webp", system: { powerSet: "Basic" } },
    { type: "trait", name: "Sneaky", system: {} },
    { type: "tag", name: "Mentor", system: {} },
    { type: "origin", name: "Mutante", system: {} },
    { type: "occupation", name: "Detetive", system: {} },
    { type: "weapon", name: "Shield", system: {} },
    { type: "item", name: "Rope", folder: "Equipamentos", system: {} },
    { type: "item", name: "Rope (regra)", folder: "Regras", system: {} },
    { type: "form", name: "Armadura", system: { kind: "suit" } },
    { type: "form", name: "Fúria", system: { kind: "transformation" } },
  ];
  await importItems(parseContent(pack(items)).items);
  const img = (name) => game.items.find((i) => i.name === name).img;
  assert.equal(img("Flight"), at("poderes", "flight"));
  assert.equal(img("Voo em Grupo"), at("poderes", "group-flight"));
  assert.equal(img("Poder Sem Nome Conhecido"), at("conjuntos", "magic"));
  assert.equal(img("Evasion"), "imagens/poderes/evasao.webp");
  assert.equal(img("Sneaky"), at("tracos", "sneaky"));
  assert.equal(img("Mentor"), at("tags", "mentor"));
  assert.equal(img("Mutante"), at("origens", "mutant"));
  assert.equal(img("Detetive"), at("ocupacoes", "investigator"));
  assert.equal(img("Shield"), at("armas", "shield"));
  assert.equal(img("Rope"), at("equipamentos", "rope"));
  assert.equal(img("Rope (regra)"), at("categorias", "regras"), "item de uma categoria mantém o ícone da categoria");
  assert.equal(img("Armadura"), at("formas", "suit"));
  assert.equal(img("Fúria"), at("formas", "transformation"));
});

test("reimportar põe o ícone do nome no item que ainda tem um ícone padrão antigo, e não mexe na imagem da pessoa", async () => {
  reset();
  const items = [
    { type: "power", name: "Flight", system: { powerSet: "Basic" } },
    { type: "power", name: "Evasion", system: { powerSet: "Basic" } },
    { type: "power", name: "Disguise", system: { powerSet: "Basic" } },
  ];
  assert.equal((await importItems(parseContent(pack(items)).items)).created, 3);
  const find = (name) => game.items.find((i) => i.name === name);
  find("Flight").img = at("padrao", "poder"); // como ficou num mundo importado pela versão anterior
  find("Evasion").img = "imagens/poderes/evasao.webp";
  const again = await importItems(parseContent(pack(items)).items);
  assert.deepEqual(again, { created: 0, updated: 1, skipped: 2 });
  assert.equal(find("Flight").img, at("poderes", "flight"));
  assert.equal(find("Evasion").img, "imagens/poderes/evasao.webp");
  assert.equal(find("Disguise").img, at("poderes", "disguise"));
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

test("o plano também troca o ícone padrão antigo pelo do nome, e deixa em paz o que já está certo ou é da pessoa", async () => {
  reset();
  const old = world({ name: "Flight", type: "power", img: at("padrao", "poder"), system: { powerSet: "Basic" } });
  const kept = world({ name: "Evasion", type: "power", img: at("poderes", "evasion"), system: { powerSet: "Basic" } });
  const own = world({ name: "Voo em Grupo", type: "power", img: "imagens/x.webp", system: { powerSet: "Basic" } });
  const plan = planDefaultIcons(game.items);
  assert.deepEqual(plan.map((u) => [u._id, u.img]), [[old.id, at("poderes", "flight")]]);
  assert.deepEqual(await applyDefaultIcons(), { updated: 1 });
  assert.equal(old.img, at("poderes", "flight"));
  assert.equal(kept.img, at("poderes", "evasion"));
  assert.equal(own.img, "imagens/x.webp");
  assert.deepEqual(await applyDefaultIcons(), { updated: 0 }, "na segunda vez não há mais nada a trocar");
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
      { name: "Arma Misteriosa", type: "weapon" },
      { name: "Corda", type: "item" },
      { name: "Coisa Qualquer", type: "item" },
      { name: "Acadêmico", type: "origin" },
      { name: "Detetive", type: "occupation" },
      { name: "Ocupação Inventada", type: "occupation" },
    ],
  });
}

test("a ficha mostra a imagem de cada item: o ícone padrão, ou a imagem da pessoa", async () => {
  const sheet = new MarvelMultiverseCharacterSheet(sheetActor());
  const html = await renderTemplate(sheet.template, sheet.getData());
  const srcs = [...html.matchAll(/<img class="mm-item-icon" src="([^"]*)"/g)].map((m) => m[1]);
  assert.ok(srcs.length >= 11, `achei só ${srcs.length} imagens`);
  for (const src of [
    `${ICON_ROOT}/conjuntos/telekinesis.svg`,
    "imagens/poderes/soco.webp",
    `${ICON_ROOT}/padrao/traco.svg`,
    `${ICON_ROOT}/padrao/tag.svg`,
    `${ICON_ROOT}/padrao/origem.svg`,
    // com nome conhecido, o desenho do nome; sem, o do tipo
    `${ICON_ROOT}/armas/shield.svg`,
    `${ICON_ROOT}/padrao/arma.svg`,
    `${ICON_ROOT}/equipamentos/rope.svg`,
    `${ICON_ROOT}/padrao/equipamento.svg`,
    `${ICON_ROOT}/ocupacoes/investigator.svg`,
    `${ICON_ROOT}/padrao/ocupacao.svg`,
  ]) {
    assert.ok(srcs.includes(src), `a ficha não mostra ${src}`);
  }
  assert.ok(!srcs.some((src) => src.includes("item-bag") || src === "" || src === "null"), "nenhuma imagem vazia ou sacola");
});

test("na ficha, cada poder, traço, tag, origem, ocupação, arma e equipamento conhecido mostra o seu próprio desenho", async () => {
  const wanted = [
    ["Flight", "power", { powerSet: "Flight" }, "poderes/flight"],
    ["Evasion", "power", { powerSet: "Basic" }, "poderes/evasion"],
    ["Healing Factor", "power", { powerSet: "Healing" }, "poderes/healing-factor"],
    ["Sneaky", "trait", {}, "tracos/sneaky"],
    ["Fearless", "trait", {}, "tracos/fearless"],
    ["Mentor", "tag", {}, "tags/mentor"],
    ["Rich", "tag", {}, "tags/rich"],
    ["Mutant", "origin", {}, "origens/mutant"],
    ["Spy", "occupation", {}, "ocupacoes/spy"],
    ["Sword", "weapon", {}, "armas/sword"],
    ["Shield", "weapon", {}, "armas/shield"],
    ["Rope", "item", {}, "equipamentos/rope"],
    ["Watch", "item", {}, "equipamentos/watch"],
  ];
  const actor = new CONFIG.Actor.documentClass({
    name: "Teste",
    type: "character",
    system: { attributes: { rank: { value: 3 } } },
    items: wanted.map(([name, type, system]) => ({ name, type, system })),
  });
  const sheet = new MarvelMultiverseCharacterSheet(actor);
  const html = await renderTemplate(sheet.template, sheet.getData());
  const srcs = new Set([...html.matchAll(/<img class="mm-item-icon" src="([^"]*)"/g)].map((m) => m[1]));
  const expected = wanted.map(([, , , path]) => `${ICON_ROOT}/${path}.svg`);
  assert.equal(new Set(expected).size, wanted.length, "um desenho diferente por item");
  for (const src of expected) assert.ok(srcs.has(src), `a ficha não mostra ${src}`);
});

test("a ficha mostra o ícone do nome mesmo quando o item guarda um ícone padrão antigo (sem apertar o botão)", async () => {
  const actor = new CONFIG.Actor.documentClass({
    name: "Teste",
    type: "character",
    system: { attributes: { rank: { value: 3 } } },
    items: [
      { name: "Flight", type: "power", img: `${ICON_ROOT}/padrao/poder.svg`, system: { powerSet: "Flight" } },
      { name: "Evasion", type: "power", img: "imagens/poderes/evasao.webp", system: { powerSet: "Basic" } },
    ],
  });
  const sheet = new MarvelMultiverseCharacterSheet(actor);
  const html = await renderTemplate(sheet.template, sheet.getData());
  const srcs = [...html.matchAll(/<img class="mm-item-icon" src="([^"]*)"/g)].map((m) => m[1]);
  assert.ok(srcs.includes(`${ICON_ROOT}/poderes/flight.svg`));
  assert.ok(!srcs.includes(`${ICON_ROOT}/padrao/poder.svg`), "o ícone antigo não aparece");
  assert.ok(srcs.includes("imagens/poderes/evasao.webp"), "a imagem da pessoa continua");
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

test("na Biografia o nome da origem e da ocupação é claro (fica sobre o painel escuro)", () => {
  const css = readFileSync(`${ROOT}/css/mmrpg.css`, "utf8");
  assert.match(css, /\.mm-styled-container-body \.mm-input-item h4 a\s*\{\s*color:\s*var\(--mm-text\)/);
});
