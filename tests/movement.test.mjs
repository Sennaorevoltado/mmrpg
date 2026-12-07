/**
 * Velocidades: poderes como Speed Run, Flight e Jump mudam as velocidades da ficha, e qualquer velocidade
 * pode ser ajustada à mão. Roda sobre o Foundry simulado (tests/support).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadSystem } from "./support/load-system.mjs";
import { renderTemplate } from "./support/foundry-stub.mjs";
import { FakeElement } from "./support/fake-dom.mjs";
import { leakedText, balanceProblems } from "./support/html.mjs";
import { computeMovement, movementPowerLevels, runWithoutSize } from "../module/helpers/movement.mjs";

const sys = await loadSystem();
const cfg = sys.MARVEL_MULTIVERSE;
const { MarvelMultiverseCharacterSheet } = sys.sheets;

/* -------------------------------------------- */
/*  Regras puras                                */
/* -------------------------------------------- */

test("sem poderes: Escalada, Salto e Natação são metade da Corrida (para cima); só os 4 modos básicos existem", () => {
  const m = computeMovement({ run: 7, rank: 3 });
  assert.equal(m.run.value, 7);
  for (const k of ["climb", "jump", "swim"]) assert.equal(m[k].value, 4, k);
  for (const k of ["flight", "glide", "swingline", "levitation"]) assert.equal(m[k].active, false, k);
  for (const k of Object.keys(m)) assert.equal(m[k].factor, 1, `${k} fora de combate igual`);
});

test("Speed Run 1: Corrida normal x Patamar, fora de combate x3; Speed Run 2: x50", () => {
  const one = computeMovement({ run: 6, rank: 3, powers: ["Speed Run 1"] });
  assert.equal(one.run.value, 18);
  assert.equal(one.run.factor, 3);
  assert.equal(one.run.source, "Speed Run");
  assert.equal(one.climb.value, 9, "Escalada é metade da Corrida com Speed Run (como nas fichas do livro: Gamora, Corrida 30, Escalada 15)");

  const two = computeMovement({ run: 6, rank: 3, powers: ["Speed Run 1", "Speed Run 2"] });
  assert.equal(two.run.value, 18);
  assert.equal(two.run.factor, 50);

  // Só o nível 2 na ficha (esqueceram o 1) também vale.
  assert.equal(computeMovement({ run: 6, rank: 3, powers: ["Speed Run 2"] }).run.factor, 50);
});

test("Speed Swim: Natação normal x Patamar, fora de combate x3", () => {
  const m = computeMovement({ run: 6, rank: 4, powers: ["Speed Swim"] });
  assert.equal(m.swim.value, 12, "metade de 6 = 3, x4");
  assert.equal(m.swim.factor, 3);
  assert.equal(m.run.value, 6, "a Corrida não muda");
});

test("Flight: Patamar x Corrida, x3 fora de combate (x50 com Flight 2) e o modo Voo aparece", () => {
  const f1 = computeMovement({ run: 5, rank: 2, powers: ["Flight 1"] });
  assert.equal(f1.flight.active, true);
  assert.equal(f1.flight.value, 10);
  assert.equal(f1.flight.factor, 3);
  const f2 = computeMovement({ run: 5, rank: 2, powers: ["Flight 1", "Flight 2"] });
  assert.equal(f2.flight.factor, 50);
});

test("poderes de velocidade não se acumulam: Voo parte da Corrida normal, não da multiplicada por Speed Run", () => {
  const m = computeMovement({ run: 5, rank: 3, powers: ["Speed Run 1", "Flight 1"] });
  assert.equal(m.run.value, 15);
  assert.equal(m.flight.value, 15, "3 x 5, e não 3 x 15");
});

test("a Velocidade de Voo não segue o tamanho (Resize): usa a Corrida sem o ajuste de tamanho", () => {
  // Corrida 5, tamanho Huge (x5) = 25; o Voo sai de 5.
  const m = computeMovement({ run: 25, flightRun: 5, rank: 2, powers: ["Flight 1"] });
  assert.equal(m.run.value, 25);
  assert.equal(m.flight.value, 10, "2 x 5");
});

test("Jump 1, 2 e 3", () => {
  const j1 = computeMovement({ run: 5, rank: 3, powers: ["Jump 1"] });
  assert.equal(j1.jump.value, 5, "igual à Corrida");
  assert.equal(j1.jump.factor, 1);
  const j2 = computeMovement({ run: 5, rank: 3, powers: ["Jump 1", "Jump 2"] });
  assert.equal(j2.jump.value, 15);
  assert.equal(j2.jump.factor, 3);
  const j3 = computeMovement({ run: 5, rank: 3, powers: ["Jump 1", "Jump 2", "Jump 3"] });
  assert.equal(j3.jump.value, 15);
  assert.equal(j3.jump.factor, 50);
});

test("Wallcrawling, Webgliding, Webslinging e Levitation", () => {
  const m = computeMovement({ run: 6, rank: 2, powers: ["Wallcrawling", "Webgliding", "Webslinging", "Levitation"] });
  assert.equal(m.climb.value, 6, "Escalada = Corrida");
  assert.equal(m.glide.value, 12);
  assert.equal(m.glide.active, true);
  assert.equal(m.swingline.value, 18);
  assert.equal(m.swingline.active, true);
  assert.equal(m.levitation.value, 6);
  assert.equal(m.levitation.active, true);
});

test("itens icônicos Glider e Swingline dão Planar e Balanço", () => {
  const m = computeMovement({ run: 5, rank: 1, powers: ["Glider", "Swingline"] });
  assert.equal(m.glide.value, 10);
  assert.equal(m.swingline.value, 15);
});

test("poderes parecidos que não dão velocidade não contam (Group Flight, Speed Blast, Run on Water)", () => {
  const m = computeMovement({ run: 5, rank: 3, powers: ["Group Flight", "Speed Blast", "Run on Water", "Flying Double Kick", "Levitation Master"] });
  assert.equal(m.flight.active, false);
  assert.equal(m.run.value, 5);
  assert.deepEqual(movementPowerLevels(["Group Flight", "Speed Blast"]), {});
});

test("nome com observação entre parênteses ainda vale: Flight 1 (Asas)", () => {
  assert.equal(computeMovement({ run: 5, rank: 2, powers: ["Flight 1 (Asas)"] }).flight.value, 10);
});

test("runWithoutSize desfaz só os efeitos de tamanho (soma e multiplicação)", () => {
  const big = { changes: [{ key: "system.size", mode: 5, value: "big" }, { key: "system.movement.run.value", mode: 2, value: 1 }] };
  const huge = { changes: [{ key: "system.size", mode: 5, value: "huge" }, { key: "system.movement.run.value", mode: 1, value: 5 }] };
  const form = { changes: [{ key: "system.movement.run.value", mode: 2, value: 4 }] };
  assert.equal(runWithoutSize(7, [big]), 6);
  assert.equal(runWithoutSize(30, [huge]), 6);
  assert.equal(runWithoutSize(10, [big, form]), 9, "o efeito de forma não é de tamanho");
  assert.equal(runWithoutSize(7, [{ ...big, disabled: true }]), 7);
  assert.equal(runWithoutSize(7, undefined), 7);
});

/* -------------------------------------------- */
/*  Na ficha                                    */
/* -------------------------------------------- */

function hero(items = [], system = {}) {
  return new CONFIG.Actor.documentClass({
    name: "Velocista",
    type: "character",
    system: {
      attributes: { rank: { value: 3 } },
      abilities: { mle: { value: 1 }, agl: { value: 5 }, res: { value: 2 }, vig: { value: 1 }, ego: { value: 1 }, log: { value: 1 } },
      health: { value: 60 },
      focus: { value: 30 },
      karma: { value: 3 },
      ...system,
    },
    items,
  });
}
const power = (name) => ({ name, type: "power", system: { powerSet: "Basic" } });

test("o personagem com Speed Run 1 corre Patamar vezes mais; fora de combate x3", () => {
  const actor = hero([power("Speed Run 1")]);
  const run = actor.system.movement.run;
  assert.equal(run.auto, 18, "o que as regras dão: Corrida normal (5 + 1 por 5 de Agilidade) x Patamar");
  assert.equal(run.value, 18);
  assert.equal(run.noncom, 54);
  assert.equal(run.source, "Speed Run");
  assert.equal(actor.system.movement.climb.value, 9, "Escalada é metade da Corrida, com o Speed Run");
});

test("Flight liga a linha de Voo na ficha e Wallcrawling sobe a Escalada", () => {
  const actor = hero([power("Flight 1"), power("Flight 2"), power("Wallcrawling")]);
  const m = actor.system.movement;
  assert.equal(m.flight.active, true);
  assert.equal(m.flight.value, 18);
  assert.equal(m.flight.noncom, 900);
  assert.equal(m.climb.value, 6);
  assert.equal(hero().system.movement.flight.active, false, "sem o poder, o Voo fica escondido");
});

test("poder novo na ficha muda a velocidade na hora", async () => {
  const actor = hero();
  assert.equal(actor.system.movement.run.value, 6);
  await actor.createEmbeddedDocuments("Item", [power("Speed Run 1")]);
  assert.equal(actor.system.movement.run.value, 18);
});

test("fichas antigas continuam iguais: sem poderes, o modo manual também tem Escalada, Salto e Natação pela metade", () => {
  const actor = hero([], { health: { value: 40, max: 50 } });
  assert.equal(actor.system.autoResources, false);
  assert.equal(actor.system.movement.run.value, 5);
  for (const k of ["climb", "jump", "swim"]) assert.equal(actor.system.movement[k].value, 3, k);
});

test("o tamanho Huge muda a Corrida; o Voo só ganha o ajuste de Grande (traço Unusual Size)", () => {
  const actor = hero([power("Flight 1")]);
  assert.equal(actor.system.movement.flight.value, 18);
  actor.effects.set("size", new ActiveEffect({ ...structuredClone(cfg.sizeEffects.huge), name: "Huge" }, { parent: actor }));
  actor.prepareData();
  assert.ok(actor.system.movement.run.value > 7, "a Corrida cresce com o tamanho");
  assert.equal(actor.system.movement.flight.value, 21, "o Voo usa a Corrida sem o tamanho, +1 como Grande (Patamar 3 x 7)");
  actor.effects.set("size", new ActiveEffect({ ...structuredClone(cfg.sizeEffects.small), name: "Small" }, { parent: actor }));
  actor.prepareData();
  assert.equal(actor.system.movement.flight.value, 15, "Pequeno: Corrida 6 - 1, x 3");
});

test("ajuste manual: soma ao valor calculado e acompanha as mudanças de Agilidade e poderes", async () => {
  const actor = hero([power("Speed Run 1")]);
  assert.equal(actor.system.movement.run.value, 18);
  await actor.update({ "system.movement.run.bonus": -4 });
  assert.equal(actor.system.movement.run.value, 14);
  assert.equal(actor.system.movement.run.auto, 18, "o calculado não é afetado");
  assert.equal(actor.system.movement.run.noncom, 42, "fora de combate usa o valor já ajustado");

  await actor.update({ "system.attributes.rank.value": 4 });
  assert.equal(actor.system.movement.run.value, 20, "6 x 4 - 4");

  // O ajuste nunca deixa a velocidade negativa.
  await actor.update({ "system.movement.run.bonus": -100 });
  assert.equal(actor.system.movement.run.value, 0);
});

test("digitar a velocidade na ficha grava só a diferença para o calculado; apagar volta ao automático", async () => {
  const actor = hero([power("Speed Run 1")]);
  const sheet = new MarvelMultiverseCharacterSheet(actor);
  const type = async (key, value, auto) => {
    const input = new FakeElement({ tag: "input", dataset: { move: key, auto: String(auto) }, value });
    await sheet._onSpeedChange({ currentTarget: input, target: input });
  };

  await type("run", "25", 18);
  assert.equal(actor.system.movement.run.bonus, 7);
  assert.equal(actor.system.movement.run.value, 25);

  await type("run", "", 18);
  assert.equal(actor.system.movement.run.bonus, 0);
  assert.equal(actor.system.movement.run.value, 18);

  await type("jump", "12", 9);
  assert.equal(actor.system.movement.jump.value, 12);
  await type("jump", "9", 9);
  assert.equal(actor.system.movement.jump.bonus, 0, "digitar o valor calculado limpa o ajuste");

  await type("naoExiste", "9", 3);
  assert.equal(actor.system.movement.run.bonus, 0, "modo desconhecido é ignorado");
});

test("condições que mexem na velocidade continuam valendo sobre o ajuste", async () => {
  const actor = hero([power("Speed Run 1")]);
  await actor.update({ "system.movement.run.bonus": 2 });
  assert.equal(actor.system.movement.run.value, 20);
  await actor.setCondition("blinded", true);
  assert.equal(actor.system.movement.run.value, 10);
  await actor.setCondition("blinded", false);
  assert.equal(actor.system.movement.run.value, 20);
});

test("a ficha mostra campos de velocidade com o valor calculado e o fora de combate", async () => {
  const actor = hero([power("Speed Run 1"), power("Flight 1")]);
  await actor.update({ "system.movement.run.bonus": 1 });
  const sheet = new MarvelMultiverseCharacterSheet(actor);
  const data = sheet.getData();

  const keys = data.movementRows.map((r) => r.key);
  assert.deepEqual(keys, ["run", "climb", "swim", "jump", "flight"]);
  const run = data.movementRows.find((r) => r.key === "run");
  assert.equal(run.value, 19);
  assert.equal(run.auto, 18);
  assert.equal(run.bonus, 1);
  assert.equal(run.hasBonus, true);
  assert.equal(run.locked, false);
  assert.equal(run.noncom, 57);
  assert.equal(data.movementMany, true, "mais de 4 modos pedem duas colunas");

  const html = await renderTemplate(sheet.template, data);
  assert.deepEqual(leakedText(html), []);
  assert.deepEqual(balanceProblems(html), []);
  assert.deepEqual([...sys.missingKeys], []);
  assert.ok(html.includes('class="mm-speed-input"'));
  assert.ok(html.includes('data-move="run" data-auto="18" value="19"'));
  assert.ok(html.includes("(57)"), "velocidade fora de combate");
  assert.ok(html.includes("Voo"));
  assert.ok(html.includes("Calculado pelas regras: 18"));
  assert.ok(html.includes("Poder: Speed Run"));
  assert.ok(html.includes("Ajuste manual: +1"));
});

test("com condição de velocidade ativa, o campo fica travado (não dá para gravar um ajuste errado)", async () => {
  const actor = hero([power("Speed Run 1")]);
  await actor.setCondition("blinded", true);
  const sheet = new MarvelMultiverseCharacterSheet(actor);
  const data = sheet.getData();
  assert.ok(data.movementRows.every((r) => r.locked));
  const html = await renderTemplate(sheet.template, data);
  assert.ok(!html.includes('class="mm-speed-input"'));
  assert.ok(html.includes("mm-speed-value"));
});

test("sem poderes a ficha mostra os 4 modos básicos, sem fora de combate repetido", async () => {
  const actor = hero();
  const sheet = new MarvelMultiverseCharacterSheet(actor);
  const data = sheet.getData();
  assert.deepEqual(data.movementRows.map((r) => r.key), ["run", "climb", "swim", "jump"]);
  assert.equal(data.movementMany, false);
  assert.ok(data.movementRows.every((r) => !r.showNoncom));
  const html = await renderTemplate(sheet.template, data);
  assert.ok(!html.includes("mm-speed-ooc"));
});
