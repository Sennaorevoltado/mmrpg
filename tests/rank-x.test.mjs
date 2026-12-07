/**
 * Rank X (Secret Wars): ficha sem números, só do Narrador. Números do modo falível, dano que não baixa a Saúde,
 * Limited Omnipotence e os 308 de dano, Foco, rolagem no modo infinito, a ficha (X, ∞ e o quadro), o menu ⋮ e a
 * aba Rank X das Ferramentas do Narrador.
 * Roda sobre o Foundry simulado (tests/support): confere o código e os dados, não substitui testar no Foundry.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadSystem } from "./support/load-system.mjs";
import { ChatMessage, Item, renderTemplate } from "./support/foundry-stub.mjs";

const sys = await loadSystem();
const { MarvelMultiverseCharacterSheet, MarvelMultiverseNPCSheet } = sys.sheets;
const RX = await import("../module/helpers/rank-x.mjs");
const view = await import("../module/helpers/narrator-tools-view.mjs");
const { isBuildLocked } = await import("../module/helpers/levelup.mjs");

function reset() {
  game.items.clear();
  game.actors.clear();
  game.folders.clear();
  ChatMessage.created.length = 0;
  sys.notices.warn.length = 0;
  sys.notices.info.length = 0;
  game.user.isGM = true;
}

const cosmic = (system = {}, items = [], type = "npc") =>
  new CONFIG.Actor.documentClass({
    name: "Galactus",
    type,
    system: { attributes: { rank: { value: 6 } }, abilities: { mle: { value: 2 } }, health: { value: 30, max: 30 }, focus: { value: 30, max: 30 }, rankX: { enabled: true }, ...system },
    items,
  });

const limited = { name: "Limited Omnipotence", type: "power", system: { powerSet: "Narrative", narrative: true, limitation: true } };
const immortal = { name: "Immortality", type: "power", system: { powerSet: "Narrative", narrative: true } };

test("sem Rank X a ficha segue os números de sempre; com Rank X, falível: atributos 20, defesas 30, multiplicador x10", () => {
  reset();
  const normal = cosmic({ rankX: { enabled: false } });
  assert.equal(normal.system.abilities.mle.value, 2);
  assert.equal(normal.system.abilities.mle.defense, 12);
  assert.equal(normal.system.rankX.infinite, false);
  assert.equal(normal.system.rankX.roundDamage, 0);

  const x = cosmic();
  for (const key of Object.keys(CONFIG.MARVEL_MULTIVERSE.abilities)) {
    assert.equal(x.system.abilities[key].value, 20, key);
    assert.equal(x.system.abilities[key].defense, 30, key);
    assert.equal(x.system.abilities[key].damageMultiplier, 10, key);
    assert.equal(x.system.abilities[key].noncom, 20, key);
  }
  assert.equal(x.system.attributes.init.value, 20);
  assert.deepEqual(RX.RANK_X, { ability: 20, defense: 30, multiplier: 10, focusPerRound: 100, knockout: 308 });
});

test("personagem Rank X não trava no Construtor", () => {
  reset();
  assert.equal(isBuildLocked(cosmic({ freeEdit: false }, [], "character")), false);
  assert.equal(isBuildLocked(cosmic({ freeEdit: false, rankX: { enabled: false } }, [], "character")), true);
});

test("dano num Rank X não baixa a Saúde nem o Foco: soma no dano da rodada e fica no histórico", async () => {
  reset();
  const x = cosmic();
  const out = await x.applyDamage(120, "health", { source: "Thor" });
  assert.equal(out.rankX, true);
  assert.equal(x.system.health.value, 30, "a Saúde não muda");
  assert.equal(x.system.rankX.roundDamage, 120);
  assert.match(x.system.activityLog.at(-1).text, /120.*Saúde.*Rank X.*120/);
  await x.applyDamage(50, "focus");
  assert.equal(x.system.focus.value, 30);
  assert.equal(x.system.rankX.roundDamage, 120, "dano de Foco não conta para os 308");
  await x.applyDamage(500, "health");
  assert.equal(x.system.rankX.roundDamage, 620);
  assert.equal(ChatMessage.created.length, 0, "sem Limited Omnipotence: não cai, e o chat só fala se pedido");
});

test("Limited Omnipotence: ao passar de 308 de dano na rodada, o chat avisa que ele pode cair inconsciente", async () => {
  reset();
  const x = cosmic({}, [limited, immortal]);
  assert.equal(RX.hasLimitedOmnipotence(x), true);
  await x.applyDamage(200);
  assert.equal(ChatMessage.created.length, 0);
  await x.applyDamage(150);
  assert.equal(x.system.rankX.roundDamage, 350);
  assert.equal(ChatMessage.created.length, 1);
  assert.match(ChatMessage.created[0].content, /Limited Omnipotence.*308.*inconsciente/);
  await x.applyDamage(10);
  assert.equal(ChatMessage.created.length, 1, "avisa uma vez só, quando passa");
  const v = RX.rankXView(x);
  assert.equal(v.knockedOut, true);
  assert.deepEqual(v.powers.map((p) => p.name), ["Immortality"]);
  assert.deepEqual(v.limitations.map((p) => p.name), ["Limited Omnipotence"]);
});

test("Foco do Rank X: falível gasta até 100 por vez sem baixar; infinito gasta qualquer coisa; nada a recuperar", async () => {
  reset();
  const x = cosmic();
  assert.equal(await x.spendFocus(100), true);
  assert.equal(x.system.focus.value, 30, "o Foco não baixa");
  assert.equal(await x.spendFocus(101), false);
  assert.match(sys.notices.warn.at(-1), /100/);
  await RX.setRankXInfinite(x, true);
  assert.equal(await x.spendFocus(5000), true);
  const vitals = await import("../module/helpers/vitals.mjs");
  assert.equal(await vitals.healPool(x, "health", 20), null, "Saúde ilimitada: nada a curar");
});

test("rolagem no modo infinito: não rola, o chat diz que o Narrador decide; falível rola com 20", async () => {
  reset();
  const x = cosmic({ rankX: { enabled: true, infinite: true } });
  assert.equal(await x.rollAbility("mle"), null);
  assert.equal(ChatMessage.created.length, 1);
  assert.match(ChatMessage.created[0].content, /Galactus.*Rank X.*infinito.*Narrador decide/);
  assert.equal(x.getRollData().abilities.mle.value, 20);
});

test("a rodada nova do combate zera o dano da rodada dos Rank X que estão nele (só o Narrador)", async () => {
  reset();
  const x = cosmic({ rankX: { enabled: true, roundDamage: 400 } });
  const hero = cosmic({ rankX: { enabled: false } });
  const combat = { combatants: [{ actor: x }, { actor: hero }] };
  assert.equal(await RX.resetRankXRound(combat, { turn: 2 }), 0, "só a mudança de rodada zera");
  assert.equal(x.system.rankX.roundDamage, 400);
  game.user.isGM = false;
  assert.equal(await RX.resetRankXRound(combat, { round: 3 }), 0);
  game.user.isGM = true;
  assert.equal(await RX.resetRankXRound(combat, { round: 3 }), 1);
  assert.equal(x.system.rankX.roundDamage, 0);
  const hook = (await import("node:fs")).readFileSync(new URL("../mmrpg.mjs", import.meta.url), "utf8");
  assert.match(hook, /updateCombat[\s\S]{0,800}resetRankXRound\(combat, changes\)/);
});

test("criar Rank X: NPC com a origem de Rank X e o que ela concede; as origens vêm do mundo", async () => {
  reset();
  for (const [type, name, system] of [
    ["tag", "Alien Heritage", {}],
    ["trait", "Connections", { description: "Conhece gente." }],
    ["power", "Immortality", { powerSet: "Narrative", narrative: true }],
    ["origin", "Cosmic Being", { tags: [{ name: "Alien Heritage" }], traits: [{ name: "Connections", note: "Cosmic Beings" }], powers: [{ name: "Immortality" }] }],
    ["origin", "Mutant", {}],
  ]) {
    await Item.create({ type, name, system });
  }
  const origins = RX.rankXOrigins();
  assert.deepEqual(origins.map((o) => o.name), ["Cosmic Being"], "só as origens de Rank X");
  const actor = await RX.createRankX({ name: "Devorador", originId: origins[0].id });
  assert.equal(actor.type, "npc");
  assert.equal(actor.system.rankX.enabled, true);
  assert.deepEqual(actor.items.map((i) => i.name).sort(), ["Alien Heritage", "Connections (Cosmic Beings)", "Cosmic Being", "Immortality"]);
  assert.equal(actor.items.find((i) => i.name === "Connections (Cosmic Beings)").system.description, "Conhece gente.");
  assert.equal(game.actors.get(actor.id), actor);
  const blank = await RX.createRankX({ name: "  " });
  assert.equal(blank.name, "Ser cósmico");
  assert.equal(blank.items.size, 0);
});

test("ligar e desligar o Rank X pelo menu ⋮ (só o Narrador); desligar volta aos números da ficha", async () => {
  reset();
  const actor = cosmic({ rankX: { enabled: false } }, [], "character");
  game.actors.set(actor.id, actor);
  const sheet = new MarvelMultiverseCharacterSheet(actor);
  const toggle = sheet.sheetMenuEntries([]).find((e) => e.class === "mm-rank-x-toggle");
  assert.equal(toggle.label, "Transformar em Rank X");
  await toggle.onclick();
  assert.equal(actor.system.rankX.enabled, true);
  assert.equal(actor.system.freeEdit, true);
  assert.equal(actor.system.abilities.mle.value, 20);
  assert.equal(sheet.sheetMenuEntries([]).find((e) => e.class === "mm-rank-x-toggle").label, "Voltar ao Rank normal");
  await RX.setRankX(actor, false);
  assert.equal(actor.system.abilities.mle.value, 2, "os números gravados não mudaram");
  game.user.isGM = false;
  assert.ok(!sheet.sheetMenuEntries([]).some((e) => e.class === "mm-rank-x-toggle"), "jogador não vê");
  assert.equal(await RX.setRankX(actor, true), null);
  assert.equal(actor.system.rankX.enabled, false);
  game.user.isGM = true;
});

for (const [type, Sheet] of [["npc", MarvelMultiverseNPCSheet], ["character", MarvelMultiverseCharacterSheet]]) {
  test(`ficha ${type} de Rank X: X no Rank, ∞ na Saúde e no Foco, atributos sem edição e o quadro Rank X`, async () => {
    reset();
    const actor = cosmic({ rankX: { enabled: true, roundDamage: 320, behavior: "Ignora formigas." } }, [limited, immortal, { name: "Celestial Armor", type: "item" }], type);
    const sheet = new Sheet(actor);
    const data = await sheet.getData();
    const html = await renderTemplate(sheet.template, data);
    assert.match(html, /class="mm-input mm-rankx-rank"[^>]*><b>X<\/b>/);
    assert.equal((html.match(/mm-infinite">∞</g) ?? []).length, 2, "Saúde e Foco");
    assert.doesNotMatch(html, /name="system\.health\.value"/);
    assert.doesNotMatch(html, /name="system\.attributes\.rank\.value"/);
    assert.match(html, /name="system\.abilities\.mle\.value" value="20"[^>]*disabled/, "atributo sem edição (e fora do envio do formulário)");
    assert.match(html, /mm-rankx-block/);
    assert.match(html, /name="system\.rankX\.roundDamage" value="320"/);
    assert.match(html, /\/ 308/);
    assert.match(html, /Pode cair inconsciente/);
    assert.match(html, /Ignora formigas\./);
    assert.match(html, /Poderes narrativos[\s\S]*Immortality[\s\S]*Limitações[\s\S]*Limited Omnipotence[\s\S]*Itens[\s\S]*Celestial Armor/);
    assert.match(html, /class="mm-rankx-set -active" data-infinite="0"/, "falível ligado");
    if (type === "character") assert.doesNotMatch(html, /mm-lu-bar/, "Rank X não tem Construtor");
    assert.deepEqual([...sys.missingKeys], []);
  });
}

test("Ferramentas do Narrador: aba Rank X com as origens, o formulário e as fichas de Rank X do mundo", async () => {
  reset();
  await Item.create({ type: "origin", name: "Dominion", system: {} });
  const x = cosmic();
  game.actors.set(x.id, x);
  const plain = cosmic({ rankX: { enabled: false } });
  game.actors.set(plain.id, plain);
  assert.ok(view.TOOL_TABS.includes("rankx"));
  const v = view.buildNarratorView({ tab: "rankx", rankx: { name: "Eternidade" } });
  assert.equal(v.isRankX, true);
  assert.equal(v.rankx.name, "Eternidade");
  assert.deepEqual(v.rankx.origins.map((o) => [o.name, o.selected]), [["Dominion", true]]);
  assert.deepEqual(v.rankx.actors.map((a) => a.name), ["Galactus"]);
  assert.equal(v.tabs.find((t) => t.id === "rankx").label, "Rank X");
  const html = await renderTemplate("systems/mmrpg/templates/apps/narrator-tools.hbs", v);
  assert.match(html, /data-action="rankxCreate"/);
  assert.match(html, /name="rankx\.origin"/);
  assert.deepEqual([...sys.missingKeys], []);
});
