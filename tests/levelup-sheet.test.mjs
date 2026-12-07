/**
 * Construtor de Personagem na ficha: a trava, os botões, a janela (modelo e cliques), o que a confirmação grava.
 * Roda sobre o Foundry simulado (tests/support): confere o código e os dados, não substitui testar no Foundry.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadSystem, sampleCharacter } from "./support/load-system.mjs";
import { renderTemplate } from "./support/foundry-stub.mjs";
import { balanceProblems, leakedText } from "./support/html.mjs";
import { FakeElement, makeRoot, eventOn } from "./support/fake-dom.mjs";
import { setElement, withApplications } from "./support/fake-app-v2.mjs";

const sys = await loadSystem();
const { MarvelMultiverseCharacterSheet, MarvelMultiverseNPCSheet } = sys.sheets;
const L = await import("../module/helpers/levelup.mjs");
const view = await import("../module/helpers/levelup-view.mjs");
const apply = await import("../module/helpers/levelup-apply.mjs");
const app = await import("../module/helpers/levelup-app.mjs");
const session = await import("../module/helpers/builder-session.mjs");
const R = await import("../module/helpers/rules.mjs");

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
    rapido: make("Reflexos Rápidos", "trait"),
    extra: make("Extraordinary Origin", "trait"),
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

test("editar a ficha não liga a edição livre nem desliga o cálculo automático (o Foundry migra também cada mudança)", async () => {
  reset();
  const novo = brandNew();
  game.actors.set(novo.id, novo);
  // O formulário da ficha manda todos os campos de uma vez: atributos, Saúde e Foco máximos...
  await novo.update({ name: "Nova", "system.abilities.mle.value": 0, "system.health.max": 30, "system.focus.max": 30, "system.codename": "Faísca" });
  assert.equal(novo.system.freeEdit, false, "continua travado no Construtor");
  assert.equal(L.isBuildLocked(novo), true);
  assert.equal(novo.system.autoResources, true, "Saúde e Foco continuam automáticos");

  const capanga = new CONFIG.Actor.documentClass({ name: "Capanga", type: "npc", items: [], system: { autoResources: true } });
  await capanga.update({ "system.health.max": 20, "system.abilities.mle.value": 1 });
  assert.equal(capanga.system.autoResources, true, "o NPC com cálculo automático continua assim");

  // A ficha inteira de antes (do mundo ou de um arquivo) continua como era.
  const velho = new CONFIG.Actor.documentClass({ name: "Velho", type: "character", items: [], system: { abilities: { mle: { value: 2 } }, health: { value: 5, max: 40 } } });
  assert.equal(velho.system.freeEdit, true);
  assert.equal(velho.system.autoResources, false);
});

/* -------------------------------------------- */
/*  Ficha travada e livre                       */
/* -------------------------------------------- */

async function renderSheet(actor, Sheet = MarvelMultiverseCharacterSheet) {
  const sheet = new Sheet(actor);
  const html = await renderTemplate(sheet.template, sheet.getData());
  return { sheet, html };
}

test("ficha travada: Rank e atributos só leitura, sem criar nem apagar, com o botão do Construtor", async () => {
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
  assert.ok(criaveis.length > 0 && criaveis.every((type) => ["form", "weapon", "item", "iconic"].includes(type)), `só formas, equipamento e itens icônicos continuam criáveis (${criaveis})`);
  assert.ok(!html.includes("item-delete"), "sem lixeira nas listas travadas");
  assert.ok(!html.includes("mm-pick-add") && !html.includes("mm-library-block"), "escolher da biblioteca é no Construtor, não mais numa aba da ficha");
  assert.ok(!html.includes('data-tab="build"'), "a aba Construção saiu");
  for (const nome of ["Voo 1", "Durão", "Mental", "Mutação", "Detetive"]) assert.ok(html.includes(nome), `${nome} continua visível`);
});

test("edição livre: a ficha volta a ser a de antes, com o botão de travar de novo", async () => {
  seedWorld();
  const { html } = await renderSheet(
    sampleCharacter({
      items: [
        { name: "Voo 1", type: "power", system: { powerSet: "Flight" } },
        { name: "Durão", type: "trait" },
        { name: "Mental", type: "tag" },
        { name: "Mutação", type: "origin" },
        { name: "Detetive", type: "occupation" },
      ],
    })
  );
  assert.doesNotMatch(html, /name="system\.attributes\.rank\.value"[^>]*readonly/);
  assert.doesNotMatch(html, /name="system\.abilities\.mle\.value"[^>]*readonly/);
  assert.ok(html.includes("item-create") && html.includes("item-delete"));
  assert.ok([...html.matchAll(/item-delete/g)].length >= 5, "lixeira em poder, traço, tag, origem e ocupação");
  assert.ok(html.includes("Travar de novo"));
  assert.ok(html.includes("Edição livre ligada"));
  assert.ok(html.includes("mm-levelup-open"), "o Construtor continua à mão");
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

test("travada: soltar, criar e apagar poder, traço ou tag são barrados com aviso", async () => {
  const world = seedWorld();
  const actor = brandNew([{ name: "Voo 1", type: "power", system: { powerSet: "Flight" } }]);
  const { sheet, root } = wire(actor);
  const before = actor.items.size;

  assert.deepEqual(await sheet._onDropItemCreate(world.forca1.toObject(), null), []);
  assert.deepEqual(await sheet._addWorldItem(world.duro.id, null), []);
  assert.equal(await sheet._onItemCreate(eventOn({}), { dataset: { type: "power", powerSet: "Basic" } }), null);
  const voo = actor.items.find((i) => i.name === "Voo 1");
  click(root, new FakeElement({ tag: "a", classes: ["item-delete"], parent: row(voo.id) }));
  await settle();

  assert.equal(actor.items.size, before, "nada entrou nem saiu");
  assert.ok(sys.notices.warn.length >= 4, "um aviso para cada tentativa");
  assert.match(sys.notices.warn.at(-1), /travada/);
});

test("travada: arma, item e forma passam; o Construtor passa pela trava com force", async () => {
  const world = seedWorld();
  const actor = brandNew();
  const { sheet } = wire(actor);

  const [arma] = await sheet._onDropItemCreate({ name: "Escudo", type: "weapon" }, null);
  assert.equal(arma.name, "Escudo", "equipamento não é protegido");

  const criados = await sheet._addWorldItem(world.forca1.id, null, { force: true });
  assert.equal(criados.length, 1);
  assert.ok(actor.items.some((i) => i.name === "Super-Força 1"));
});

test("travada: a origem pelo Construtor cria o que concede (traço, tag, poder), sem duplicar", async () => {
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

test("barra do Construtor: a conferência fica verde sem avisos e amarela com a conta e o motivo de cada um", async () => {
  seedWorld();
  const ok = await renderSheet(brandNew());
  const bom = ok.sheet.getData().levelUp;
  assert.equal(bom.checkOk, true);
  assert.equal(bom.checkText, "Conferência: tudo certo");
  assert.match(ok.html, /class="mm-levelup-check -ok"/);
  assert.ok(ok.html.includes("fa-circle-check"));

  const estourada = sampleCharacter({ system: { attributes: { rank: { value: 1 } }, abilities: { mle: { value: 5 }, agl: { value: 5 } } } });
  const { sheet, html } = await renderSheet(estourada);
  const ruim = sheet.getData().levelUp;
  assert.equal(ruim.checkOk, false);
  assert.match(ruim.checkText, /^Conferência: \d+ aviso\(s\)$/);
  assert.match(ruim.checkTip, /^Abre o Construtor na Revisão\./, "a dica começa dizendo para onde o botão leva");
  assert.match(ruim.checkTip, /Melee está em 5, acima do teto 4/);
  assert.match(html, /class="mm-levelup-check -warn"/);
  assert.ok(html.includes("fa-triangle-exclamation"));
  assert.deepEqual(leakedText(html), []);
});

test("barra do Construtor: o botão do Construtor abre no primeiro passo e a conferência abre na Revisão", async () => {
  seedWorld();
  const actor = brandNew();
  const { root } = wire(actor);
  await withApplications(async () => {
    click(root, new FakeElement({ tag: "button", classes: ["mm-levelup-open"] }));
    await settle();
    const win = await app.openLevelUp(actor);
    assert.equal(win.step, "concept", "o botão do Construtor abre do começo");

    click(root, new FakeElement({ tag: "button", classes: ["mm-levelup-check"] }));
    await settle();
    assert.equal(win.step, "review", "a conferência leva à Revisão, na mesma janela");
    assert.equal(await app.openLevelUp(actor), win, "ainda uma janela só");
    await win.close();
  });
});

test("barra do Construtor: quem não é dono da ficha não abre o Construtor", async () => {
  seedWorld();
  const actor = brandNew();
  Object.defineProperty(actor, "isOwner", { get: () => false });
  const { root } = wire(actor);
  await withApplications(async () => {
    click(root, new FakeElement({ tag: "button", classes: ["mm-levelup-open"] }));
    click(root, new FakeElement({ tag: "button", classes: ["mm-levelup-check"] }));
    await settle();
    assert.equal(await app.openLevelUp(actor), null, "sem dono, nada abre");
    assert.match(sys.notices.warn.at(-1), /controla/);
  });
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

test("o Construtor mostra o ícone do nome de cada poder, traço, tag, origem e ocupação, e respeita a imagem da pessoa", () => {
  reset();
  const add = (name, type, system = {}, img) => {
    const item = new CONFIG.Item.documentClass({ name, type, system, ...(img ? { img } : {}) });
    game.items.set(item.id, item);
    return item;
  };
  add("Flight", "power", { powerSet: "Flight" });
  add("Poder Sem Nome Conhecido", "power", { powerSet: "Magic" });
  add("Evasion", "power", { powerSet: "Basic" }, "imagens/poderes/evasao.webp");
  add("Group Flight", "power", { powerSet: "Flight", prereqPowers: ["Flight"] }, "systems/mmrpg/icons/default/padrao/poder.svg");
  add("Sneaky", "trait");
  add("Mentor", "tag");
  add("Mutant", "origin");
  add("Spy", "occupation");
  const root = "systems/mmrpg/icons/default";

  const powers = Object.fromEntries(wizardView("powers").data.powerGroups.flatMap((g) => g.rows).map((r) => [r.name, r.img]));
  assert.equal(powers["Flight"], `${root}/poderes/flight.svg`);
  assert.equal(powers["Poder Sem Nome Conhecido"], `${root}/conjuntos/magic.svg`, "sem nome conhecido, o ícone do conjunto");
  assert.equal(powers["Evasion"], "imagens/poderes/evasao.webp", "a imagem da pessoa vale mais");
  assert.equal(powers["Group Flight"], `${root}/poderes/group-flight.svg`, "o ícone padrão antigo é trocado pelo do nome");

  const traits = wizardView("traits").data;
  assert.equal(traits.traitRows.find((r) => r.name === "Sneaky").img, `${root}/tracos/sneaky.svg`);
  assert.equal(traits.tagRows.find((r) => r.name === "Mentor").img, `${root}/tags/mentor.svg`);
  assert.equal(wizardView("origin").data.originRows.find((r) => r.name === "Mutant").img, `${root}/origens/mutant.svg`);
  assert.equal(wizardView("occupation").data.occupationRows.find((r) => r.name === "Spy").img, `${root}/ocupacoes/spy.svg`);
});

test("na revisão, o que a ficha já tem mostra o ícone do nome mesmo sem estar no mundo", () => {
  seedWorld();
  const actor = brandNew([
    { name: "Sneaky", type: "trait" },
    { name: "Mentor", type: "tag" },
    { name: "Mutant", type: "origin" },
    { name: "Spy", type: "occupation" },
  ]);
  const state = view.captureState(actor);
  const data = view.buildWizardView({ state, world: view.loadWorld(), draft: L.newDraft(state), step: "review" });
  const root = "systems/mmrpg/icons/default";
  const img = (list, name) => list.find((entry) => entry.name === name)?.img;
  assert.equal(img(data.review.traits, "Sneaky"), `${root}/tracos/sneaky.svg`);
  assert.equal(img(data.review.tags, "Mentor"), `${root}/tags/mentor.svg`);
  assert.equal(img(data.review.origins, "Mutant"), `${root}/origens/mutant.svg`);
  assert.equal(img(data.review.occupations, "Spy"), `${root}/ocupacoes/spy.svg`);
});

test("cada passo da janela renderiza sem texto solto, com as marcas em ordem", async () => {
  seedWorld();
  for (const step of L.WIZARD_STEPS) {
    const { data } = wizardView(step);
    const html = await renderTemplate("systems/mmrpg/templates/actor/levelup.hbs", data);
    assert.deepEqual(leakedText(html), [], `passo ${step}`);
    assert.deepEqual(balanceProblems(html), [], `passo ${step}`);
    assert.ok(html.includes('data-action="next"') || html.includes('data-action="finish"'), `passo ${step}: Próximo ou Concluir`);
    assert.ok(!html.includes('data-action="cancel"'), `passo ${step}: sem escolhas, nada a descartar`);
  }
  // Com alguma escolha, o rodapé oferece descartar o rascunho.
  const { data } = wizardView("abilities", (d) => L.adjustAbility(d, "mle", 1));
  assert.equal(data.canDiscard, true);
  assert.ok((await renderTemplate("systems/mmrpg/templates/actor/levelup.hbs", data)).includes('data-action="cancel"'));
  assert.deepEqual([...sys.missingKeys], []);
});

test("passo Conceito e Rank: grade de Ranks, nome, conceito e teto de Rank", async () => {
  seedWorld();
  const { data } = wizardView("concept", (d, state) => L.setPersonal(L.setConcept(L.setConcept(L.setTargetRank(state, d, 2), "name", "Aranha"), "highConcept", "Estudante com reflexos"), "realname", "Peter Parker"));
  assert.equal(data.stepConcept, true);
  assert.equal(data.stepTitle, "1. Conceito e Rank");
  assert.deepEqual(data.rankTiles.map((t) => t.value), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(data.rankTiles.map((t) => t.points), [5, 10, 15, 20, 25, 30]);
  assert.deepEqual(data.rankTiles.map((t) => t.powers), [4, 8, 12, 16, 20, 24]);
  assert.deepEqual(data.rankTiles.map((t) => t.traits), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(data.rankTiles.map((t) => t.cap), [4, 5, 6, 7, 8, 9]);
  assert.deepEqual(data.rankTiles.filter((t) => t.selected).map((t) => t.value), [2]);
  assert.equal(data.rank.to, 2);
  assert.equal(data.rank.changed, true);
  assert.deepEqual(data.concept, { name: "Aranha", realname: "Peter Parker", highConcept: "Estudante com reflexos" });
  assert.equal(data.rankCap, 6);
  assert.equal(data.rankCapOptions.length, 6);
  assert.equal(data.built, false, "personagem novo: sem aviso de construção existente");

  const html = await renderTemplate("systems/mmrpg/templates/actor/levelup.hbs", data);
  assert.equal([...html.matchAll(/data-action="rank"/g)].length, 6);
  assert.ok(html.includes('data-concept="name"') && html.includes('data-concept="highConcept"') && html.includes('data-action="image"'));
  assert.match(html, /data-concept="name" value="Aranha"/, "o codinome");
  assert.match(html, /data-personal="realname" value="Peter Parker"/, "o nome real, ao lado do codinome");
  assert.match(html, /<span>Codinome<\/span>/);
  assert.match(html, /<span>Nome real<\/span>/);
  assert.match(html, /<span class="mm-lu-sum-real">Peter Parker<\/span>/, "o resumo da direita mostra os dois nomes");
  assert.match(html, /<select class="mm-lu-cap">/);
  assert.match(html, />1\. Conceito e Rank</);
});

test("passo Conceito e Rank: Ranks abaixo do atual e acima do teto ficam desligados; o aviso de construção existente aparece", async () => {
  const world = seedWorld();
  const actor = brandNew([{ name: "Voo 1", type: "power", system: { powerSet: "Flight" } }]);
  actor.update = async () => {};
  const state = { ...view.captureState(actor), rank: 3, rankCap: 5 };
  const draft = L.newDraft(state);
  const data = view.buildWizardView({ state, world: view.loadWorld(), draft, step: "concept" });
  assert.deepEqual(data.rankTiles.map((t) => t.disabled), [true, true, false, false, false, true], "1 e 2 ficam para trás; 6 passa do teto");
  assert.deepEqual(data.rankCapOptions.map((o) => o.disabled), [true, true, false, false, false, false], "o teto nunca fica abaixo do Rank atual");
  assert.equal(data.built, true);
  const html = await renderTemplate("systems/mmrpg/templates/actor/levelup.hbs", data);
  assert.match(html, /data-rank="1"[^>]*disabled/);
  assert.ok(html.includes("mm-lu-notice"));
  assert.equal(world.voo1.name, "Voo 1");
});

test("passo da origem: lista do mundo com o que cada uma concede; a escolhida entra no resumo", async () => {
  const world = seedWorld();
  const { data } = wizardView("origin", (d, state, loaded) => L.toggleBackground(state, loaded, d, "origin", world.mutacao.id));
  assert.equal(data.stepOrigin, true);
  assert.equal(data.stepTitle, "2. Origem");
  const row = data.originRows.find((r) => r.id === world.mutacao.id);
  assert.equal(row.picked, true);
  assert.equal(row.status, "picked");
  // O cartão mostra o que a origem concede: traços, tags e poderes (com o ícone de cada poder).
  assert.deepEqual(row.traitChips.map((c) => c.name), ["Durão"]);
  assert.deepEqual(row.tagChips.map((c) => c.name), ["Mental"]);
  assert.deepEqual(row.powerChips.map((c) => c.name), ["Voo 1"]);
  assert.ok(row.powerChips[0].img, "o poder concedido tem ícone");
  assert.equal(data.originSlots, 1);
  assert.equal(data.originRoom, 1);
  assert.deepEqual(data.grants, { powers: ["Voo 1"], traits: ["Durão"], tags: ["Mental"] });
  // "Suas escolhas": a origem escolhida, com X para tirar.
  assert.deepEqual(data.originChoices.map((c) => [c.name, c.removable]), [["Mutação", true]]);
  assert.deepEqual(
    data.summaryLists.map((l) => [l.key, l.items.map((i) => i.name)]),
    [
      ["origins", ["Mutação"]],
      ["traits", ["Durão"]],
      ["tags", ["Mental"]],
      ["powers", ["Voo 1"]],
    ],
    "o resumo da direita lista a origem e o que ela dá, com ícones",
  );
  assert.equal(data.steps.find((s) => s.key === "origin").sub, "Mutação");
  assert.equal(data.steps.find((s) => s.key === "origin").pending, false);
  assert.equal(data.steps.find((s) => s.key === "occupation").pending, true, "a ocupação ainda falta: selo vermelho na lista");

  const html = await renderTemplate("systems/mmrpg/templates/actor/levelup.hbs", data);
  assert.match(html, /data-action="background" data-kind="origin" data-id="[^"]+"/);
  assert.ok(html.includes("mm-lu-search") && html.includes("Mutação") && html.includes("Voo 1"));
  assert.match(html, /aria-pressed="true"/);
  assert.match(html, /class="mm-lu-chip" data-action="background" data-kind="origin" data-id="[^"]+"/, "o X da escolha tira a origem");
  assert.match(html, /<em>Traços<\/em><span class="mm-lu-tag">Durão<\/span>/);
  assert.match(html, /data-action="another" data-kind="origin"/, "o botão Outra origem");
  assert.match(html, /class="mm-lu-badge"[^>]*>1</, "o passo que falta tem o selo");
});

test("passo da ocupação: a ficha que já tem uma não ganha outra sem o traço Extra Occupation", async () => {
  const world = seedWorld();
  const actor = brandNew([{ name: "Detetive", type: "occupation" }]);
  const state = view.captureState(actor);
  const loaded = view.loadWorld();
  const data = view.buildWizardView({ state, world: loaded, draft: L.newDraft(state), step: "occupation" });
  assert.equal(data.stepOccupation, true);
  assert.equal(data.occupationRoom, 0);
  assert.deepEqual(data.occupationRows.map((r) => r.status), ["have"]);
  assert.equal(world.detetive.name, "Detetive");

  // Com o traço no rascunho, abre a vaga (mas só há uma ocupação no mundo de teste, e ela já está na ficha).
  const extra = L.togglePick(L.newDraft(state), "traits", seedExtraTrait().id);
  const again = view.buildWizardView({ state, world: view.loadWorld(), draft: extra, step: "occupation" });
  assert.equal(again.occupationSlots, 2);
  assert.equal(again.occupationRoom, 1);
});

/** Cria no mundo o traço que abre uma segunda ocupação. */
function seedExtraTrait() {
  const item = new CONFIG.Item.documentClass({ name: "Extra Occupation", type: "trait" });
  game.items.set(item.id, item);
  return item;
}

test("passo dos atributos: linhas M-A-R-V-E-L com −/+, valor, defesa, dano base e o que mudou", async () => {
  seedWorld();
  const { data } = wizardView("abilities", (d) => L.adjustAbility(L.adjustAbility(d, "mle", 1), "mle", 1));
  assert.equal(data.stepAbilities, true);
  assert.equal(data.stepTitle, "5. Atributos");
  assert.equal(data.abilityRows.map((r) => r.letter).join(""), "MARVEL", "as iniciais formam MARVEL");
  assert.deepEqual(data.abilityRows.map((r) => r.label), ["Melee", "Agility", "Resilience", "Vigilance", "Ego", "Logic"]);
  const mle = data.abilityRows.find((r) => r.key === "mle");
  assert.equal(mle.value, 2);
  assert.equal(mle.changed, true);
  assert.equal(mle.before, 0);
  assert.equal(mle.defense, 12);
  assert.equal(mle.damage, "M×1 + 2");
  assert.equal(data.abilityRows.find((r) => r.key === "res").damage, "—", "Resilience e Vigilance não atacam");
  assert.equal(data.abilityRows.find((r) => r.key === "agl").damage, "M×1");
  const pontos = data.meters.find((m) => m.key === "points");
  assert.equal(pontos.used, 2);
  assert.equal(pontos.allowed, 5);
  assert.equal(pontos.text, "2 / 5");
  assert.equal(data.pointsChip, "3 / 5");
  assert.equal(data.cap, 4);

  const html = await renderTemplate("systems/mmrpg/templates/actor/levelup.hbs", data);
  assert.equal([...html.matchAll(/data-action="adjust"/g)].length, 12, "dois botões por atributo");
  assert.match(html, /class="mm-lu-ability" data-ability="mle" value="2"/);
  assert.equal([...html.matchAll(/class="mm-lu-letter">([A-Z])</g)].map((m) => m[1]).join(""), "MARVEL");
  assert.ok(html.includes('data-action="extra"'), "pontos extras de origem");
  assert.match(html, /Pontos restantes/);
});

test("o resumo da direita traz Saúde, Foco, Karma, Iniciativa, Corrida e Tamanho, e muda com o rascunho", async () => {
  seedWorld();
  const base = wizardView("abilities").data;
  const score = (data, key) => data.scores.find((s) => s.key === key).value;
  assert.deepEqual(base.scores.map((s) => s.key), ["health", "focus", "karma", "initiative", "speed", "size"]);
  assert.equal(score(base, "health"), 10, "Resilience 0: o mínimo de 10");
  assert.equal(score(base, "focus"), 10);
  assert.equal(score(base, "karma"), 1);
  assert.equal(score(base, "speed"), 5);

  const built = wizardView("abilities", (d, state) => L.adjustAbility(L.adjustAbility(L.adjustAbility(L.setTargetRank(state, d, 3), "res", 3), "vig", 2), "agl", 4)).data;
  assert.equal(score(built, "health"), 90, "Resilience 3 × 30");
  assert.equal(score(built, "focus"), 60, "Vigilance 2 × 30");
  assert.equal(score(built, "karma"), 3, "Karma = Rank");
  assert.equal(score(built, "initiative"), "+2");
  assert.equal(score(built, "speed"), 5, "Agility 4 ainda não soma casa de Corrida (1 a cada 5)");
  assert.equal(built.scores.find((s) => s.key === "health").tone, "health");
  assert.equal(built.rank.to, 3);

  const html = await renderTemplate("systems/mmrpg/templates/actor/levelup.hbs", built);
  assert.ok(html.includes("mm-lu-summary") && html.includes("mm-lu-sum-abilities"));
  assert.equal([...html.matchAll(/data-score="/g)].length, 6);
  assert.equal([...html.matchAll(/data-meter="/g)].length, 3);
});

test("passo dos poderes: grupos por conjunto, escolhido marcado, bloqueado com o que falta", async () => {
  const world = seedWorld();
  const { data } = wizardView("powers", (d) => L.togglePick(d, "powers", world.forca1.id));
  assert.equal(data.stepPowers, true);
  const forca = data.powerGroups.find((g) => g.rows.some((r) => r.id === world.forca1.id));
  assert.ok(forca, "grupo do conjunto da Super-Força");
  const [um, dois] = forca.rows;
  assert.equal(um.picked, true);
  assert.equal(um.status, "picked");
  assert.equal(dois.status, "ok", "marcar o 1 libera o 2");
  assert.deepEqual(data.pickedPowers.map((p) => p.name), ["Super-Força 1"]);
  assert.equal(data.powersChip, "3 / 4");
  assert.equal(um.setName, forca.name, "o cartão diz o conjunto");

  const { data: semUm } = wizardView("powers");
  const bloqueado = semUm.powerGroups.flatMap((g) => g.rows).find((r) => r.id === world.forca2.id);
  assert.equal(bloqueado.status, "blocked");
  assert.equal(bloqueado.disabled, true);
  assert.equal(bloqueado.needs, "precisa de Super-Força 1", "o cartão bloqueado diz o que falta");

  const html = await renderTemplate("systems/mmrpg/templates/actor/levelup.hbs", data);
  assert.ok(html.includes('data-action="toggle"') && html.includes('data-kind="powers"'));
  assert.match(html, /aria-pressed="true"/);
  assert.ok(html.includes("Suas escolhas") && html.includes("mm-lu-chip"), "as escolhas feitas ficam no alto");
  assert.equal([...html.matchAll(/data-action="swap"/g)].length, 0, "as trocas saem da conta sozinhas: sem botões");
  assert.ok(html.includes("mm-lu-set-filter") && html.includes("mm-lu-only-ok"), "filtros de conjunto e de disponíveis");
});

test("passo dos poderes: o que passa do orçamento sai das escolhas de poder sozinho, como no construtor do vídeo", async () => {
  const world = seedWorld();
  // Rank 1: 5 pontos e 1 traço. Gastar 7 pontos e 2 traços usa 3 das 4 escolhas de poder.
  const { data } = wizardView("abilities", (d) =>
    L.togglePick(L.togglePick({ ...d, abilities: { ...d.abilities, mle: 3, agl: 2, res: 2 } }, "traits", world.duro.id), "traits", world.rapido.id),
  );
  assert.equal(data.pointsChip, "-2 / 5", "pontos restantes ficam negativos, como no vídeo");
  assert.equal(data.pointsOverBudget, true);
  assert.equal(data.picksChip, "1 / 4", "2 escolhas pagam os pontos e 1 paga o traço");
  assert.equal(data.blockedCount, 0, "nada trava: as escolhas de poder pagam");
  assert.match(data.paidPointsText, /2 ponto\(s\) de atributo além do orçamento/);
  assert.match(data.paidTraitsText, /1 traço\(s\) além da cota/);
  assert.match(data.spareText, /^1 escolha\(s\) de poder sobrando/);
  const meter = (key) => data.meters.find((m) => m.key === key);
  assert.deepEqual([meter("points").text, meter("points").paid, meter("points").over], ["7 / 5", true, false]);
  assert.deepEqual([meter("traits").text, meter("traits").paid], ["2 / 1", true]);
  assert.deepEqual([meter("powers").text, meter("powers").over], ["3 / 4", false]);
  assert.equal(data.steps.find((s) => s.key === "abilities").sub, "7 / 5");
  const html = await renderTemplate("systems/mmrpg/templates/actor/levelup.hbs", data);
  assert.match(html, /class="mm-lu-chip-info -over">Pontos restantes <b>-2 \/ 5<\/b>/);
  assert.ok(html.includes("são pagos com escolhas de poder"));

  // Sem escolhas de poder para pagar, aí sim passa do limite.
  const { data: demais } = wizardView("abilities", (d) => ({ ...d, abilities: { ...d.abilities, mle: 4, agl: 4, res: 4 } }));
  assert.equal(demais.picksLeft, 0, "12 pontos: 7 além dos 5, e só 4 escolhas para pagar");
  assert.equal(demais.pointsChip, "-7 / 5");
  assert.equal(demais.pointsLeft, -3, "3 pontos ficam sem quem pague");
  assert.ok(demais.blockedCount > 0);
});

test("passo dos traços e tags: uma escolha de traço por Rank; as tags não gastam escolha", async () => {
  const world = seedWorld();
  const { data, state, loaded, draft } = wizardView("traits", (d) => L.togglePick(L.togglePick(d, "traits", world.duro.id), "tags", world.mental.id));
  assert.equal(data.stepTraits, true);
  assert.equal(data.stepTitle, "4. Traços e Tags");
  assert.equal(data.traitRows.find((r) => r.id === world.duro.id).picked, true);
  assert.equal(data.tagRows.find((r) => r.id === world.mental.id).picked, true);
  assert.equal(data.traitsChip, "0 / 1");
  assert.equal(data.steps.find((s) => s.key === "traits").sub, "1 traço(s) · 1 tag(s)");
  assert.deepEqual(data.traitChoices.map((c) => [c.name, c.removable]), [["Durão", true]]);
  assert.deepEqual(data.tagChoices.map((c) => [c.name, c.removable]), [["Mental", true]]);
  // Uma lista por vez: traços (padrão) ou tags, trocadas pelas abas.
  let html = await renderTemplate("systems/mmrpg/templates/actor/levelup.hbs", data);
  assert.equal([...html.matchAll(/data-action="traitsView"/g)].length, 2, "abas Traços e Tags");
  assert.match(html, /data-view="traits" aria-selected="true"/);
  assert.ok(html.includes('data-scope="traits"') && !html.includes('data-scope="tags"'));
  const tags = view.buildWizardView({ state, world: loaded, draft, step: "traits", ui: { traitsView: "tags" } });
  html = await renderTemplate("systems/mmrpg/templates/actor/levelup.hbs", tags);
  assert.match(html, /data-view="tags" aria-selected="true"/);
  assert.ok(html.includes('data-scope="tags"') && !html.includes('data-scope="traits"'));
  assert.ok(html.includes('data-kind="tags"'));
});

test("passo dos dados pessoais: os campos do livro, com o tamanho em lista", async () => {
  seedWorld();
  const { data } = wizardView("personal", (d) => L.setPersonal(L.setPersonal(d, "realname", "Miguel"), "eyes", "Castanhos"));
  assert.equal(data.stepPersonal, true);
  assert.equal(data.stepTitle, "7. Dados Pessoais");
  assert.deepEqual(
    data.personal.map((f) => f.key),
    ["gender", "size", "height", "weight", "eyes", "hair", "distinguishingFeatures", "teams", "base", "personality", "history"],
    "o nome real fica junto do codinome, no alto",
  );
  assert.deepEqual(data.personal.filter((f) => f.area).map((f) => f.key), ["personality", "history"], "caixas grandes");
  assert.deepEqual([...L.PERSONAL_STEP_FIELDS], data.personal.map((f) => f.key));
  const size = data.personal.find((f) => f.key === "size");
  assert.equal(size.select, true);
  assert.ok(size.options.some((o) => o.selected), "um tamanho marcado");
  assert.deepEqual(data.personalChanges.length, 2, "o que mudou na Revisão inclui o nome real");
  assert.equal(data.steps.find((s) => s.key === "personal").sub, "1 / 10", "campos de texto preenchidos (o tamanho sempre tem valor)");

  const html = await renderTemplate("systems/mmrpg/templates/actor/levelup.hbs", data);
  assert.equal([...html.matchAll(/data-personal="/g)].length, 12, "o nome real e os 11 do passo");
  assert.match(html, /data-concept="name" value="[^"]*"/, "o codinome, como no vídeo");
  assert.match(html, /data-personal="realname" value="Miguel"/);
  assert.match(html, /data-personal="eyes" value="Castanhos"/);
  assert.match(html, /<textarea data-personal="history" rows="4" ><\/textarea>/);
  assert.match(html, /<select data-personal="size">/);
  assert.ok(html.includes("aba Biografia"));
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
  assert.ok(html.includes("corrija antes de concluir"));
});

test("revisão: cartões do que a ficha terá, lista do que muda e as concessões da origem", async () => {
  const world = seedWorld();
  const { data } = wizardView("review", (d, state, loaded) =>
    L.setConcept(L.toggleBackground(state, loaded, L.toggleBackground(state, loaded, L.setTargetRank(state, d, 2), "origin", world.mutacao.id), "occupation", world.detetive.id), "name", "Aranha")
  );
  assert.deepEqual(data.review.origins.map((o) => o.name), ["Mutação"]);
  assert.deepEqual(data.review.occupations.map((o) => o.name), ["Detetive"]);
  assert.deepEqual(data.review.traits.map((o) => o.name), ["Durão"], "o traço da origem entra de graça");
  assert.deepEqual(data.review.tags.map((o) => o.name), ["Mental"]);
  assert.equal(data.changes.name.to, "Aranha");
  assert.equal(data.hasGrants, true);

  const html = await renderTemplate("systems/mmrpg/templates/actor/levelup.hbs", data);
  assert.equal([...html.matchAll(/class="mm-lu-box(?: -wide)?"/g)].length, 5, "origem, ocupação, traços, poderes e tags");
  assert.ok(html.includes("O que vai mudar") && html.includes("Aranha") && html.includes("Rank 1 → <b>2</b>"));
  assert.match(html, /mm-lu-rank-tag">Rank 2</);
});

test("navegação: voltar só do segundo passo em diante, avançar até a revisão, confirmar só na revisão", () => {
  seedWorld();
  const first = wizardView("concept").data;
  assert.deepEqual([first.canBack, first.canNext, first.isLast], [false, true, false]);
  const mid = wizardView("powers").data;
  assert.deepEqual([mid.canBack, mid.canNext, mid.isLast], [true, true, false]);
  const last = wizardView("review").data;
  assert.deepEqual([last.canBack, last.canNext, last.isLast], [true, false, true]);
  assert.equal(last.steps.length, 8);
  assert.deepEqual(last.steps.map((s) => s.current), [false, false, false, false, false, false, false, true]);
  assert.deepEqual(last.steps.map((s) => s.number), [1, 2, 3, 4, 5, 6, 7, 8]);
});

test("a lista de passos marca como feito o que já está completo e mostra um resumo embaixo de cada nome", () => {
  const world = seedWorld();
  const { data } = wizardView("review", (d, state, loaded) => {
    let draft = L.setTargetRank(state, d, 1);
    draft = L.toggleBackground(state, loaded, draft, "origin", world.mutacao.id);
    draft = L.toggleBackground(state, loaded, draft, "occupation", world.detetive.id);
    draft = L.setAbility(L.setAbility(L.setAbility(draft, "mle", 3), "agl", 2), "res", 0);
    return L.setPersonal(L.setConcept(draft, "name", "Aranha"), "realname", "Peter Parker");
  });
  const by = Object.fromEntries(data.steps.map((s) => [s.key, s]));
  assert.equal(by.concept.done, true, "tem codinome e nome real");
  assert.equal(by.personal.done, false, "nenhum dado pessoal de texto (o nome real é do passo 1)");
  assert.equal(by.personal.sub, "0 / 10");
  assert.equal(by.origin.done, true);
  assert.equal(by.occupation.done, true);
  assert.equal(by.abilities.done, true, "os 5 pontos do Rank 1 foram usados");
  assert.equal(by.powers.done, false, "faltam escolhas de poder");
  assert.equal(by.review.done, false, "a revisão nunca fica 'feita': ela é o fim");
  assert.equal(by.abilities.sub, "5 / 5");
  assert.equal(by.powers.sub, "1 / 4", "o poder que a origem lista gasta escolha");
  assert.equal(by.origin.sub, "Mutação");
  assert.equal(by.concept.sub, "Rank 1");
});

test("o passo 1 só fica completo com os dois nomes: o codinome sozinho ou o nome real sozinho não bastam", () => {
  seedWorld();
  const done = (edit) => wizardView("review", edit).data.steps.find((s) => s.key === "concept").done;
  // O personagem de teste nasce com o nome "Novato" e sem nome real.
  assert.equal(done((d) => d), false, "só o codinome");
  assert.equal(done((d) => L.setPersonal(d, "realname", "Peter Parker")), true, "os dois");
  assert.equal(done((d) => L.setPersonal(L.setConcept(d, "name", ""), "realname", "Peter Parker")), false, "só o nome real");
  assert.equal(done((d) => L.setPersonal(d, "realname", "   ")), false, "espaços não contam como nome");
});

const GUIDE_ICON = { ok: "fa-check", todo: "fa-triangle-exclamation", error: "fa-xmark" };

/** Atributos que passam do orçamento mesmo usando todas as escolhas de poder (Rank 1: 5 pontos e 4 escolhas). */
const wayOver = (d) => L.setAbility(L.setAbility(L.setAbility(d, "mle", 4), "agl", 4), "res", 4);

test("a linha de orientação diz o que falta no passo aberto, com tom e ícone", () => {
  const world = seedWorld();
  const guide = (step, edit) => {
    const { show, ...rest } = wizardView(step, edit).data.guide;
    return rest;
  };
  const say = (tone, text) => ({ tone, icon: GUIDE_ICON[tone], text });
  const withOrigin = (d, state, loaded) => L.toggleBackground(state, loaded, d, "origin", world.mutacao.id);
  const withOccupation = (d, state, loaded) => L.toggleBackground(state, loaded, d, "occupation", world.detetive.id);

  // personagem novo: só o codinome "Novato"
  assert.deepEqual(guide("concept"), say("todo", "Falta o nome real do personagem."));
  assert.deepEqual(guide("concept", (d) => L.setPersonal(d, "realname", "Peter Parker")), say("ok", "Passo completo."));
  assert.deepEqual(guide("concept", (d) => L.setConcept(d, "name", "")), say("todo", "Falta o codinome e o nome real do personagem."));
  assert.deepEqual(guide("origin"), say("todo", "Escolha uma origem na lista."));
  assert.deepEqual(guide("origin", withOrigin), say("ok", "Passo completo."));
  assert.deepEqual(guide("occupation"), say("todo", "Escolha uma ocupação na lista."));
  assert.deepEqual(guide("occupation", withOccupation), say("ok", "Passo completo."));
  assert.deepEqual(guide("traits"), say("todo", "Falta 1 escolha de traço."));
  assert.deepEqual(guide("powers"), say("todo", "Faltam 4 escolhas de poder."));
  assert.deepEqual(guide("powers", (d) => L.togglePick(d, "powers", world.voo1.id)), say("todo", "Faltam 3 escolhas de poder."));
  assert.deepEqual(guide("personal"), say("todo", "Opcional: preencha o que quiser ou siga para a revisão."));
  assert.deepEqual(guide("personal", (d) => L.setPersonal(d, "base", "Brooklyn")), say("ok", "Passo completo."));

  // atributos: faltam, falta um, completo, passou
  assert.deepEqual(guide("abilities"), say("todo", "Faltam 5 pontos de atributo para gastar."));
  assert.deepEqual(guide("abilities", (d) => L.setAbility(d, "mle", 4)), say("todo", "Falta 1 ponto de atributo para gastar."));
  assert.deepEqual(guide("abilities", (d) => L.setAbility(L.setAbility(d, "mle", 4), "agl", 1)), say("ok", "Passo completo."));
  assert.deepEqual(guide("abilities", (d) => L.setAbility(L.setAbility(d, "mle", 4), "agl", 3)), say("ok", "Passo completo."), "2 pontos além: as escolhas de poder pagam");
  assert.deepEqual(guide("abilities", wayOver), say("error", "Pontos de atributo acima do limite: 3. Tire pontos de algum atributo."));

  // revisão: sem nada a gravar, tudo certo, erro que trava
  assert.deepEqual(guide("review"), say("todo", "Ainda não há nada para gravar: faça alguma escolha antes de concluir."));
  assert.deepEqual(guide("review", (d) => L.setConcept(d, "name", "Aranha")), say("ok", "Tudo certo. Confira o resumo e conclua."));
  const blocked = wizardView("review", wayOver).data;
  assert.equal(blocked.guide.tone, "error");
  assert.equal(blocked.guide.text, "Há erros que travam o Concluir. Corrija o que está em vermelho.");
  assert.equal(blocked.canFinish, false);

  // O aviso só aparece quando falta o obrigatório, passou do limite, ou na Revisão (as cotas já estão nos selos do topo).
  const shown = (step, edit) => wizardView(step, edit).data.guide.show;
  assert.equal(shown("origin"), true);
  assert.equal(shown("origin", withOrigin), false);
  assert.equal(shown("abilities"), false, "pontos sobrando: o selo do topo já diz");
  assert.equal(shown("abilities", wayOver), true);
  assert.equal(shown("review"), true);
  assert.equal(shown("review", (d) => L.setConcept(d, "name", "Aranha")), true, "a Revisão diz que está tudo certo");
});

test("a linha de orientação aparece na janela com o aviso lido em voz alta e o tom do passo", async () => {
  seedWorld();
  const todo = await renderTemplate("systems/mmrpg/templates/actor/levelup.hbs", wizardView("origin").data);
  assert.match(todo, /<p class="mm-lu-alert -todo" role="status"><i class="fas fa-triangle-exclamation" aria-hidden="true"><\/i> <span>Escolha uma origem na lista\.<\/span><\/p>/);
  const ok = await renderTemplate("systems/mmrpg/templates/actor/levelup.hbs", wizardView("review", (d) => L.setConcept(d, "name", "Aranha")).data);
  assert.match(ok, /class="mm-lu-alert -ok" role="status"/);
  const quiet = await renderTemplate("systems/mmrpg/templates/actor/levelup.hbs", wizardView("concept", (d) => L.setPersonal(d, "realname", "Peter Parker")).data);
  assert.ok(!quiet.includes("mm-lu-alert"), "passo completo: sem aviso");
  const error = await renderTemplate("systems/mmrpg/templates/actor/levelup.hbs", wizardView("abilities", wayOver).data);
  assert.match(error, /class="mm-lu-alert -error" role="status"/);
  for (const html of [todo, ok, error]) {
    assert.deepEqual(leakedText(html), []);
    assert.deepEqual(balanceProblems(html), []);
  }
  assert.deepEqual([...sys.missingKeys], []);
});

test("o botão de avançar diz para onde vai; na Revisão não há avançar, só Concluir", async () => {
  seedWorld();
  const labels = {};
  for (const step of L.WIZARD_STEPS) labels[step] = wizardView(step).data.nextLabel;
  assert.deepEqual(labels, {
    concept: "Próximo: Origem",
    origin: "Próximo: Ocupação",
    occupation: "Próximo: Traços e Tags",
    traits: "Próximo: Atributos",
    abilities: "Próximo: Poderes",
    powers: "Próximo: Dados Pessoais",
    personal: "Próximo: Revisão",
    review: "",
  });
  const middle = await renderTemplate("systems/mmrpg/templates/actor/levelup.hbs", wizardView("traits", (d) => L.adjustAbility(d, "mle", 1)).data);
  assert.match(middle, /data-action="next" data-tooltip="Próximo: Atributos">Próximo <i class="fas fa-arrow-right" aria-hidden="true"><\/i><\/button>/, "o botão diz Próximo; a dica diz para onde");
  assert.match(middle, /data-action="cancel" data-tooltip="Descarta o rascunho e fecha\. Para guardar e continuar depois, feche a janela pelo X\.">Descartar rascunho<\/button>/);
  const last = await renderTemplate("systems/mmrpg/templates/actor/levelup.hbs", wizardView("review").data);
  assert.ok(!last.includes('data-action="next"'));
  assert.ok(last.includes('data-action="finish"'));
});

test("passo estourado: a lista de passos marca com alerta fora do passo aberto; a Revisão nunca fica feita nem em alerta", async () => {
  const world = seedWorld();
  const over = wayOver;
  const steps = (step, edit) => Object.fromEntries(wizardView(step, edit).data.steps.map((s) => [s.key, s]));

  const away = steps("review", over);
  assert.equal(away.abilities.alert, true, "passou dos pontos e das escolhas de poder: a lista avisa de outro passo");
  assert.equal(away.abilities.done, false);
  assert.equal(away.concept.alert, false);
  assert.equal(away.review.alert, false);
  assert.equal(away.review.done, false);
  assert.equal(steps("abilities", over).abilities.alert, false, "no próprio passo quem avisa é a linha de orientação");
  assert.equal(steps("abilities", over).review.alert, false, "a Revisão não ganha alerta de outro passo, mesmo com erro que trava");
  assert.equal(steps("abilities", (d) => L.setConcept(d, "name", "Aranha")).review.done, false, "nem 'feita' fora dela, mesmo com tudo pronto para gravar");
  assert.equal(steps("review").abilities.alert, false, "sem passar do limite, sem alerta");

  const html = await renderTemplate("systems/mmrpg/templates/actor/levelup.hbs", wizardView("review", over).data);
  assert.match(html, /<li class="[^"]*is-alert[^"]*">\s*<button type="button" data-action="goto" data-step="abilities"[^>]*>\s*<span class="mm-lu-n" aria-hidden="true">5<\/span>[\s\S]*?<span class="mm-lu-badge"[^>]*>!<\/span>/);
  assert.equal([...html.matchAll(/aria-current="step"/g)].length, 1, "só o passo aberto é o passo atual");
  assert.match(html, /data-step="review" aria-current="step"/);

  // um passo completo vira "feito" (e some o número); o passo aberto nunca aparece como feito
  const done = steps("review", (d, state, loaded) => L.toggleBackground(state, loaded, d, "origin", world.mutacao.id));
  assert.equal(done.origin.done, true);
  assert.equal(steps("origin", (d, state, loaded) => L.toggleBackground(state, loaded, d, "origin", world.mutacao.id)).origin.done, false);
});

test("o aviso de rascunho retomado: nada, tudo voltou, ou quantas escolhas guardadas saíram", () => {
  seedWorld();
  const actor = brandNew();
  const state = view.captureState(actor);
  const loaded = view.loadWorld();
  const text = (session) => view.buildWizardView({ state, world: loaded, draft: L.newDraft(state), step: "concept", session }).restoredText;
  assert.equal(text(), "", "sem sessão: nada");
  assert.equal(text({ restored: false, dropped: 5 }), "", "o que saiu só importa se algo foi retomado");
  assert.equal(text({ restored: true, dropped: 0 }), "Rascunho retomado: as escolhas que você deixou ficaram guardadas neste navegador. Cancelar descarta tudo.");
  assert.equal(text({ restored: true, dropped: 1 }), "Rascunho retomado. 1 escolha guardada saiu porque o item não existe mais ou a ficha já o tem.");
  assert.equal(text({ restored: true, dropped: 4 }), "Rascunho retomado. 4 escolhas guardadas saíram porque os itens não existem mais ou a ficha já os tem.");
});

test("o aviso de rascunho retomado aparece no alto da janela, em qualquer passo, e some quando não há o que dizer", async () => {
  seedWorld();
  const actor = brandNew();
  const state = view.captureState(actor);
  const loaded = view.loadWorld();
  const render = (step, session) => renderTemplate("systems/mmrpg/templates/actor/levelup.hbs", view.buildWizardView({ state, world: loaded, draft: L.newDraft(state), step, session }));
  for (const step of ["concept", "powers", "review"]) {
    const html = await render(step, { restored: true, dropped: 0 });
    assert.match(html, /<p class="mm-lu-notice"><i class="fas fa-clock-rotate-left" aria-hidden="true"><\/i> <span>Rascunho retomado: as escolhas que você deixou/, step);
    assert.deepEqual(balanceProblems(html), []);
  }
  assert.doesNotMatch(await render("concept", { restored: false, dropped: 0 }), /fa-clock-rotate-left/);
  assert.doesNotMatch(await render("concept"), /fa-clock-rotate-left/);
});

test("as listas mostram o que ajuda a escolher: começo da descrição, exemplos, Rank mínimo, limitação e restrição", async () => {
  reset();
  const make = (name, type, system) => {
    const item = new CONFIG.Item.documentClass({ name, type, system });
    game.items.set(item.id, item);
    return item;
  };
  const longText = `<p>${"Um texto bem comprido sobre a origem. ".repeat(40)}</p>`;
  const origin = make("Alienígena", "origin", { description: longText, examples: "<p>Kree, <b>Skrull</b> &amp; Shi'ar</p>", minimumRank: 3, limitation: "<p>Não pode ser Humano.</p>" });
  const plain = make("Mutação", "origin", {});
  const occupation = make("Detetive", "occupation", { description: "Investiga casos.", examples: "Policial, jornalista" });
  const trait = make("Durão", "trait", { description: "Aguenta pancada.", restriction: "Só no Rank 1." });
  const tag = make("Mental", "tag", { description: "Poderes da mente.", restriction: "<p>Requer treino.</p>" });

  const meta = (item, kind) => view.describeItem(item, kind);
  const rich = meta(origin, "origin");
  assert.equal(rich.meta, "Exemplos: Kree, Skrull & Shi'ar · Rank mínimo 3 · Limitação: Não pode ser Humano.", "sem etiquetas HTML, com as entidades lidas");
  assert.ok(rich.summary.length > 20 && rich.summary.length < rich.full.length, "o resumo é mais curto que a descrição da dica");
  assert.ok(rich.summary.endsWith("…") && rich.full.endsWith("…"), "texto cortado termina em reticências");
  assert.ok(!/[<>]/.test(rich.summary + rich.full + rich.meta), "nada de HTML solto");
  assert.deepEqual(meta(plain, "origin"), { summary: "", full: "", meta: "" }, "item sem texto: nada a mostrar");
  assert.equal(meta(occupation, "occupation").meta, "Exemplos: Policial, jornalista");
  assert.equal(meta(occupation, "occupation").summary, "Investiga casos.");
  assert.equal(meta(trait, "trait").meta, "Restrição: Só no Rank 1.");
  assert.equal(meta(tag, "tag").meta, "Restrição: Requer treino.");
  assert.equal(meta(trait, "origin").meta, "", "a restrição é só de traço e tag; Rank mínimo e limitação, só de origem");
  assert.equal(meta({ system: { examples: "Exemplo" } }, "trait").meta, "", "exemplos são só de origem e ocupação");
  assert.equal(meta({ system: { examples: "Exemplo", limitation: "Limite" } }, "occupation").meta, "Exemplos: Exemplo", "a limitação é só de origem");
  assert.equal(meta(origin, "occupation").meta, "Exemplos: Kree, Skrull & Shi'ar");
  assert.deepEqual(meta(undefined, "origin"), { summary: "", full: "", meta: "" });

  // e as linhas da janela mostram isso (e só isso quando existe)
  const state = view.captureState(brandNew());
  const data = view.buildWizardView({ state, world: view.loadWorld(), draft: L.newDraft(state), step: "origin" });
  const row = data.originRows.find((r) => r.id === origin.id);
  assert.equal(row.meta, rich.meta);
  assert.equal(row.summary, rich.summary);
  assert.equal(row.full, rich.full);
  const html = await renderTemplate("systems/mmrpg/templates/actor/levelup.hbs", data);
  assert.deepEqual(leakedText(html), []);
  assert.deepEqual(balanceProblems(html), []);
  // O cartão mostra o começo da descrição; exemplos, Rank mínimo e limitação ficam na dica do "i", junto da descrição maior.
  assert.equal(row.tooltip, `${rich.meta} — ${rich.full}`);
  assert.match(html, /<i class="fas fa-circle-info mm-lu-more" data-tooltip="Exemplos: Kree, Skrull &amp; Shi&#x27;ar · Rank mínimo 3 · Limitação: Não pode ser Humano\. — Um texto bem comprido/);
  assert.match(html, /<span class="mm-lu-card-desc">Um texto bem comprido/);
  assert.match(html, /Alienígena <small class="mm-lu-min-rank">Rank 3\+<\/small>/, "o Rank mínimo também aparece ao lado do nome");
  const plainRow = html.slice(html.indexOf(plain.id) - 200, html.indexOf(plain.id) + 900);
  assert.ok(plainRow.includes("Mutação"));
  assert.doesNotMatch(plainRow.split("</li>")[0], /mm-lu-card-meta|mm-lu-card-desc|mm-lu-more/, "origem sem texto: cartão enxuto, sem caixas vazias");
});

test("a Revisão mostra o codinome e o nome real, e o que vai mudar nomeia os dois", async () => {
  seedWorld();
  const { data } = wizardView("review", (d) => L.setPersonal(L.setConcept(d, "name", "Aranha"), "realname", "Peter Parker"));
  assert.equal(data.concept.name, "Aranha");
  assert.equal(data.concept.realname, "Peter Parker");
  assert.ok(data.personalChanges.includes("Nome real: Peter Parker"));
  const html = await renderTemplate("systems/mmrpg/templates/actor/levelup.hbs", data);
  assert.match(html, /<strong class="mm-lu-review-name">Aranha<\/strong>/);
  assert.match(html, /<span class="mm-lu-review-real">Peter Parker<\/span>/);
  assert.ok(html.includes("<li>Codinome: <b>Aranha</b></li>"), "o codinome aparece na lista do que vai mudar");
  assert.ok(html.includes("Nome real: Peter Parker"), "e o nome real também");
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
  draft = L.toggleBackground(state, loaded, draft, "origin", world.mutacao.id);
  draft = L.toggleBackground(state, loaded, draft, "occupation", world.detetive.id);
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
  const draft = L.toggleBackground(state, loaded, L.togglePick(L.newDraft(state), "powers", world.forca1.id), "origin", world.mutacao.id);
  actor.update = async () => {};
  actor.logHistory = async () => {};
  const result = await apply.applyDraft(actor, state, loaded, draft, { addItem: (id) => new MarvelMultiverseCharacterSheet(actor)._addWorldItem(id, null, { force: true }) });
  assert.equal(result.failed.length, 0);
  assert.deepEqual(actor.items.map((i) => i.name).sort(), ["Durão", "Mental", "Mutação", "Super-Força 1", "Voo 1"]);
});

/* -------------------------------------------- */
/*  Janela (ApplicationV2 simulada)             */
/* -------------------------------------------- */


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
    assert.equal(first.calls.render, 1);
    assert.equal(first.options.id, `mmrpg-levelup-${actor.id}`);
    const again = await app.openLevelUp(actor);
    assert.equal(again, first, "a mesma janela");
    assert.equal(first.calls.front, 1, "trazida para a frente");
    await first.close();
    const reopened = await app.openLevelUp(actor);
    assert.notEqual(reopened, first, "depois de fechar abre outra");
    await reopened.close();
  });
});

/** O que ficou guardado neste navegador para o personagem. */
const savedOf = (actor) => session.loadSavedDraft(actor.id);

test("fechar pelo X guarda o rascunho sem perguntar; sem escolhas, ou ao concluir, não guarda nada", async () => {
  seedWorld();
  const actor = brandNew();
  sys.dialogs.length = 0;
  await withApplications(async () => {
    // sem nada mudado: fecha direto, sem guardar, sem avisar, sem perguntar
    const clean = await app.openLevelUp(actor);
    assert.equal(clean.hasUnsavedChanges, false);
    await clean.close();
    assert.equal(clean.calls.close, 1);
    assert.equal(sys.dialogs.length, 0);
    assert.equal(savedOf(actor), null);
    assert.equal(sys.notices.info.length, 0);

    // com uma escolha: o X fecha na hora (nenhuma pergunta), guarda o rascunho com o passo e avisa onde ele ficou
    const win = await app.openLevelUp(actor);
    win.draft = L.setConcept(win.draft, "name", "Aranha");
    win.step = "traits";
    assert.equal(win.hasUnsavedChanges, true);
    await win.close();
    assert.equal(win.calls.close, 1);
    assert.equal(sys.dialogs.length, 0, "fechar pelo X não pergunta nada");
    assert.equal(savedOf(actor).draft.name, "Aranha");
    assert.equal(savedOf(actor).step, "traits", "e o passo em que a pessoa parou");
    assert.match(sys.notices.info.at(-1), /Rascunho do Construtor guardado/);

    // concluir ou cancelar fecham com `force`: não guardam (o que valia já foi para a ficha ou foi jogado fora)
    sys.notices.info.length = 0;
    const done = await app.openLevelUp(actor);
    done.draft = L.setConcept(done.draft, "name", "Outro Nome");
    await done.close({ force: true });
    assert.equal(done.calls.close, 1);
    assert.equal(savedOf(actor).draft.name, "Aranha", "o guardado continua o de antes: o fechamento forçado não regrava");
    assert.equal(sys.notices.info.length, 0, "e não avisa");

    // enquanto confirma (busy), fechar não guarda um rascunho que está sendo aplicado
    const busy = await app.openLevelUp(actor);
    busy.draft = L.setConcept(busy.draft, "name", "Em andamento");
    busy.busy = true;
    await busy.close();
    assert.equal(savedOf(actor).draft.name, "Aranha");
    assert.equal(sys.dialogs.length, 0);
    assert.equal(sys.notices.info.length, 0, "e não diz que guardou");
  });
});

test("abrir de novo retoma o rascunho guardado, no passo em que parou, e avisa uma vez só", async () => {
  const world = seedWorld();
  const actor = brandNew();
  await withApplications(async () => {
    const first = await app.openLevelUp(actor);
    assert.equal((await first._prepareContext()).restoredText, "", "janela nova: nada foi retomado");
    first.draft = L.togglePick(L.setConcept(first.draft, "name", "Aranha"), "powers", world.voo1.id);
    first.step = "powers";
    await first.close();

    const back = await app.openLevelUp(actor);
    assert.notEqual(back, first);
    assert.equal(back.draft.name, "Aranha");
    assert.deepEqual(back.draft.powers, [world.voo1.id]);
    assert.equal(back.step, "powers", "volta ao passo em que parou, não ao primeiro");
    const opened = await back._prepareContext();
    assert.match(opened.restoredText, /Rascunho retomado: as escolhas que você deixou ficaram guardadas/);
    assert.equal(opened.stepPowers, true);
    assert.equal((await back._prepareContext()).restoredText, "", "o aviso aparece só na primeira vez que a janela se desenha");
    await back.close();

    // um passo pedido de fora (o botão da ficha) vale mais do que o passo guardado; o rascunho volta igual
    const asked = await app.openLevelUp(actor, { step: "review" });
    assert.equal(asked.step, "review");
    assert.equal(asked.draft.name, "Aranha");
    await asked.close();
  });
});

test("o rascunho guardado se ajusta ao mundo: item que sumiu ou que a ficha já tem sai, e a janela diz quantos", async () => {
  const world = seedWorld();
  const actor = brandNew();
  await withApplications(async () => {
    const first = await app.openLevelUp(actor);
    first.draft = L.togglePick(L.togglePick(L.setConcept(first.draft, "name", "Aranha"), "powers", world.voo1.id), "powers", world.forca1.id);
    await first.close();
    game.items.delete(world.voo1.id);

    const back = await app.openLevelUp(actor);
    assert.deepEqual(back.draft.powers, [world.forca1.id], "o poder que não existe mais saiu");
    assert.match((await back._prepareContext()).restoredText, /1 escolha guardada saiu porque o item não existe mais/);
    await back.close();

    // se todas as escolhas guardadas se perdem e só sobra o que a ficha já tem, nada é retomado e o guardado é apagado
    const solo = brandNew();
    const one = await app.openLevelUp(solo);
    one.draft = L.togglePick(one.draft, "powers", world.forca1.id);
    await one.close();
    assert.ok(savedOf(solo));
    game.items.delete(world.forca1.id);
    const empty = await app.openLevelUp(solo);
    assert.equal(empty.hasUnsavedChanges, false);
    assert.equal((await empty._prepareContext()).restoredText, "");
    assert.equal(savedOf(solo), null, "o rascunho que não vale mais é apagado");
    await empty.close();
  });
});

test("Cancelar pergunta antes de descartar; \"continuar editando\" mantém tudo, \"descartar\" apaga o guardado e fecha", async () => {
  seedWorld();
  const actor = brandNew();
  sys.dialogs.length = 0;
  await withApplications(async () => {
    const first = await app.openLevelUp(actor);
    first.draft = L.setConcept(first.draft, "name", "Aranha");
    await first.close();
    assert.ok(savedOf(actor));

    const win = await app.openLevelUp(actor);
    const cancel = () => win.constructor.DEFAULT_OPTIONS.actions.cancel.call(win, {}, {});

    // "continuar editando": não fecha, e o rascunho (na janela e guardado) continua
    sys.dialogAnswer.value = false;
    await cancel();
    assert.equal(sys.dialogs.length, 1);
    assert.match(sys.dialogs[0].content, /Novato/, "o texto diz de qual personagem");
    assert.match(sys.dialogs[0].content, /pelo X/, "e lembra que o X guarda o rascunho");
    assert.equal(sys.dialogs[0].no.default, true, "o botão de continuar é o padrão");
    assert.equal(sys.dialogs[0].yes.default, false);
    assert.equal(win.calls.close, 0, "continua aberta");
    assert.equal(win.draft.name, "Aranha");
    assert.equal(savedOf(actor).draft.name, "Aranha");
    assert.equal(await app.openLevelUp(actor), win, "e ela continua a janela do personagem");

    // "descartar": fecha e apaga o guardado; a próxima abertura começa do zero
    sys.dialogAnswer.value = true;
    await cancel();
    assert.equal(win.calls.close, 1);
    assert.equal(sys.dialogs.length, 2);
    assert.equal(savedOf(actor), null);
    await win._persist();
    assert.equal(savedOf(actor), null, "um redesenho atrasado, depois de descartar, não traz o rascunho de volta");
    const fresh = await app.openLevelUp(actor);
    assert.equal(fresh.draft.name, "Novato", "sem rascunho: volta ao que a ficha tem");
    assert.equal((await fresh._prepareContext()).restoredText, "");

    // sem mudanças, cancelar não pergunta
    fresh.constructor.DEFAULT_OPTIONS.actions.cancel.call(fresh, {}, {});
    await settle();
    assert.equal(fresh.calls.close, 1);
    assert.equal(sys.dialogs.length, 2, "sem mudanças, sem pergunta");
    assert.equal(savedOf(actor), null);
  });
  sys.dialogAnswer.value = true;
});

test("concluir apaga o rascunho guardado", async () => {
  const world = seedWorld();
  const actor = brandNew();
  actor.update = async () => {};
  actor.logHistory = async () => {};
  await withApplications(async () => {
    const first = await app.openLevelUp(actor);
    first.draft = L.togglePick(first.draft, "powers", world.voo1.id);
    await first.close();
    assert.ok(savedOf(actor));

    const win = await app.openLevelUp(actor);
    win.actor.sheet = { _addWorldItem: async () => [] };
    await win.constructor.DEFAULT_OPTIONS.actions.finish.call(win);
    assert.equal(win.calls.close, 1);
    assert.equal(savedOf(actor), null, "o que valia foi para a ficha; não sobra rascunho");
  });
});

test("cancelar sem o DialogV2 do Foundry não trava: descarta e fecha", async () => {
  seedWorld();
  const actor = brandNew();
  await withApplications(async () => {
    const win = await app.openLevelUp(actor);
    win.draft = L.setConcept(win.draft, "name", "Aranha");
    const saved = foundry.applications.api.DialogV2;
    foundry.applications.api.DialogV2 = undefined;
    try {
      await win.constructor.DEFAULT_OPTIONS.actions.cancel.call(win, {}, {});
    } finally {
      foundry.applications.api.DialogV2 = saved;
    }
    assert.equal(win.calls.close, 1);
    assert.equal(savedOf(actor), null);
  });
});

test("se o navegador não consegue guardar o rascunho, fechar continua funcionando", async () => {
  seedWorld();
  const actor = brandNew();
  await withApplications(async () => {
    const win = await app.openLevelUp(actor);
    win.draft = L.setConcept(win.draft, "name", "Aranha");
    const original = game.settings.set;
    const warn = console.warn;
    const warned = [];
    game.settings.set = async () => {
      throw new Error("armazenamento cheio");
    };
    console.warn = (...args) => warned.push(args.join(" "));
    try {
      await win.close();
    } finally {
      game.settings.set = original;
      console.warn = warn;
    }
    assert.equal(win.calls.close, 1, "a janela fecha mesmo assim");
    assert.equal(warned.length, 1);
    assert.match(warned[0], /não foi possível guardar o rascunho/);
  });
});

test("redesenhar a janela e sair de um campo de texto guardam o rascunho no navegador", async () => {
  seedWorld();
  const actor = brandNew();
  await withApplications(async () => {
    const win = await app.openLevelUp(actor);
    const name = fakeField({ dataset: { concept: "name" }, value: "Aranha" });
    const realname = fakeField({ dataset: { personal: "realname" }, value: "Miguel" });
    const size = fakeField({ dataset: { personal: "size" }, value: "tall", tagName: "SELECT" });
    const bySelector = { "[data-concept]": [name], "[data-personal]": [realname, size] };
    setElement(win, { querySelectorAll: (selector) => bySelector[selector] ?? [], querySelector: () => null });

    win._onRender();
    await settle();
    assert.equal(savedOf(actor), null, "janela recém-aberta, sem escolhas: nada a guardar");

    // cada redesenho (um clique em lista, em atributo, em passo) guarda o rascunho
    win.draft = L.setConcept(win.draft, "name", "Teia");
    win.step = "abilities";
    win._onRender();
    await settle();
    assert.equal(savedOf(actor).draft.name, "Teia");
    assert.equal(savedOf(actor).step, "abilities");
    win.draft = L.setConcept(win.draft, "name", "Aranha");

    name.fire("input");
    assert.equal(win.draft.name, "Aranha");
    assert.equal(savedOf(actor).draft.name, "Teia", "a cada tecla só o rascunho da janela muda; o do navegador espera a saída do campo");
    name.fire("change");
    await settle();
    assert.equal(savedOf(actor).draft.name, "Aranha", "ao sair do campo vai para o navegador");

    realname.fire("input");
    realname.fire("change");
    await settle();
    assert.equal(savedOf(actor).draft.personal.realname, "Miguel");

    // voltar a ficar igual à ficha apaga o guardado
    win.draft = L.newDraft(win.snapshot);
    win._onRender();
    await settle();
    assert.equal(savedOf(actor), null);
    await win.close();
  });
});

test("o foco volta ao mesmo controle depois de redesenhar a janela", async () => {
  seedWorld();
  const actor = brandNew();
  const control = (tagName, dataset, extra = {}) => ({ tagName, dataset, focused: 0, ...extra, focus(options) { this.focused += 1; this.options = options; } });

  // o seletor identifica botões, campos e listas pelos dados deles
  assert.equal(app.focusSelectorOf(control("BUTTON", { action: "toggle", kind: "powers", id: "abc" })), 'button[data-action="toggle"][data-kind="powers"][data-id="abc"]');
  assert.equal(app.focusSelectorOf(control("BUTTON", { action: "adjust", ability: "mle", delta: "-1" })), 'button[data-action="adjust"][data-ability="mle"][data-delta="-1"]');
  assert.equal(app.focusSelectorOf(control("INPUT", { ability: "mle" })), 'input[data-ability="mle"]');
  assert.equal(app.focusSelectorOf(control("BUTTON", { action: "goto", step: "traits" })), 'button[data-action="goto"][data-step="traits"]');
  assert.equal(app.focusSelectorOf(control("SELECT", { personal: "size" })), 'select[data-personal="size"]');
  assert.equal(app.focusSelectorOf(control("SELECT", {}, { classList: { contains: (name) => name === "mm-lu-cap" } })), "select.mm-lu-cap");
  assert.equal(app.focusSelectorOf(control("INPUT", {})), null, "sem dados que o identifiquem, não há o que devolver");
  assert.equal(app.focusSelectorOf(null), null);
  assert.equal(app.focusSelectorOf(control("BUTTON", { id: 'a"b\\c' })), 'button[data-id="a\\"b\\\\c"]', "aspas e barras são escapadas");

  await withApplications(async () => {
    const win = await app.openLevelUp(actor);
    const before = control("BUTTON", { action: "toggle", kind: "powers", id: "abc" });
    const after = control("BUTTON", { action: "toggle", kind: "powers", id: "abc" });
    const wanted = [];
    setElement(win, {
      querySelector: (selector) => {
        if (selector === ":focus") return before;
        wanted.push(selector);
        return selector === 'button[data-action="toggle"][data-kind="powers"][data-id="abc"]' ? after : null;
      },
      querySelectorAll: () => [],
    });
    await win._preRender({}, {});
    win._onRender();
    assert.equal(after.focused, 1, "o foco volta ao botão novo");
    assert.deepEqual(after.options, { preventScroll: true }, "sem rolar a lista");

    // um desenho seguinte sem foco anotado não mexe em nada
    after.focused = 0;
    win._onRender();
    assert.equal(after.focused, 0);

    // controle que sumiu ou ficou desligado não leva o foco
    before.dataset = { action: "toggle", kind: "powers", id: "abc" };
    await win._preRender({}, {});
    after.disabled = true;
    win._onRender();
    assert.equal(after.focused, 0, "botão desligado não recebe o foco");
    before.dataset = { action: "toggle", kind: "powers", id: "sumiu" };
    await win._preRender({}, {});
    assert.doesNotThrow(() => win._onRender());

    // na primeira vez a janela ainda não tem elemento
    setElement(win, null);
    await assert.doesNotReject(() => win._preRender({}, {}));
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

    assert.equal(win.step, "concept", "abre no primeiro passo");
    assert.equal(win.title, "Construtor de Personagem: Novato");
    assert.deepEqual(Object.keys(cls.DEFAULT_OPTIONS.actions).sort(), ["adjust", "another", "back", "background", "cancel", "extra", "finish", "goto", "image", "next", "rank", "toggle", "traitsView"]);
    act("next");
    assert.equal(win.step, "origin");
    act("next");
    assert.equal(win.step, "occupation");
    act("back");
    act("back");
    act("back");
    assert.equal(win.step, "concept", "não passa do primeiro");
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

    act("background", { kind: "origin", id: world.mutacao.id });
    assert.deepEqual(win.draft.origins, [world.mutacao.id]);
    act("background", { kind: "origin", id: world.mutacao.id });
    assert.deepEqual(win.draft.origins, [], "clicar de novo tira a origem");
    act("background", { kind: "occupation", id: world.detetive.id });
    assert.deepEqual(win.draft.occupations, [world.detetive.id]);

    // "Outra ocupação": sem o traço Extra Occupation no mundo, nada muda; "Outra origem" escolhe Extraordinary Origin.
    act("another", { kind: "occupation" });
    assert.deepEqual(win.draft.traits, []);
    act("another", { kind: "origin" });
    assert.deepEqual(win.draft.traits, [world.extra.id]);
    act("another", { kind: "origin" });
    assert.deepEqual(win.draft.traits, [world.extra.id], "uma vez só");
    act("toggle", { kind: "traits", id: world.extra.id });
    // Abas do passo "Traços e tags".
    act("traitsView", { view: "tags" });
    assert.equal(win.traitsView, "tags");
    assert.equal((await win._prepareContext()).traitsViewTags, true);
    act("traitsView", { view: "qualquer" });
    assert.equal(win.traitsView, "traits");

    // Pontos além do orçamento (Rank 2: 10) saem das escolhas de poder sozinhos.
    win.draft = L.setAbility(L.setAbility(L.setAbility(win.draft, "agl", 4), "res", 4), "vig", 2);
    await win._prepareContext();
    assert.deepEqual([win.draft.powerPointSwaps, win.draft.powerTraitSwaps], [2, 0]);
    act("extra", { delta: "3" });
    assert.equal(win.draft.extraPoints, 3);
    act("extra", { delta: "-9" });
    assert.equal(win.draft.extraPoints, 0, "pontos extras não ficam abaixo de zero");

    const data = await win._prepareContext();
    assert.equal(data.stepReview, true);
    assert.equal(data.canFinish, true);

    // Confirmar: grava e fecha a janela.
    win.actor.sheet = { _addWorldItem: async (id, event, options) => (win.__added ??= []).push([id, options]) };
    await cls.DEFAULT_OPTIONS.actions.finish.call(win);
    assert.equal(actor.__updates["system.attributes.rank.value"], 2);
    assert.equal(actor.__updates["system.abilities.mle.value"], 2);
    assert.equal(actor.__updates["system.powerPointSwaps"], 2, "as escolhas que pagaram os pontos vão para a ficha");
    assert.deepEqual(win.__added, [
      [world.detetive.id, { force: true }],
      [world.voo1.id, { force: true }],
    ]);
    assert.equal(win.calls.close, 1);
    assert.equal(sys.notices.info.at(-1), "Construção atualizada.");
  });
});

test("janela: abrir já num passo, e trazer para ele a janela que já estava aberta", async () => {
  seedWorld();
  const actor = brandNew();
  await withApplications(async () => {
    const first = await app.openLevelUp(actor, { step: "review" });
    assert.equal(first.step, "review");
    const again = await app.openLevelUp(actor, { step: "abilities" });
    assert.equal(again, first, "uma janela por personagem");
    assert.equal(first.step, "abilities");
    assert.ok(first.calls.render >= 2 && first.calls.front >= 1);
    await app.openLevelUp(actor, { step: "inexistente" });
    assert.equal(first.step, "abilities", "passo desconhecido não muda nada");
    await first.close();

    const outro = await app.openLevelUp(actor, { step: "inexistente" });
    assert.equal(outro.step, "concept", "passo desconhecido abre no primeiro");
    await outro.close();
  });
});

test("janela: o botão da imagem abre o seletor de arquivos e usa o caminho escolhido", async () => {
  seedWorld();
  const actor = brandNew();
  await withApplications(async () => {
    const win = await app.openLevelUp(actor);
    const image = win.constructor.DEFAULT_OPTIONS.actions.image;

    // Sem o seletor: avisa em vez de quebrar.
    const savedPicker = globalThis.FilePicker;
    delete globalThis.FilePicker;
    const savedApps = foundry.applications.apps;
    foundry.applications.apps = undefined;
    image.call(win);
    assert.match(sys.notices.warn.at(-1), /seletor/i);
    foundry.applications.apps = savedApps;

    const opened = [];
    globalThis.FilePicker = class {
      constructor(options) {
        this.options = options;
      }
      render(force) {
        opened.push([this.options, force]);
      }
    };
    try {
      image.call(win);
      assert.equal(opened.length, 1);
      assert.equal(opened[0][0].type, "image");
      assert.equal(opened[0][1], true);
      const before = win.calls.render;
      opened[0][0].callback("heroes/aranha.webp");
      assert.equal(win.draft.img, "heroes/aranha.webp");
      assert.equal(win.calls.render, before + 1);
      image.call(win);
      assert.equal(opened[1][0].current, "heroes/aranha.webp", "o seletor abre na imagem já escolhida");
    } finally {
      if (savedPicker) globalThis.FilePicker = savedPicker;
      else delete globalThis.FilePicker;
    }
    await win.close();
  });
});

/** Campo de formulário de mentira: guarda os ouvintes para o teste disparar o evento. */
function fakeField({ dataset = {}, value = "", tagName = "INPUT", checked = false } = {}) {
  const field = { dataset, value, tagName, checked, hidden: false, textContent: "", listeners: {} };
  field.addEventListener = (type, fn) => (field.listeners[type] ??= []).push(fn);
  field.fire = (type) => (field.listeners[type] ?? []).forEach((fn) => fn({ target: field }));
  return field;
}

test("janela: os campos de digitar gravam no rascunho; texto livre não redesenha, lista e atributo sim", async () => {
  seedWorld();
  const actor = brandNew();
  await withApplications(async () => {
    const win = await app.openLevelUp(actor);
    const ability = fakeField({ dataset: { ability: "mle" }, value: "3" });
    const name = fakeField({ dataset: { concept: "name" }, value: "  Aranha  " });
    const concept = fakeField({ dataset: { concept: "highConcept" }, value: "Estudante com reflexos" });
    const realname = fakeField({ dataset: { personal: "realname" }, value: "Miguel" });
    const size = fakeField({ dataset: { personal: "size" }, value: "tall", tagName: "SELECT" });
    const cap = fakeField({ value: "5", tagName: "SELECT" });
    const summaryName = fakeField();
    const summaryReal = fakeField();
    const bySelector = {
      "input.mm-lu-ability": [ability],
      "[data-concept]": [name, concept],
      "[data-personal]": [realname, size],
      "select.mm-lu-cap": [cap],
      ".mm-lu-list-block": [],
    };
    setElement(win, { querySelectorAll: (selector) => bySelector[selector] ?? [], querySelector: (selector) => ({ ".mm-lu-sum-name": summaryName, ".mm-lu-sum-real": summaryReal })[selector] ?? null });
    win._onRender();
    const rendered = () => win.calls.render;

    let before = rendered();
    ability.fire("change");
    assert.equal(win.draft.abilities.mle, 3);
    assert.equal(rendered(), before + 1, "atributo redesenha o resumo");

    before = rendered();
    name.value = "Aranha  ";
    name.fire("input");
    assert.equal(win.draft.name, "Aranha", "a cada tecla, sem espaços nas pontas");
    assert.equal(summaryName.textContent, "Aranha", "o nome do resumo muda sem redesenhar");
    name.value = "  Aranha  ";
    name.fire("change");
    assert.equal(win.draft.name, "Aranha", "e também ao sair do campo");
    concept.fire("input");
    assert.equal(win.draft.highConcept, "Estudante com reflexos");
    concept.value = "Estudante com reflexos de aranha";
    concept.fire("change");
    assert.equal(win.draft.highConcept, "Estudante com reflexos de aranha");
    realname.fire("input");
    assert.equal(win.draft.personal.realname, "Miguel", "um clique em outro botão logo depois de digitar não perde o texto");
    assert.equal(summaryReal.textContent, "Miguel", "o nome real do resumo muda sem redesenhar");
    assert.equal(rendered(), before, "texto livre não recria a janela (o foco segue para o campo seguinte)");
    assert.equal(size.listeners.input, undefined, "a lista de tamanho só reage ao escolher, não a cada tecla");

    size.fire("change");
    assert.equal(win.draft.personal.size, "tall");
    assert.equal(rendered(), before + 1, "a lista de tamanho redesenha o resumo");

    cap.fire("change");
    assert.equal(win.draft.rankCap, 5);
    assert.equal(rendered(), before + 2);
    await win.close();
  });
});

test("janela: busca, conjunto e só disponíveis filtram a lista e voltam como estavam depois de redesenhar", async () => {
  seedWorld();
  const actor = brandNew();
  await withApplications(async () => {
    const win = await app.openLevelUp(actor);
    const row = (search, status) => ({ dataset: { search, status }, hidden: false });
    const forca = { dataset: { set: "Super-Strength" }, hidden: false, rows: [row("super-força 1", "picked"), row("super-força 2", "blocked")] };
    const voo = { dataset: { set: "Flight" }, hidden: false, rows: [row("voo 1", "ok")] };
    for (const group of [forca, voo]) group.querySelectorAll = () => group.rows;
    const search = fakeField({ value: "" });
    const set = fakeField({ value: "", tagName: "SELECT" });
    const only = fakeField({ checked: false });
    const block = { dataset: { scope: "powers" }, groups: [forca, voo] };
    block.querySelector = (selector) => ({ ".mm-lu-search": search, ".mm-lu-set-filter": set, ".mm-lu-only-ok": only })[selector] ?? null;
    block.querySelectorAll = (selector) => (selector === ".mm-lu-group" ? block.groups : []);
    setElement(win, { querySelectorAll: (selector) => (selector === ".mm-lu-list-block" ? [block] : []), querySelector: () => null });
    const hidden = () => [forca.hidden, ...forca.rows.map((r) => r.hidden), voo.hidden, ...voo.rows.map((r) => r.hidden)];

    win._bindFilters(win.element);
    assert.deepEqual(hidden(), [false, false, false, false, false], "sem filtro, tudo aparece");

    search.value = " VOO ";
    search.fire("input");
    assert.deepEqual(hidden(), [true, true, true, false, false], "o grupo sem nenhuma linha some junto");
    assert.deepEqual(win.filters.powers, { text: "voo", set: "", only: false });

    search.value = "";
    set.value = "Super-Strength";
    set.fire("change");
    assert.deepEqual(hidden(), [false, false, false, true, true], "só o conjunto escolhido");

    set.value = "";
    only.checked = true;
    only.fire("change");
    assert.deepEqual(hidden(), [false, false, true, false, false], "só disponíveis: some o bloqueado");

    // Redesenhar a janela recria o bloco: o filtro volta como estava.
    search.value = "";
    set.value = "";
    only.checked = false;
    forca.hidden = voo.hidden = false;
    for (const r of [...forca.rows, ...voo.rows]) r.hidden = false;
    win._bindFilters(win.element);
    assert.equal(only.checked, true);
    assert.deepEqual(hidden(), [false, false, true, false, false]);
    await win.close();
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
    assert.equal(win.calls.close, 1);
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
    assert.equal(retry.calls.close, 0, "a janela continua aberta");
    assert.ok(sys.notices.error.length >= 1);
    await retry.close();
  });
});

test("dados pessoais: a história da ficha aparece como texto; com formatação, só para ler (muda na aba Biografia)", async () => {
  seedWorld();
  const simples = brandNew();
  await simples.update({ "system.history": "<p>Nasceu no Queens.</p><p>Foi mordido.</p>", "system.personality": "<p>Fala <strong>muito</strong>.</p>" });
  const state = view.captureState(simples);
  assert.equal(state.personal.history, "Nasceu no Queens.\n\nFoi mordido.");
  assert.equal(state.personal.personality, "Fala muito.");
  assert.deepEqual(state.personalLocked, { distinguishingFeatures: false, personality: true, history: false });
  const data = view.buildWizardView({ state, world: view.loadWorld(), draft: L.newDraft(state), step: "personal" });
  const field = (key) => data.personal.find((f) => f.key === key);
  assert.equal(field("personality").locked, true);
  assert.equal(field("history").locked, false);
  const html = await renderTemplate("systems/mmrpg/templates/actor/levelup.hbs", data);
  assert.match(html, /<textarea data-personal="personality" rows="4" readonly title="Este texto tem formatação: edite-o na aba Biografia da ficha\.">Fala muito\.<\/textarea>/);
  assert.match(html, /<textarea data-personal="history" rows="4" >Nasceu no Queens\.\n\nFoi mordido\.<\/textarea>/);
  // Sem mexer, nada muda (o texto simples bate com o da ficha).
  assert.equal(data.personalChanges.length, 0);
  assert.deepEqual([...sys.missingKeys], []);
});

test("a barra da ficha é o menu ⋮ e o fechar, como no vídeo; o menu tem o Construtor de Personagem, que abre a janela", async () => {
  seedWorld();
  const actor = brandNew();
  game.actors.set(actor.id, actor);
  const sheet = new MarvelMultiverseCharacterSheet(actor);
  const configure = { label: "Sheet", class: "configure-sheet", icon: "fas fa-cog", onclick: () => "ficha" };
  const token = { label: "Prototype Token", class: "configure-token", icon: "fas fa-user-circle", onclick: () => "token" };
  const close = { label: "Close", class: "close", icon: "fas fa-times", onclick: () => "fechar" };
  const real = Object.getPrototypeOf(MarvelMultiverseCharacterSheet.prototype)._getHeaderButtons;
  Object.getPrototypeOf(MarvelMultiverseCharacterSheet.prototype)._getHeaderButtons = () => [configure, token, close];
  try {
    const buttons = sheet._getHeaderButtons();
    assert.deepEqual(buttons.map((b) => b.class), ["mm-sheet-menu", "close"], "só o ⋮ e o fechar na barra");
    assert.equal(buttons[0].icon, "fas fa-ellipsis-vertical");
  } finally {
    Object.getPrototypeOf(MarvelMultiverseCharacterSheet.prototype)._getHeaderButtons = real;
  }
  const entries = sheet.sheetMenuEntries([configure, token]);
  assert.deepEqual(
    entries.map((e) => e.class),
    ["configure-sheet", "configure-token", "mm-rank-x-toggle", "mm-open-builder", "mm-export-json", "mm-import-json"],
    "Configurar ficha, Token protótipo e depois o Construtor de Personagem, como no menu do vídeo",
  );
  const builder = entries.find((e) => e.class === "mm-open-builder");
  assert.equal(builder.label, "Construtor de Personagem");
  assert.equal(builder.icon, "fas fa-user-plus");
  await withApplications(async () => {
    const win = await builder.onclick();
    assert.ok(win, "abre a janela");
    assert.equal(win.actor, actor);
    await win.close({ force: true });
  });
  const npc = new CONFIG.Actor.documentClass({ name: "Capanga", type: "npc" });
  assert.ok(!new sys.sheets.MarvelMultiverseNPCSheet(npc).sheetMenuEntries([configure]).some((b) => b.class === "mm-open-builder"), "NPC não tem Construtor");
});

/* -------------------------------------------- */
/*  Conferência, Rank sugerido e Battle Ready   */
/* -------------------------------------------- */

/** Construção completa no Rank 1: 5 pontos, 4 poderes e 1 traço. */
const complete = () =>
  new CONFIG.Actor.documentClass({
    name: "Completo",
    type: "character",
    system: { attributes: { rank: { value: 1 } }, abilities: { mle: { value: 2 }, agl: { value: 1 }, res: { value: 1 }, vig: { value: 1 }, ego: { value: 0 }, log: { value: 0 } } },
    items: [
      ...["Golpe A", "Golpe B", "Golpe C", "Golpe D"].map((name) => ({ name, type: "power", system: { powerSet: "Martial Arts" } })),
      { name: "Durão", type: "trait" },
    ],
  });

test("Conferência abre na Revisão no Rank de agora; Subir de Rank abre no seguinte", async () => {
  seedWorld();
  const actor = complete();
  await withApplications(async () => {
    const up = await app.openLevelUp(actor);
    assert.equal(up.draft.targetRank, 2, "construção completa: o botão da ficha sobe de Rank");
    await up.close();

    const check = await app.openLevelUp(actor, { step: "review" });
    assert.equal(check.step, "review");
    assert.equal(check.draft.targetRank, 1, "a Conferência confere o Rank 1, não sobe para o 2");
    await check.close();
  });
});

test("abrir e fechar o Construtor sem mexer não guarda rascunho, nem com o Rank que ele sugeriu sozinho", async () => {
  seedWorld();
  const actor = complete();
  sys.notices.info.length = 0;
  await withApplications(async () => {
    const win = await app.openLevelUp(actor);
    assert.equal(win.draft.targetRank, 2);
    assert.equal(win.hasUnsavedChanges, false, "o Rank sugerido não é mudança da pessoa");
    await win.close();
    assert.equal(savedOf(actor), null);
    assert.ok(!sys.notices.info.some((t) => /Rascunho do Construtor guardado/.test(t)), "e não diz que guardou");

    // Escolher um Rank diferente do sugerido é mudança: guarda.
    const other = await app.openLevelUp(actor);
    other.draft = L.setTargetRank(other.snapshot, other.draft, 3);
    assert.equal(other.hasUnsavedChanges, true);
    await other.close();
    assert.equal(savedOf(actor).draft.targetRank, 3);
  });
});

test("Battle Ready soma 30 ao Foco máximo: no cálculo automático e no resumo do Construtor", () => {
  assert.equal(R.traitFocusBonus(["Battle Ready"]), 30);
  assert.equal(R.traitFocusBonus([{ name: "Battle Ready" }, { name: "Battle Ready (2)" }]), 30, "uma vez só");
  assert.equal(R.traitFocusBonus(["Combat Expert"]), 0);

  seedWorld();
  const auto = new CONFIG.Actor.documentClass({
    name: "Soldado",
    type: "character",
    system: { attributes: { rank: { value: 4 } }, abilities: { vig: { value: 3 }, res: { value: 4 } } },
    items: [{ name: "Battle Ready", type: "trait" }],
  });
  assert.equal(auto.system.focus.max, 120, "Vigilância 3 × 30 + 30");
  const state = view.captureState(auto);
  const data = view.buildWizardView({ state, world: view.loadWorld(), draft: L.newDraft(state, { rank: 4 }), step: "review" });
  assert.equal(data.scores.find((s) => s.key === "focus").value, 120);

  // Ficha do livro (cálculo automático desligado): o Construtor parte do máximo que a ficha tem.
  const book = { ...state, pools: { auto: false, health: 130, focus: 120 } };
  const draft = L.setAbility(L.newDraft(book, { rank: 4 }), "vig", 4);
  const pools = view.poolPreview(book, L.previewInput(book, view.loadWorld(), draft), draft, 30);
  assert.deepEqual(pools, { health: 130, focus: 150 }, "Vigilância 3 → 4 soma 30 ao Foco de 120 que a ficha tem");
});

test("Foco cheio continua cheio quando o Construtor dá Battle Ready", async () => {
  seedWorld();
  const ready = new CONFIG.Item.documentClass({ name: "Battle Ready", type: "trait" });
  game.items.set(ready.id, ready);
  const actor = new CONFIG.Actor.documentClass({
    name: "Recruta",
    type: "character",
    system: { attributes: { rank: { value: 1 } }, abilities: { vig: { value: 1 } }, focus: { value: 30 }, health: { value: 10 } },
  });
  assert.equal(actor.system.focus.max, 30);
  const state = view.captureState(actor);
  const loaded = view.loadWorld();
  const draft = L.togglePick(L.newDraft(state, { rank: 1 }), "traits", ready.id);
  actor.logHistory = async () => {};
  await apply.applyDraft(actor, state, loaded, draft, { addItem: (id) => new MarvelMultiverseCharacterSheet(actor)._addWorldItem(id, null, { force: true }) });
  assert.equal(actor.system.focus.max, 60);
  assert.equal(actor.system.focus.value, 60, "estava cheio: continua cheio");
  assert.equal(actor.system.health.value, 10, "Saúde que não estava cheia fica como estava");
});
