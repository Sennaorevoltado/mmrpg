/**
 * NA (dificuldade), bônus situacional e Acerto ou Erro contra a Defesa dos alvos marcados.
 * Funções puras, o bloco de HTML do cartão e a ligação com a rolagem do ator (Foundry de mentira).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadSystem, sampleCharacter } from "./support/load-system.mjs";
import { ChatMessage } from "./support/foundry-stub.mjs";

const sys = await loadSystem();

const C = await import("../module/helpers/check.mjs");
const { buildCheckBlock } = await import("../module/documents/chat-message.mjs");

/* -------------------------------------------- */
/*  Leitura do que a pessoa digita              */
/* -------------------------------------------- */

test("parseModifier lê bônus e penalidade, com ou sem sinal", () => {
  assert.equal(C.parseModifier("2"), 2);
  assert.equal(C.parseModifier("+2"), 2);
  assert.equal(C.parseModifier("-3"), -3);
  assert.equal(C.parseModifier("−3"), -3, "o sinal de menos de verdade também vale");
  assert.equal(C.parseModifier(" 4 "), 4);
  assert.equal(C.parseModifier(5), 5);
});

test("parseModifier vira 0 com lixo, vazio ou decimal", () => {
  for (const value of ["", null, undefined, "abc", "1.5", "2+2", "--1", NaN, "1e3"]) assert.equal(C.parseModifier(value), 0, String(value));
});

test("parseDifficulty só aceita inteiro de 1 para cima", () => {
  assert.equal(C.parseDifficulty("15"), 15);
  assert.equal(C.parseDifficulty(10), 10);
  for (const value of ["", "0", "-4", null, undefined, "x", 0]) assert.equal(C.parseDifficulty(value), null, String(value));
});

test("formatSigned e bonusFormula mostram o sinal", () => {
  assert.equal(C.formatSigned(2), "+2");
  assert.equal(C.formatSigned(-3), "−3");
  assert.equal(C.formatSigned(0), "0");
  assert.equal(C.bonusFormula(2), "+2");
  assert.equal(C.bonusFormula(-3), "-3");
  assert.equal(C.bonusFormula(0), "");
  assert.equal(C.bonusFormula("x"), "");
});

/* -------------------------------------------- */
/*  Passou ou não passou                        */
/* -------------------------------------------- */

test("igualar o número já passa", () => {
  assert.deepEqual(C.checkOutcome({ total: 15, target: 15 }), { success: true, auto: false, margin: 0 });
  assert.equal(C.checkOutcome({ total: 14, target: 15 }).success, false);
  assert.equal(C.checkOutcome({ total: 14, target: 15 }).margin, -1);
  assert.equal(C.checkOutcome({ total: 20, target: 15 }).margin, 5);
});

test("o Fantástico Supremo (6, M, 6) passa mesmo com total baixo e diz que foi automático", () => {
  assert.deepEqual(C.checkOutcome({ total: 10, supreme: true, target: 25 }), { success: true, auto: true, margin: -15 });
  assert.equal(C.checkOutcome({ total: 30, supreme: true, target: 25 }).auto, false, "se o total já passa, não precisou do automático");
});

test("total ou número inválido nunca passa por engano", () => {
  assert.equal(C.checkOutcome({ total: NaN, target: 10 }).success, false);
  assert.equal(C.checkOutcome({ total: 10, target: undefined }).success, false);
});

/* -------------------------------------------- */
/*  Defesa e alvos                              */
/* -------------------------------------------- */

const target = (name, defense, extra = {}) => ({ name, uuid: `Actor.${name}`, isOwner: false, system: { abilities: { mle: { defense }, agl: { defense: defense + 2 } } }, ...extra });

test("defenseAgainst lê a Defesa do atributo, ou null se não existe", () => {
  assert.equal(C.defenseAgainst(target("A", 14), "mle"), 14);
  assert.equal(C.defenseAgainst(target("A", 14), "agl"), 16);
  assert.equal(C.defenseAgainst(target("A", 14), "ego"), null);
  assert.equal(C.defenseAgainst(null, "mle"), null);
});

test("snapshotTargets guarda nome e endereço, sem repetir nem pegar token sem personagem", () => {
  const a = target("A", 10);
  const out = C.snapshotTargets(new Set([{ actor: a }, { actor: a }, { actor: null }, {}]));
  assert.deepEqual(out, [{ uuid: "Actor.A", name: "A" }]);
  assert.deepEqual(C.snapshotTargets(undefined), []);
});

test("evaluateTargets compara o total com a Defesa do mesmo atributo", () => {
  const actors = { "Actor.A": target("A", 14), "Actor.B": target("B", 20) };
  const out = C.evaluateTargets({
    total: 16,
    abilityKey: "mle",
    targets: [
      { uuid: "Actor.A", name: "A" },
      { uuid: "Actor.B", name: "B" },
      { uuid: "Actor.Z", name: "Sumiu" },
    ],
    resolve: (uuid) => actors[uuid] ?? null,
  });
  assert.deepEqual(
    out.map((t) => [t.name, t.defense, t.hit]),
    [
      ["A", 14, true],
      ["B", 20, false],
      ["Sumiu", null, null],
    ]
  );
});

test("evaluateTargets: o Supremo acerta qualquer Defesa e aceita o token no lugar do personagem", () => {
  const actor = target("B", 40);
  const [one] = C.evaluateTargets({ total: 12, supreme: true, abilityKey: "mle", targets: [{ uuid: "Token.B", name: "B" }], resolve: () => ({ actor }) });
  assert.equal(one.hit, true);
  assert.equal(one.auto, true);
  assert.equal(one.defense, 40);
});

test("defenseKeyFor: o poder manda a Defesa de outro atributo; vazio ou inválido volta ao atributo do ataque", () => {
  const keys = ["mle", "agl", "res", "vig", "ego", "log"];
  assert.equal(C.defenseKeyFor("agl", "ego", keys), "agl");
  assert.equal(C.defenseKeyFor("res", "mle", keys), "res");
  for (const bad of ["", undefined, null, "xyz", "defense"]) assert.equal(C.defenseKeyFor(bad, "mle", keys), "mle", String(bad));
  assert.equal(C.defenseKeyFor("agl", "ego"), "ego", "sem a lista de atributos não confia no pedido");
});

test("evaluateTargets pode conferir a Defesa de outro atributo (ataque de Ego contra Agilidade)", () => {
  const actors = { "Actor.A": target("A", 14) };
  const hit = (abilityKey) =>
    C.evaluateTargets({ total: 15, abilityKey, targets: [{ uuid: "Actor.A", name: "A" }], resolve: (uuid) => actors[uuid] })[0];
  assert.deepEqual([hit("mle").defense, hit("mle").hit], [14, true]);
  assert.deepEqual([hit("agl").defense, hit("agl").hit], [16, false], "Agilidade tem Defesa 16 no alvo de teste");
});

/* -------------------------------------------- */
/*  O bloco do cartão                           */
/* -------------------------------------------- */

test("o bloco mostra Sucesso ou Falha contra a NA", () => {
  const ok = buildCheckBlock({ total: 15, difficulty: 15 });
  assert.match(ok, /class="mm-check-line -success"/);
  assert.match(ok, /NA 15/);
  assert.match(ok, /<b>Sucesso<\/b>/);
  const bad = buildCheckBlock({ total: 14, difficulty: "15" });
  assert.match(bad, /-fail/);
  assert.match(bad, /<b>Falha<\/b>/);
  assert.match(buildCheckBlock({ total: 3, supreme: true, difficulty: 20 }), /automático/);
});

test("sem NA nem alvos o bloco não existe", () => {
  assert.equal(buildCheckBlock({ total: 15 }), "");
  assert.equal(buildCheckBlock({ total: 15, difficulty: 0, abilityKey: "mle", targets: [] }), "");
  assert.equal(buildCheckBlock({ total: 15, difficulty: null, targets: [{ uuid: "x", name: "x" }] }), "", "sem atributo de ataque não compara Defesa");
});

test("o bloco lista Acerto e Erro por alvo; só quem pode ver o número vê a Defesa", () => {
  const actors = { "Actor.A": target("A", 14), "Actor.B": target("B", 20, { isOwner: true }) };
  const input = {
    total: 16,
    abilityKey: "mle",
    targets: [
      { uuid: "Actor.A", name: "A" },
      { uuid: "Actor.B", name: "B" },
    ],
    resolve: (uuid) => actors[uuid],
  };
  const gm = buildCheckBlock({ ...input, canSeeDefense: () => true });
  assert.match(gm, /mm-check-target -hit"><span class="mm-check-name">A<\/span><span class="mm-check-defense">Defesa 14<\/span><b class="mm-check-result">Acerto<\/b>/);
  assert.match(gm, /-miss[^]*Defesa 20[^]*Erro/);

  const player = buildCheckBlock({ ...input, canSeeDefense: (actor) => !!actor?.isOwner });
  assert.doesNotMatch(player, /Defesa 14/, "o jogador não vê a Defesa de um inimigo");
  assert.match(player, /Defesa 20/, "mas vê a do próprio personagem");
  assert.match(player, /Acerto/);
});

test("o bloco usa a Defesa que o poder mandou, e a do atributo do ataque quando nada foi mandado", () => {
  const actors = { "Actor.A": target("A", 14) };
  const base = { total: 15, abilityKey: "mle", targets: [{ uuid: "Actor.A", name: "A" }], resolve: (uuid) => actors[uuid], canSeeDefense: () => true };
  const same = buildCheckBlock(base);
  assert.match(same, /Defesa 14/);
  assert.match(same, /-hit/);
  const other = buildCheckBlock({ ...base, defenseKey: "agl" });
  assert.match(other, /Defesa 16/, "Agilidade do alvo");
  assert.match(other, /-miss/, "15 não passa de 16");
  assert.match(buildCheckBlock({ ...base, defenseKey: "nada" }), /Defesa 14/, "pedido inválido cai no atributo do ataque");
});

test("alvo sem Defesa conhecida aparece com travessão, e o nome é escapado", () => {
  const html = buildCheckBlock({ total: 9, abilityKey: "mle", targets: [{ uuid: "Actor.X", name: "<img src=x>" }], resolve: () => null });
  assert.match(html, /-unknown/);
  assert.match(html, /—/);
  assert.ok(!html.includes("<img"));
  assert.match(html, /&lt;img/);
});

/* -------------------------------------------- */
/*  Rolagem do ator                             */
/* -------------------------------------------- */

class FakeRoll {
  static sent = [];
  constructor(formula, data) {
    this.formula = formula;
    this.data = data;
  }
  async toMessage(message, options) {
    FakeRoll.sent.push({ formula: this.formula, message, options });
  }
}

function withFakeRoll(fn) {
  return async () => {
    const original = CONFIG.Dice.MarvelMultiverseRoll;
    const targets = game.user.targets;
    CONFIG.Dice.MarvelMultiverseRoll = FakeRoll;
    FakeRoll.sent.length = 0;
    ChatMessage.created.length = 0;
    try {
      await fn();
    } finally {
      CONFIG.Dice.MarvelMultiverseRoll = original;
      game.user.targets = targets;
      delete foundry.applications.api.DialogV2.prompt;
    }
  };
}

test("o bônus entra na fórmula e no cartão, e a NA vai para a mensagem", withFakeRoll(async () => {
  const actor = sampleCharacter();
  await actor.rollAbility("log", { bonus: 2, difficulty: 15 });
  await actor.rollAbility("log", { bonus: -3 });
  const [first, second] = FakeRoll.sent;
  assert.equal(first.formula, "{1d6,1dm,1d6}+@abilities.log.value+2");
  assert.equal(second.formula, "{1d6,1dm,1d6}+@abilities.log.value-3");
  assert.match(first.message.flavor, /Bônus \+2/);
  assert.match(second.message.flavor, /Bônus −3/);
  assert.equal(first.options.flags.bonus, 2);
  assert.equal(first.options.flags.difficulty, 15);
  assert.equal(second.options.flags.difficulty, null);
}));

test("bônus e NA digitados errado viram 0 e nenhuma NA", withFakeRoll(async () => {
  const actor = sampleCharacter();
  await actor.rollAbility("log", { bonus: "abc", difficulty: "-4" });
  const [sent] = FakeRoll.sent;
  assert.equal(sent.formula, "{1d6,1dm,1d6}+@abilities.log.value");
  assert.equal(sent.options.flags.bonus, 0);
  assert.equal(sent.options.flags.difficulty, null);
}));

test("um ataque guarda os alvos marcados na hora; teste fora de combate e recuperação não", withFakeRoll(async () => {
  const actor = sampleCharacter();
  const foe = sampleCharacter({ name: "Capanga" });
  game.user.targets = new Set([{ actor: foe }]);

  await actor.rollAbility("mle");
  await actor.rollAbility("mle", { kind: "noncom" });
  await actor.rollAbility("vig", { noKarma: true });
  await actor.rollAbility("res");
  const [attack, noncom, recovery, notDamage] = FakeRoll.sent.map((s) => s.options.flags.targets);
  assert.deepEqual(attack, [{ uuid: foe.uuid, name: foe.name }]);
  assert.deepEqual(noncom, []);
  assert.deepEqual(recovery, []);
  assert.deepEqual(notDamage, [], "Resiliência não é atributo de dano");
}));

test("o ator guarda a Defesa pedida no cartão e, sem pedido, a do próprio atributo", withFakeRoll(async () => {
  const actor = sampleCharacter();
  await actor.rollAbility("ego", { defense: "agl" });
  await actor.rollAbility("ego");
  await actor.rollAbility("ego", { defense: "xyz" });
  assert.deepEqual(
    FakeRoll.sent.map((s) => s.options.flags.defense),
    ["agl", "ego", "ego"]
  );
}));

test("poder manda a Defesa de outro atributo; arma segue a regra do mesmo atributo", withFakeRoll(async () => {
  const actor = new CONFIG.Actor.documentClass({
    name: "A",
    type: "character",
    system: { focus: { value: 20, max: 30 } },
    items: [
      { name: "Raio", type: "power", system: { ability: "ego", attackTarget: "agl", attack: true, damageType: "health" } },
      { name: "Soco", type: "power", system: { ability: "mle", attack: true } },
      { name: "Faca", type: "weapon", system: { ability: "mle", attackTarget: "agl", attack: true } },
    ],
  });
  for (const item of actor.items.contents) await item.roll();
  assert.deepEqual(
    FakeRoll.sent.map((s) => s.options.flags.defense),
    ["agl", "mle", "mle"]
  );
}));

test("Shift + clique: a janela devolve bônus e NA, e cancelar não rola", withFakeRoll(async () => {
  const actor = sampleCharacter();
  const DialogV2 = foundry.applications.api.DialogV2;
  let seen = null;
  DialogV2.prompt = async (options) => {
    seen = options;
    return options.ok.callback({}, { form: { elements: { bonus: { value: "+3" }, difficulty: { value: "12" } } } });
  };
  await actor.rollAbility("ego", { ask: true });
  assert.equal(FakeRoll.sent.length, 1);
  assert.equal(FakeRoll.sent[0].formula, "{1d6,1dm,1d6}+@abilities.ego.value+3");
  assert.equal(FakeRoll.sent[0].options.flags.difficulty, 12);
  assert.match(seen.window.title, /Ego/);
  assert.match(seen.content, /name="bonus"/);
  assert.match(seen.content, /name="difficulty"/);

  DialogV2.prompt = async () => null;
  assert.equal(await actor.rollAbility("ego", { ask: true }), null);
  assert.equal(FakeRoll.sent.length, 1, "cancelar não rola");
}));

test("sem janela no Foundry, Shift + clique rola do jeito de sempre", withFakeRoll(async () => {
  const actor = sampleCharacter();
  await actor.rollAbility("agl", { ask: true });
  assert.equal(FakeRoll.sent.length, 1);
  assert.equal(FakeRoll.sent[0].formula, "{1d6,1dm,1d6}+@abilities.agl.value");
}));

test("poder com ataque: a janela abre antes de gastar Foco e cancelar não cobra nada", withFakeRoll(async () => {
  const actor = new CONFIG.Actor.documentClass({
    name: "A",
    type: "character",
    system: { focus: { value: 20, max: 30 } },
    items: [{ name: "Raio", type: "power", system: { ability: "ego", damageType: "focus", cost: "2" } }],
  });
  const power = actor.items.contents[0];
  const DialogV2 = foundry.applications.api.DialogV2;

  DialogV2.prompt = async () => null;
  await power.roll({ ask: true });
  assert.equal(actor.system.focus.value, 20, "cancelou: o Foco continua");
  assert.equal(ChatMessage.created.length, 0);
  assert.equal(FakeRoll.sent.length, 0);

  DialogV2.prompt = async (options) => options.ok.callback({}, { form: { elements: { bonus: { value: "1" }, difficulty: { value: "" } } } });
  await power.roll({ ask: true });
  assert.equal(FakeRoll.sent.length, 1);
  assert.equal(FakeRoll.sent[0].formula, "{1d6,1dm,1d6}+@abilities.ego.value+1");
  assert.equal(FakeRoll.sent[0].options.flags.difficulty, null);
}));
