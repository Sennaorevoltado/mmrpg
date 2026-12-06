/**
 * Ferramentas do Narrador na mesa: Desarmar (janela, rolagem, cartão e botão da ficha), o painel da Trama Sinistra na ficha,
 * os Capangas, a Grande Luta (grupos, iniciativa por lado, dano em área, ataque do grupo, dano nos heróis acertados) e a janela
 * "Ferramentas do Narrador". Roda sobre o Foundry simulado (tests/support): confere o código e os dados, não substitui testar
 * no Foundry.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadSystem } from "./support/load-system.mjs";
import { ChatMessage, renderTemplate } from "./support/foundry-stub.mjs";
import { FakeElement, eventOn, makeRoot } from "./support/fake-dom.mjs";
import { accessibilityProblems, balanceProblems, leakedText } from "./support/html.mjs";

const sys = await loadSystem();
const disarmRun = await import("../module/helpers/disarm-run.mjs");
const { buildDisarmBlock, ChatMessageMarvel } = await import("../module/documents/chat-message.mjs");
const { MarvelDie } = await import("../module/dice/dietype/marvel-die.mjs");
const plotRun = await import("../module/helpers/sinister-plot-run.mjs");
const henchRun = await import("../module/helpers/henchmen-run.mjs");
const fightRules = await import("../module/helpers/big-fight.mjs");
const fightRun = await import("../module/helpers/big-fight-run.mjs");
const view = await import("../module/helpers/narrator-tools-view.mjs");
const app = await import("../module/helpers/narrator-tools-app.mjs");
const { MarvelMultiverseCharacterSheet, MarvelMultiverseNPCSheet } = sys.sheets;

fightRun.registerBigFightSetting();

/* -------------------------------------------- */
/*  Mesa de mentira                             */
/* -------------------------------------------- */

const gm = { id: "gm", isGM: true };
const ana = { id: "ana", isGM: false };

const L = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));
const D = (key, data) => L(`MARVEL_MULTIVERSE.Disarm.${key}`, data);
const B = (key, data) => L(`MARVEL_MULTIVERSE.BigFight.${key}`, data);
const HN = (key, data) => L(`MARVEL_MULTIVERSE.Henchmen.${key}`, data);

function actAs(user) {
  game.user.id = user.id;
  game.user.isGM = user.isGM;
}

class FakeRoll {
  static sent = [];
  constructor(formula, data) {
    this.formula = formula;
    this.data = data;
    this._total = 10;
  }
  get total() {
    return this._total;
  }
  async evaluate() {
    return this;
  }
  async toMessage(message, options) {
    FakeRoll.sent.push({ formula: this.formula, message, options });
  }
}

function reset() {
  game.actors.clear();
  game.items.clear();
  game.messages.clear();
  ChatMessage.created.length = 0;
  sys.notices.warn.length = 0;
  sys.notices.info.length = 0;
  sys.notices.error.length = 0;
  sys.missingKeys.clear();
  sys.dialogs.length = 0;
  sys.REGISTRY.clear();
  game.settings.values[fightRun.FIGHT_SETTING] = fightRules.emptyFight();
  game.user.targets = new Set();
  game.combat = undefined;
  FakeRoll.sent.length = 0;
  actAs(gm);
}

async function rolling(fn) {
  const original = CONFIG.Dice.MarvelMultiverseRoll;
  CONFIG.Dice.MarvelMultiverseRoll = FakeRoll;
  try {
    return await fn();
  } finally {
    CONFIG.Dice.MarvelMultiverseRoll = original;
  }
}

const ABILITIES = (mle, vig = 2) => ({ mle: { value: mle }, agl: { value: 3 }, res: { value: 3 }, vig: { value: vig }, ego: { value: 2 }, log: { value: 1 } });

/** Um herói de jogador. */
function hero({ name = "Capitão", rank = 4, mle = 4, vig = 2, mine = true } = {}) {
  const actor = new CONFIG.Actor.documentClass({
    name,
    type: "character",
    system: { attributes: { rank: { value: rank } }, abilities: ABILITIES(mle, vig), health: { value: 60, max: 60 }, focus: { value: 30, max: 30 } },
  });
  Object.defineProperty(actor, "hasPlayerOwner", { get: () => true });
  if (!mine) Object.defineProperty(actor, "isOwner", { get: () => false });
  game.actors.set(actor.id, actor);
  sys.REGISTRY.set(actor.uuid, actor);
  return actor;
}

/** Um NPC (Saúde e Foco digitados). */
function npc({ name = "Agente da HIDRA", rank = 1, health = 30, focus = 30, tags = [], points = 0, team = "", vig = 1, flags = {} } = {}) {
  const actor = new CONFIG.Actor.documentClass({
    name,
    type: "npc",
    flags,
    items: tags.map((tag) => ({ name: tag, type: "tag" })),
    system: {
      attributes: { rank: { value: rank } },
      abilities: ABILITIES(2, vig),
      health: { value: health, max: health },
      focus: { value: focus, max: focus },
      sinisterPlot: { points, team },
    },
  });
  game.actors.set(actor.id, actor);
  sys.REGISTRY.set(actor.uuid, actor);
  return actor;
}

const cards = () => ChatMessage.created.map((message) => message.content ?? "");
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/* -------------------------------------------- */
/*  Desarmar                                    */
/* -------------------------------------------- */

test("a janela do Desarmar: atributo, as cinco caixas com explicação, tudo nomeado e sem chave à mostra", () => {
  reset();
  const html = disarmRun.disarmFormContent({ ability: "agl" });
  assert.deepEqual([...sys.missingKeys], []);
  assert.deepEqual(accessibilityProblems(html), []);
  assert.deepEqual(balanceProblems(html), []);
  assert.deepEqual(leakedText(html), []);
  assert.match(html, /<option value="agl" selected>/);
  assert.doesNotMatch(html, /<option value="mle" selected>/);
  for (const name of disarmRun.DISARM_FLAGS) {
    assert.match(html, new RegExp(`type="checkbox" name="${name}"`));
    assert.ok(html.includes(D(`Hint.${name}`)), `explicação de ${name}`);
  }
  assert.match(disarmRun.disarmFormContent({ ability: "ego" }), /<option value="mle" selected>/, "atributo que não vale cai em Corpo a Corpo");
});

test("Desarmar rola o ataque com o lembrete do Trouble e marca o cartão (Troubles e item icônico)", async () => {
  reset();
  const cap = hero();
  await rolling(async () => {
    await disarmRun.rollDisarm(cap, { ask: false });
    await disarmRun.rollDisarm(cap, { ask: false, ability: "agl", grabbedByOther: true, iconic: true });
    await disarmRun.rollDisarm(cap, { ask: false, grabbedByAttacker: true });
  });
  const [plain, other, grabbed] = FakeRoll.sent;
  assert.match(plain.formula, /@abilities\.mle\.value/);
  assert.deepEqual(plain.options.flags.disarm, { troubles: 1, iconic: false });
  assert.ok(plain.message.flavor.includes(D("flavorTrouble", { troubles: 1 })));
  assert.match(other.formula, /@abilities\.agl\.value/);
  assert.deepEqual(other.options.flags.disarm, { troubles: 2, iconic: true });
  assert.deepEqual(grabbed.options.flags.disarm, { troubles: 0, iconic: false });
  assert.ok(grabbed.message.flavor.includes(D("flavorFree")));
  assert.equal(plain.options.flags.ability, "mle", "as marcas do sistema continuam no lugar");
});

test("Desarmar não vale contra arma montada nem presa ao corpo: avisa e não rola", async () => {
  reset();
  const cap = hero();
  await rolling(async () => {
    assert.equal(await disarmRun.rollDisarm(cap, { ask: false, mounted: true }), null);
    assert.equal(await disarmRun.rollDisarm(cap, { ask: false, attached: true, mounted: true }), null);
  });
  assert.equal(FakeRoll.sent.length, 0);
  assert.deepEqual(sys.notices.warn, [D("Block.mounted"), D("Block.attached")]);
});

test("Desarmar pela janela: as escolhas valem; cancelar não rola", async () => {
  reset();
  const cap = hero();
  const api = foundry.applications.api;
  const saved = api.DialogV2.prompt;
  const answers = [];
  api.DialogV2.prompt = async (options) => {
    const next = answers.shift();
    if (next === null) return null;
    const els = { ability: { value: next.ability }, ...Object.fromEntries(disarmRun.DISARM_FLAGS.map((name) => [name, { checked: !!next[name] }])) };
    return options.ok.callback(null, { form: { elements: els } });
  };
  try {
    answers.push({ ability: "agl", grabbedByAttacker: true }, null);
    await rolling(async () => {
      await disarmRun.rollDisarm(cap);
      assert.equal(await disarmRun.rollDisarm(cap), null);
    });
  } finally {
    api.DialogV2.prompt = saved;
  }
  assert.equal(FakeRoll.sent.length, 1);
  assert.match(FakeRoll.sent[0].formula, /@abilities\.agl\.value/);
  assert.deepEqual(FakeRoll.sent[0].options.flags.disarm, { troubles: 0, iconic: false });
});

test("cartão do Desarmar: sem alvo diz o que acontece se acertar; com alvos, uma linha por alvo; Trouble lembra o botão", () => {
  reset();
  const unknown = buildDisarmBlock({ fantastic: false, ability: "mle", troubles: 1, rows: [] });
  assert.ok(unknown.includes(D("Card.ifHit")) && unknown.includes(D("Card.drop")));
  assert.ok(unknown.includes(D("Card.troubleHow")), "com Trouble, o cartão lembra de usar o botão");
  assert.ok(unknown.includes(D("Card.pickUp")));

  const rows = [
    { name: "Ossos Cruzados", hit: true },
    { name: "<b>Agente</b>", hit: false },
    { name: "Sem Defesa", hit: null },
  ];
  const fantastic = buildDisarmBlock({ fantastic: true, ability: "mle", troubles: 0, rows });
  assert.ok(fantastic.includes(D("Card.noTrouble")));
  assert.ok(!fantastic.includes(D("Card.troubleHow")), "sem Trouble não há o que lembrar");
  assert.match(fantastic, /mm-disarm-row -hit/);
  assert.ok(fantastic.includes(D("Card.destroyOrTake")));
  assert.ok(fantastic.includes(D("Card.miss")));
  assert.ok(fantastic.includes("&lt;b&gt;Agente&lt;/b&gt;"), "o nome do alvo vira texto");
  assert.ok(!fantastic.includes("Sem Defesa"), "alvo sem Defesa conhecida fica de fora");
  assert.ok(buildDisarmBlock({ fantastic: true, ability: "mle", iconic: true, rows: [{ name: "X", hit: true }] }).includes(D("Card.iconicTake")));
  assert.ok(buildDisarmBlock({ fantastic: true, ability: "agl", rows: [{ name: "X", hit: true }] }).includes(D("Card.destroy")));
  for (const html of [unknown, fantastic]) {
    assert.deepEqual(balanceProblems(html), []);
    assert.deepEqual(leakedText(html), []);
  }
  assert.deepEqual([...sys.missingKeys], []);
});

/* -------------------------------------------- */
/*  Fichas: Desarmar e painel da Trama Sinistra */
/* -------------------------------------------- */

/** Liga os ouvintes da ficha numa raiz de mentira. */
function wire(SheetClass, actor) {
  const sheet = new SheetClass(actor);
  const root = makeRoot();
  sheet.activateListeners(root);
  return { sheet, click: (el) => root.fire("click", eventOn(el)) };
}

/** Botão de mentira da ficha. */
const sheetButton = (cls, dataset = {}) => new FakeElement({ tag: "button", classes: [cls], dataset });

test("ficha: o botão Desarmar aparece na aba Combate e na ficha de NPC, e rola quando o usuário é dono", async () => {
  reset();
  const cap = hero();
  const villain = npc({ name: "Ossos Cruzados", tags: ["Villainous"], points: 2, rank: 3 });
  for (const [Sheet, actor] of [
    [MarvelMultiverseCharacterSheet, cap],
    [MarvelMultiverseNPCSheet, villain],
  ]) {
    const sheet = new Sheet(actor);
    const html = await renderTemplate(sheet.template, sheet.getData());
    assert.match(html, /class="mm-disarm"/, actor.type);
    assert.ok(html.includes(L("MARVEL_MULTIVERSE.Combat.SpecialActions")));
    assert.deepEqual(accessibilityProblems(html), [], actor.type);
    assert.deepEqual(balanceProblems(html), [], actor.type);
    assert.deepEqual(leakedText(html), [], actor.type);
  }
  assert.deepEqual([...sys.missingKeys], []);

  const saved = foundry.applications.api.DialogV2.prompt;
  foundry.applications.api.DialogV2.prompt = undefined;
  try {
    await rolling(async () => {
      wire(MarvelMultiverseCharacterSheet, cap).click(sheetButton("mm-disarm"));
      await settle();
      const theirs = hero({ name: "Outro", mine: false });
      wire(MarvelMultiverseCharacterSheet, theirs).click(sheetButton("mm-disarm"));
      await settle();
    });
  } finally {
    foundry.applications.api.DialogV2.prompt = saved;
  }
  assert.equal(FakeRoll.sent.length, 1, "só quem é dono rola");
  assert.deepEqual(FakeRoll.sent[0].options.flags.disarm, { troubles: 1, iconic: false });
});

test("painel da Trama Sinistra: só o Narrador vê; NPC sempre, personagem só se for vilão", async () => {
  reset();
  const boss = npc({ name: "Caveira", tags: ["Villainous"], rank: 4, points: 1, team: "HIDRA" });
  const plainNpc = npc({ name: "Guarda" });
  const cap = hero();
  const turncoat = hero({ name: "Traidor" });
  await turncoat.createEmbeddedDocuments("Item", [{ name: "Villainous", type: "tag" }]);

  assert.deepEqual(plotRun.plotPanel(boss), { villain: true, points: 1, max: 4, team: "HIDRA", able: true, canDown: true, canUp: true, full: false });
  assert.equal(plotRun.plotPanel(plainNpc).villain, false, "NPC sem tag mostra o botão de marcar");
  assert.equal(plotRun.plotPanel(cap), null, "herói não vê painel");
  assert.equal(plotRun.plotPanel(turncoat).villain, true, "personagem com a tag vê");
  actAs(ana);
  assert.equal(plotRun.plotPanel(boss), null, "jogador não vê");
  actAs(gm);

  const sheet = new MarvelMultiverseNPCSheet(boss);
  const html = await renderTemplate(sheet.template, sheet.getData());
  assert.match(html, /class="mm-plot-step"/);
  assert.match(html, /name="system\.sinisterPlot\.team" value="HIDRA"/);
  assert.deepEqual(accessibilityProblems(html), []);
  const other = new MarvelMultiverseNPCSheet(plainNpc);
  assert.match(await renderTemplate(other.template, other.getData()), /class="mm-plot-tag"/);
  actAs(ana);
  const hidden = new MarvelMultiverseNPCSheet(boss);
  assert.doesNotMatch(await renderTemplate(hidden.template, hidden.getData()), /mm-plot-panel/, "o jogador não vê os pontos do vilão");
  actAs(gm);
  assert.deepEqual([...sys.missingKeys], []);
});

test("painel da Trama Sinistra: os botões tiram, dão e enchem pontos, e marcam o NPC como vilão", async () => {
  reset();
  const boss = npc({ name: "Caveira", tags: ["Villainous"], rank: 4, points: 1 });
  const { click } = wire(MarvelMultiverseNPCSheet, boss);
  click(sheetButton("mm-plot-step", { step: "1" }));
  await settle();
  assert.equal(boss.system.sinisterPlot.points, 2);
  click(sheetButton("mm-plot-step", { step: "-1" }));
  await settle();
  assert.equal(boss.system.sinisterPlot.points, 1);
  click(sheetButton("mm-plot-fill"));
  await settle();
  assert.equal(boss.system.sinisterPlot.points, 4, "1 por Rank");
  click(sheetButton("mm-plot-step", { step: "1" }));
  await settle();
  assert.equal(boss.system.sinisterPlot.points, 4, "não passa do Rank");

  const guard = npc({ name: "Guarda" });
  wire(MarvelMultiverseNPCSheet, guard).click(sheetButton("mm-plot-tag"));
  await settle();
  assert.ok([...guard.items].some((item) => item.type === "tag" && item.name === "Villainous"));
});

/* -------------------------------------------- */
/*  Capangas                                    */
/* -------------------------------------------- */

test("capanga: rascunho com o padrão do livro, trocar o Rank leva os atributos padrão junto", () => {
  reset();
  const draft = henchRun.henchmanDraft(2);
  assert.deepEqual(draft.abilities, { mle: 2, agl: 2, res: 2, vig: 2, ego: 2, log: 0 });
  assert.equal(henchRun.henchmanDraft(9).rank, 3, "Rank 3 no máximo");
  assert.equal(henchRun.henchmanDraft(0).rank, 1);
  const up = henchRun.changeDraftRank(draft, 3);
  assert.deepEqual(up.abilities, { mle: 3, agl: 3, res: 3, vig: 3, ego: 3, log: 0 });
  const custom = { ...draft, abilities: { mle: 4, agl: 3, res: 1, vig: 1, ego: 1, log: 0 } };
  assert.deepEqual(henchRun.changeDraftRank(custom, 1).abilities, custom.abilities, "atributos mexidos ficam como estão");
});

test("capanga: o resumo confere atributos (5 × Rank), traços e poderes (1 por Rank), o chefe e a Saúde e o Foco", () => {
  reset();
  const ok = henchRun.henchmanView({ ...henchRun.henchmanDraft(2), name: "Agente", traits: "Combat Expert", powers: "Brawling\nAccuracy 1" }, { multiplier: 30 });
  assert.equal(ok.budget, 10);
  assert.equal(ok.total, 10);
  assert.equal(ok.health, 60);
  assert.equal(ok.focus, 60);
  assert.equal(ok.powersUsed, 2);
  assert.ok(ok.ok, JSON.stringify(ok.problems));

  const bad = henchRun.henchmanView({ name: "", rank: 2, bossRank: 2, abilities: { mle: 5, agl: 5, res: 5, vig: 5, ego: 5, log: 5 }, traits: "A\nB\nC", powers: "" }, { multiplier: 30 });
  const codes = bad.problems.map((p) => p.code);
  assert.deepEqual(codes, ["name", "bossRank", "abilityTotal", "traits"]);
  assert.ok(bad.problems.every((p) => p.text && !p.text.includes("MARVEL_MULTIVERSE")));
  const none = henchRun.henchmanView({ name: "X", rank: 1, bossRank: 1 });
  assert.equal(none.problems[0].text, HN("Problem.bossRankNone", { bossRank: 1, max: 0, code: "bossRank" }));

  const html = henchRun.henchmanSummaryHtml(henchRun.henchmanView({ name: "<script>", rank: 1, abilities: { mle: 9 } }));
  assert.ok(!html.includes("<script>"));
  assert.match(html, /mm-nt-problems/);
  assert.match(henchRun.henchmanSummaryHtml(ok), /mm-nt-ok/);
  assert.deepEqual(balanceProblems(html), []);
  assert.deepEqual([...sys.missingKeys], []);
});

test("capanga: só o Narrador cria; fora das regras avisa; o NPC nasce com atributos, Saúde, Foco e itens (os do mundo, completos)", async () => {
  reset();
  await Item.create({ name: "Combat Expert", type: "trait", system: { description: "<p>Texto do traço.</p>" } });
  const draft = { ...henchRun.henchmanDraft(2), name: "Agente da HIDRA", bossRank: 5, traits: "combat expert\nSegundo", powers: "Brawling", tags: "Villainous" };

  actAs(ana);
  assert.equal(await henchRun.createHenchman(draft), null);
  assert.equal(sys.notices.warn.at(-1), L("MARVEL_MULTIVERSE.NarratorTools.gmOnly"));
  actAs(gm);

  assert.equal(await henchRun.createHenchman({ ...draft, name: "" }), null);
  assert.equal(sys.notices.warn.at(-1), HN("Problem.name"));
  assert.equal(game.actors.size, 0);

  const created = await henchRun.createHenchman({ ...draft, traits: "combat expert" }, { multiplier: 30 });
  assert.ok(created);
  assert.equal(created.type, "npc");
  assert.equal(created.name, "Agente da HIDRA");
  assert.equal(created.system.attributes.rank.value, 2);
  assert.deepEqual(Object.fromEntries(Object.entries(created.system.abilities).map(([k, v]) => [k, v.value])), { mle: 2, agl: 2, res: 2, vig: 2, ego: 2, log: 0 });
  assert.equal(created.system.health.max, 60);
  assert.equal(created.system.health.value, 60);
  assert.equal(created.system.focus.value, 60);
  const items = [...created.items].map((item) => `${item.type}:${item.name}`).sort();
  assert.deepEqual(items, ["power:Brawling", "tag:Villainous", "trait:Combat Expert"]);
  const trait = [...created.items].find((item) => item.type === "trait");
  assert.match(trait.system.description, /Texto do traço/, "o traço do mundo entra completo");
  assert.match(created.system.history, /5/, "a biografia lembra o Rank do chefe");
  assert.equal(sys.notices.info.at(-1), HN("created", { name: "Agente da HIDRA" }));
});

/* -------------------------------------------- */
/*  Grande Luta: grupos                         */
/* -------------------------------------------- */

test("grupo: cópia do NPC com Saúde e Foco somados, ficha ligada ao token, e quem não pode criar é avisado", async () => {
  reset();
  const agent = npc({ name: "Agente da HIDRA", health: 30, focus: 30 });
  const group = await fightRun.createGroup(agent, { count: 12 });
  assert.equal(group.name, "Agente da HIDRA (x12)");
  assert.equal(group.system.health.value, 360);
  assert.equal(group.system.health.max, 360);
  assert.equal(group.system.focus.value, 360);
  assert.equal(group.system.autoResources, false);
  assert.deepEqual(group.flags.mmrpg.group, { count: 12, healthEach: 30, focusEach: 30 });
  assert.equal(group.prototypeToken.actorLink, true);
  assert.equal(group.prototypeToken.name, group.name);
  assert.equal(sys.notices.info.at(-1), B("created", { name: group.name, count: 12 }));
  assert.equal((await fightRun.createGroup(agent, { count: 3, name: "Esquadrão" })).name, "Esquadrão");

  assert.equal(await fightRun.createGroup(agent, { count: 1 }), null);
  assert.equal(sys.notices.warn.at(-1), B("Warn.groupCount"));
  assert.equal(await fightRun.createGroup(group, { count: 2 }), null);
  assert.equal(sys.notices.warn.at(-1), B("Warn.alreadyGroup", { name: group.name }));
  assert.equal(await fightRun.createGroup(hero(), { count: 2 }), null);
  assert.equal(sys.notices.warn.at(-1), B("Warn.groupSource"));
  actAs(ana);
  assert.equal(await fightRun.createGroup(agent, { count: 4 }), null);
  assert.equal(sys.notices.warn.at(-1), L("MARVEL_MULTIVERSE.NarratorTools.gmOnly"));
  actAs(gm);

  assert.deepEqual(fightRun.worldGroups().map((row) => row.name), ["Agente da HIDRA (x12)", "Esquadrão"]);
  assert.deepEqual(fightRun.groupSources().map((actor) => actor.name), ["Agente da HIDRA"], "grupo não vira grupo de novo");
});

test("grupo: integrantes de pé, o ferido e o Foco que acompanha quem sai", async () => {
  reset();
  const group = await fightRun.createGroup(npc({ health: 30, focus: 30 }), { count: 12 });
  await group.applyDamage(39);
  const row = fightRun.groupRow(group);
  assert.equal(row.health, 321);
  assert.equal(row.members, 11);
  assert.equal(row.partial, 21);
  assert.equal(await fightRun.capGroupFocus(group), 330, "11 integrantes levam 11 × 30 de Foco");
  assert.equal(group.system.focus.value, 330);
  assert.equal(await fightRun.capGroupFocus(group), null, "já está no limite");
  assert.equal(await fightRun.capGroupFocus(npc({ name: "Sozinho" })), null, "quem não é grupo não muda");
});

/* -------------------------------------------- */
/*  Grande Luta: a luta                         */
/* -------------------------------------------- */

test("iniciativa por lado: o melhor modificador de cada lado, o maior começa e o empate é dos heróis", async () => {
  reset();
  const thor = hero({ name: "Thor", vig: 3 });
  const widow = hero({ name: "Viúva", vig: 5 });
  const group = await fightRun.createGroup(npc({ vig: 1 }), { count: 6 });
  const boss = npc({ name: "Caveira", vig: 4 });
  const mods = [];
  const roll = (totals) => async (mod) => {
    mods.push(mod);
    return { total: totals.shift() + mod, dice: ["2", "M", "3"] };
  };

  const state = await fightRun.beginBigFight({ heroes: [thor, widow], foes: [group, boss], roll: roll([10, 10]) });
  assert.deepEqual(mods, [5, 4], "Viúva (5) e Caveira (4)");
  assert.equal(state.active, true);
  assert.deepEqual(state.initiative, { heroes: 15, foes: 14 });
  assert.equal(state.first, "heroes");
  assert.equal(state.turn, "heroes");
  assert.deepEqual(state.heroes, [thor.id, widow.id]);
  assert.deepEqual(state.groups, [group.id, boss.id]);
  assert.deepEqual(fightRun.getFight(), state, "fica guardada no mundo");
  const card = cards().at(-1);
  assert.ok(card.includes(B("Chat.first", { side: B("Side.heroes") })));
  assert.ok(card.includes(B("Chat.bestBy", { name: "Viúva" })));
  assert.ok(card.includes("2 · M · 3"));

  const tie = await fightRun.beginBigFight({ heroes: [thor], foes: [boss], roll: roll([11, 10]) });
  assert.equal(tie.first, "heroes", "11+3 = 10+4: empate fica com os heróis");
  const foesFirst = await fightRun.beginBigFight({ heroes: [thor], foes: [boss], roll: roll([1, 12]) });
  assert.equal(foesFirst.first, "foes");

  assert.equal(await fightRun.beginBigFight({ heroes: [], foes: [boss], roll: roll([1, 1]) }), null);
  assert.equal(sys.notices.warn.at(-1), B("Warn.noHeroes"));
  assert.equal(await fightRun.beginBigFight({ heroes: [thor], foes: [], roll: roll([1, 1]) }), null);
  assert.equal(sys.notices.warn.at(-1), B("Warn.noFoes"));
});

test("iniciativa por lado com a rolagem de verdade: d616 + modificador, o M aparece no cartão", async () => {
  reset();
  class Rolled extends FakeRoll {
    constructor(formula, data) {
      super(formula, data);
      const mod = Number(/\+(\d+)$/.exec(formula)?.[1] ?? 0);
      this._total = 3 + 6 + 4 + mod;
      this.dice = [
        { total: 3, results: [{ result: 3, active: true }] },
        { total: 1, results: [{ result: 1, active: true }] },
        { total: 4, results: [{ result: 4, active: true }] },
      ];
    }
  }
  const original = CONFIG.Dice.MarvelMultiverseRoll;
  CONFIG.Dice.MarvelMultiverseRoll = Rolled;
  try {
    const state = await fightRun.beginBigFight({ heroes: [hero({ vig: 2 })], foes: [npc({ vig: 0 })] });
    assert.deepEqual(state.initiative, { heroes: 15, foes: 13 });
  } finally {
    CONFIG.Dice.MarvelMultiverseRoll = original;
  }
  assert.ok(cards().at(-1).includes("3 · M · 4"));
});

test("a vez passa de lado e de rodada; dá para trocar quem começa e encerrar; sem luta avisa", async () => {
  reset();
  assert.equal(await fightRun.advanceBigFight(), null);
  assert.equal(sys.notices.warn.at(-1), B("Warn.notActive"));
  await fightRun.beginBigFight({ heroes: [hero()], foes: [npc()], roll: async () => ({ total: 10, dice: [] }) });
  let state = await fightRun.advanceBigFight();
  assert.deepEqual([state.round, state.turn], [1, "foes"]);
  assert.ok(cards().at(-1).includes(B("Chat.turn", { round: 1, side: B("Side.foes") })));
  state = await fightRun.advanceBigFight();
  assert.deepEqual([state.round, state.turn], [2, "heroes"]);
  state = await fightRun.swapBigFightFirst();
  assert.deepEqual([state.first, state.turn], ["foes", "foes"]);
  state = await fightRun.endBigFight();
  assert.equal(state.active, false);
  assert.equal(fightRun.getFight().active, false);
  assert.ok(cards().at(-1).includes(B("Chat.ended")));
  actAs(ana);
  assert.equal(await fightRun.beginBigFight({ heroes: [hero()], foes: [npc()], roll: async () => ({ total: 1, dice: [] }) }), null);
  actAs(gm);
});

test("dano em área contra o grupo: 1 ou 2 alvos valem como um; mais de 2 atingem até o máximo do ataque, 10 ou quem está de pé", async () => {
  reset();
  const group = await fightRun.createGroup(npc({ health: 30, focus: 30 }), { count: 12 });
  assert.deepEqual(await fightRun.applyAreaDamage(group, { damage: 12, targets: 2 }), { hits: 1, total: 12 });
  assert.equal(group.system.health.value, 348);
  assert.deepEqual(await fightRun.applyAreaDamage(group, { damage: 10, targets: 5 }), { hits: 5, total: 50 });
  assert.deepEqual(await fightRun.applyAreaDamage(group, { damage: 10, targets: 30 }), { hits: 10, total: 100 }, "até 10 alvos");
  assert.equal(group.system.health.value, 198);
  assert.equal(group.system.focus.value, 210, "7 de pé levam só 7 × 30 de Foco");
  const card = cards().at(-1);
  const esc = (text) => Handlebars.escapeExpression(text);
  assert.ok(card.includes(esc(B("Chat.area", { name: group.name, hits: 10, per: 10, total: 100 }))), card);
  assert.ok(card.includes(esc(B("Chat.membersLeft", { members: 7, count: 12 }))));
  assert.ok(card.includes(esc(B("Chat.areaNote"))), "mais de um alvo: o Fantástico vale para todos");

  await group.update({ "system.health.value": 50 });
  assert.deepEqual(await fightRun.applyAreaDamage(group, { damage: 20, targets: 8 }), { hits: 2, total: 40 }, "só 2 de pé");
  assert.equal(await fightRun.applyAreaDamage(group, { damage: 0, targets: 3 }), null);
  assert.equal(sys.notices.warn.at(-1), B("Warn.noDamage"));
  await group.update({ "system.health.value": 0 });
  assert.equal(await fightRun.applyAreaDamage(group, { damage: 5, targets: 3 }), null);
  assert.equal(sys.notices.warn.at(-1), B("Warn.groupDown", { name: group.name }));
  assert.equal(await fightRun.applyAreaDamage(npc({ name: "Sozinho" }), { damage: 5, targets: 3 }), null);
  assert.equal(sys.notices.warn.at(-1), B("Warn.notGroup"));
});

test("vez do grupo: paga o Foco de cada atacante, reparte os ataques (sobras para o Rank mais alto) e rola com o bônus", async () => {
  reset();
  const group = await fightRun.createGroup(npc({ health: 30, focus: 30 }), { count: 12 });
  const heroes = [
    hero({ name: "Thor", rank: 6 }),
    hero({ name: "Viúva", rank: 4 }),
    hero({ name: "Capitão", rank: 4 }),
    hero({ name: "Hulk", rank: 6 }),
    hero({ name: "Homem de Ferro", rank: 5 }),
  ];
  await rolling(() => fightRun.groupAttack(group, { ability: "mle", costEach: 2, heroes }));
  assert.equal(group.system.focus.value, 336, "12 × 2 de Foco");
  const sent = FakeRoll.sent.at(-1);
  assert.equal(sent.options.flags.bonus, 2, "3 contra o mais visado: +2");
  assert.deepEqual(
    sent.options.flags.groupAttack.split.map((entry) => [game.actors.get(entry.id).name, entry.count]),
    [
      ["Thor", 3],
      ["Viúva", 2],
      ["Capitão", 2],
      ["Hulk", 3],
      ["Homem de Ferro", 2],
    ]
  );
  assert.deepEqual(
    sent.options.flags.targets.map((t) => t.name),
    heroes.map((h) => h.name)
  );
  assert.ok(sent.message.flavor.includes(B("Roll.flavor", { count: 12, split: "Thor ×3, Viúva ×2, Capitão ×2, Hulk ×3, Homem de Ferro ×2" })));
  assert.ok(sent.message.flavor.includes(B("Roll.focus", { cost: 24 })));
});

test("vez do grupo: poucos atacantes só miram alguns heróis; Foco curto, grupo caído e atributo errado avisam", async () => {
  reset();
  const group = await fightRun.createGroup(npc({ health: 30, focus: 30 }), { count: 4 });
  const heroes = [hero({ name: "A", rank: 3 }), hero({ name: "B", rank: 5 }), hero({ name: "C", rank: 4 }), hero({ name: "D", rank: 2 }), hero({ name: "E", rank: 1 })];
  await group.update({ "system.health.value": 60 });
  await rolling(() => fightRun.groupAttack(group, { ability: "agl", attackers: 9, heroes, random: () => 0 }));
  const sent = FakeRoll.sent.at(-1);
  assert.deepEqual(sent.options.flags.groupAttack, { count: 2, split: [{ id: heroes[1].id, count: 1 }, { id: heroes[2].id, count: 1 }] }, "2 de pé atacam B e C, os de Rank mais alto");
  assert.deepEqual(sent.options.flags.targets.map((t) => t.name), ["B", "C"]);
  assert.equal(sent.options.flags.bonus, 0);
  assert.equal(group.system.focus.value, 120, "sem custo, o Foco fica");

  FakeRoll.sent.length = 0;
  await rolling(async () => {
    assert.equal(await fightRun.groupAttack(group, { ability: "mle", costEach: 100, heroes }), null);
    assert.equal(sys.notices.warn.at(-1), B("Warn.noFocus", { cost: 200, focus: 120 }));
    assert.equal(await fightRun.groupAttack(group, { ability: "res", heroes }), null);
    assert.equal(sys.notices.warn.at(-1), B("Warn.noAbility"));
    assert.equal(await fightRun.groupAttack(group, { ability: "mle", heroes: [] }), null);
    assert.equal(sys.notices.warn.at(-1), B("Warn.noHeroes"));
    await group.update({ "system.health.value": 0 });
    assert.equal(await fightRun.groupAttack(group, { ability: "mle", heroes }), null);
    assert.equal(sys.notices.warn.at(-1), B("Warn.groupDown", { name: group.name }));
  });
  assert.equal(FakeRoll.sent.length, 0);
  assert.equal(group.system.focus.value, 120);
});

test("rollAbility aceita os alvos do ataque (o grupo ataca os heróis sem ninguém marcar token)", async () => {
  reset();
  const villain = npc();
  const cap = hero();
  game.user.targets = new Set([{ actor: hero({ name: "Marcado" }) }]);
  await rolling(async () => {
    await villain.rollAbility("mle", { targets: [{ actor: cap }, { actor: cap }] });
    await villain.rollAbility("mle");
    await villain.rollAbility("res", { targets: [{ actor: cap }] });
  });
  const [given, marked, notAttack] = FakeRoll.sent.map((s) => s.options.flags.targets);
  assert.deepEqual(given, [{ uuid: cap.uuid, name: "Capitão" }], "sem repetir");
  assert.deepEqual(marked.map((t) => t.name), ["Marcado"], "sem a opção, valem os tokens marcados");
  assert.deepEqual(notAttack, [], "Resiliência não é ataque");
});

/** Um grupo {d6, dM, d6} que o código do cartão reconhece. */
function d616(first, marvel, second, bonus = 0) {
  const { PoolTerm } = foundry.dice.terms;
  const mk = (Die, face) => {
    const die = new Die({ number: 1, faces: 6 });
    die.results = [{ result: face, active: true }];
    die.modifiers = [];
    return die;
  };
  const dice = [mk(foundry.dice.terms.Die, first), mk(MarvelDie, marvel), mk(foundry.dice.terms.Die, second)];
  const pool = new PoolTerm();
  pool.terms = ["1d6", "1dm", "1d6"];
  pool.rolls = dice.map((die) => ({ dice: [die], terms: [die], _formula: "1d6" }));
  const sum = dice.reduce((total, die) => total + (die instanceof MarvelDie && die.results[0].result === 1 ? 6 : die.results[0].result), 0);
  return { roll: { terms: [pool], total: sum + bonus }, pool };
}

test("dano do ataque do grupo: sem token marcado, vai para os heróis que a rolagem acertou", () => {
  reset();
  const strong = hero({ name: "Forte", mle: 9 });
  const weak = hero({ name: "Fraco", mle: 2 });
  const { roll, pool } = d616(3, 4, 5, 2);
  const info = { ability: "mle", defense: "mle", groupAttack: { count: 4 }, targets: [strong, weak].map((a) => ({ uuid: a.uuid, name: a.name })) };
  const hits = ChatMessageMarvel.prototype._groupAttackHits.call({ rolls: [roll] }, info, pool);
  assert.deepEqual(hits.map((a) => a.name), ["Fraco"], `total ${roll.total} contra Defesa 19 e 12`);
  const supreme = d616(6, 1, 6);
  const all = ChatMessageMarvel.prototype._groupAttackHits.call({ rolls: [supreme.roll] }, info, supreme.pool);
  assert.deepEqual(all.map((a) => a.name), ["Forte", "Fraco"], "Fantástico Supremo (6, M, 6) acerta mesmo abaixo da Defesa");
  assert.deepEqual(ChatMessageMarvel.prototype._groupAttackHits.call({ rolls: [roll] }, { ...info, targets: undefined }, pool), []);
});

test("botão de dano do cartão do grupo: sem token marcado, o cartão de dano sai para os heróis acertados", async () => {
  reset();
  const group = await fightRun.createGroup(npc({ health: 30, focus: 30 }), { count: 4 });
  const strong = hero({ name: "Forte", mle: 9 });
  const weak = hero({ name: "Fraco", mle: 2 });
  const { roll } = d616(3, 4, 5, 2);
  const message = Object.create(ChatMessageMarvel.prototype);
  Object.defineProperty(message, "speakerActor", { value: group });
  message.rolls = [roll];
  message.speaker = { actor: group.id, alias: group.name };
  const info = { ability: "mle", defense: "mle", kind: "ability", damageType: "health", groupAttack: { count: 4 }, targets: [strong, weak].map((a) => ({ uuid: a.uuid, name: a.name })) };
  message.flags = { mmrpg: { roll: info } };
  await message._handleDamageChatButton();
  const card = cards().at(-1);
  assert.ok(card.includes("Fraco"), card);
  assert.ok(!card.includes("Forte"), "quem a rolagem errou não leva dano");

  // Com um token marcado, vale o marcado (como em qualquer ataque).
  game.user.targets = new Set([{ actor: strong }]);
  await message._handleDamageChatButton();
  assert.ok(cards().at(-1).includes("Forte"));
});

/* -------------------------------------------- */
/*  A janela                                    */
/* -------------------------------------------- */

/** Desenha a janela numa aba. */
async function drawTools(state) {
  const context = view.buildNarratorView(state);
  return { context, html: await renderTemplate("systems/mmrpg/templates/apps/narrator-tools.hbs", context) };
}

test("janela: as três abas desenham sem chave faltando, com campos nomeados e HTML fechado", async () => {
  reset();
  const boss = npc({ name: "Caveira", tags: ["Villainous"], rank: 5, points: 3, team: "HIDRA" });
  npc({ name: "Zola", tags: ["Villainous"], rank: 3, points: 2, team: "hidra" });
  npc({ name: "Guarda" });
  hero({ name: "Capitão" });
  await boss.toggleStatusEffect("blinded", { active: true });
  await fightRun.createGroup(npc({ name: "Agente" }), { count: 6 });

  for (const tab of view.TOOL_TABS) {
    const { context, html } = await drawTools({ tab, plot: { villainId: boss.id } });
    assert.equal(context.tab, tab);
    assert.deepEqual(accessibilityProblems(html), [], tab);
    assert.deepEqual(balanceProblems(html), [], tab);
    assert.deepEqual(leakedText(html), [], tab);
    assert.match(html, new RegExp(`data-tab="${tab}" aria-selected="true"`));
  }
  assert.deepEqual([...sys.missingKeys], []);
  assert.equal(view.normalizeTab("nada"), "plot");
});

test("janela, Trama Sinistra: pontos da equipe somam, o que não cabe fica apagado, a condição ligada aparece para a recuperação", async () => {
  reset();
  const boss = npc({ name: "Caveira", tags: ["Villainous"], rank: 5, points: 3, team: "HIDRA" });
  npc({ name: "Zola", tags: ["Villainous"], rank: 3, points: 2, team: "hidra" });
  hero({ name: "Capitão" });
  await boss.toggleStatusEffect("blinded", { active: true });

  const pooled = view.plotView({ villainId: boss.id });
  assert.equal(pooled.available, 5);
  assert.equal(pooled.matesText, "Zola 2");
  assert.deepEqual(pooled.effects.filter((e) => e.affordable).map((e) => e.id), ["trouble", "edge", "reaction", "action", "recovery", "marvel", "refill"]);
  assert.deepEqual(pooled.conditions.map((c) => c.id), ["blinded"]);
  assert.deepEqual(pooled.targets.map((t) => t.name), ["Capitão"]);
  const alone = view.plotView({ villainId: boss.id, pooled: false });
  assert.equal(alone.available, 3);
  assert.ok(alone.effects.find((e) => e.id === "marvel").affordable, "3 pontos pagam o M");
  assert.ok(!alone.effects.find((e) => e.id === "refill").affordable, "4 não cabem sem a equipe");

  const none = view.plotView();
  assert.equal(none.selected.name, "Caveira", "sem escolha, o primeiro vilão");
  game.actors.clear();
  npc({ name: "Guarda" });
  const empty = view.plotView();
  assert.equal(empty.selected, null);
  assert.deepEqual(empty.candidates.map((c) => c.name), ["Guarda"]);
  const { html } = await drawTools({ tab: "plot" });
  assert.ok(html.includes(L("MARVEL_MULTIVERSE.SinisterPlot.Tool.noVillains")));
  assert.match(html, /data-action="plotTag"/);
});

test("janela, Grande Luta: heróis e adversários marcados, o estado da luta e os grupos com os números", async () => {
  reset();
  const cap = hero({ name: "Capitão" });
  const thor = hero({ name: "Thor" });
  const group = await fightRun.createGroup(npc({ name: "Agente", health: 30, focus: 20 }), { count: 4 });
  await group.applyDamage(35);

  let fight = view.fightView({ heroes: [thor.id] });
  assert.equal(fight.active, false);
  assert.deepEqual(fight.heroes.map((h) => [h.name, h.checked]), [["Capitão", false], ["Thor", true]]);
  assert.deepEqual(fight.foes.map((f) => [f.name, f.checked]), [["Agente (x4)", true]]);
  const row = fight.groups[0];
  assert.equal(row.membersText, B("Group.members", { members: 3, count: 4 }));
  assert.equal(row.healthText, "85/120");
  assert.equal(row.partialText, B("Group.partial", { partial: 25 }));

  await fightRun.beginBigFight({ heroes: [cap], foes: [group], roll: async (mod) => ({ total: 10 + mod, dice: [] }) });
  fight = view.fightView();
  assert.equal(fight.active, true);
  assert.equal(fight.status, B("Status.active", { round: 1, side: B("Side.heroes") }));
  assert.equal(fight.fighting.heroes, "Capitão");
  const { html } = await drawTools({ tab: "fight" });
  assert.match(html, /data-action="fightNext"/);
  assert.doesNotMatch(html, /data-action="fightStart"/);
  assert.match(html, /name="attack\.attackers"[^>]*value="3"/);
});

/** Só o bastante de ApplicationV2 para a janela rodar. */
function fakeApplications() {
  class FakeApplicationV2 {
    constructor(options = {}) {
      this.options = options;
      this.rendered = 0;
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
      await this._onClose?.({});
    }
  }
  return { api: { ApplicationV2: FakeApplicationV2, HandlebarsApplicationMixin: (Base) => class extends Base {}, DialogV2: foundry.applications?.api?.DialogV2 } };
}

/** Raiz de mentira da janela: `querySelector` acha os campos pelo seletor dado. */
function fakeWindow(fields) {
  return {
    querySelector: (selector) => fields[selector] ?? null,
    querySelectorAll: (selector) => fields[`all:${selector}`] ?? [],
  };
}

test("janela: só o Narrador abre; é uma só, e abrir de novo troca a aba e o vilão", async () => {
  reset();
  const saved = foundry.applications;
  foundry.applications = fakeApplications();
  try {
    actAs(ana);
    assert.equal(await app.openNarratorTools(), null);
    assert.equal(sys.notices.warn.at(-1), L("MARVEL_MULTIVERSE.NarratorTools.gmOnly"));
    actAs(gm);
    const boss = npc({ name: "Caveira", tags: ["Villainous"], rank: 3 });
    const first = await app.openNarratorTools({ tab: "fight" });
    assert.equal(first.state.tab, "fight");
    assert.equal(first.title, L("MARVEL_MULTIVERSE.NarratorTools.title"));
    const again = await app.openNarratorTools({ tab: "plot", actor: boss });
    assert.equal(again, first);
    assert.equal(first.state.tab, "plot");
    assert.equal(first.state.plot.villainId, boss.id);
    assert.equal(first.front, 1);
    const context = await first._prepareContext();
    assert.equal(context.plot.selected.name, "Caveira");
    await first.close();
    assert.notEqual(await app.openNarratorTools(), first, "depois de fechar abre outra");
  } finally {
    foundry.applications = saved;
  }
});

test("janela: os botões gastam pontos, criam capanga e grupo, começam a luta e atacam", async () => {
  reset();
  const saved = foundry.applications;
  foundry.applications = fakeApplications();
  try {
    const boss = npc({ name: "Caveira", tags: ["Villainous"], rank: 4, points: 4 });
    const cap = hero({ name: "Capitão" });
    const agent = npc({ name: "Agente", health: 30, focus: 30 });
    const win = await app.openNarratorTools({ actor: boss });
    const Cls = win.constructor;
    const button = (dataset) => ({ dataset, closest: () => null });

    // Trama Sinistra: Edge (2 pontos) e um ponto a mais
    await Cls.onPlotSpend.call(win, {}, button({ effect: "edge" }));
    assert.equal(boss.system.sinisterPlot.points, 2);
    await Cls.onPlotStep.call(win, {}, button({ step: "1" }));
    assert.equal(boss.system.sinisterPlot.points, 3);
    await Cls.onPlotFill.call(win);
    assert.equal(boss.system.sinisterPlot.points, 4);

    // Capanga
    win.element = fakeWindow({
      ".mm-nt-hench": fakeWindow({
        '[name="hench.name"]': { value: "Capanga" },
        '[name="hench.rank"]': { value: "1" },
        '[name="hench.bossRank"]': { value: "4" },
        '[name="hench.abilities.mle"]': { value: "1" },
        '[name="hench.abilities.agl"]': { value: "1" },
        '[name="hench.abilities.res"]': { value: "1" },
        '[name="hench.abilities.vig"]': { value: "1" },
        '[name="hench.abilities.ego"]': { value: "1" },
        '[name="hench.abilities.log"]': { value: "0" },
        '[name="hench.traits"]': { value: "" },
        '[name="hench.powers"]': { value: "Brawling" },
        '[name="hench.tags"]': { value: "" },
      }),
    });
    const made = await Cls.onHenchCreate.call(win);
    assert.equal(made?.name, "Capanga");
    assert.equal(win.state.henchman.name, "", "o rascunho recomeça depois de criar");

    // Grupo
    win.element = fakeWindow({
      'select[name="fight.source"]': { value: agent.id },
      'input[name="fight.count"]': { value: "5" },
      'input[name="fight.groupName"]': { value: "" },
    });
    const group = await Cls.onGroupCreate.call(win);
    assert.equal(group.name, "Agente (x5)");

    // Começar a luta com os marcados
    win.element = fakeWindow({
      ".mm-nt-fight": fakeWindow({
        'all:input[name="fight.hero"]': [{ value: cap.id, checked: true }],
        'all:input[name="fight.foe"]': [
          { value: group.id, checked: true },
          { value: boss.id, checked: false },
        ],
      }),
    });
    await rolling(() => Cls.onFightStart.call(win));
    const fight = fightRun.getFight();
    assert.equal(fight.active, true);
    assert.deepEqual(fight.heroes, [cap.id]);
    assert.deepEqual(fight.groups, [group.id]);

    // Ataque do grupo e dano em área pela linha do grupo
    const box = fakeWindow({
      'select[name="attack.ability"]': { value: "mle" },
      'input[name="attack.cost"]': { value: "1" },
      'input[name="attack.attackers"]': { value: "" },
      'input[name="area.damage"]': { value: "10" },
      'input[name="area.targets"]': { value: "3" },
    });
    box.dataset = { groupId: group.id };
    const inRow = { dataset: {}, closest: () => box };
    FakeRoll.sent.length = 0;
    await rolling(() => Cls.onGroupAttack.call(win, {}, inRow));
    assert.equal(FakeRoll.sent.length, 1);
    assert.equal(FakeRoll.sent[0].options.flags.groupAttack.count, 5);
    assert.equal(group.system.focus.value, 145);
    await Cls.onGroupArea.call(win, {}, inRow);
    assert.equal(group.system.health.value, 120);

    await Cls.onFightNext.call(win);
    assert.equal(fightRun.getFight().turn, "foes");
    await Cls.onFightEnd.call(win);
    assert.equal(fightRun.getFight().active, false);
    assert.equal(sys.notices.error.length, 0);
    await win.close();
  } finally {
    foundry.applications = saved;
  }
});

test("botão das Ferramentas do Narrador na aba Personagens: só o Narrador vê, e uma vez só", () => {
  reset();
  const appended = [];
  const header = { append: (el) => appended.push(el) };
  const root = { querySelector: (sel) => (sel === ".header-actions" ? header : sel === ".mmrpg-narrator-tools" ? appended[0] ?? null : null) };
  const saved = globalThis.document;
  globalThis.document = {
    createElement: () => ({ classList: new Set(), addEventListener() {}, set innerHTML(v) { this.html = v; } }),
  };
  try {
    actAs(ana);
    app.addNarratorToolsButton(null, root, (x) => x);
    assert.equal(appended.length, 0);
    actAs(gm);
    app.addNarratorToolsButton(null, root, (x) => x);
    app.addNarratorToolsButton(null, root, (x) => x);
    assert.equal(appended.length, 1);
    assert.ok(appended[0].html.includes(L("MARVEL_MULTIVERSE.NarratorTools.button")));
  } finally {
    globalThis.document = saved;
  }
});

/* -------------------------------------------- */
/*  Em inglês (por último: troca o Foundry)     */
/* -------------------------------------------- */

test("a janela e a ficha desenham em inglês também, sem chave faltando", async () => {
  const english = await loadSystem({ lang: "en" });
  const enFight = await import("../module/helpers/big-fight-run.mjs");
  enFight.registerBigFightSetting();
  game.actors.clear();
  const boss = new CONFIG.Actor.documentClass({
    name: "Red Skull",
    type: "npc",
    items: [{ name: "Villainous", type: "tag" }],
    system: { attributes: { rank: { value: 5 } }, health: { value: 90, max: 90 }, focus: { value: 60, max: 60 }, sinisterPlot: { points: 2 } },
  });
  game.actors.set(boss.id, boss);
  for (const tab of view.TOOL_TABS) {
    const context = view.buildNarratorView({ tab });
    const html = await renderTemplate("systems/mmrpg/templates/apps/narrator-tools.hbs", context);
    assert.deepEqual(leakedText(html), [], tab);
    assert.deepEqual(balanceProblems(html), [], tab);
  }
  const sheet = new english.sheets.MarvelMultiverseNPCSheet(boss);
  const html = await renderTemplate(sheet.template, sheet.getData());
  assert.ok(html.includes("Disarm"));
  assert.ok(html.includes("Sinister Plot"));
  assert.deepEqual([...english.missingKeys], []);
});
