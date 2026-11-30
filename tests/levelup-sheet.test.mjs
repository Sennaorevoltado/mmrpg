/**
 * Assistente de construção na ficha: a trava, o botão, a janela (modelo e cliques), o que a confirmação grava.
 * Roda sobre o Foundry simulado (tests/support): confere o código e os dados, não substitui testar no Foundry.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadSystem, sampleCharacter } from "./support/load-system.mjs";
import { renderTemplate } from "./support/foundry-stub.mjs";
import { balanceProblems, leakedText } from "./support/html.mjs";
import { FakeElement, makeRoot, eventOn } from "./support/fake-dom.mjs";

const sys = await loadSystem();
const { MarvelMultiverseCharacterSheet, MarvelMultiverseNPCSheet } = sys.sheets;
const L = await import("../module/helpers/levelup.mjs");
const view = await import("../module/helpers/levelup-view.mjs");
const apply = await import("../module/helpers/levelup-apply.mjs");
const app = await import("../module/helpers/levelup-app.mjs");

const settle = () => new Promise((r) => setTimeout(r, 5));

function reset() {
  game.items.clear();
  sys.notices.warn.length = 0;
  sys.notices.info.length = 0;
  sys.notices.error.length = 0;
}

/** Personagem novo: sem atributos de origem na ficha, como na criação pelo Foundry. */
const brandNew = (items = []) => new CONFIG.Actor.documentClass({ name: "Novato", type: "character", items });

/** Itens do mundo para o assistente escolher. */
function seedWorld() {
  reset();
  const make = (name, type, system = {}) => {
    const item = new CONFIG.Item.documentClass({ name, type, system });
    game.items.set(item.id, item);
    return item;
  };
  return {
    forca1: make("Super-Força 1", "power", { powerSet: "Super-Strength" }),
    forca2: make("Super-Força 2", "power", { powerSet: "Super-Strength", prereqPowers: ["Super-Força 1"] }),
    voo1: make("Voo 1", "power", { powerSet: "Flight" }),
    duro: make("Durão", "trait"),
    mental: make("Mental", "tag"),
    mutacao: make("Mutação", "origin", { traits: ["Durão"], tags: ["Mental"], powers: ["Voo 1"] }),
    detetive: make("Detetive", "occupation"),
  };
}

/* -------------------------------------------- */
/*  Dados                                       */
/* -------------------------------------------- */

test("personagem novo começa travado; ficha antiga e importada continua livre", () => {
  const novo = brandNew();
  assert.equal(novo.system.freeEdit, false);
  assert.equal(L.isBuildLocked(novo), true);

  const antigo = sampleCharacter();
  assert.equal(antigo.system.freeEdit, true, "ficha que já tinha atributos não é travada de surpresa");
  assert.equal(L.isBuildLocked(antigo), false);

  const npc = new CONFIG.Actor.documentClass({ name: "Capanga", type: "npc" });
  assert.equal(L.isBuildLocked(npc), false, "NPC nunca trava");

  const escolhido = new CONFIG.Actor.documentClass({ name: "Manual", type: "character", system: { abilities: { mle: { value: 2 } }, freeEdit: false } });
  assert.equal(escolhido.system.freeEdit, false, "quem escolheu travar mantém a trava");
});

/* -------------------------------------------- */
/*  Ficha travada e livre                       */
/* -------------------------------------------- */

async function renderSheet(actor, Sheet = MarvelMultiverseCharacterSheet) {
  const sheet = new Sheet(actor);
  const html = await renderTemplate(sheet.template, sheet.getData());
  return { sheet, html };
}

test("ficha travada: Rank e atributos só leitura, sem criar, apagar nem biblioteca, com o botão do assistente", async () => {
  seedWorld();
  const actor = brandNew([
    { name: "Voo 1", type: "power", system: { powerSet: "Flight" } },
    { name: "Durão", type: "trait" },
    { name: "Mental", type: "tag" },
    { name: "Mutação", type: "origin" },
    { name: "Detetive", type: "occupation" },
  ]);
  const { sheet, html } = await renderSheet(actor);
  assert.equal(sheet.getData().buildLocked, true);
  assert.deepEqual(leakedText(html), []);
  assert.deepEqual(balanceProblems(html), []);
  assert.deepEqual([...sys.missingKeys], []);

  assert.match(html, /name="system\.attributes\.rank\.value"[^>]*readonly/);
  assert.match(html, /name="system\.abilities\.mle\.value"[^>]*readonly/);
  assert.ok(html.includes("mm-levelup-open") && html.includes("Completar construção"), "construção começada: botão de completar");
  assert.ok(html.includes("mm-free-edit") && html.includes("Editar livremente"));
  assert.ok(html.includes("Construção travada"));

  const criaveis = [...html.matchAll(/item-create[^>]*data-type="(\w+)"/g)].map((m) => m[1]);
  assert.ok(criaveis.length > 0 && criaveis.every((type) => ["form", "weapon", "item"].includes(type)), `só formas e equipamento continuam criáveis (${criaveis})`);
  assert.ok(!html.includes("item-delete"), "sem lixeira nas listas travadas");
  assert.ok(!html.includes("mm-pick-add"), "sem seletor de origem, ocupação, traço e tag");
  assert.ok(!html.includes("mm-library-block"), "sem biblioteca de poderes");
  for (const nome of ["Voo 1", "Durão", "Mental", "Mutação", "Detetive"]) assert.ok(html.includes(nome), `${nome} continua visível`);
});

test("edição livre: a ficha volta a ser a de antes, com o botão de travar de novo", async () => {
  seedWorld();
  const { html } = await renderSheet(sampleCharacter());
  assert.doesNotMatch(html, /name="system\.attributes\.rank\.value"[^>]*readonly/);
  assert.doesNotMatch(html, /name="system\.abilities\.mle\.value"[^>]*readonly/);
  assert.ok(html.includes("item-create") && html.includes("mm-library-block") && html.includes("mm-pick-add"));
  assert.ok(html.includes("Travar de novo"));
  assert.ok(html.includes("Edição livre ligada"));
  assert.ok(html.includes("mm-levelup-open"), "o assistente continua à mão");
});

test("o rótulo do botão acompanha o estado: criar, subir ou completar", async () => {
  seedWorld();
  const label = async (actor) => {
    const { sheet } = await renderSheet(actor);
    return sheet.getData().levelUp.label;
  };
  assert.equal(await label(brandNew()), "Criar personagem");
  assert.equal(await label(sampleCharacter()), "Criar personagem", "atributos soltos, mas nenhum item: ainda é criar");
  const comeco = sampleCharacter({ items: [{ name: "Voo 1", type: "power", system: { powerSet: "Flight" } }] });
  assert.equal(await label(comeco), "Completar construção", "começou, mas não está completa");

  const completo = new CONFIG.Actor.documentClass({
    name: "Pronto",
    type: "character",
    system: { attributes: { rank: { value: 1 } }, abilities: { mle: { value: 3 }, agl: { value: 2 } } },
    items: [1, 2, 3, 4].map((n) => ({ name: `P${n}`, type: "power", system: { powerSet: "Basic" } })).concat([{ name: "Durão", type: "trait" }]),
  });
  assert.equal(await label(completo), "Subir de Rank");
});

test("NPC não tem trava nem botão do assistente", async () => {
  seedWorld();
  const npc = new CONFIG.Actor.documentClass({ name: "Capanga", type: "npc", items: [{ name: "Soco", type: "power", system: { powerSet: "Basic" } }] });
  const { sheet, html } = await renderSheet(npc, MarvelMultiverseNPCSheet);
  assert.equal(sheet.getData().buildLocked, false);
  assert.ok(!html.includes("mm-levelup-open") && !html.includes("mm-free-edit"));
  assert.ok(html.includes("item-create") && html.includes("item-delete"));
  assert.doesNotMatch(html, /name="system\.abilities\.mle\.value"[^>]*readonly/);
});

/* -------------------------------------------- */
/*  Guardas e cliques                           */
/* -------------------------------------------- */

function wire(actor) {
  const sheet = new MarvelMultiverseCharacterSheet(actor);
  const root = makeRoot();
  sheet.activateListeners(root);
  return { sheet, root };
}

const click = (root, el) => root.fire("click", eventOn(el));
const row = (itemId) => new FakeElement({ tag: "li", classes: ["item"], dataset: { itemId } });

test("travada: soltar, criar, adicionar da biblioteca e apagar poder, traço ou tag são barrados com aviso", async () => {
  const world = seedWorld();
  const actor = brandNew([{ name: "Voo 1", type: "power", system: { powerSet: "Flight" } }]);
  const { sheet, root } = wire(actor);
  const before = actor.items.size;

  assert.deepEqual(await sheet._onDropItemCreate(world.forca1.toObject(), null), []);
  assert.deepEqual(await sheet._addWorldItem(world.duro.id, null), []);
  assert.equal(await sheet._onItemCreate(eventOn({}), { dataset: { type: "power", powerSet: "Basic" } }), null);
  const picker = new FakeElement({ classes: ["mm-picker"] });
  picker.querySelector = () => ({ value: world.duro.id });
  click(root, new FakeElement({ tag: "a", classes: ["mm-pick-add"], parent: picker }));
  click(root, new FakeElement({ tag: "a", classes: ["lib-add"], parent: new FakeElement({ tag: "li", classes: ["mm-lib-row"], dataset: { id: world.voo1.id } }) }));
  const voo = actor.items.find((i) => i.name === "Voo 1");
  click(root, new FakeElement({ tag: "a", classes: ["item-delete"], parent: row(voo.id) }));
  await settle();

  assert.equal(actor.items.size, before, "nada entrou nem saiu");
  assert.ok(sys.notices.warn.length >= 4);
  assert.match(sys.notices.warn.at(-1), /travada/);
});

test("travada: arma, item e forma passam; o assistente passa pela trava com force", async () => {
  const world = seedWorld();
  const actor = brandNew();
  const { sheet } = wire(actor);

  const [arma] = await sheet._onDropItemCreate({ name: "Escudo", type: "weapon" }, null);
  assert.equal(arma.name, "Escudo", "equipamento não é protegido");

  const criados = await sheet._addWorldItem(world.forca1.id, null, { force: true });
  assert.equal(criados.length, 1);
  assert.ok(actor.items.some((i) => i.name === "Super-Força 1"));
});

test("travada: a origem pelo assistente cria o que concede (traço, tag, poder), sem duplicar", async () => {
  const world = seedWorld();
  const actor = brandNew();
  const { sheet } = wire(actor);
  await sheet._addWorldItem(world.mutacao.id, null, { force: true });
  const names = actor.items.map((i) => `${i.type}:${i.name}`).sort();
  assert.deepEqual(names, ["origin:Mutação", "power:Voo 1", "tag:Mental", "trait:Durão"]);
});

test("edição livre: criar, soltar e apagar funcionam como antes", async () => {
  const world = seedWorld();
  const actor = sampleCharacter();
  const { sheet, root } = wire(actor);
  const [forca] = await sheet._onDropItemCreate(world.forca1.toObject(), null);
  assert.equal(forca.name, "Super-Força 1");
  click(root, new FakeElement({ tag: "a", classes: ["item-delete"], parent: row(forca.id) }));
  await settle();
  assert.ok(!actor.items.some((i) => i.name === "Super-Força 1"));
  assert.equal(sys.notices.warn.length, 0);
});

test("o botão de edição livre liga e desliga a trava", async () => {
  seedWorld();
  const actor = brandNew();
  const { root } = wire(actor);
  const updates = [];
  actor.update = async (data) => updates.push(data);
  click(root, new FakeElement({ tag: "button", classes: ["mm-free-edit"] }));
  assert.deepEqual(updates.pop(), { "system.freeEdit": true });

  const livre = sampleCharacter();
  const wired = wire(livre);
  livre.update = async (data) => updates.push(data);
  click(wired.root, new FakeElement({ tag: "button", classes: ["mm-free-edit"] }));
  assert.deepEqual(updates.pop(), { "system.freeEdit": false });
});

/* -------------------------------------------- */
/*  Modelo da janela                            */
/* -------------------------------------------- */

test("a foto da ficha e os itens do mundo chegam como o assistente espera", () => {
  const world = seedWorld();
  const actor = sampleCharacter({ items: [{ name: "Voo 1", type: "power", system: { powerSet: "Flight" } }, { name: "Mental", type: "tag" }] });
  const state = view.captureState(actor);
  assert.equal(state.rank, 2);
  assert.equal(state.abilities.mle, 3);
  assert.deepEqual(state.powers.map((p) => p.name), ["Voo 1"]);
  assert.deepEqual(state.tags, ["Mental"]);

  const loaded = view.loadWorld();
  assert.deepEqual(loaded.powers.map((p) => p.name), ["Super-Força 1", "Super-Força 2", "Voo 1"]);
  assert.equal(loaded.origins[0].id, world.mutacao.id);
  assert.deepEqual(loaded.origins[0].system.traits, ["Durão"]);
});

function wizardView(step, edit = (d) => d) {
  const actor = brandNew();
  const state = view.captureState(actor);
  const loaded = view.loadWorld();
  const draft = edit(L.newDraft(state), state, loaded);
  return { state, loaded, draft, data: view.buildWizardView({ state, world: loaded, draft, step }) };
}

test("cada passo da janela renderiza sem texto solto, com as marcas em ordem", async () => {
  seedWorld();
  for (const step of L.WIZARD_STEPS) {
    const { data } = wizardView(step);
    const html = await renderTemplate("systems/mmrpg/templates/actor/levelup.hbs", data);
    assert.deepEqual(leakedText(html), [], `passo ${step}`);
    assert.deepEqual(balanceProblems(html), [], `passo ${step}`);
    assert.ok(html.includes('data-action="cancel"'), `passo ${step}: botão cancelar`);
  }
  assert.deepEqual([...sys.missingKeys], []);
});

test("passo do Rank: opções de Rank, origem e ocupação; a origem escolhida mostra o que concede", async () => {
  const world = seedWorld();
  const { data } = wizardView("rank", (d, state) => L.setBackground(L.setBackground(L.setTargetRank(state, d, 2), "origin", world.mutacao.id), "occupation", world.detetive.id));
  assert.deepEqual(data.rank.options.map((o) => o.value), [1, 2, 3, 4, 5, 6]);
  assert.equal(data.rank.to, 2);
  assert.equal(data.rank.changed, true);
  assert.equal(data.needOrigin && data.needOccupation, true);
  assert.deepEqual(data.grants.powers, ["Voo 1"]);
  assert.deepEqual(data.grants.traits, ["Durão"]);
  assert.deepEqual(data.grants.tags, ["Mental"]);

  const html = await renderTemplate("systems/mmrpg/templates/actor/levelup.hbs", data);
  assert.ok(html.includes('data-action="rank"') && html.includes("Mutação") && html.includes("Detetive"));
  assert.match(html, /<option value="[^"]+" selected>Mutação<\/option>/);
});

test("passo dos atributos: linhas com −/+, valor e o que mudou", async () => {
  seedWorld();
  const { data } = wizardView("points", (d) => L.adjustAbility(L.adjustAbility(d, "mle", 1), "mle", 1));
  const mle = data.abilityRows.find((r) => r.key === "mle");
  assert.equal(mle.value, 2);
  assert.equal(mle.changed, true);
  assert.equal(mle.before, 0);
  const pontos = data.meters.find((m) => m.key === "points");
  assert.equal(pontos.used, 2);
  assert.equal(pontos.allowed, 5);
  assert.match(pontos.text, /^2 de 5/);

  const html = await renderTemplate("systems/mmrpg/templates/actor/levelup.hbs", data);
  assert.equal([...html.matchAll(/data-action="adjust"/g)].length, 12, "dois botões por atributo");
  assert.match(html, /class="mm-lu-ability"[^>]*data-ability="mle"|data-ability="mle"[^>]*class="mm-lu-ability"|mm-lu-ability" data-ability="mle" value="2"/);
});

test("passo dos poderes: grupos por conjunto, escolhido marcado, bloqueado com o que falta", async () => {
  const world = seedWorld();
  const { data } = wizardView("powers", (d) => L.togglePick(d, "powers", world.forca1.id));
  const forca = data.powerGroups.find((g) => g.rows.some((r) => r.id === world.forca1.id));
  assert.ok(forca, "grupo do conjunto da Super-Força");
  const [um, dois] = forca.rows;
  assert.equal(um.picked, true);
  assert.equal(um.status, "picked");
  assert.equal(dois.status, "ok", "marcar o 1 libera o 2");

  const { data: semUm } = wizardView("powers");
  const bloqueado = semUm.powerGroups.flatMap((g) => g.rows).find((r) => r.id === world.forca2.id);
  assert.equal(bloqueado.status, "blocked");
  assert.equal(bloqueado.disabled, true);

  const html = await renderTemplate("systems/mmrpg/templates/actor/levelup.hbs", data);
  assert.ok(html.includes('data-action="toggle"') && html.includes('data-kind="powers"'));
  assert.match(html, /aria-pressed="true"/);
});

test("passo dos traços e tags: uma escolha de traço por Rank; as tags não gastam escolha", async () => {
  const world = seedWorld();
  const { data } = wizardView("traits", (d) => L.togglePick(L.togglePick(d, "traits", world.duro.id), "tags", world.mental.id));
  assert.equal(data.traitRows.find((r) => r.id === world.duro.id).picked, true);
  assert.equal(data.tagRows.find((r) => r.id === world.mental.id).picked, true);
  const html = await renderTemplate("systems/mmrpg/templates/actor/levelup.hbs", data);
  assert.ok(html.includes('data-kind="traits"') && html.includes('data-kind="tags"'));
});

test("revisão: sem mudança não deixa confirmar; com mudança lista o que vai gravar; estourar a cota trava", async () => {
  const world = seedWorld();
  const vazio = wizardView("review");
  assert.equal(vazio.data.nothingToDo, true);
  assert.equal(vazio.data.canFinish, false);
  let html = await renderTemplate("systems/mmrpg/templates/actor/levelup.hbs", vazio.data);
  assert.match(html, /data-action="finish"[^>]*disabled/);

  const ok = wizardView("review", (d) => L.togglePick(L.adjustAbility(d, "mle", 2), "powers", world.voo1.id));
  assert.equal(ok.data.canFinish, true);
  assert.equal(ok.data.blockedCount, 0);
  assert.ok(ok.data.hasLeftovers, "sobra ponto e escolhas: avisa, mas deixa confirmar");
  html = await renderTemplate("systems/mmrpg/templates/actor/levelup.hbs", ok.data);
  assert.doesNotMatch(html, /data-action="finish"[^>]*disabled/);
  assert.ok(html.includes("Voo 1"));

  const estourado = wizardView("review", (d) => ({ ...d, abilities: { ...d.abilities, mle: 4, agl: 4, res: 4 } }));
  assert.ok(estourado.data.blockedCount > 0);
  assert.equal(estourado.data.canFinish, false);
  html = await renderTemplate("systems/mmrpg/templates/actor/levelup.hbs", estourado.data);
  assert.ok(html.includes("corrija antes de confirmar"));
});

test("navegação: voltar só do segundo passo em diante, avançar até a revisão, confirmar só na revisão", () => {
  seedWorld();
  const first = wizardView("rank").data;
  assert.deepEqual([first.canBack, first.canNext, first.isLast], [false, true, false]);
  const mid = wizardView("powers").data;
  assert.deepEqual([mid.canBack, mid.canNext, mid.isLast], [true, true, false]);
  const last = wizardView("review").data;
  assert.deepEqual([last.canBack, last.canNext, last.isLast], [true, false, true]);
  assert.deepEqual(last.steps.map((s) => s.current), [false, false, false, false, true]);
});

/* -------------------------------------------- */
/*  Confirmar                                   */
/* -------------------------------------------- */

test("confirmar grava o Rank e os atributos, cria os itens na ordem e anota no histórico", async () => {
  const world = seedWorld();
  const actor = brandNew();
  const state = view.captureState(actor);
  const loaded = view.loadWorld();
  let draft = L.newDraft(state);
  draft = L.setTargetRank(state, draft, 2);
  draft = L.adjustAbility(L.adjustAbility(draft, "mle", 3), "vig", 1);
  draft = L.setBackground(draft, "origin", world.mutacao.id);
  draft = L.setBackground(draft, "occupation", world.detetive.id);
  draft = L.togglePick(L.togglePick(draft, "powers", world.forca1.id), "powers", world.forca2.id);
  draft = L.togglePick(draft, "traits", world.duro.id);

  const order = [];
  const logged = [];
  actor.logHistory = async (entry) => logged.push(entry);
  const updates = [];
  actor.update = async (data) => updates.push(data);

  const result = await apply.applyDraft(actor, state, loaded, draft, {
    addItem: async (id) => order.push(game.items.get(id).name),
  });

  assert.equal(result.applied, true);
  assert.deepEqual(result.failed, []);
  assert.equal(updates.length, 1);
  assert.equal(updates[0]["system.attributes.rank.value"], 2);
  assert.equal(updates[0]["system.abilities.mle.value"], 3);
  assert.equal(updates[0]["system.abilities.vig.value"], 1);
  assert.deepEqual(order, ["Mutação", "Detetive", "Super-Força 1", "Super-Força 2", "Durão"]);
  assert.equal(logged.length, 1);
  assert.equal(logged[0].type, "build");
  assert.match(logged[0].text, /Rank 1 → 2/);
  assert.match(logged[0].text, /Super-Força 1/);

  apply.notifyApplied(result);
  assert.equal(sys.notices.info.at(-1), "Construção atualizada.");
});

test("confirmar sem mudança não grava nada; item que falha é contado e o resto segue", async () => {
  const world = seedWorld();
  const actor = brandNew();
  const state = view.captureState(actor);
  const loaded = view.loadWorld();
  const updates = [];
  actor.update = async (data) => updates.push(data);

  const nada = await apply.applyDraft(actor, state, loaded, L.newDraft(state), { addItem: async () => assert.fail("não devia criar") });
  assert.equal(nada.applied, false);
  assert.equal(updates.length, 0);

  const draft = L.togglePick(L.togglePick(L.newDraft(state), "powers", world.voo1.id), "powers", world.forca1.id);
  const criados = [];
  const warn = console.warn;
  console.warn = () => {};
  let result;
  try {
    result = await apply.applyDraft(actor, state, loaded, draft, {
      addItem: async (id) => {
        if (id === world.voo1.id) throw new Error("falhou");
        criados.push(id);
      },
    });
  } finally {
    console.warn = warn;
  }
  assert.deepEqual(result.failed, [world.voo1.id]);
  assert.deepEqual(criados, [world.forca1.id]);
  apply.notifyApplied(result);
  assert.match(sys.notices.warn.at(-1), /1 item/);
});

test("confirmar de verdade na ficha travada cria os itens passando pela trava", async () => {
  const world = seedWorld();
  const actor = brandNew();
  const state = view.captureState(actor);
  const loaded = view.loadWorld();
  const draft = L.setBackground(L.togglePick(L.newDraft(state), "powers", world.forca1.id), "origin", world.mutacao.id);
  actor.update = async () => {};
  actor.logHistory = async () => {};
  const result = await apply.applyDraft(actor, state, loaded, draft, { addItem: (id) => new MarvelMultiverseCharacterSheet(actor)._addWorldItem(id, null, { force: true }) });
  assert.equal(result.failed.length, 0);
  assert.deepEqual(actor.items.map((i) => i.name).sort(), ["Durão", "Mental", "Mutação", "Super-Força 1", "Voo 1"]);
});

/* -------------------------------------------- */
/*  Janela (ApplicationV2 simulada)             */
/* -------------------------------------------- */

/** Só o bastante de ApplicationV2 para a classe do assistente rodar. */
function fakeApplications() {
  class FakeApplicationV2 {
    constructor(options = {}) {
      this.options = options;
      this.rendered = 0;
      this.closed = 0;
      this.element = null;
    }
    async render() {
      this.rendered += 1;
      return this;
    }
    bringToFront() {
      this.front = (this.front ?? 0) + 1;
    }
    async close() {
      this.closed += 1;
      await this._onClose?.({});
    }
  }
  return { api: { ApplicationV2: FakeApplicationV2, HandlebarsApplicationMixin: (Base) => class extends Base {} } };
}

async function withApplications(fn) {
  const saved = foundry.applications;
  foundry.applications = fakeApplications();
  try {
    await fn();
  } finally {
    foundry.applications = saved;
  }
}

test("abrir o assistente: uma janela por personagem; sem a API avisa em vez de quebrar", async () => {
  seedWorld();
  const actor = brandNew();

  const saved = foundry.applications;
  foundry.applications = undefined;
  try {
    assert.equal(await app.openLevelUp(actor), null);
    assert.match(sys.notices.warn.at(-1), /Editar livremente|Free edit/);
  } finally {
    foundry.applications = saved;
  }

  await withApplications(async () => {
    const first = await app.openLevelUp(actor);
    assert.equal(first.rendered, 1);
    assert.equal(first.options.id, `mmrpg-levelup-${actor.id}`);
    const again = await app.openLevelUp(actor);
    assert.equal(again, first, "a mesma janela");
    assert.equal(first.front, 1, "trazida para a frente");
    await first.close();
    const reopened = await app.openLevelUp(actor);
    assert.notEqual(reopened, first, "depois de fechar abre outra");
    await reopened.close();
  });
});

test("janela: avançar, voltar, ir a um passo, escolher Rank, ajustar, marcar e confirmar", async () => {
  const world = seedWorld();
  const actor = brandNew();
  actor.update = async (data) => Object.assign((actor.__updates ??= {}), data);
  actor.logHistory = async () => {};

  await withApplications(async () => {
    const win = await app.openLevelUp(actor);
    const cls = win.constructor;
    const act = (name, dataset = {}) => cls.DEFAULT_OPTIONS.actions[name].call(win, {}, { dataset });

    assert.equal(win.step, "rank");
    act("next");
    assert.equal(win.step, "points");
    act("back");
    act("back");
    assert.equal(win.step, "rank", "não passa do primeiro");
    act("goto", { step: "powers" });
    assert.equal(win.step, "powers");
    act("goto", { step: "inexistente" });
    assert.equal(win.step, "powers", "passo desconhecido é ignorado");
    for (let i = 0; i < 9; i++) act("next");
    assert.equal(win.step, "review", "não passa do último");

    act("rank", { rank: "2" });
    assert.equal(win.draft.targetRank, 2);
    act("adjust", { ability: "mle", delta: "2" });
    assert.equal(win.draft.abilities.mle, 2);
    act("toggle", { kind: "powers", id: world.voo1.id });
    assert.deepEqual(win.draft.powers, [world.voo1.id]);

    const data = await win._prepareContext();
    assert.equal(data.stepReview, true);
    assert.equal(data.canFinish, true);

    // Confirmar: grava e fecha a janela.
    win.actor.sheet = { _addWorldItem: async (id, event, options) => (win.__added ??= []).push([id, options]) };
    await cls.DEFAULT_OPTIONS.actions.finish.call(win);
    assert.equal(actor.__updates["system.attributes.rank.value"], 2);
    assert.deepEqual(win.__added, [[world.voo1.id, { force: true }]]);
    assert.equal(win.closed, 1);
    assert.equal(sys.notices.info.at(-1), "Construção atualizada.");
  });
});

test("janela: cancelar fecha sem gravar; um erro ao confirmar avisa e deixa tentar de novo", async () => {
  const world = seedWorld();
  const actor = brandNew();
  let updates = 0;
  actor.update = async () => {
    updates += 1;
  };

  await withApplications(async () => {
    const win = await app.openLevelUp(actor);
    const actions = win.constructor.DEFAULT_OPTIONS.actions;
    actions.cancel.call(win);
    await settle();
    assert.equal(win.closed, 1);
    assert.equal(updates, 0);

    const retry = await app.openLevelUp(actor);
    retry.draft = L.togglePick(retry.draft, "powers", world.voo1.id);
    actor.logHistory = async () => {
      throw new Error("histórico quebrou");
    };
    retry.actor.sheet = { _addWorldItem: async () => [] };
    const error = console.error;
    console.error = () => {};
    try {
      await retry.constructor.DEFAULT_OPTIONS.actions.finish.call(retry);
    } finally {
      console.error = error;
    }
    assert.equal(retry.busy, false, "libera para tentar de novo");
    assert.equal(retry.closed, 0, "a janela continua aberta");
    assert.ok(sys.notices.error.length >= 1);
    await retry.close();
  });
});
