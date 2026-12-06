/**
 * ApplicationV2 simulada, fiel no que importa para as nossas janelas.
 *
 * O que o Foundry real tem e quebra uma janela que não sabe disso:
 * - `state`, `rendered`, `element`, `window`, `id`, `title`, `options`, `position`, `parts`... são só de leitura:
 *   `this.state = ...` no construtor dá TypeError, e a janela nem abre (foi o erro da 1.14.0).
 * - as ações `close`, `tab` e `toggleControls` são da própria ApplicationV2: um `data-action="tab"` nunca chega
 *   ao nosso código, e sem `data-group` o Foundry dá erro.
 *
 * Para os testes trocarem a raiz da janela, `setElement(app, raiz)`; as contagens ficam em `app.calls`.
 */
import { parseHtml } from "./html.mjs";
import { renderTemplate } from "./foundry-stub.mjs";

const ELEMENT = Symbol("element");

/** Ações que a ApplicationV2 trata sozinha (o mapa `actions` da janela não é consultado para elas). */
export const RESERVED_ACTIONS = Object.freeze(["close", "tab", "toggleControls"]);

/** Junta as opções padrão da cadeia de classes, da base para a mais nova, e as pedidas (como o Foundry). */
function mergeOptions(cls, options) {
  const chain = [];
  for (let c = cls; c && c !== Object; c = Object.getPrototypeOf(c)) {
    if (Object.hasOwn(c, "DEFAULT_OPTIONS")) chain.unshift(c.DEFAULT_OPTIONS);
  }
  const out = {};
  const merge = (dst, src) => {
    for (const [key, value] of Object.entries(src ?? {})) {
      if (value && typeof value === "object" && !Array.isArray(value) && typeof value !== "function") merge((dst[key] ??= {}), value);
      else if (Array.isArray(value) && Array.isArray(dst[key])) dst[key] = [...dst[key], ...value];
      else dst[key] = value;
    }
    return dst;
  };
  for (const defaults of chain) merge(out, defaults);
  return merge(out, options);
}

export class FakeApplicationV2 {
  static RENDER_STATES = Object.freeze({ ERROR: -3, CLOSING: -2, CLOSED: -1, NONE: 0, RENDERING: 1, RENDERED: 2 });

  static DEFAULT_OPTIONS = { id: "app-{id}", classes: [], tag: "div", window: { frame: true, title: "" }, actions: {}, position: {} };

  #state = 0;
  #options;
  #position;

  constructor(options = {}) {
    this.#options = mergeOptions(this.constructor, options);
    this.#position = { ...this.#options.position };
    /** Só para os testes: quantas vezes desenhou, fechou e veio para a frente. */
    this.calls = { render: 0, close: 0, front: 0 };
  }

  get options() {
    return this.#options;
  }
  get state() {
    return this.#state;
  }
  get rendered() {
    return this.#state === FakeApplicationV2.RENDER_STATES.RENDERED;
  }
  get element() {
    return this[ELEMENT] ?? null;
  }
  get window() {
    return { title: null, icon: null, close: null, controls: null };
  }
  get id() {
    return this.#options.id;
  }
  get title() {
    return this.#options.window?.title ?? "";
  }
  get position() {
    return this.#position;
  }
  get parts() {
    return {};
  }
  get form() {
    return null;
  }
  get hasFrame() {
    return this.#options.window?.frame !== false;
  }
  get minimized() {
    return false;
  }
  get tabGroups() {
    return {};
  }
  get classList() {
    return new Set(this.#options.classes ?? []);
  }

  async render() {
    this.calls.render += 1;
    this.#state = FakeApplicationV2.RENDER_STATES.RENDERED;
    return this;
  }
  bringToFront() {
    this.calls.front += 1;
  }
  async close() {
    this.calls.close += 1;
    this.#state = FakeApplicationV2.RENDER_STATES.CLOSED;
    await this._onClose?.({});
    return this;
  }
}

/** Troca a raiz da janela (o Foundry real não deixa: `element` é só de leitura). */
export function setElement(app, element) {
  app[ELEMENT] = element;
}

/** O que a ApplicationV2 entrega para as janelas do sistema. */
export function fakeApplications() {
  return {
    api: {
      ApplicationV2: FakeApplicationV2,
      HandlebarsApplicationMixin: (Base) => class extends Base {},
      DialogV2: foundry.applications?.api?.DialogV2,
    },
  };
}

/** Roda `fn` com a ApplicationV2 simulada no lugar da do Foundry. */
export async function withApplications(fn) {
  const saved = foundry.applications;
  foundry.applications = fakeApplications();
  try {
    return await fn();
  } finally {
    foundry.applications = saved;
  }
}

/**
 * Clica num botão de ação como a ApplicationV2 real: `close`, `tab` e `toggleControls` são dela;
 * o resto vai para `options.actions`. Um `tab` sem `data-group` dá erro, como no Foundry.
 */
export async function clickAction(app, target, event = {}) {
  const action = target?.dataset?.action;
  if (action === "close") return app.close();
  if (action === "tab") {
    if (!target.dataset.tab || !target.dataset.group) throw new Error("You must pass both the tab and tab group identifier");
    return null;
  }
  if (action === "toggleControls") return null;
  const handler = app.options.actions?.[action];
  if (!handler) throw new Error(`ação sem tratador: ${action}`);
  const fn = typeof handler === "function" ? handler : handler.handler;
  return fn.call(app, event, target);
}

/**
 * Desenha as partes da janela como o HandlebarsApplicationMixin: cada parte tem de dar um elemento só.
 * @returns {Promise<Record<string,string>>}   O HTML de cada parte
 */
export async function renderParts(app) {
  const context = await app._prepareContext({});
  const out = {};
  for (const [id, part] of Object.entries(app.constructor.PARTS ?? {})) {
    const html = await renderTemplate(part.template, { ...context, partId: `${app.id}-${id}` });
    const roots = parseHtml(html).children.filter((node) => node.tag);
    const loose = parseHtml(html).children.filter((node) => !node.tag && node.text.trim());
    if (loose.length) throw new Error(`a parte "${id}" tem texto solto fora do elemento: ${loose[0].text.trim().slice(0, 40)}`);
    if (roots.length !== 1) throw new Error(`a parte "${id}" tem de dar um elemento só (deu ${roots.length})`);
    out[id] = html;
  }
  return out;
}
