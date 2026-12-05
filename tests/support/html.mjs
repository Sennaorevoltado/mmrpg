/**
 * Verificações simples de HTML para os modelos renderizados.
 */

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);

/**
 * Confere se as marcas abrem e fecham em ordem (acha `</ol>` sobrando, `<div>` sem fechar...).
 * @param {string} html
 * @returns {string[]} problemas encontrados
 */
export function balanceProblems(html) {
  const problems = [];
  const stack = [];
  const clean = html.replace(/<!--[\s\S]*?-->/g, "");
  for (const match of clean.matchAll(/<\/?([a-zA-Z][a-zA-Z0-9-]*)\b[^>]*?(\/?)>/g)) {
    const tag = match[1].toLowerCase();
    const closing = match[0].startsWith("</");
    if (VOID.has(tag) || match[2] === "/") continue;
    if (!closing) {
      stack.push(tag);
      continue;
    }
    const top = stack.pop();
    if (top !== tag) problems.push(`</${tag}> fecha ${top ? `<${top}>` : "nada"}`);
  }
  for (const tag of stack) problems.push(`<${tag}> sem fechar`);
  return problems;
}

/** Textos que nunca devem aparecer numa ficha pronta. */
export function leakedText(html) {
  const text = html.replace(/<[^>]*>/g, " ");
  const found = [];
  for (const pattern of [/MARVEL_MULTIVERSE\./, /\bTYPES\./, /undefined/, /\[object Object\]/, /\bNaN\b/, /\{\{/, /\}\}/]) {
    if (pattern.test(text)) found.push(pattern.source);
  }
  return found;
}

/** Anotações `<a>` dentro de `<a>` (o navegador "conserta" em silêncio e a ficha quebra). */
export function nestedAnchors(html) {
  const problems = [];
  let depth = 0;
  for (const match of html.matchAll(/<(\/?)a\b[^>]*>/gi)) {
    if (match[1]) depth--;
    else if (++depth > 1) problems.push("<a> dentro de <a>");
  }
  return problems;
}

/* -------------------------------------------- */
/*  Um HTML pequeno, em árvore, para conferir a acessibilidade dos modelos                 */
/* -------------------------------------------- */

const TAG = /<(\/?)([a-zA-Z][\w:-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*(\/?)>/g;
const ATTR = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

/** Um seletor simples (`tag.classe[atributo]:not([atributo=valor])`), o bastante para o que as fichas usam. */
function matchesSimple(el, selector) {
  const m = /^([a-z0-9]*)((?:\.[\w-]+)*)((?:\[[\w-]+(?:=[^\]]*)?\])*)(?::not\(\[([\w-]+)=([^\]]*)\]\))?$/i.exec(selector.trim());
  if (!m) throw new Error(`seletor não suportado nos testes: ${selector}`);
  const [, tag, classes, attrs, notAttr, notValue] = m;
  if (tag && el.tag !== tag.toLowerCase()) return false;
  for (const name of classes.split(".").filter(Boolean)) if (!(el.attrs.class ?? "").split(/\s+/).includes(name)) return false;
  for (const a of attrs.matchAll(/\[([\w-]+)(?:=([^\]]*))?\]/g)) {
    if (!(a[1] in el.attrs)) return false;
    if (a[2] !== undefined && el.attrs[a[1]] !== a[2].replace(/["']/g, "")) return false;
  }
  return !(notAttr && el.attrs[notAttr] === notValue.replace(/["']/g, ""));
}

/** Um elemento com o mínimo da API do DOM (leitura, atributos, busca por seletor, `closest`, `contains`, `click`). */
class El {
  constructor(tag, attrs = {}, parent = null) {
    this.tag = tag;
    this.attrs = attrs;
    this.children = [];
    this.parent = parent;
    this.clicks = 0;
  }
  get id() {
    return this.attrs.id ?? "";
  }
  set id(value) {
    this.attrs.id = String(value);
  }
  getAttribute(name) {
    return name in this.attrs ? this.attrs[name] : null;
  }
  setAttribute(name, value) {
    this.attrs[name] = String(value);
  }
  hasAttribute(name) {
    return name in this.attrs;
  }
  /** `classList` sobre o atributo `class` (o que as fichas usam: `contains`, `add`, `remove`, `toggle`). */
  get classList() {
    const read = () => String(this.attrs.class ?? "").split(/\s+/).filter(Boolean);
    const write = (list) => {
      this.attrs.class = list.join(" ");
    };
    return {
      contains: (name) => read().includes(name),
      add: (...names) => write([...new Set([...read(), ...names])]),
      remove: (...names) => write(read().filter((name) => !names.includes(name))),
      toggle: (name, force) => {
        const has = read().includes(name);
        const want = force ?? !has;
        if (want && !has) write([...read(), name]);
        if (!want && has) write(read().filter((n) => n !== name));
        return want;
      },
    };
  }
  /** `dataset` (só leitura) a partir dos atributos `data-*`: `data-item-id` vira `itemId`. */
  get dataset() {
    const out = {};
    for (const [name, value] of Object.entries(this.attrs)) {
      if (name.startsWith("data-")) out[name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = value;
    }
    return out;
  }
  matches(selector) {
    return selector.split(",").some((part) => matchesSimple(this, part));
  }
  closest(selector) {
    for (let el = this; el?.tag && el.tag !== "#root"; el = el.parent) if (el.matches(selector)) return el;
    return null;
  }
  contains(other) {
    for (let el = other; el; el = el.parent) if (el === this) return true;
    return false;
  }
  querySelectorAll(selector) {
    return elementsOf(this).filter((el) => el.matches(selector));
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null;
  }
  click() {
    this.clicks += 1;
  }
  addEventListener(type, fn) {
    (this.listeners ??= {})[type] = [...(this.listeners?.[type] ?? []), fn];
  }
  /** Dispara um evento nos ouvintes deste elemento (os testes escolhem o `target`). */
  fire(type, event) {
    for (const fn of this.listeners?.[type] ?? []) fn(event);
  }
}

/**
 * Lê um HTML bem formado (o que as fichas geram) e devolve a árvore de elementos (`El`).
 * Não é um leitor completo de HTML: serve para conferir os modelos, que `balanceProblems` já garante que fecham em ordem.
 * @param {string} html
 */
export function parseHtml(html) {
  const root = new El("#root");
  let node = root;
  let last = 0;
  const clean = html.replace(/<!--[\s\S]*?-->/g, "");
  for (const match of clean.matchAll(TAG)) {
    const [whole, closing, rawTag, rawAttrs, selfClosing] = match;
    const tag = rawTag.toLowerCase();
    if (match.index > last) node.children.push({ text: clean.slice(last, match.index) });
    last = match.index + whole.length;
    if (closing) {
      for (let up = node; up; up = up.parent) {
        if (up.tag === tag) {
          node = up.parent ?? root;
          break;
        }
      }
      continue;
    }
    const attrs = {};
    for (const a of rawAttrs.matchAll(ATTR)) attrs[a[1].toLowerCase()] = a[2] ?? a[3] ?? a[4] ?? "";
    const child = new El(tag, attrs, node);
    node.children.push(child);
    if (!VOID.has(tag) && !selfClosing) node = child;
  }
  return root;
}

/** Todos os elementos da árvore, em ordem. */
export function elementsOf(node, found = []) {
  for (const child of node.children ?? []) {
    if (child.tag) {
      found.push(child);
      elementsOf(child, found);
    }
  }
  return found;
}

const hasClass = (el, name) => (el.attrs.class ?? "").split(/\s+/).includes(name);
const ancestors = (el) => {
  const list = [];
  for (let up = el.parent; up?.tag && up.tag !== "#root"; up = up.parent) list.push(up);
  return list;
};
const CONTROLS = new Set(["input", "select", "textarea"]);
const isControl = (el) => CONTROLS.has(el.tag) && !["hidden", "submit", "button", "image", "reset"].includes(el.attrs.type ?? "");

/** Campos de formulário que o rótulo de uma caixa `.mm-styled-field` nomeia em tempo de execução (veja `module/helpers/a11y.mjs`). */
function namedAtRuntime(el) {
  const field = ancestors(el).find((up) => hasClass(up, "mm-styled-field"));
  if (!field) return false;
  const label = elementsOf(field).find((e) => e.tag === "label");
  if (!label || label.attrs.for) return false;
  return elementsOf(field).filter(isControl).length === 1;
}

/**
 * Problemas de HTML e de acessibilidade de uma ficha ou janela já desenhada: id repetido, nome de campo repetido, imagem sem
 * `alt`, botão sem `type` (dentro de um formulário ele envia a ficha), manipulador de evento escrito no HTML, campo sem nome
 * (nem rótulo, `aria-label` ou `title`), `label for` sem alvo e barra com largura inválida.
 * @param {string} html
 * @returns {string[]}
 */
export function accessibilityProblems(html) {
  const problems = [];
  const all = elementsOf(parseHtml(html));
  const ids = new Map();
  for (const el of all) if (el.attrs.id !== undefined) ids.set(el.attrs.id, (ids.get(el.attrs.id) ?? 0) + 1);
  for (const [id, count] of ids) if (count > 1) problems.push(`id repetido: ${id} (${count}x)`);

  const names = new Map();
  for (const el of all) {
    if (!CONTROLS.has(el.tag) || !el.attrs.name || ["radio", "checkbox"].includes(el.attrs.type)) continue;
    names.set(el.attrs.name, (names.get(el.attrs.name) ?? 0) + 1);
  }
  for (const [name, count] of names) if (count > 1) problems.push(`campo repetido: ${name} (${count}x; o formulário grava só o último)`);

  const labelTargets = new Set(all.filter((el) => el.tag === "label" && el.attrs.for).map((el) => el.attrs.for));
  for (const target of labelTargets) if (!ids.has(target)) problems.push(`label for="${target}" sem alvo`);

  for (const el of all) {
    if (el.tag === "img" && el.attrs.alt === undefined) problems.push(`img sem alt: ${el.attrs.src ?? ""}`);
    if (el.tag === "button" && el.attrs.type === undefined) problems.push(`button sem type: ${(el.attrs.class ?? "").trim() || el.attrs["data-action"] || "?"}`);
    for (const name of Object.keys(el.attrs)) if (/^on[a-z]+$/.test(name)) problems.push(`manipulador no HTML: <${el.tag} ${name}>`);
    const width = /width:\s*([^;]*)/.exec(el.attrs.style ?? "")?.[1].trim();
    if (width !== undefined && !/^\d+(\.\d+)?%$/.test(width)) problems.push(`largura inválida: ${el.attrs.style}`);
    if (!isControl(el)) continue;
    const named =
      el.attrs["aria-label"] ||
      el.attrs["aria-labelledby"] ||
      el.attrs.title ||
      (el.attrs.id && labelTargets.has(el.attrs.id)) ||
      ancestors(el).some((up) => up.tag === "label") ||
      namedAtRuntime(el);
    if (!named) problems.push(`campo sem nome: <${el.tag} ${el.attrs.name ?? el.attrs.class ?? el.attrs.type ?? ""}>`);
  }
  return problems;
}
