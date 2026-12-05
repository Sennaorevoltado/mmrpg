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
    assert.ok(html.includes('data-action="cancel"'), `passo ${step}: botão cancelar`);
  }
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
  assert.match(row.grantsText, /Voo 1/);
  assert.match(row.grantsText, /Durão/);
  assert.match(row.grantsText, /Mental/);
  assert.equal(data.originSlots, 1);
  assert.equal(data.originRoom, 1);
  assert.match(data.originNote, /Origens: 1 de 1/);
  assert.deepEqual(data.grants, { powers: ["Voo 1"], traits: ["Durão"], tags: ["Mental"] });
  assert.deepEqual(data.summaryLists.map((l) => l.names), [["Mutação"]], "o resumo da direita lista a origem");
  assert.equal(data.steps.find((s) => s.key === "origin").sub, "Mutação");

  const html = await renderTemplate("systems/mmrpg/templates/actor/levelup.hbs", data);
  assert.match(html, /data-action="background" data-kind="origin" data-id="[^"]+"/);
  assert.ok(html.includes("mm-lu-search") && html.includes("Mutação") && html.includes("Voo 1"));
  assert.match(html, /aria-pressed="true"/);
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

  const { data: semUm } = wizardView("powers");
  const bloqueado = semUm.powerGroups.flatMap((g) => g.rows).find((r) => r.id === world.forca2.id);
  assert.equal(bloqueado.status, "blocked");
  assert.equal(bloqueado.disabled, true);

  const html = await renderTemplate("systems/mmrpg/templates/actor/levelup.hbs", data);
  assert.ok(html.includes('data-action="toggle"') && html.includes('data-kind="powers"'));
  assert.match(html, /aria-pressed="true"/);
  assert.ok(html.includes("Suas escolhas") && html.includes("mm-lu-chip"), "as escolhas feitas ficam no alto");
  assert.equal([...html.matchAll(/data-action="swap"/g)].length, 4, "trocar por traço e por ponto, com − e +");
  assert.ok(html.includes("mm-lu-set-filter") && html.includes("mm-lu-only-ok"), "filtros de conjunto e de disponíveis");
});

test("passo dos poderes: as trocas por traço e por ponto aparecem na cota e no resumo", async () => {
  const world = seedWorld();
  const { data } = wizardView("powers", (d) => L.setSwaps(L.setSwaps(d, "traits", 1), "points", 2));
  assert.equal(data.swaps.traits.value, 1);
  assert.equal(data.swaps.points.value, 2);
  assert.equal(data.swaps.traits.canDown, true);
  assert.equal(data.powersChip, "1 / 1", "4 escolhas do Rank menos 3 trocadas");
  assert.equal(data.meters.find((m) => m.key === "powers").allowed, 1);
  assert.equal(data.meters.find((m) => m.key === "traits").allowed, 2, "1 do Rank + 1 trocado");
  assert.equal(data.meters.find((m) => m.key === "points").allowed, 7, "5 do Rank + 2 trocados");
  assert.equal(world.voo1.name, "Voo 1");
});

test("passo dos traços e tags: uma escolha de traço por Rank; as tags não gastam escolha", async () => {
  const world = seedWorld();
  const { data } = wizardView("traits", (d) => L.togglePick(L.togglePick(d, "traits", world.duro.id), "tags", world.mental.id));
  assert.equal(data.stepTraits, true);
  assert.equal(data.stepTitle, "4. Traços e Tags");
  assert.equal(data.traitRows.find((r) => r.id === world.duro.id).picked, true);
  assert.equal(data.tagRows.find((r) => r.id === world.mental.id).picked, true);
  assert.equal(data.traitsChip, "0 / 1");
  assert.equal(data.steps.find((s) => s.key === "traits").sub, "1 traço(s) · 1 tag(s)");
  const html = await renderTemplate("systems/mmrpg/templates/actor/levelup.hbs", data);
  assert.ok(html.includes('data-kind="traits"') && html.includes('data-kind="tags"'));
  assert.equal([...html.matchAll(/data-scope="(traits|tags)"/g)].length, 2, "uma lista com busca para traços e outra para tags");
});

test("passo dos dados pessoais: os campos do livro, com o tamanho em lista", async () => {
  seedWorld();
  const { data } = wizardView("personal", (d) => L.setPersonal(L.setPersonal(d, "realname", "Miguel"), "eyes", "Castanhos"));
  assert.equal(data.stepPersonal, true);
  assert.equal(data.stepTitle, "7. Dados Pessoais");
  assert.deepEqual(data.personal.map((f) => f.key), ["gender", "size", "height", "weight", "eyes", "hair", "teams", "base"], "o nome real é do passo 1");
  assert.deepEqual([...L.PERSONAL_STEP_FIELDS], data.personal.map((f) => f.key));
  const size = data.personal.find((f) => f.key === "size");
  assert.equal(size.select, true);
  assert.ok(size.options.some((o) => o.selected), "um tamanho marcado");
  assert.deepEqual(data.personalChanges.length, 2, "o que mudou na Revisão inclui o nome real");
  assert.equal(data.steps.find((s) => s.key === "personal").sub, "1 / 7", "campos de texto preenchidos (o tamanho sempre tem valor)");

  const html = await renderTemplate("systems/mmrpg/templates/actor/levelup.hbs", data);
  assert.equal([...html.matchAll(/data-personal="/g)].length, 8);
  assert.doesNotMatch(html, /data-personal="realname"/, "o nome real não se repete neste passo");
  assert.match(html, /data-personal="eyes" value="Castanhos"/);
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
  assert.equal([...html.matchAll(/class="mm-lu-card"/g)].length, 4);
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
  assert.equal(by.personal.sub, "0 / 7");
  assert.equal(by.origin.done, true);
  assert.equal(by.occupation.done, true);
  assert.equal(by.abilities.done, true, "os 5 pontos do Rank 1 foram usados");
  assert.equal(by.powers.done, false, "faltam escolhas de poder");
  assert.equal(by.review.done, false, "a revisão nunca fica 'feita': ela é o fim");
  assert.equal(by.abilities.sub, "5 / 5");
  assert.equal(by.powers.sub, "0 / 4");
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
  return { api: { ApplicationV2: FakeApplicationV2, HandlebarsApplicationMixin: (Base) => class extends Base {}, DialogV2: foundry.applications?.api?.DialogV2 } };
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

test("fechar com escolhas ainda não aplicadas pede confirmação; sem escolhas, ao concluir ou ao confirmar, fecha", async () => {
  seedWorld();
  const actor = brandNew();
  sys.dialogs.length = 0;
  await withApplications(async () => {
    // sem nada mudado: fecha direto, sem perguntar
    const clean = await app.openLevelUp(actor);
    assert.equal(clean.hasUnsavedChanges, false);
    await clean.close();
    assert.equal(clean.closed, 1);
    assert.equal(sys.dialogs.length, 0);

    // com uma escolha: pergunta; "continuar editando" não fecha e mantém a janela e o rascunho
    const win = await app.openLevelUp(actor);
    win.draft = L.setConcept(win.draft, "name", "Aranha");
    assert.equal(win.hasUnsavedChanges, true);
    sys.dialogAnswer.value = false;
    assert.equal(await win.close(), win);
    assert.equal(win.closed, 0, "continua aberta");
    assert.equal(sys.dialogs.length, 1);
    assert.match(sys.dialogs[0].content, /Novato/, "o texto diz de qual personagem");
    assert.equal(sys.dialogs[0].no.default, true, "o botão de continuar é o padrão");
    assert.equal(sys.dialogs[0].yes.default, false);
    assert.equal(win.draft.name, "Aranha");
    assert.equal(await app.openLevelUp(actor), win, "e ela continua a janela do personagem");

    // "descartar" fecha
    sys.dialogAnswer.value = true;
    await win.close();
    assert.equal(win.closed, 1);
    assert.equal(sys.dialogs.length, 2);

    // o botão Cancelar passa pelo mesmo caminho; cancelar sem mexer em nada não pergunta
    const again = await app.openLevelUp(actor);
    again.constructor.DEFAULT_OPTIONS.actions.cancel.call(again, {}, {});
    await new Promise((r) => setTimeout(r, 5));
    assert.equal(again.closed, 1);
    assert.equal(sys.dialogs.length, 2, "sem mudanças, sem pergunta");

    // concluir fecha sem perguntar (force), mesmo com escolhas no rascunho
    const done = await app.openLevelUp(actor);
    done.draft = L.setConcept(done.draft, "name", "Aranha");
    await done.close({ force: true });
    assert.equal(done.closed, 1);
    assert.equal(sys.dialogs.length, 2);
  });
  sys.dialogAnswer.value = true;
});

test("fechar sem o DialogV2 do Foundry não trava: fecha", async () => {
  seedWorld();
  const actor = brandNew();
  await withApplications(async () => {
    const win = await app.openLevelUp(actor);
    win.draft = L.setConcept(win.draft, "name", "Aranha");
    const saved = foundry.applications.api.DialogV2;
    foundry.applications.api.DialogV2 = undefined;
    try {
      await win.close();
    } finally {
      foundry.applications.api.DialogV2 = saved;
    }
    assert.equal(win.closed, 1);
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
    win.element = {
      querySelector: (selector) => {
        if (selector === ":focus") return before;
        wanted.push(selector);
        return selector === 'button[data-action="toggle"][data-kind="powers"][data-id="abc"]' ? after : null;
      },
      querySelectorAll: () => [],
    };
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
    win.element = null;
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
    assert.deepEqual(Object.keys(cls.DEFAULT_OPTIONS.actions).sort(), ["adjust", "back", "background", "cancel", "extra", "finish", "goto", "image", "next", "rank", "swap", "toggle"]);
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

    act("swap", { kind: "traits", delta: "1" });
    act("swap", { kind: "points", delta: "2" });
    assert.deepEqual([win.draft.powerTraitSwaps, win.draft.powerPointSwaps], [1, 2]);
    act("swap", { kind: "points", delta: "-9" });
    assert.equal(win.draft.powerPointSwaps, 0, "não fica abaixo de zero");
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
    assert.equal(actor.__updates["system.powerTraitSwaps"], 1);
    assert.deepEqual(win.__added, [
      [world.detetive.id, { force: true }],
      [world.voo1.id, { force: true }],
    ]);
    assert.equal(win.closed, 1);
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
    assert.ok(first.rendered >= 2 && first.front >= 1);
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
      const before = win.rendered;
      opened[0][0].callback("heroes/aranha.webp");
      assert.equal(win.draft.img, "heroes/aranha.webp");
      assert.equal(win.rendered, before + 1);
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
    win.element = { querySelectorAll: (selector) => bySelector[selector] ?? [], querySelector: (selector) => ({ ".mm-lu-sum-name": summaryName, ".mm-lu-sum-real": summaryReal })[selector] ?? null };
    win._onRender();
    const rendered = () => win.rendered;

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
    win.element = { querySelectorAll: (selector) => (selector === ".mm-lu-list-block" ? [block] : []), querySelector: () => null };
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
