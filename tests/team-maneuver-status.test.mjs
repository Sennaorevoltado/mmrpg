/**
 * "Efeito em status" das manobras de equipe: o que cada uma das 54 manobras (9 padrão e 45 por equipe) muda em quem paga o
 * custo. Confere os dados (quem recebe, por quanto tempo, como o sistema trata), os textos nos dois idiomas, o quadro da
 * janela e dos cartões do chat, os Efeitos Ativos que a ativação põe nas fichas (e quando saem) e a linha de descrição da
 * aba Efeitos. Roda sobre o Foundry simulado (tests/support).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { loadSystem } from "./support/load-system.mjs";
import { ChatMessage, renderTemplate } from "./support/foundry-stub.mjs";
import { accessibilityProblems, balanceProblems, leakedText } from "./support/html.mjs";

const sys = await loadSystem();
const TM = await import("../module/helpers/team-maneuver.mjs");
const catalog = await import("../module/helpers/team-maneuvers-catalog.mjs");
const status = await import("../module/helpers/team-maneuver-status.mjs");
const run = await import("../module/helpers/team-maneuver-run.mjs");
const view = await import("../module/helpers/team-maneuver-view.mjs");
const effects = await import("../module/helpers/effects.mjs");
const { MarvelMultiverseCharacterSheet } = sys.sheets;

const langFile = (file) => JSON.parse(fs.readFileSync(new URL(`../lang/${file}.json`, import.meta.url), "utf8")).MARVEL_MULTIVERSE.TeamManeuver;
const PT = langFile("pt-BR");
const EN = langFile("en");
const WINDOW = "systems/mmrpg/templates/apps/team-maneuver.hbs";

/* -------------------------------------------- */
/*  Mesa de mentira (a mesma dos outros testes) */
/* -------------------------------------------- */

const gm = { id: "gm", isGM: true, isSelf: true };
const ana = { id: "ana", isGM: false };
const bia = { id: "bia", isGM: false };
const USERS = { gm, ana, bia };

function hero({ name, rank = 5, focus = 40, karma = 2, owner = null } = {}) {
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

async function gather({ caller, others = [], special, type = "offensive", level = 1 }) {
  actAs(gm);
  const message = await run.postGathering({ actor: caller, type, level, special });
  for (const actor of others) await run.applyOp({ op: "join", messageId: message.id, actorId: actor.id, userId: "gm" });
  return message;
}

const activate = (message) => run.applyOp({ op: "activate", messageId: message.id, userId: "gm" });
const resultCard = () => ChatMessage.created.map((m) => m.content ?? "").find((c) => c.includes("-activated")) ?? "";
const ownEffects = (actor) => [...actor.effects].filter((e) => e.getFlag("mmrpg", "teamManeuver"));
const placeholders = (text) => [...String(text).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");

/* -------------------------------------------- */
/*  Os dados das 54 manobras                    */
/* -------------------------------------------- */

test("cada uma das 54 manobras (9 padrão e 45 por equipe) tem uma ficha de status completa", () => {
  const choices = status.allStatusChoices();
  assert.equal(choices.length, 9 + 45);
  for (const choice of choices) {
    const label = choice.special || `${choice.type} ${choice.level}`;
    const info = status.maneuverStatus(choice);
    assert.ok(info, label);
    assert.ok(status.STATUS_KINDS.includes(info.kind), `${label}: categoria ${info.kind}`);
    assert.ok(status.STATUS_WHO.includes(info.who), `${label}: quem ${info.who}`);
    assert.ok(status.STATUS_LASTS.includes(info.lasts), `${label}: duração ${info.lasts}`);
    assert.ok(status.STATUS_APPLIED.includes(info.applied), `${label}: tratamento ${info.applied}`);
    assert.equal(info.special, !!choice.special, label);
    assert.equal(info.cost, TM.maneuverFocusCost(info.special ? catalog.specialById(choice.special).level : choice.level), `${label}: custo`);
  }
});

test("o status das manobras por equipe cobre exatamente o catálogo: nenhuma sobra, nenhuma falta", () => {
  const ids = catalog.SPECIAL_MANEUVERS.map((entry) => entry.id).sort();
  assert.deepEqual(Object.keys(status.SPECIAL_STATUS).sort(), ids);
});

test("toda categoria de mudança é usada por alguma manobra (nenhuma etiqueta sobrando)", () => {
  const used = new Set(status.allStatusChoices().map((choice) => status.maneuverStatus(choice).kind));
  assert.deepEqual([...used].sort(), [...status.STATUS_KINDS].sort());
});

test("as nove manobras padrão mudam o que o Livro Básico diz que mudam", () => {
  const info = (type, level) => status.maneuverStatus({ type, level });
  assert.deepEqual([info("offensive", 1).kind, info("offensive", 2).kind, info("offensive", 3).kind], ["edge", "reroll", "fantastic"]);
  assert.deepEqual([info("defensive", 1).kind, info("defensive", 2).kind, info("defensive", 3).kind], ["reduction", "reduction", "reduction"]);
  assert.deepEqual([info("rally", 1).kind, info("rally", 2).kind, info("rally", 3).kind], ["trouble", "recovery", "revive"]);

  // Ofensiva e defensiva valem para cada membro que pagou, na rodada.
  for (const type of ["offensive", "defensive"]) for (const level of [1, 2, 3]) assert.deepEqual([info(type, level).who, info(type, level).lasts], ["members", "round"], `${type} ${level}`);
  // O apoio: 1 atrapalha os oponentes na rodada; 2 e 3 são na hora (a 3 é de um só membro).
  assert.deepEqual([info("rally", 1).who, info("rally", 1).lasts], ["enemies", "round"]);
  assert.deepEqual([info("rally", 2).who, info("rally", 2).lasts], ["members", "instant"]);
  assert.deepEqual([info("rally", 3).who, info("rally", 3).lasts], ["one", "instant"]);
});

test("só a defensiva padrão altera a ficha (Redução de Dano 2, 4 e 8); as outras 53 não mudam número nenhum", () => {
  for (const [level, value] of [[1, 2], [2, 4], [3, 8]]) {
    const info = status.maneuverStatus({ type: "defensive", level });
    assert.equal(info.value, value);
    assert.deepEqual(info.changes, [{ key: "system.healthDamageReduction", type: "upgrade", value }]);
    assert.equal(info.applied, "stat");
    assert.equal(value, TM.maneuverReduction(level), "o mesmo número da regra");
  }
  const withChanges = status.allStatusChoices().filter((choice) => status.maneuverStatus(choice).changes.length);
  assert.equal(withChanges.length, 3);
  assert.ok(withChanges.every((choice) => !choice.special && choice.type === "defensive"));
});

test("só vira Efeito Ativo o que dura a rodada ou a batalha e vale para os membros ou contra os oponentes", () => {
  for (const choice of status.allStatusChoices()) {
    const info = status.maneuverStatus(choice);
    const expected = (info.who === "members" || info.who === "enemies") && (info.lasts === "round" || info.lasts === "battle");
    assert.equal(info.persistent, expected, choice.special || `${choice.type} ${choice.level}`);
    assert.equal(info.applied === "card", !info.persistent && !info.changes.length);
  }
  // Alguns casos que a mesa vai ver:
  assert.equal(status.maneuverStatus({ special: "alpha-flight-need-a-hand" }).persistent, false, "aliado na cena fica no cartão");
  assert.equal(status.maneuverStatus({ special: "x-factor-get-a-clue" }).persistent, false, "dura uma hora: o sistema não conta");
  assert.equal(status.maneuverStatus({ special: "clones-no-youre-the-clone" }).persistent, true);
  assert.equal(status.maneuverStatus({ special: "fantastic-four-worlds-greatest" }).lasts, "battle");
});

test("a manobra por equipe vale no lugar de tipo e nível; sem manobra escolhida não há status", () => {
  const special = status.maneuverStatus({ type: "defensive", level: 3, special: "x-force-gloves-off" });
  assert.equal(special.id, "x-force-gloves-off");
  assert.equal(special.kind, "condition");
  assert.deepEqual(special.changes, [], "o texto do livro não é a Redução de Dano padrão");
  assert.equal(special.cost, 10, "nível 2 da manobra, não o 3 do tipo escolhido antes");

  assert.equal(status.maneuverStatus({ type: "", level: 1 }), null);
  assert.equal(status.maneuverStatus({ type: "nada", level: 1 }), null);
  assert.equal(status.maneuverStatus(undefined), null);
  assert.equal(run.statusBlock({ type: "", level: 1 }), null);
  assert.equal(status.statusTextId({ type: "rally", level: 9 }), "rally3", "nível fora da faixa vira o mais próximo");
});

/* -------------------------------------------- */
/*  Os textos                                   */
/* -------------------------------------------- */

test("cada manobra tem o texto do que muda, nos dois idiomas, sem repetir o de outra", () => {
  // Nos livros, a de vilões da Secret Wars é o espelho da de heróis: a regra é a mesma, então o texto também.
  const MIRRORS = new Map([["secret-wars-villains-strange-bedfellows", "secret-wars-heroes-all-together-now"]]);
  for (const [name, lang] of [["pt-BR", PT], ["en", EN]]) {
    const texts = new Map();
    for (const choice of status.allStatusChoices()) {
      const id = status.statusTextId(choice);
      const text = lang.Status[id];
      assert.ok(typeof text === "string" && text.trim().length > 20, `${name}: ${id} sem texto`);
      if (texts.has(text)) assert.equal(MIRRORS.get(id), texts.get(text), `${name}: ${id} repete o texto de ${texts.get(text)}`);
      else texts.set(text, id);
    }
    assert.equal(texts.size, 54 - MIRRORS.size, name);
  }
  const heroes = catalog.specialById("secret-wars-heroes-all-together-now");
  const villains = catalog.specialById("secret-wars-villains-strange-bedfellows");
  assert.deepEqual([heroes.type, heroes.level, heroes.side], [villains.type, villains.level, "hero"]);
  assert.equal(villains.side, "villain");
  assert.deepEqual(status.SPECIAL_STATUS[heroes.id], status.SPECIAL_STATUS[villains.id]);
});

test("as etiquetas, quem recebe, a duração e o tratamento existem nos dois idiomas com os mesmos {campos}", () => {
  const pairs = [
    [status.STATUS_KINDS, "Kind"],
    [status.STATUS_WHO, "Who"],
    [status.STATUS_LASTS, "Lasts"],
    [status.STATUS_APPLIED, "Applied"],
  ];
  for (const [list, group] of pairs) {
    assert.deepEqual(Object.keys(PT.Status[group]).sort(), [...list].sort(), `pt-BR ${group}`);
    assert.deepEqual(Object.keys(EN.Status[group]).sort(), [...list].sort(), `en ${group}`);
    for (const key of list) assert.equal(placeholders(PT.Status[group][key]), placeholders(EN.Status[group][key]), `${group}.${key}`);
  }
  for (const key of ["title", "duration", "cost"]) assert.equal(placeholders(PT.Status[key]), placeholders(EN.Status[key]), key);
  assert.equal(PT.Effect, undefined, "as chaves antigas de efeito saíram");
  assert.equal(EN.Effect, undefined);
});

test("a etiqueta da Redução de Dano mostra o valor do nível; as outras não têm campo", () => {
  assert.equal(run.statusBlock({ type: "defensive", level: 1 }).chip, "Redução de Dano 2");
  assert.equal(run.statusBlock({ type: "defensive", level: 2 }).chip, "Redução de Dano 4");
  assert.equal(run.statusBlock({ type: "defensive", level: 3 }).chip, "Redução de Dano 8");
  for (const kind of status.STATUS_KINDS.filter((k) => k !== "reduction")) assert.equal(placeholders(PT.Status.Kind[kind]), "", kind);
});

test("o bloco de status diz quem recebe, o que muda, por quanto tempo, o custo e como o sistema trata", () => {
  const block = run.statusBlock({ type: "defensive", level: 2 });
  assert.equal(block.who, "Cada membro que pagar");
  assert.match(block.text, /Redução de Dano 4 de Saúde até o fim da rodada/);
  assert.equal(block.lasts, "até o fim desta rodada");
  assert.equal(block.cost, "Custo: 10 de Foco por membro (ou 1 de Karma, se o Foco não der).");
  assert.equal(block.applied, "stat");
  assert.match(block.appliedText, /A ficha muda sozinha/);

  const ally = run.statusBlock({ special: "spider-army-summon-spider-help" });
  assert.equal(ally.chip, "Aliado");
  assert.equal(ally.who, "Na cena");
  assert.equal(ally.lasts, "até o fim da batalha");
  assert.equal(ally.applied, "card");
  assert.match(ally.appliedText, /só avisa no cartão/);

  const rally = run.statusBlock({ type: "rally", level: 3 });
  assert.equal(rally.who, "Um membro da equipe");
  assert.equal(rally.lasts, "na hora, uma vez");
});

/* -------------------------------------------- */
/*  A janela                                    */
/* -------------------------------------------- */

test("a janela mostra o quadro Efeito em status da manobra padrão e da por equipe", async () => {
  reset();
  game.combat = fakeCombat();
  const tony = hero({ name: "Tony", owner: "ana" });
  const peter = hero({ name: "Peter", owner: "bia" });

  const standard = await gather({ caller: tony, others: [peter], type: "defensive", level: 2 });
  const v = view.buildManeuverView({ messageId: standard.id, actor: tony, user: ana });
  assert.equal(v.status.kind, "reduction");
  assert.equal(v.status.chip, "Redução de Dano 4");
  let html = await renderTemplate(WINDOW, v);
  assert.match(html, /<section class="mm-tm-status" aria-label="Efeito em status">/);
  assert.match(html, /<span class="mm-team-kind -reduction">Redução de Dano 4<\/span>/);
  assert.match(html, /<b>Cada membro que pagar<\/b>: Redução de Dano 4 de Saúde/);
  assert.match(html, /Duração: até o fim desta rodada\. Custo: 10 de Foco por membro/);
  assert.match(html, /A ficha muda sozinha/);
  assert.deepEqual(leakedText(html), []);
  assert.deepEqual(balanceProblems(html), []);
  assert.deepEqual(accessibilityProblems(html), []);

  const special = await gather({ caller: tony, others: [peter], special: "spider-army-summon-spider-help" });
  html = await renderTemplate(WINDOW, view.buildManeuverView({ messageId: special.id, actor: tony, user: ana }));
  assert.match(html, /<span class="mm-team-kind -ally">Aliado<\/span>/);
  assert.match(html, /<b>Na cena<\/b>/);
  assert.match(html, /até o fim da batalha/);
  assert.match(html, /só avisa no cartão do chat/);
  assert.match(html, /mm-tm-special-effect/, "o resumo do livro continua lá");
  assert.deepEqual(accessibilityProblems(html), []);
  assert.deepEqual(balanceProblems(html), []);
});

test("o rascunho sem tipo escolhido não mostra o quadro; ao escolher, ele aparece e muda com a escolha", async () => {
  reset();
  const tony = hero({ name: "Tony", owner: "ana" });
  const empty = view.buildManeuverView({ messageId: null, actor: tony, draft: { type: "", level: 1, special: "" }, user: ana });
  assert.equal(empty.status, null);
  let html = await renderTemplate(WINDOW, empty);
  assert.doesNotMatch(html, /mm-tm-status/);

  const rally = view.buildManeuverView({ messageId: null, actor: tony, draft: { type: "rally", level: 1, special: "" }, user: ana });
  assert.equal(rally.status.kind, "trouble");
  html = await renderTemplate(WINDOW, rally);
  assert.match(html, /<span class="mm-team-kind -trouble">Trouble nos oponentes<\/span>/);
  assert.match(html, /<b>Os oponentes<\/b>/);

  const named = view.buildManeuverView({ messageId: null, actor: tony, draft: { type: "rally", level: 1, special: "x-force-gloves-off" }, user: ana });
  assert.equal(named.status.kind, "condition", "a manobra por equipe vale no lugar do tipo");
});

test("a janela traz o quadro de cada uma das 54 manobras sem texto solto nem HTML torto", async () => {
  reset();
  const tony = hero({ name: "Tony", owner: "ana" });
  for (const choice of status.allStatusChoices()) {
    const v = view.buildManeuverView({ messageId: null, actor: tony, draft: { type: choice.type, level: choice.level, special: choice.special }, user: ana });
    const html = await renderTemplate(WINDOW, v);
    const label = choice.special || `${choice.type} ${choice.level}`;
    assert.match(html, /mm-tm-status/, label);
    assert.deepEqual(leakedText(html), [], label);
    assert.deepEqual(balanceProblems(html), [], label);
  }
  assert.equal(sys.missingKeys.size, 0, [...sys.missingKeys].join(", "));
});

/* -------------------------------------------- */
/*  Os cartões do chat                          */
/* -------------------------------------------- */

test("o cartão da reunião e o da ativação trazem o quadro de status, com a etiqueta e o custo", async () => {
  reset();
  game.combat = fakeCombat();
  const tony = hero({ name: "Tony", owner: "ana" });
  const peter = hero({ name: "Peter", owner: "bia" });

  const message = await gather({ caller: tony, others: [peter], type: "offensive", level: 2 });
  const gathering = ChatMessage.created[0].content;
  assert.match(gathering, /<div class="mm-team-status-box">/);
  assert.match(gathering, /<span class="mm-team-kind -reroll">Rolar de novo<\/span>/);
  assert.match(gathering, /Custo: 10 de Foco por membro/);
  assert.deepEqual(balanceProblems(gathering), []);

  assert.equal((await activate(message)).ok, true);
  const card = resultCard();
  assert.match(card, /<div class="mm-team-status-box">/);
  assert.match(card, /<b>Cada membro que pagar<\/b>: Pode rolar de novo todos os dados/);
  assert.match(card, /Duração: até o fim desta rodada\./);
  assert.match(card, /Fica na ficha de cada membro que pagou, em Efeitos/);
  assert.deepEqual(balanceProblems(card), []);
  assert.deepEqual(accessibilityProblems(card), []);
  assert.deepEqual(leakedText(card), []);
});

test("o cartão de uma manobra que o sistema não aplica diz que a mesa aplica", async () => {
  reset();
  game.combat = fakeCombat();
  const tony = hero({ name: "Tony", owner: "ana" });
  const peter = hero({ name: "Peter", owner: "bia" });
  const message = await gather({ caller: tony, others: [peter], special: "hydra-cut-off-one-head" });
  assert.equal((await activate(message)).ok, true);
  const card = resultCard();
  assert.match(card, /<span class="mm-team-kind -ally">Aliado<\/span>/);
  assert.match(card, /O sistema só avisa no cartão do chat; a mesa aplica o efeito\./);
  assert.equal(ownEffects(tony).length, 0);
});

/* -------------------------------------------- */
/*  Os efeitos na ficha                         */
/* -------------------------------------------- */

test("ativar põe na ficha de cada membro que pagou um efeito que descreve o que mudou", async () => {
  reset();
  game.combat = fakeCombat({ round: 2 });
  const tony = hero({ name: "Tony", owner: "ana" });
  const peter = hero({ name: "Peter", owner: "bia" });
  const message = await gather({ caller: tony, others: [peter], type: "offensive", level: 1 });
  assert.equal((await activate(message)).ok, true);

  for (const actor of [tony, peter]) {
    const [effect] = ownEffects(actor);
    assert.ok(effect, actor.name);
    assert.equal(ownEffects(actor).length, 1);
    assert.equal(effect.name, "Manobra de equipe Ofensiva, nível 1");
    assert.deepEqual(effect.changes, []);
    assert.match(effect.description, /<b>Cada membro que pagar<\/b>: Edge \(vantagem\) em todo ataque/);
    assert.match(effect.description, /Duração: até o fim desta rodada\./);
    assert.deepEqual(effect.getFlag("mmrpg", "teamManeuver"), { type: "offensive", level: 1, special: "", kind: "edge", lasts: "round", round: 2, combatId: "c1" });
    assert.equal(effect.img, "icons/svg/sword.svg");
  }
});

test("a manobra por equipe põe um efeito com o nome da manobra e da equipe, sem mudar número nenhum", async () => {
  reset();
  game.combat = fakeCombat();
  const tony = hero({ name: "Tony", owner: "ana" });
  const peter = hero({ name: "Peter", owner: "bia" });
  const message = await gather({ caller: tony, others: [peter], special: "clones-no-youre-the-clone" });
  assert.equal((await activate(message)).ok, true);
  const [effect] = ownEffects(tony);
  assert.equal(effect.name, "Manobra de equipe: No, You're the Clone (Clones Team-Up)");
  assert.deepEqual(effect.changes, []);
  assert.equal(tony.system.healthDamageReduction, 0);
  assert.equal(effect.getFlag("mmrpg", "teamManeuver").kind, "trouble");
  assert.match(effect.description, /<b>Os oponentes<\/b>/);
  assert.equal(effect.img, "icons/svg/shield.svg", "o ícone segue o tipo da manobra (defensiva)");
});

test("a recuperação, a volta da queda, o aliado e o que dura uma hora ficam só no cartão", async () => {
  const cardOnly = [
    { type: "rally", level: 2 },
    { type: "rally", level: 3 },
    { special: "alpha-flight-need-a-hand" },
    { special: "x-factor-get-a-clue" },
    { special: "exiles-outta-here" },
    { special: "new-mutants-lessons-learned" },
  ];
  for (const choice of cardOnly) {
    reset();
    game.combat = fakeCombat();
    const tony = hero({ name: "Tony", owner: "ana" });
    const peter = hero({ name: "Peter", owner: "bia" });
    const message = await gather({ caller: tony, others: [peter], ...choice });
    assert.equal((await activate(message)).ok, true, JSON.stringify(choice));
    assert.equal(ownEffects(tony).length, 0, JSON.stringify(choice));
    assert.equal(ownEffects(peter).length, 0, JSON.stringify(choice));
    assert.match(resultCard(), /mm-team-status-box/, JSON.stringify(choice));
  }
});

test("o efeito de uma rodada sai quando ela passa; o da batalha só quando o combate acaba", async () => {
  reset();
  game.combat = fakeCombat({ round: 3 });
  const tony = hero({ name: "Tony", owner: "ana" });
  const peter = hero({ name: "Peter", owner: "bia" });

  // Da batalha (Fantastic Four, Worlds Greatest): continua na rodada seguinte.
  const battle = await gather({ caller: tony, others: [peter], special: "fantastic-four-worlds-greatest" });
  assert.equal((await activate(battle)).ok, true);
  assert.equal(ownEffects(tony)[0].getFlag("mmrpg", "teamManeuver").lasts, "battle");
  game.combat.round = 4;
  await run.cleanupManeuverEffects(game.combat);
  assert.equal(ownEffects(tony).length, 1, "a rodada passou, a batalha não");
  assert.equal(ownEffects(peter).length, 1);
  await run.cleanupManeuverEffects(game.combat, { ended: true });
  assert.equal(ownEffects(tony).length, 0);
  assert.equal(ownEffects(peter).length, 0);

  // De uma rodada (Edge): sai quando a rodada passa.
  reset();
  game.combat = fakeCombat({ round: 5 });
  const a = hero({ name: "A", owner: "ana" });
  const b = hero({ name: "B", owner: "bia" });
  const round = await gather({ caller: a, others: [b], type: "offensive", level: 1 });
  assert.equal((await activate(round)).ok, true);
  await run.cleanupManeuverEffects(game.combat);
  assert.equal(ownEffects(a).length, 1, "na mesma rodada fica");
  game.combat.round = 6;
  await run.cleanupManeuverEffects(game.combat);
  assert.equal(ownEffects(a).length, 0);
  assert.equal(ownEffects(b).length, 0);
});

test("o efeito da batalha de um combate não sai com a limpeza de outro", async () => {
  reset();
  game.combat = fakeCombat({ id: "c1", round: 1 });
  const tony = hero({ name: "Tony", owner: "ana" });
  const peter = hero({ name: "Peter", owner: "bia" });
  const message = await gather({ caller: tony, others: [peter], special: "future-foundation-science" });
  assert.equal((await activate(message)).ok, true);
  assert.equal(ownEffects(tony).length, 1);
  await run.cleanupManeuverEffects(fakeCombat({ id: "c2", round: 9 }), { ended: true });
  assert.equal(ownEffects(tony).length, 1, "outro combate acabou");
  await run.cleanupManeuverEffects(game.combat, { ended: true });
  assert.equal(ownEffects(tony).length, 0);
});

test("uma manobra nova troca o efeito da anterior em vez de empilhar", async () => {
  reset();
  game.combat = fakeCombat({ round: 1 });
  const tony = hero({ name: "Tony", owner: "ana" });
  const peter = hero({ name: "Peter", owner: "bia" });
  const first = await gather({ caller: tony, others: [peter], type: "offensive", level: 1 });
  assert.equal((await activate(first)).ok, true);
  assert.equal(ownEffects(tony).length, 1);

  game.combat = fakeCombat({ id: "c2", round: 1 });
  const second = await gather({ caller: tony, others: [peter], type: "defensive", level: 3 });
  assert.equal((await activate(second)).ok, true);
  const [effect] = ownEffects(tony);
  assert.equal(ownEffects(tony).length, 1);
  assert.equal(effect.name, "Manobra de equipe Defensiva, nível 3");
  assert.equal(tony.system.healthDamageReduction, 8);
});

test("quem não paga não recebe o efeito: só os membros que pagaram", async () => {
  reset();
  game.combat = fakeCombat();
  const tony = hero({ name: "Tony", owner: "ana" });
  const peter = hero({ name: "Peter", owner: "bia" });
  const broke = hero({ name: "Sem Nada", owner: "bia", focus: 0, karma: 0 });
  const message = await gather({ caller: tony, others: [peter, broke], type: "offensive", level: 1 });
  assert.equal((await activate(message)).ok, true);
  assert.equal(ownEffects(tony).length, 1);
  assert.equal(ownEffects(peter).length, 1);
  assert.equal(ownEffects(broke).length, 0, "não tinha Foco nem Karma para pagar");
});

/* -------------------------------------------- */
/*  A aba Efeitos                               */
/* -------------------------------------------- */

test("a descrição vira texto simples, sem marcas e sem passar HTML de fora", () => {
  assert.equal(effects.plainText("<p><b>Cada membro</b>: Edge &amp; mais</p><p>Duração: a rodada.</p>"), "Cada membro: Edge & mais Duração: a rodada.");
  assert.equal(effects.plainText("&lt;img src=x onerror=alert(1)&gt;"), "<img src=x onerror=alert(1)>", "vira texto; o Handlebars escapa ao mostrar");
  assert.equal(effects.plainText("<script>alert(1)</script>ok"), "alert(1)ok");
  assert.equal(effects.plainText("aspas &#x27;a&#x27; e &quot;b&quot;"), "aspas 'a' e \"b\"");
  assert.equal(effects.plainText(null), "");
  assert.equal(effects.plainText(undefined), "");
  const long = effects.plainText("palavra ".repeat(100));
  assert.ok(long.length <= 280 && long.endsWith("…"));
});

test("a aba Efeitos da ficha mostra o que a manobra mudou sob o nome do efeito", async () => {
  reset();
  game.combat = fakeCombat();
  const tony = hero({ name: "Tony", owner: "ana" });
  const peter = hero({ name: "Peter", owner: "bia" });
  const message = await gather({ caller: tony, others: [peter], type: "defensive", level: 2 });
  assert.equal((await activate(message)).ok, true);

  const sheet = new MarvelMultiverseCharacterSheet(tony);
  const data = sheet.getData();
  const [id] = Object.keys(data.effectNotes);
  assert.ok(id, "a ficha entrega a nota do efeito");
  assert.match(data.effectNotes[id], /^Cada membro que pagar: Redução de Dano 4 de Saúde/);

  const html = await renderTemplate(sheet.template, data);
  assert.match(html, /<span class="effect-title">Manobra de equipe Defensiva, nível 2<small class="effect-note">Cada membro que pagar: Redução de Dano 4 de Saúde/);
  assert.deepEqual(accessibilityProblems(html), []);
  assert.deepEqual(leakedText(html), []);
  assert.equal(sys.missingKeys.size, 0, [...sys.missingKeys].join(", "));
});

test("um efeito sem descrição aparece sem a linha de nota", async () => {
  reset();
  const tony = hero({ name: "Tony", owner: "ana" });
  await tony.createEmbeddedDocuments("ActiveEffect", [{ name: "Efeito Manual", img: "icons/svg/aura.svg" }]);
  const sheet = new MarvelMultiverseCharacterSheet(tony);
  const data = sheet.getData();
  assert.deepEqual(data.effectNotes, {});
  const html = await renderTemplate(sheet.template, data);
  assert.match(html, /<span class="effect-title">Efeito Manual<\/span>/);
  assert.doesNotMatch(html, /effect-note/);
});
