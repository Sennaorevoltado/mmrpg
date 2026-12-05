/**
 * Ajuda de acessibilidade em tempo de execução (module/helpers/a11y.mjs): rótulos ligados aos campos e links-botão que
 * respondem ao teclado. Os testes rodam sobre o HTML real das fichas, lido como árvore (tests/support/html.mjs).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadSystem, sampleCharacter } from "./support/load-system.mjs";
import { renderTemplate } from "./support/foundry-stub.mjs";
import { elementsOf, parseHtml } from "./support/html.mjs";

const sys = await loadSystem();
const { MarvelMultiverseCharacterSheet, MarvelMultiverseItemSheet } = sys.sheets;
const { linkLabels, activateByKeyboard, BUTTON_LINKS } = await import("../module/helpers/a11y.mjs");

const ITEM_TYPES = ["power", "trait", "tag", "origin", "occupation", "weapon", "item", "form", "iconic"];

/** Campos que precisam de nome (os que o leitor de tela anuncia). */
const controls = (root) =>
  elementsOf(root).filter((el) => ["input", "select", "textarea"].includes(el.tag) && !["hidden", "submit", "button"].includes(el.attrs.type));

const keyEvent = (target, key) => ({
  target,
  key,
  defaultPrevented: false,
  preventDefault() {
    this.defaultPrevented = true;
  },
});

async function renderItem(type) {
  const item = new CONFIG.Item.documentClass({ name: `Exemplo ${type}`, type });
  const sheet = new MarvelMultiverseItemSheet(item);
  return { sheet, root: parseHtml(await renderTemplate(sheet.template, sheet.getData())) };
}

async function renderCharacter() {
  const sheet = new MarvelMultiverseCharacterSheet(
    sampleCharacter({ items: [{ name: "Flight 1", type: "power", system: { powerSet: "Flight" } }, { name: "Armadura", type: "form", system: { kind: "suit" } }] }),
  );
  return { sheet, root: parseHtml(await renderTemplate(sheet.template, sheet.getData())) };
}

/** Quantos rótulos já apontam para um campo. */
const linkedLabels = (root) => root.querySelectorAll("label").filter((label) => label.getAttribute("for")).length;

/* -------------------------------------------- */
/*  Rótulos                                     */
/* -------------------------------------------- */

test("o rótulo de uma caixa com um campo só passa a ser dele (for e id), e o id novo leva o prefixo da janela", () => {
  const root = parseHtml(`<div class="mm-styled-field"><label class="mm-styled-label"><span>Custo</span></label><div class="mm-styled-input"><input name="system.cost"/></div></div>
    <div class="mm-styled-field"><label>Tipo</label><select name="system.kind"></select></div>
    <div class="mm-styled-field"><label>Elemental</label><input type="checkbox" name="system.isElemental"/></div>`);
  assert.equal(linkLabels(root, "mm-7"), 3);
  const labels = root.querySelectorAll("label");
  const fields = controls(root);
  assert.deepEqual(fields.map((el) => el.id), ["mm-7-1", "mm-7-2", "mm-7-3"]);
  assert.deepEqual(labels.map((el) => el.getAttribute("for")), ["mm-7-1", "mm-7-2", "mm-7-3"]);
});

test("rótulo que já tem for, campo que já tem id, rótulo que envolve o campo e caixa com dois campos ficam como estão", () => {
  const root = parseHtml(`<div class="mm-styled-field"><label for="outro">A</label><input name="a"/></div>
    <div class="mm-styled-field"><label>B</label><input id="meu-id" name="b"/></div>
    <div class="mm-styled-field"><label>C <input name="c"/></label></div>
    <div class="mm-styled-field"><label>Faixa</label><input name="min"/><input name="max"/></div>
    <div class="mm-styled-field"><label>Texto rico</label><prose-mirror name="d"></prose-mirror></div>
    <div class="mm-styled-field"><input type="hidden" name="e"/><label>Só escondido</label></div>
    <div class="mm-styled-field"><input name="f"/></div>`);
  assert.equal(linkLabels(root, "mm-1"), 1, "só o campo B, que já tinha id, ganha o for");
  const labels = root.querySelectorAll("label");
  assert.equal(labels[0].getAttribute("for"), "outro", "o for que já existia fica");
  assert.equal(labels[1].getAttribute("for"), "meu-id");
  assert.equal(labels[1].parent.querySelector("input").id, "meu-id", "o id que já existia fica");
  assert.equal(labels[2].getAttribute("for"), null, "o rótulo que envolve o campo já o nomeia");
  assert.equal(labels[3].getAttribute("for"), null, "dois campos: não dá para saber qual nomear");
  assert.equal(labels[4].getAttribute("for"), null, "o editor de texto rico cuida do próprio nome");
  assert.equal(labels[5].getAttribute("for"), null);
  assert.ok(!root.querySelectorAll("input").some((el) => el.id.startsWith("mm-1-")), "nenhum id novo sobrou à toa");
});

test("ligar duas vezes não muda nada, e raiz vazia ou sem o método não quebra", () => {
  const root = parseHtml(`<div class="mm-styled-field"><label>Custo</label><input name="x"/></div>`);
  assert.equal(linkLabels(root, "mm-2"), 1);
  const before = root.querySelector("input").id;
  assert.equal(linkLabels(root, "mm-2"), 0, "o rótulo já tem for: nada a ligar");
  assert.equal(root.querySelector("input").id, before);
  assert.equal(linkLabels(null), 0);
  assert.equal(linkLabels({}), 0);
  assert.doesNotThrow(() => activateByKeyboard(null));
  assert.doesNotThrow(() => activateByKeyboard({}));
});

test("ids de janelas diferentes não se repetem", () => {
  const html = `<div class="mm-styled-field"><label>Custo</label><input name="x"/></div>`;
  const a = parseHtml(html);
  const b = parseHtml(html);
  linkLabels(a, "mm-10");
  linkLabels(b, "mm-11");
  assert.notEqual(a.querySelector("input").id, b.querySelector("input").id);
});

for (const type of ITEM_TYPES) {
  test(`ficha de item (${type}): depois de ligar os rótulos, nenhum campo fica sem nome`, async () => {
    const { root } = await renderItem(type);
    assert.ok(controls(root).length > 0, "a ficha tem campos para conferir");
    linkLabels(root, "mm-9");
    const labelTargets = new Set(root.querySelectorAll("label").map((el) => el.getAttribute("for")).filter(Boolean));
    const unnamed = controls(root).filter(
      (el) => !el.attrs["aria-label"] && !el.attrs.title && !(el.id && labelTargets.has(el.id)) && !el.closest("label"),
    );
    assert.deepEqual(unnamed.map((el) => el.attrs.name ?? el.attrs.class), []);
    const ids = elementsOf(root).filter((el) => el.attrs.id).map((el) => el.attrs.id);
    assert.equal(new Set(ids).size, ids.length, "nenhum id repetido");
  });
}

test("ficha de personagem: os campos de lista (elemento padrão, tamanho) ganham o rótulo, com texto", async () => {
  const { root } = await renderCharacter();
  const before = linkedLabels(root);
  linkLabels(root, "mm-3");
  assert.equal(linkedLabels(root) - before, 2, "os dois campos de lista que o modelo deixa sem for");
  const targets = new Map(root.querySelectorAll("label").filter((l) => l.getAttribute("for")).map((l) => [l.getAttribute("for"), l]));
  for (const name of ["system.defaultElement", "system.size"]) {
    const select = root.querySelector(`select[name=${name}]`);
    assert.ok(select.id.startsWith("mm-3-"), `${name} ganhou um id da janela`);
    const label = targets.get(select.id);
    assert.ok(label, `${name} tem rótulo`);
    assert.match(textOf(label), /\S/, `${name}: o rótulo diz algo`);
  }
});

/** Texto de um elemento (junta o dos filhos). */
function textOf(el) {
  return (el.children ?? []).map((child) => (child.text ?? textOf(child))).join("").replace(/\s+/g, " ").trim();
}

/* -------------------------------------------- */
/*  Teclado                                     */
/* -------------------------------------------- */

test("os links sem destino que fazem papel de botão entram no Tab e ganham o papel de botão", () => {
  const root = parseHtml(`<nav><a class="item" data-tab="powers">Poderes</a></nav>
    <a class="item-control item-edit" title="Editar"><i></i></a>
    <a class="rollable" data-ability="mle">M</a>
    <a class="effect-control" data-action="create">+</a>
    <a class="grant-remove" data-index="0">x</a>
    <a class="item-control" href="https://exemplo.com">link de verdade</a>
    <a class="item-control" tabindex="-1" role="link">já configurado</a>
    <a class="content-link">outro tipo de link</a>`);
  activateByKeyboard(root);
  const links = root.querySelectorAll("a");
  for (const link of links.slice(0, 5)) {
    assert.equal(link.getAttribute("tabindex"), "0", link.attrs.class);
    assert.equal(link.getAttribute("role"), "button", link.attrs.class);
  }
  assert.equal(links[5].getAttribute("tabindex"), null, "um link com href já é focável");
  assert.equal(links[5].getAttribute("role"), null);
  assert.equal(links[6].getAttribute("tabindex"), "-1", "o que já foi configurado não é refeito");
  assert.equal(links[6].getAttribute("role"), "link");
  assert.equal(links[7].getAttribute("tabindex"), null, "outros links não são mexidos");
});

test("Enter e Espaço acionam o link-botão (como um clique); outras teclas e outros alvos não", () => {
  const root = parseHtml(`<a class="item-control item-edit" title="Editar"><i class="fas fa-edit"></i></a><button type="button">Botão</button><a class="content-link">x</a>`);
  activateByKeyboard(root);
  const [link, content] = root.querySelectorAll("a");
  const icon = link.querySelector("i");
  const button = root.querySelector("button");

  const enter = keyEvent(link, "Enter");
  root.fire("keydown", enter);
  assert.equal(link.clicks, 1);
  assert.equal(enter.defaultPrevented, true, "o Enter não rola a página nem envia o formulário");

  const space = keyEvent(icon, " ");
  root.fire("keydown", space);
  assert.equal(link.clicks, 2, "o foco pode estar no ícone dentro do link");
  assert.equal(space.defaultPrevented, true, "o Espaço não rola a página");

  for (const event of [keyEvent(link, "Tab"), keyEvent(link, "a"), keyEvent(button, "Enter"), keyEvent(content, "Enter"), keyEvent(null, "Enter")]) {
    root.fire("keydown", event);
    assert.equal(event.defaultPrevented, false);
  }
  assert.equal(link.clicks, 2);
  assert.equal(button.clicks, 0, "botões de verdade já respondem sozinhos");
  assert.equal(content.clicks, 0);
});

test("um link com destino (href) não é desviado: o navegador já cuida dele", () => {
  const root = parseHtml(`<a class="item-control" href="https://exemplo.com"><i></i></a>`);
  activateByKeyboard(root);
  const link = root.querySelector("a");
  const enter = keyEvent(link.querySelector("i"), "Enter");
  root.fire("keydown", enter);
  assert.equal(link.clicks, 0);
  assert.equal(enter.defaultPrevented, false);
});

test("todo link sem destino das fichas é um link-botão conhecido (ou o link de texto do Foundry)", async () => {
  const pages = [(await renderCharacter()).root, ...(await Promise.all(["form", "power", "origin", "weapon"].map(renderItem))).map(({ root }) => root)];
  let seen = 0;
  for (const page of pages) {
    const noDestination = page.querySelectorAll("a").filter((a) => !a.hasAttribute("href"));
    seen += noDestination.length;
    const stray = noDestination.filter((a) => !a.matches(BUTTON_LINKS));
    assert.deepEqual(stray.map((a) => a.attrs.class), [], "link sem href fora da lista");
  }
  assert.ok(seen > 10, "as fichas têm links-botão para conferir");
});

/* -------------------------------------------- */
/*  As fichas ligam tudo ao abrir               */
/* -------------------------------------------- */

test("a ficha de personagem liga os rótulos (com o id da janela) e o teclado ao abrir", async () => {
  const { sheet, root } = await renderCharacter();
  sheet.appId = 42;
  const before = linkedLabels(root);
  sheet.activateListeners(root);
  assert.equal(linkedLabels(root) - before, 2);
  assert.equal(root.querySelector("select[name=system.size]").id.startsWith("mm-42-"), true);

  const tab = root.querySelector("a[data-tab]");
  assert.equal(tab.getAttribute("role"), "button");
  assert.equal(tab.getAttribute("tabindex"), "0");
  const enter = keyEvent(tab, "Enter");
  root.fire("keydown", enter);
  assert.equal(tab.clicks, 1, "Enter numa aba equivale a clicar nela");
  assert.equal(enter.defaultPrevented, true);
});

for (const type of ["power", "form"]) {
  test(`a ficha de item (${type}) liga os rótulos e o teclado ao abrir`, async () => {
    const { sheet, root } = await renderItem(type);
    sheet.appId = 7;
    const before = linkedLabels(root);
    sheet.activateListeners(root);
    assert.ok(linkedLabels(root) > before, "ganhou rótulos ligados");
    assert.ok(controls(root).some((el) => el.id.startsWith("mm-7-")), "os ids novos levam o id da janela");
    const link = root.querySelector("a.item-control, a[data-tab]");
    assert.ok(link, "a ficha tem um link-botão");
    assert.equal(link.getAttribute("role"), "button");
    root.fire("keydown", keyEvent(link, "Enter"));
    assert.equal(link.clicks, 1);
  });
}

test("a ficha de item só para leitura mostra os rótulos ligados, mas não ativa os botões", async () => {
  const { sheet, root } = await renderItem("power");
  Object.defineProperty(sheet, "isEditable", { get: () => false });
  sheet.appId = 8;
  sheet.activateListeners(root);
  assert.ok(controls(root).some((el) => el.id.startsWith("mm-8-")), "o leitor de tela ainda ouve o nome dos campos");
  const link = root.querySelector("a[data-tab]");
  assert.ok(link);
  assert.equal(link.getAttribute("role"), null, "sem edição não há o que ativar");
  root.fire("keydown", keyEvent(link, "Enter"));
  assert.equal(link.clicks, 0);
});
