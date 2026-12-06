/**
 * Manobras de equipe por equipe (expansões X-Men, Spider-Verse, Vingadores e Secret Wars): o catálogo, a escolha na reunião,
 * o custo pelo nível da manobra, o texto do efeito no cartão, a automação do Thunderbolts e da Primeira Família,
 * a janela e a ficha. Roda sobre o Foundry simulado (tests/support).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { loadSystem } from "./support/load-system.mjs";
import { ChatMessage, renderTemplate } from "./support/foundry-stub.mjs";
import { accessibilityProblems } from "./support/html.mjs";

const sys = await loadSystem();
const TM = await import("../module/helpers/team-maneuver.mjs");
const catalog = await import("../module/helpers/team-maneuvers-catalog.mjs");
const run = await import("../module/helpers/team-maneuver-run.mjs");
const view = await import("../module/helpers/team-maneuver-view.mjs");
const { MarvelMultiverseCharacterSheet } = sys.sheets;

const lang = (file) => JSON.parse(fs.readFileSync(new URL(`../lang/${file}.json`, import.meta.url), "utf8")).MARVEL_MULTIVERSE.TeamManeuver;

/* -------------------------------------------- */
/*  Mesa de mentira (a mesma dos outros testes) */
/* -------------------------------------------- */

const gm = { id: "gm", isGM: true, isSelf: true };
const ana = { id: "ana", isGM: false };
const bia = { id: "bia", isGM: false };
const USERS = { gm, ana, bia };

function hero({ name, rank = 3, focus = 40, karma = 2, owner = null } = {}) {
  const actor = new CONFIG.Actor.documentClass({
    name,
    type: "character",
    system: {
      attributes: { rank: { value: rank } },
      abilities: { mle: { value: 3 }, agl: { value: 3 }, res: { value: 3 }, vig: { value: 3 }, ego: { value: 1 }, log: { value: 1 } },
      health: { value: 60 },
      focus: { value: focus },
      karma: { value: karma },
    },
  });
  actor.ownerIds = owner ? [owner] : [];
  actor.hasPlayerOwner = true;
  game.actors.set(actor.id, actor);
  return actor;
}

function fakeCombat({ id = "c1", round = 1 } = {}) {
  const flags = {};
  return {
    id,
    round,
    combatants: [],
    getFlag: (scope, key) => flags[`${scope}.${key}`],
    async setFlag(scope, key, value) {
      flags[`${scope}.${key}`] = JSON.parse(JSON.stringify(value));
      return this;
    },
  };
}

function actAs(user) {
  game.user.id = user.id;
  game.user.isGM = user.isGM;
  game.user.isSelf = true;
}

function reset() {
  game.actors.clear();
  game.messages.clear();
  game.combat = null;
  game.users = { get: (id) => USERS[id] ?? null, activeGM: gm };
  game.settings.values.sharedKarma = false;
  game.socket.sent.length = 0;
  game.socket.handlers = {};
  actAs(gm);
  ChatMessage.created.length = 0;
  ChatMessage.updated.length = 0;
  sys.notices.warn.length = 0;
  sys.notices.error.length = 0;
}

async function deliverToGm() {
  const sent = game.socket.sent.splice(0);
  actAs(gm);
  const out = [];
  for (const { data } of sent) out.push(await run.applyOp(data));
  return out;
}

async function gather({ caller, others = [], special, type = "offensive", level = 1 }) {
  actAs(gm);
  const message = await run.postGathering({ actor: caller, type, level, special });
  for (const actor of others) await run.applyOp({ op: "join", messageId: message.id, actorId: actor.id, userId: "gm" });
  return message;
}

const activate = (message) => run.applyOp({ op: "activate", messageId: message.id, userId: "gm" });
const resultCard = () => ChatMessage.created.map((m) => m.content ?? "").find((c) => c.includes("-activated")) ?? "";

/* -------------------------------------------- */
/*  O catálogo                                  */
/* -------------------------------------------- */

/** Tipo e nível de cada manobra como estão nas tabelas dos livros (ordem do catálogo). */
const EXPECTED = {
  "alpha-flight-need-a-hand": ["offensive", 2],
  "exiles-outta-here": ["defensive", 2],
  "marauders-boarding-action": ["offensive", 1],
  "new-mutants-lessons-learned": ["rally", 2],
  "x-factor-get-a-clue": ["rally", 1],
  "x-force-gloves-off": ["offensive", 2],
  "x-men-instant-comeback": ["rally", 3],
  "clones-no-youre-the-clone": ["defensive", 2],
  "daredevil-neighborhood-heroes": ["offensive", 1],
  "deadpool-very-funny": ["offensive", 2],
  "fantastic-four-worlds-greatest": ["rally", 2],
  "human-torch-haul-them-in": ["offensive", 2],
  "spider-army-summon-spider-help": ["offensive", 2],
  "spider-society-summon-a-spider-leader": ["offensive", 2],
  "symbiotes-hive-minding": ["offensive", 2],
  "web-warriors-life-and-destiny": ["defensive", 2],
  "inheritors-feeding-time": ["offensive", 3],
  "klyntar-better-together": ["rally", 2],
  "maggia-our-thing": ["offensive", 1],
  "sinister-six-all-together-now": ["offensive", 1],
  "sinister-squadron-mirror-mirror": ["offensive", 2],
  "avengers-once-an-avenger": ["offensive", 2],
  "champions-reaction-speed": ["offensive", 2],
  "new-avengers-battle-suit-shuffle": ["rally", 2],
  "shield-calling-in-big-backup": ["offensive", 3],
  "thunderbolts-justice-like-lightning": ["rally", 1],
  "ultimates-1610-the-ultimate-betrayal": ["rally", 2],
  "ultimates-616-big-blue-marvel": ["offensive", 2],
  "ultimates-6160-a-way-out": ["rally", 2],
  "west-coast-avengers-sky-cycling": ["rally", 2],
  "black-order-enter-thanos": ["offensive", 3],
  "dark-avengers-void-where-prohibited": ["offensive", 2],
  "hydra-cut-off-one-head": ["offensive", 2],
  "masters-of-evil-zemo-returns": ["offensive", 2],
  "fantastic-four-the-first-family": ["rally", 2],
  "fantastic-four-first-steps": ["offensive", 2],
  "future-foundation-science": ["rally", 1],
  "guardians-who-can-it-be-now": ["defensive", 2],
  "illuminati-hard-choices": ["defensive", 3],
  "secret-wars-heroes-all-together-now": ["rally", 2],
  "thor-corps-krakadoom": ["offensive", 3],
  "annihilation-wave-swarm": ["offensive", 2],
  "cabal-justify-the-means": ["offensive", 3],
  "frightful-four-evil-plan": ["offensive", 2],
  "secret-wars-villains-strange-bedfellows": ["rally", 2],
};

test("o catálogo traz as 45 manobras dos quatro livros, com o tipo e o nível das tabelas", () => {
  assert.equal(catalog.SPECIAL_MANEUVERS.length, 45);
  assert.deepEqual(
    Object.fromEntries(catalog.SPECIAL_MANEUVERS.map((e) => [e.id, [e.type, e.level]])),
    EXPECTED
  );
});

test("o catálogo não repete id nem par equipe-manobra, e cada manobra tem lado, livro e tipo válidos", () => {
  const ids = catalog.SPECIAL_MANEUVERS.map((e) => e.id);
  assert.equal(new Set(ids).size, ids.length);
  const pairs = catalog.SPECIAL_MANEUVERS.map((e) => `${e.team}|${e.name}`);
  assert.equal(new Set(pairs).size, pairs.length);
  for (const e of catalog.SPECIAL_MANEUVERS) {
    assert.ok(TM.MANEUVER_TYPES.includes(e.type), e.id);
    assert.ok(TM.MANEUVER_LEVELS.includes(e.level), e.id);
    assert.ok(["hero", "villain"].includes(e.side), e.id);
    assert.ok(e.books.length >= 1 && e.books.every((b) => catalog.SPECIAL_BOOKS.includes(b)), e.id);
    assert.ok(e.team && e.name, e.id);
  }
  assert.equal(catalog.specialsBySide("hero").length, 32);
  assert.equal(catalog.specialsBySide("villain").length, 13);
});

test("as manobras repetidas entre o Spider-Verse e os Vingadores aparecem uma vez só, com os dois livros", () => {
  const both = catalog.SPECIAL_MANEUVERS.filter((e) => e.books.length > 1).map((e) => e.id);
  assert.deepEqual(both, ["avengers-once-an-avenger", "champions-reaction-speed"]);
  assert.deepEqual(catalog.specialById("avengers-once-an-avenger").books, ["avengers", "spider"]);
});

test("uma vez por aventura, tipo assumido e automação batem com as tabelas", () => {
  const once = catalog.SPECIAL_MANEUVERS.filter((e) => e.once).map((e) => e.id).sort();
  assert.deepEqual(once, [
    "alpha-flight-need-a-hand",
    "avengers-once-an-avenger",
    "black-order-enter-thanos",
    "dark-avengers-void-where-prohibited",
    "masters-of-evil-zemo-returns",
    "shield-calling-in-big-backup",
    "sinister-squadron-mirror-mirror",
    "spider-army-summon-spider-help",
    "spider-society-summon-a-spider-leader",
    "ultimates-1610-the-ultimate-betrayal",
    "ultimates-616-big-blue-marvel",
    "ultimates-6160-a-way-out",
    "web-warriors-life-and-destiny",
  ]);
  assert.deepEqual(catalog.SPECIAL_MANEUVERS.filter((e) => e.typeAssumed).map((e) => e.id), ["spider-society-summon-a-spider-leader"]);
  assert.deepEqual(
    Object.fromEntries(catalog.SPECIAL_MANEUVERS.filter((e) => e.auto).map((e) => [e.id, e.auto])),
    { "thunderbolts-justice-like-lightning": "karmaAll", "fantastic-four-the-first-family": "sharedKarma" }
  );
});

test("toda manobra tem o resumo do efeito em português e em inglês, e os dois idiomas têm as mesmas chaves", () => {
  const pt = lang("pt-BR");
  const en = lang("en");
  assert.deepEqual(Object.keys(pt.Special).sort(), Object.keys(EXPECTED).sort());
  assert.deepEqual(Object.keys(en.Special).sort(), Object.keys(EXPECTED).sort());
  for (const id of Object.keys(EXPECTED)) {
    assert.ok(pt.Special[id].length > 15 && en.Special[id].length > 15, id);
    assert.notEqual(pt.Special[id], en.Special[id], `${id}: o texto em português não pode ser o inglês`);
    assert.ok(pt.Special[id].length < 420, `${id}: resumo curto, não o texto do livro`);
  }
  assert.deepEqual(Object.keys(pt).sort(), Object.keys(en).sort());
});

test("specialById e normalizeSpecial só aceitam ids do catálogo", () => {
  assert.equal(catalog.specialById("x-force-gloves-off").team, "X-Force");
  assert.equal(catalog.specialById("nada"), null);
  assert.equal(catalog.specialById(undefined), null);
  assert.equal(catalog.normalizeSpecial("x-force-gloves-off"), "x-force-gloves-off");
  assert.equal(catalog.normalizeSpecial("nada"), "");
  assert.equal(catalog.specialLabel(catalog.specialById("x-force-gloves-off")), "X-Force — Gloves Off");
});

/* -------------------------------------------- */
/*  Regras puras                                */
/* -------------------------------------------- */

const initiator = { actorId: "a1", name: "Tony" };

test("a reunião com manobra por equipe usa o tipo e o nível dela, não os pedidos", () => {
  const state = TM.newGathering({ type: "rally", level: 1, special: "x-force-gloves-off", initiator });
  assert.equal(state.special, "x-force-gloves-off");
  assert.equal(state.type, "offensive");
  assert.equal(state.level, 2);
  const plain = TM.newGathering({ type: "rally", level: 3, initiator });
  assert.equal(plain.special, "");
  assert.equal(plain.type, "rally");
  assert.equal(plain.level, 3);
  assert.equal(TM.newGathering({ type: "rally", level: 3, special: "inventada", initiator }).special, "", "id desconhecido é ignorado");
});

test("escolher a manobra por equipe fixa o tipo e o nível; pedidos de tipo e nível não valem enquanto ela está escolhida", () => {
  const state = TM.newGathering({ type: "offensive", level: 1, initiator });
  const picked = TM.setChoice(state, { special: "illuminati-hard-choices" });
  assert.deepEqual([picked.special, picked.type, picked.level], ["illuminati-hard-choices", "defensive", 3]);
  const stuck = TM.setChoice(picked, { type: "rally", level: 1 });
  assert.deepEqual([stuck.special, stuck.type, stuck.level], ["illuminati-hard-choices", "defensive", 3]);
  // Pedido que traz a manobra junto com tipo e nível: a manobra manda.
  const both = TM.setChoice(state, { special: "x-factor-get-a-clue", type: "defensive", level: 3 });
  assert.deepEqual([both.type, both.level], ["rally", 1]);
});

test("voltar ao padrão (special vazio) libera tipo e nível, que ficam como estavam a menos que o pedido traga outros", () => {
  const picked = TM.setChoice(TM.newGathering({ type: "offensive", level: 1, initiator }), { special: "x-men-instant-comeback" });
  const back = TM.setChoice(picked, { special: "" });
  assert.deepEqual([back.special, back.type, back.level], ["", "rally", 3]);
  const changed = TM.setChoice(picked, { special: "", type: "defensive", level: 1 });
  assert.deepEqual([changed.special, changed.type, changed.level], ["", "defensive", 1]);
  const unknown = TM.setChoice(picked, { special: "nada" });
  assert.equal(unknown.special, "", "id desconhecido volta ao padrão");
});

test("reunião de antes (sem o campo special) continua valendo", () => {
  const old = { type: "offensive", level: 1, initiator: "a1", status: "gathering", members: [] };
  const changed = TM.setChoice(old, { type: "rally", level: 2 });
  assert.deepEqual([changed.type, changed.level, changed.special], ["rally", 2, ""]);
  assert.equal(run.effectText("rally", 2, undefined), lang("pt-BR").Status.rally2);
});

test("reunião encerrada não muda de manobra", () => {
  const state = { ...TM.newGathering({ type: "offensive", level: 1, initiator }), status: "active" };
  assert.equal(TM.setChoice(state, { special: "x-force-gloves-off" }), state);
});

/* -------------------------------------------- */
/*  Na mesa: cartões, custo e ativação          */
/* -------------------------------------------- */

test("o cartão da reunião mostra o nome da manobra, a equipe e o resumo do efeito", async () => {
  reset();
  const tony = hero({ name: "Tony", owner: "ana" });
  const message = await run.postGathering({ actor: tony, special: "x-force-gloves-off" });
  const state = run.stateOf(message);
  assert.deepEqual([state.special, state.type, state.level], ["x-force-gloves-off", "offensive", 2]);
  assert.match(message.content, /Gloves Off \(X-Force\), Ofensiva nível 2/);
  assert.match(message.content, /Sangrando/);
  assert.match(message.content, /mm-team-card -special/);
  assert.deepEqual(accessibilityProblems(message.content), []);

  const plain = await run.postGathering({ actor: tony, type: "offensive", level: 1 });
  assert.doesNotMatch(plain.content, /-special/);
  assert.match(plain.content, /Manobra de equipe: Ofensiva, nível 1/);
});

test("ativar cobra o Foco do nível da manobra e posta o efeito dela, não o padrão", async () => {
  reset();
  game.combat = fakeCombat();
  const tony = hero({ name: "Tony", owner: "ana", rank: 4, focus: 40 });
  const peter = hero({ name: "Peter", owner: "bia", rank: 4, focus: 40 });
  const message = await gather({ caller: tony, others: [peter], special: "x-force-gloves-off" });
  const out = await activate(message);
  assert.equal(out.ok, true);
  assert.equal(tony.system.focus.value, 30, "nível 2 custa 10 de Foco");
  assert.equal(peter.system.focus.value, 30);
  const card = resultCard();
  assert.match(card, /Manobra de equipe ativada: Gloves Off \(X-Force\), Ofensiva nível 2/);
  assert.match(card, /Sangrando/);
  assert.doesNotMatch(card, /rolar de novo/, "o efeito padrão da ofensiva 2 não aparece");
  assert.match(card, /a até 5 casas de outro membro/);
  assert.match(card, /Efeito em status/);
  assert.match(card, /<span class="mm-team-kind -condition">Condição<\/span>/);
  assert.doesNotMatch(card, /O efeito vale até o fim desta rodada/);
  assert.equal(game.combat.getFlag("mmrpg", "teamManeuver")[tony.id].level, 2);
  assert.deepEqual(accessibilityProblems(card), []);
});

test("o Rank médio exigido segue o nível da manobra por equipe", async () => {
  reset();
  game.combat = fakeCombat();
  const tony = hero({ name: "Tony", owner: "ana", rank: 2 });
  const peter = hero({ name: "Peter", owner: "bia", rank: 2 });
  const message = await gather({ caller: tony, others: [peter], special: "x-men-instant-comeback" });
  const out = await activate(message);
  assert.equal(out.ok, false);
  assert.equal(out.reason, "levelTooHigh");
  assert.equal(tony.system.focus.value, 40, "nada foi cobrado");
  assert.match(sys.notices.warn.join(" "), /Rank médio/);
});

test("a defensiva por equipe NÃO dá a Redução de Dano padrão; a defensiva padrão continua dando", async () => {
  reset();
  game.combat = fakeCombat();
  const tony = hero({ name: "Tony", owner: "ana", rank: 4 });
  const peter = hero({ name: "Peter", owner: "bia", rank: 4 });
  const special = await gather({ caller: tony, others: [peter], special: "guardians-who-can-it-be-now" });
  await activate(special);
  // Ganha o efeito descritivo da manobra (Trouble nos oponentes), mas nenhum número da ficha muda.
  const [own] = [...tony.effects].filter((e) => e.getFlag("mmrpg", "teamManeuver"));
  assert.ok(own, "o efeito da manobra fica na ficha");
  assert.deepEqual(own.changes, []);
  assert.equal(tony.system.healthDamageReduction, 0, "não ganha a Redução de Dano padrão");
  assert.match(resultCard(), /distração/);

  reset();
  game.combat = fakeCombat({ id: "c2" });
  const a = hero({ name: "A", owner: "ana", rank: 4 });
  const b = hero({ name: "B", owner: "bia", rank: 4 });
  const standard = await gather({ caller: a, others: [b], type: "defensive", level: 2 });
  await activate(standard);
  assert.equal([...a.effects].filter((e) => e.getFlag("mmrpg", "teamManeuver")).length, 1);
});

test("os avisos do cartão: uma vez por aventura e o tipo assumido da Spider-Society", async () => {
  reset();
  game.combat = fakeCombat();
  const tony = hero({ name: "Tony", owner: "ana", rank: 4 });
  const peter = hero({ name: "Peter", owner: "bia", rank: 4 });
  const society = await gather({ caller: tony, others: [peter], special: "spider-society-summon-a-spider-leader" });
  await activate(society);
  let card = resultCard();
  assert.match(card, /Arana, Madame Web ou Spider-Man 2099/);
  assert.match(card, /uma vez por aventura/);
  assert.match(card, /o sistema a trata como Ofensiva/);

  reset();
  game.combat = fakeCombat({ id: "c3" });
  const a = hero({ name: "A", owner: "ana", rank: 4 });
  const b = hero({ name: "B", owner: "bia", rank: 4 });
  const free = await gather({ caller: a, others: [b], special: "champions-reaction-speed" });
  await activate(free);
  card = resultCard();
  assert.doesNotMatch(card, /uma vez por aventura/);
  assert.doesNotMatch(card, /trata como Ofensiva/);
});

test("Thunderbolts: cada membro que pagou ganha 1 de Karma, e quem ficou de fora não ganha", async () => {
  reset();
  game.combat = fakeCombat();
  const tony = hero({ name: "Tony", owner: "ana", rank: 3, focus: 40, karma: 1 });
  const peter = hero({ name: "Peter", owner: "bia", rank: 3, focus: 40, karma: 0 });
  const broke = hero({ name: "Sem Nada", owner: "bia", rank: 3, focus: 2, karma: 0 });
  const message = await gather({ caller: tony, others: [peter, broke], special: "thunderbolts-justice-like-lightning" });
  const out = await activate(message);
  assert.equal(out.ok, true);
  assert.equal(tony.system.karma.value, 2);
  assert.equal(peter.system.karma.value, 1, "mesmo quem não tinha Karma ganha");
  assert.equal(broke.system.karma.value, 0, "quem não pagou não ganha");
  assert.equal(tony.system.focus.value, 35, "nível 1 custa 5 de Foco");
  const card = resultCard();
  assert.match(card, /Ganharam 1 de Karma: Tony, Peter\./);
  assert.doesNotMatch(card, /Ganharam[^.]*Sem Nada/);
});

test("Thunderbolts: quem pagou com 1 de Karma e ganhou 1 fica no mesmo Karma", async () => {
  reset();
  game.combat = fakeCombat();
  const tony = hero({ name: "Tony", owner: "ana", rank: 3, focus: 40, karma: 0 });
  const peter = hero({ name: "Peter", owner: "bia", rank: 3, focus: 1, karma: 2 });
  const message = await gather({ caller: tony, others: [peter], special: "thunderbolts-justice-like-lightning" });
  await activate(message);
  assert.equal(peter.system.karma.value, 2, "pagou 1 de Karma e ganhou 1");
  assert.equal(tony.system.karma.value, 1);
});

test("Primeira Família: com combate ativo liga o Karma da equipe e avisa; sem combate, não liga", async () => {
  reset();
  game.combat = fakeCombat();
  const tony = hero({ name: "Tony", owner: "ana", rank: 4 });
  const peter = hero({ name: "Peter", owner: "bia", rank: 4 });
  const message = await gather({ caller: tony, others: [peter], special: "fantastic-four-the-first-family" });
  await activate(message);
  assert.equal(game.settings.values.sharedKarma, true);
  assert.match(resultCard(), /A Primeira Família foi ligada/);

  reset();
  const a = hero({ name: "A", owner: "ana", rank: 4 });
  const b = hero({ name: "B", owner: "bia", rank: 4 });
  const noFight = await gather({ caller: a, others: [b], special: "fantastic-four-the-first-family" });
  await activate(noFight);
  assert.equal(game.settings.values.sharedKarma, false, "sem combate nada a desligaria depois");
  assert.match(resultCard(), /não foi ligada/);
});

test("uma manobra sem automação não mexe em Karma nem nas opções da mesa", async () => {
  reset();
  game.combat = fakeCombat();
  const tony = hero({ name: "Tony", owner: "ana", rank: 4, karma: 2 });
  const peter = hero({ name: "Peter", owner: "bia", rank: 4, karma: 2 });
  const message = await gather({ caller: tony, others: [peter], special: "x-force-gloves-off" });
  await activate(message);
  assert.equal(tony.system.karma.value, 2);
  assert.equal(game.settings.values.sharedKarma, false);
  assert.doesNotMatch(resultCard(), /Ganharam 1 de Karma|Primeira Família/);
});

test("se a automação falha, a manobra continua ativada e o cartão avisa para aplicar à mão", async () => {
  reset();
  game.combat = fakeCombat();
  const tony = hero({ name: "Tony", owner: "ana", rank: 4 });
  const peter = hero({ name: "Peter", owner: "bia", rank: 4 });
  const message = await gather({ caller: tony, others: [peter], special: "fantastic-four-the-first-family" });
  const original = game.settings.set;
  game.settings.set = async () => {
    throw new Error("sem permissão");
  };
  try {
    const out = await activate(message);
    assert.equal(out.ok, true);
  } finally {
    game.settings.set = original;
  }
  assert.match(resultCard(), /Aplique à mão/);
  assert.equal(run.stateOf(message).status, "active");
});

test("o jogador pede a manobra por equipe pelo socket e só quem chamou a equipe troca", async () => {
  reset();
  const tony = hero({ name: "Tony", owner: "ana", rank: 4 });
  const peter = hero({ name: "Peter", owner: "bia", rank: 4 });
  const message = await gather({ caller: tony, others: [peter], type: "offensive", level: 1 });

  actAs(bia);
  await run.requestOp({ op: "choose", messageId: message.id, special: "x-men-instant-comeback" });
  await deliverToGm();
  assert.equal(run.stateOf(message).special, "", "Bia não chamou a equipe");
  assert.match(sys.notices.warn.join(" "), /não pode fazer isso/);

  actAs(ana);
  await run.requestOp({ op: "choose", messageId: message.id, special: "x-men-instant-comeback" });
  await deliverToGm();
  const state = run.stateOf(message);
  assert.deepEqual([state.special, state.type, state.level], ["x-men-instant-comeback", "rally", 3]);
  assert.match(message.content, /Instant Comeback \(X-Men\)/);

  actAs(ana);
  await run.requestOp({ op: "choose", messageId: message.id, special: "" });
  await deliverToGm();
  assert.equal(run.stateOf(message).special, "");
  assert.match(message.content, /Manobra de equipe: Reagrupar, nível 3/);
});

/* -------------------------------------------- */
/*  A janela                                    */
/* -------------------------------------------- */

test("a janela lista as 45 manobras em dois grupos e trava tipo e nível quando uma está escolhida", async () => {
  reset();
  game.combat = fakeCombat();
  const tony = hero({ name: "Tony", owner: "ana", rank: 4 });
  const peter = hero({ name: "Peter", owner: "bia", rank: 4 });
  const message = await gather({ caller: tony, others: [peter], special: "illuminati-hard-choices" });

  const v = view.buildManeuverView({ messageId: message.id, actor: tony, user: ana });
  assert.deepEqual(v.specialGroups.map((g) => [g.label, g.options.length]), [["Equipes de heróis", 32], ["Equipes de vilões", 13]]);
  assert.equal(v.specialValue, "illuminati-hard-choices");
  assert.equal(v.specialGroups.flatMap((g) => g.options).filter((o) => o.selected).length, 1);
  assert.equal(v.canChoose, true);
  assert.equal(v.canChooseTypeLevel, false);
  assert.equal(v.specialInfo.name, "Hard Choices");
  assert.equal(v.specialInfo.team, "Illuminati");
  assert.match(v.specialInfo.meta, /Defensiva, nível 3/);
  assert.match(v.specialInfo.effect, /manobra defensiva de nível 1 ou 2/);
  assert.equal(v.typeValue, "defensive");
  assert.equal(v.levelValue, 3);
  assert.equal(v.levelOptions.find((o) => o.value === 3).disabled, false, "o nível da manobra continua visível; o Rank médio 4 não chega ao nível 3 e isso vai para os avisos");
  assert.equal(v.canActivate, false);
  assert.match(v.problems.join(" "), /Rank médio/);

  const forBia = view.buildManeuverView({ messageId: message.id, actor: peter, user: bia });
  assert.equal(forBia.canChoose, false);
  assert.equal(forBia.canChooseTypeLevel, false);

  const plain = await gather({ caller: tony, others: [peter], type: "offensive", level: 1 });
  const free = view.buildManeuverView({ messageId: plain.id, actor: tony, user: ana });
  assert.equal(free.specialValue, "");
  assert.equal(free.specialInfo, null);
  assert.equal(free.canChooseTypeLevel, true);
});

test("o nível da manobra por equipe fica à mostra e escolhível mesmo acima do Rank médio, mas o aviso bloqueia a ativação", () => {
  reset();
  const tony = hero({ name: "Tony", owner: "ana", rank: 1 });
  const v = view.buildManeuverView({ messageId: null, actor: tony, draft: { type: "", level: 1, special: "black-order-enter-thanos" }, user: ana });
  assert.equal(v.mode, "draft");
  assert.equal(v.canGather, true, "o rascunho com manobra por equipe já tem tipo");
  assert.equal(v.typeValue, "offensive");
  assert.equal(v.levelValue, 3);
  const level3 = v.levelOptions.find((o) => o.value === 3);
  assert.equal(level3.selected, true);
  assert.equal(level3.disabled, false, "o nível escolhido pela manobra não vira opção travada");
  assert.equal(v.levelOptions.find((o) => o.value === 2).disabled, true);
});

test("o template da janela desenha a lista de manobras, o quadro do efeito e trava tipo e nível", async () => {
  reset();
  game.combat = fakeCombat();
  const tony = hero({ name: "Tony", owner: "ana", rank: 4 });
  const peter = hero({ name: "Peter", owner: "bia", rank: 4 });
  const message = await gather({ caller: tony, others: [peter], special: "x-force-gloves-off" });

  const html = await renderTemplate("systems/mmrpg/templates/apps/team-maneuver.hbs", view.buildManeuverView({ messageId: message.id, actor: tony, user: ana }));
  assert.match(html, /name="special"/);
  assert.match(html, /<optgroup label="Equipes de heróis">/);
  assert.match(html, /<optgroup label="Equipes de vilões">/);
  assert.match(html, /<option value="x-force-gloves-off" selected>X-Force — Gloves Off \(Ofensiva, nível 2\)<\/option>/);
  assert.equal((html.match(/<option value="[a-z0-9-]+-[a-z0-9-]+"/g) ?? []).length, 45);
  assert.match(html, /<select name="type" disabled>/);
  assert.match(html, /<select name="level" disabled>/);
  assert.match(html, /mm-tm-special-effect/);
  assert.match(html, /Sangrando/);
  assert.ok(!html.includes("MARVEL_MULTIVERSE."));
  assert.deepEqual(accessibilityProblems(html), []);

  const free = await gather({ caller: tony, others: [peter], type: "offensive", level: 1 });
  const std = await renderTemplate("systems/mmrpg/templates/apps/team-maneuver.hbs", view.buildManeuverView({ messageId: free.id, actor: tony, user: ana }));
  assert.match(std, /<select name="type" >/);
  assert.doesNotMatch(std, /mm-tm-special-effect/);
  assert.match(std, /Opcional: escolha a manobra de uma equipe específica/);
  assert.deepEqual(accessibilityProblems(std), []);

  const english = lang("en");
  assert.ok(english.specialHint.includes("Optional"));
});

/* -------------------------------------------- */
/*  A ficha                                     */
/* -------------------------------------------- */

test("escolher a manobra por equipe na ficha fixa o tipo e o nível; limpar libera sem apagá-los", async () => {
  reset();
  const tony = hero({ name: "Tony", owner: "ana" });
  await tony.update({ "system.teamManeuver.maneuverType": "rally", "system.teamManeuver.level": 1 });
  await tony.update({ "system.teamManeuver.special": "x-force-gloves-off" });
  assert.deepEqual([tony.system.teamManeuver.special, tony.system.teamManeuver.maneuverType, tony.system.teamManeuver.level], ["x-force-gloves-off", "offensive", 2]);

  await tony.update({ "system.teamManeuver.special": "" });
  assert.deepEqual([tony.system.teamManeuver.special, tony.system.teamManeuver.maneuverType, tony.system.teamManeuver.level], ["", "offensive", 2]);

  await tony.update({ "system.teamManeuver.special": "id-inventado" });
  assert.equal(tony.system.teamManeuver.special, "", "id desconhecido é limpo");
  assert.equal(tony.system.teamManeuver.level, 2);
});

test("a aba Combate traz a lista de manobras por equipe e trava tipo e nível enquanto uma está escolhida", async () => {
  reset();
  const tony = hero({ name: "Tony", owner: "ana" });
  const sheet = new MarvelMultiverseCharacterSheet(tony);
  let html = await renderTemplate(sheet.template, sheet.getData());
  assert.match(html, /<select name="system\.teamManeuver\.special"/);
  assert.match(html, /<optgroup label="Equipes de heróis">/);
  assert.doesNotMatch(html, /<select name="system\.teamManeuver\.maneuverType"[^>]*disabled/);
  assert.equal(sys.missingKeys.size, 0, [...sys.missingKeys].join(", "));

  await tony.update({ "system.teamManeuver.special": "thor-corps-krakadoom" });
  html = await renderTemplate(sheet.template, sheet.getData());
  assert.match(html, /<option value="thor-corps-krakadoom" selected>/);
  assert.match(html, /<select name="system\.teamManeuver\.maneuverType"[^>]*disabled/);
  assert.match(html, /<select name="system\.teamManeuver\.level"[^>]*disabled/);
  assert.deepEqual(accessibilityProblems(html), []);
});

test("a janela de um personagem com manobra por equipe salva já abre com ela escolhida", async () => {
  reset();
  const tony = hero({ name: "Tony", owner: "ana" });
  await tony.update({ "system.teamManeuver.special": "fantastic-four-first-steps" });
  const { openTeamManeuver } = await import("../module/helpers/team-maneuver-app.mjs");
  // Sem a API de janelas do Foundry simulado a abertura só avisa; o rascunho vem da mesma conta do construtor da janela.
  assert.equal(await openTeamManeuver({ actor: tony }), null);
  const entry = catalog.specialById(tony.system.teamManeuver.special);
  const v = view.buildManeuverView({ messageId: null, actor: tony, draft: { type: entry.type, level: entry.level, special: entry.id }, user: ana });
  assert.equal(v.specialValue, "fantastic-four-first-steps");
  assert.equal(v.typeValue, "offensive");
  assert.equal(v.levelValue, 2);
});
