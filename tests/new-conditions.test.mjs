/**
 * Condições novas (v1.13.0): Adormecido, Corroendo, Exausto, Assustado, Infectado e Envenenado
 * (Spider-Verse, X-Men e Avengers). Regras em números, custo de Foco do Exausto, descanso,
 * aviso de início de turno, ficha e textos nos dois idiomas.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { loadSystem } from "./support/load-system.mjs";
import { ChatMessage, renderTemplate } from "./support/foundry-stub.mjs";
import { FakeElement, makeRoot, eventOn } from "./support/fake-dom.mjs";
import { accessibilityProblems, elementsOf, parseHtml } from "./support/html.mjs";

const sys = await loadSystem();
const R = await import("../module/helpers/rules.mjs");
const V = await import("../module/helpers/vitals.mjs");
const data = await import("../module/helpers/sheet-data.mjs");
const { MarvelMultiverseCharacterSheet } = sys.sheets;

const lang = (name) => JSON.parse(fs.readFileSync(new URL(`../lang/${name}.json`, import.meta.url), "utf8")).MARVEL_MULTIVERSE;
const NEW = ["asleep", "corroding", "exhausted", "frightened", "infected", "poisoned"];

/** Personagem de Rank 4 (limite de gasto de Foco 20; Saúde máxima 90 e Foco máximo 120), com Foco de sobra. */
function hero(system = {}, items = []) {
  return new CONFIG.Actor.documentClass({
    name: "Aranha de Teste",
    type: "character",
    system: {
      attributes: { rank: { value: 4 } },
      abilities: { mle: { value: 4 }, agl: { value: 5 }, res: { value: 3 }, vig: { value: 4 }, ego: { value: 1 }, log: { value: 2 } },
      health: { value: 80 },
      focus: { value: 100 },
      karma: { value: 4 },
      ...system,
    },
    items,
  });
}

function reset() {
  game.items.clear();
  ChatMessage.created.length = 0;
  sys.notices.warn.length = 0;
  sys.notices.info.length = 0;
  sys.notices.error.length = 0;
  delete globalThis.prompt;
}

const settle = () => new Promise((r) => setTimeout(r, 5));

/** O texto de um nó da árvore de `parseHtml`. */
const textOf = (node) => (node.text ?? "") + (node.children ?? []).map(textOf).join("");

/* -------------------------------------------- */
/*  Regras em números                           */
/* -------------------------------------------- */

test("as seis condições novas existem, cada uma com ícone próprio", () => {
  for (const id of NEW) {
    assert.ok(R.CONDITIONS[id], id);
    assert.match(R.CONDITIONS[id].img, /^icons\/svg\/[a-z-]+\.svg$/, id);
  }
  assert.equal(R.statusEffectDefs().filter((s) => NEW.includes(s.id)).length, 6);
});

test("Adormecido: sem ações, sem movimento e todas as defesas em 10", () => {
  const e = R.conditionEffects(["asleep"]);
  assert.equal(e.noActions, true);
  assert.equal(e.speed, "zero");
  assert.equal(e.defenseTo10, true);
  assert.equal(e.disadvantage, false, "não há Desvantagem: simplesmente não age");
});

test("Exausto: Desvantagem em todas as ações e nenhum outro efeito de velocidade ou defesa", () => {
  const e = R.conditionEffects(["exhausted"]);
  assert.equal(e.disadvantage, true);
  assert.deepEqual(e.disadvantageFrom, ["exhausted"]);
  assert.equal(e.noActions, false);
  assert.equal(e.speed, "normal");
  assert.equal(e.defenseTo10, false);
});

test("Corroendo tira 5 de Saúde por turno e soma com Em Chamas e Sangrando; a Redução de Dano protege 5 por nível no total", () => {
  assert.deepEqual(R.turnEndDamage(["corroding"]), { amount: 5, raw: 5, causes: ["corroding"] });
  assert.equal(R.turnEndDamage(["ablaze", "corroding"]).amount, 10, "exemplo do livro: Em Chamas + Corroendo = 10");
  assert.equal(R.turnEndDamage(["ablaze", "corroding"], 1).amount, 5, "Sturdy 1 protege 5 por turno, os outros 5 passam");
  assert.equal(R.turnEndDamage(["ablaze", "bleeding", "corroding"], 2).amount, 5);
  assert.equal(R.turnEndDamage(["corroding"], 1).amount, 0);
  // A mesma condição não soma duas vezes.
  assert.equal(R.turnEndDamage(["corroding", "corroding"]).amount, 5);
});

test("Envenenado, Infectado e Assustado não tiram Saúde sozinhos no fim do turno", () => {
  assert.equal(R.turnEndDamage(["poisoned", "infected", "frightened", "exhausted", "asleep"]).amount, 0);
});

test("os testes das condições: Assustado Ego NA 13, Infectado Resilience NA 12, Envenenado Resilience NA 18 no início do turno", () => {
  assert.deepEqual(R.CONDITIONS.frightened.check, { ability: "ego", tn: 13 });
  assert.deepEqual(R.CONDITIONS.infected.check, { ability: "res", tn: 12 });
  assert.deepEqual(R.CONDITIONS.poisoned.check, { ability: "res", tn: 18, when: "turnStart" });
  assert.deepEqual(V.turnStartChecks(["poisoned", "infected", "frightened"]), [{ id: "poisoned", ability: "res", tn: 18 }]);
  assert.deepEqual(V.turnStartChecks(["infected", "ablaze"]), []);
  assert.deepEqual(V.turnStartChecks([]), []);
});

/* -------------------------------------------- */
/*  Exausto: nível e Foco                       */
/* -------------------------------------------- */

test("o nível de Exausto: 0 sem a condição, no mínimo 1 com ela, e o acréscimo de Foco é 5 por nível", () => {
  assert.equal(R.exhaustionLevel([], 3), 0, "o número gravado não vale sem a condição");
  assert.equal(R.exhaustionLevel(["exhausted"], 0), 1, "ligada pelo ícone do token: nível 1");
  assert.equal(R.exhaustionLevel(["exhausted"], 3), 3);
  assert.equal(R.exhaustionLevel(["exhausted"], 99), R.EXHAUSTION_MAX);
  assert.equal(R.exhaustionLevel(["exhausted"], -4), 1);
  assert.equal(R.focusSurcharge([], 3), 0);
  assert.equal(R.focusSurcharge(["exhausted"], 0), 5);
  assert.equal(R.focusSurcharge(["exhausted"], 3), 15, "72 horas acordado: +15");
});

test("o limite de gasto vale para o custo do poder, e o acréscimo do Exausto só conta no piso do Foco", () => {
  // Exemplo do livro: limite 20, Webtrapping custa 10 e vira 25.
  assert.deepEqual(R.canSpendFocus({ amount: 10, extra: 15, rank: 4, current: 100 }), { ok: true, limit: 20 });
  assert.equal(R.canSpendFocus({ amount: 21, extra: 0, rank: 4, current: 100 }).reason, "limit");
  assert.equal(R.canSpendFocus({ amount: 21, extra: 15, rank: 4, current: 100 }).reason, "limit", "o acréscimo não abre exceção para o custo base");
  // Piso: nunca deixa o Foco abaixo de 1, contando o acréscimo.
  assert.equal(R.canSpendFocus({ amount: 10, extra: 15, rank: 4, current: 25 }).reason, "low");
  assert.equal(R.canSpendFocus({ amount: 10, extra: 15, rank: 4, current: 26 }).ok, true);
  // Sem `extra`, tudo como antes.
  assert.deepEqual(R.canSpendFocus({ amount: 10, rank: 2, current: 30 }), { ok: true, limit: 10 });
});

test("Exausto liga com nível 1 e desliga voltando a 0; o nível também sobe e desce pela ficha", async () => {
  reset();
  const actor = hero();
  await actor.setCondition("exhausted", true);
  assert.equal(actor.system.exhaustion, 1);
  assert.equal(V.actorExhaustion(actor), 1);
  assert.equal(await actor.setExhaustion(3), 3);
  assert.equal(actor.system.exhaustion, 3);
  assert.equal(V.actorFocusSurcharge(actor), 15);
  assert.equal(await actor.setExhaustion(99), R.EXHAUSTION_MAX, "tem teto");
  assert.equal(await actor.setExhaustion(2), 2);
  assert.equal(await actor.setExhaustion(0), 0, "nível 0 desliga a condição");
  assert.ok(!actor.statuses.has("exhausted"));
  assert.equal(actor.system.exhaustion, 0);
  assert.equal(V.actorFocusSurcharge(actor), 0);
  // Pedir um nível com a condição desligada liga sozinha.
  assert.equal(await actor.setExhaustion(2), 2);
  assert.ok(actor.statuses.has("exhausted"));
});

test("Exausto desligado por fora da ficha (ícone do token) zera o nível guardado, e só então", async () => {
  reset();
  const actor = hero();
  await actor.setExhaustion(4);
  assert.equal(await V.clearStaleExhaustion(actor), false, "ainda exausto: nada a limpar");
  assert.equal(actor.system.exhaustion, 4);
  await actor.toggleStatusEffect("exhausted", { active: false });
  assert.equal(actor.system.exhaustion, 4, "o ícone do token não grava nível");
  assert.equal(V.actorExhaustion(actor), 0, "sem a condição o nível guardado não vale");
  assert.equal(await V.clearStaleExhaustion(actor), true);
  assert.equal(actor.system.exhaustion, 0);
  assert.equal(await V.clearStaleExhaustion(actor), false);
});

test("poder com custo de Foco: Exausto soma 5 por nível e ignora o limite por vez", async () => {
  reset();
  const actor = hero(); // limite 20, Foco 100
  const [webtrap] = await actor.createEmbeddedDocuments("Item", [{ name: "Webtrapping", type: "power", system: { focusCost: 10 } }]);
  await actor.setExhaustion(3);
  await webtrap.roll();
  assert.equal(actor.system.focus.value, 100 - 25, "10 + 15");
  assert.equal(sys.notices.warn.length, 0, "25 passa de 20, mas o excesso vem do Exausto");
  const log = actor.system.activityLog.find((h) => h.type === "focus");
  assert.equal(log.delta, -25);
  assert.match(log.text, /Webtrapping/);
  assert.match(log.text, /Exausto \+15/);
});

test("o limite continua valendo para o custo do próprio poder, mesmo exausto", async () => {
  reset();
  const actor = hero();
  const [big] = await actor.createEmbeddedDocuments("Item", [{ name: "Cósmico", type: "power", system: { focusCost: 21 } }]);
  await actor.setExhaustion(1);
  await big.roll();
  assert.equal(actor.system.focus.value, 100, "nada gasto");
  assert.match(sys.notices.warn.at(-1), /21.*20/);
  assert.equal(ChatMessage.created.length, 0);
});

test("exausto, o Foco ainda não pode ficar abaixo de 1 contando o acréscimo", async () => {
  reset();
  const actor = hero({ focus: { value: 25 } });
  const [power] = await actor.createEmbeddedDocuments("Item", [{ name: "Descarga", type: "power", system: { focusCost: 10 } }]);
  await actor.setExhaustion(3); // 10 + 15 = 25: deixaria o Foco em 0
  await power.roll();
  assert.equal(actor.system.focus.value, 25);
  assert.match(sys.notices.warn.at(-1), /25.*abaixo de 1/);
  await actor.update({ "system.focus.value": 26 });
  await power.roll();
  assert.equal(actor.system.focus.value, 1);
});

test("poder de custo variável: o acréscimo vem por cima do valor escolhido", async () => {
  reset();
  const actor = hero();
  const [fly] = await actor.createEmbeddedDocuments("Item", [{ name: "Voo", type: "power", system: { focusCost: 2, focusVariable: true } }]);
  await actor.setExhaustion(2);
  globalThis.prompt = () => "6";
  await fly.roll();
  assert.equal(actor.system.focus.value, 100 - (6 + 10));
});

test("poder sem custo de Foco, e gasto manual de Foco, não levam o acréscimo do Exausto", async () => {
  reset();
  const actor = hero();
  const [free] = await actor.createEmbeddedDocuments("Item", [{ name: "Soco", type: "power", system: { focusCost: 0 } }]);
  await actor.setExhaustion(5);
  await free.roll();
  assert.equal(actor.system.focus.value, 100, "poder sem custo de Foco não custa nada");
  assert.equal(await actor.spendFocus(6), true);
  assert.equal(actor.system.focus.value, 94, "o botão de gastar Foco gasta o que se digitou");
});

test("sem Exausto, o custo do poder é o de sempre", async () => {
  reset();
  const actor = hero();
  const [power] = await actor.createEmbeddedDocuments("Item", [{ name: "Descarga", type: "power", system: { focusCost: 4 } }]);
  await power.roll();
  assert.equal(actor.system.focus.value, 96);
  assert.doesNotMatch(actor.system.activityLog.find((h) => h.type === "focus").text, /Exausto/);
});

test("uma boa noite de sono (8 horas ou mais) acaba com o Exausto; menos que isso, não", async () => {
  reset();
  const actor = hero({ health: { value: 40 } });
  await actor.setExhaustion(3);
  await actor.rest({ sleepHours: 5 });
  assert.ok(actor.statuses.has("exhausted"), "5 horas não bastam");
  assert.equal(actor.system.exhaustion, 3);
  ChatMessage.created.length = 0;
  await actor.rest({ sleepHours: 8 });
  assert.ok(!actor.statuses.has("exhausted"));
  assert.equal(actor.system.exhaustion, 0);
  assert.match(ChatMessage.created.at(-1).content, /A exaustão acabou/);
  // Quem não estava exausto não recebe o aviso.
  ChatMessage.created.length = 0;
  await actor.rest({ sleepHours: 8 });
  assert.doesNotMatch(ChatMessage.created.at(-1).content, /exaustão/);
});

test("descansar acordado (sem dormir) não tira o Exausto", async () => {
  reset();
  const actor = hero({ health: { value: 40 } });
  await actor.setExhaustion(1);
  await actor.rest({ restHours: 12 });
  assert.ok(actor.statuses.has("exhausted"));
});

/* -------------------------------------------- */
/*  Rolagens e avisos                           */
/* -------------------------------------------- */

class FakeRoll {
  static sent = [];
  async toMessage(message, options) {
    FakeRoll.sent.push({ message, options });
  }
}

test("a rolagem de quem está Exausto lembra a Desvantagem no cartão", async () => {
  const original = CONFIG.Dice.MarvelMultiverseRoll;
  CONFIG.Dice.MarvelMultiverseRoll = FakeRoll;
  FakeRoll.sent.length = 0;
  try {
    reset();
    const actor = hero();
    await actor.setCondition("exhausted", true);
    await actor.rollAbility("agl");
    assert.match(FakeRoll.sent.at(-1).message.flavor, /Trouble<\/b>: Exausto/);
  } finally {
    CONFIG.Dice.MarvelMultiverseRoll = original;
  }
});

test("o botão do teste da condição rola o atributo certo contra a NA do livro", async () => {
  reset();
  const actor = hero();
  const calls = [];
  actor.rollAbility = async (key, options) => {
    calls.push({ key, options });
    return null;
  };
  await actor.rollConditionCheck("poisoned");
  await actor.rollConditionCheck("infected");
  await actor.rollConditionCheck("frightened");
  assert.deepEqual(
    calls.map((c) => [c.key, c.options.difficulty, c.options.flavorExtra]),
    [["res", 18, "Envenenado"], ["res", 12, "Infectado"], ["ego", 13, "Assustado"]],
  );
  assert.equal(await actor.rollConditionCheck("ablaze"), null, "condição sem teste não rola nada");
  assert.equal(calls.length, 3);
});

test("no início do turno, o Envenenado ganha um aviso no chat com o teste e a NA; os outros não", async () => {
  reset();
  const actor = hero();
  assert.equal(await V.announceTurnStart(actor), 0);
  await actor.setCondition("infected", true);
  await actor.setCondition("exhausted", true);
  assert.equal(await V.announceTurnStart(actor), 0, "Infectado e Exausto não pedem teste no início do turno");
  assert.equal(ChatMessage.created.length, 0);

  await actor.setCondition("poisoned", true);
  assert.equal(await V.announceTurnStart(actor), 1);
  assert.equal(ChatMessage.created.length, 1);
  const text = ChatMessage.created[0].content;
  assert.match(text, /Aranha de Teste/);
  assert.match(text, /Envenenado/);
  assert.match(text, /Resilience/);
  assert.match(text, /NA 18/);
});

test("o nome do personagem no aviso de turno é escapado", async () => {
  reset();
  const actor = hero();
  actor.name = "<img src=x onerror=alert(1)>";
  await actor.setCondition("poisoned", true);
  await V.announceTurnStart(actor);
  assert.doesNotMatch(ChatMessage.created[0].content, /<img/);
});

/* -------------------------------------------- */
/*  Ficha                                       */
/* -------------------------------------------- */

test("a aba Condições mostra o botão de teste das três condições que pedem um, com a NA", async () => {
  reset();
  const actor = hero();
  const rows = data.conditionRows(actor);
  assert.equal(rows.length, 20);
  const check = (id) => rows.find((r) => r.id === id).check;
  assert.match(check("poisoned").label, /Resilience.*NA 18/);
  assert.match(check("infected").label, /Resilience.*NA 12/);
  assert.match(check("frightened").label, /Ego.*NA 13/);
  assert.equal(check("ablaze"), null);
  assert.equal(check("asleep"), null);
  assert.equal(check("corroding"), null);
});

test("o nível do Exausto aparece só com a condição ligada, com o acréscimo de Foco", async () => {
  reset();
  const actor = hero();
  const row = () => data.conditionRows(actor).find((r) => r.id === "exhausted");
  assert.equal(row().level, undefined);
  assert.equal(data.exhaustionNote(actor), "");
  await actor.setExhaustion(2);
  assert.equal(row().level, 2);
  assert.match(row().levelLabel, /Nível 2.*\+10/);
  assert.equal(row().canLevelUp, true);
  assert.match(data.exhaustionNote(actor), /Exausto \(nível 2\).*\+10/);
  await actor.setExhaustion(R.EXHAUSTION_MAX);
  assert.equal(row().canLevelUp, false, "no teto, sem botão de subir");
});

async function renderConditions(actor) {
  const sheet = new MarvelMultiverseCharacterSheet(actor);
  const html = await renderTemplate(sheet.template, sheet.getData());
  return { sheet, html, root: parseHtml(html) };
}

test("a ficha mostra os botões de teste e o nível do Exausto, sem texto vazando e acessível", async () => {
  reset();
  const actor = hero();
  await actor.setExhaustion(2);
  await actor.setCondition("poisoned", true);
  const { html, root } = await renderConditions(actor);

  assert.equal(sys.missingKeys.size, 0, [...sys.missingKeys].join(", "));
  assert.ok(!html.includes("MARVEL_MULTIVERSE."), "sem chave de idioma à mostra");
  assert.ok(!/undefined|\[object/.test(html));
  assert.equal((html.match(/class="mm-condition-toggle"/g) ?? []).length, 20);
  assert.equal((html.match(/class="mm-condition-check"/g) ?? []).length, 3);
  assert.match(html, /mm-condition -on" data-condition="exhausted"/);
  assert.match(html, /mm-condition -on" data-condition="poisoned"/);
  assert.match(html, /mm-condition-level-value[^>]*>Nível 2/);
  assert.equal((html.match(/class="mm-condition-level"/g) ?? []).length, 2, "um botão para baixar e um para subir");
  assert.match(html, /mm-exhausted-note[^>]*>Exausto \(nível 2\)/);
  assert.deepEqual(accessibilityProblems(html), []);
  // Todo botão novo tem nome para o leitor de tela.
  const buttons = elementsOf(root).filter((e) => e.tag === "button" && /mm-condition-(check|level)\b/.test(e.attrs.class ?? ""));
  assert.equal(buttons.length, 5);
  for (const el of buttons) assert.ok(el.attrs["aria-label"] || textOf(el).trim(), `botão sem nome: ${el.attrs.class}`);
});

test("no nível máximo de Exausto a ficha só mostra o botão de baixar", async () => {
  reset();
  const actor = hero();
  await actor.setExhaustion(R.EXHAUSTION_MAX);
  const { html } = await renderConditions(actor);
  assert.equal((html.match(/class="mm-condition-level"/g) ?? []).length, 1);
  assert.match(html, /data-step="-1"/);
  assert.doesNotMatch(html, /data-step="1"/);
});

test("sem Exausto ligado, a ficha não mostra o nível nem o aviso", async () => {
  reset();
  const { html } = await renderConditions(hero());
  assert.doesNotMatch(html, /mm-condition-level/);
  assert.doesNotMatch(html, /mm-exhausted-note/);
});

test("clicar no botão de teste e nos de nível chama a rolagem e muda o nível", async () => {
  reset();
  const actor = hero();
  await actor.setExhaustion(2);
  const calls = [];
  actor.rollAbility = async (key, options) => calls.push([key, options.difficulty]);
  const sheet = new MarvelMultiverseCharacterSheet(actor);
  const root = makeRoot();
  sheet.activateListeners(root);
  const click = (el) => root.fire("click", eventOn(el));
  const make = (classes, dataset) => {
    const el = new FakeElement({ tag: "button", classes, dataset });
    el.closest = (sel) => (el.matches(sel) ? el : null);
    return el;
  };

  click(make(["mm-condition-check"], { condition: "poisoned" }));
  await settle();
  assert.deepEqual(calls, [["res", 18]]);

  click(make(["mm-condition-level"], { condition: "exhausted", step: "1" }));
  await settle();
  assert.equal(actor.system.exhaustion, 3);
  click(make(["mm-condition-level"], { condition: "exhausted", step: "-1" }));
  await settle();
  click(make(["mm-condition-level"], { condition: "exhausted", step: "-1" }));
  await settle();
  assert.equal(actor.system.exhaustion, 1);
  click(make(["mm-condition-level"], { condition: "exhausted", step: "-1" }));
  await settle();
  assert.ok(!actor.statuses.has("exhausted"), "baixar do nível 1 desliga a condição");
});

/* -------------------------------------------- */
/*  Fim de turno e idiomas                      */
/* -------------------------------------------- */

test("Corroendo e Em Chamas tiram 10 de Saúde no fim do turno; Sturdy 1 deixa passar 5", async () => {
  reset();
  game.settings.values.turnEndDamage = true;
  const actor = hero();
  await actor.setCondition("ablaze", true);
  await actor.setCondition("corroding", true);
  assert.equal(await V.applyTurnEndDamage(actor), 10);
  assert.equal(actor.system.health.value, 70);
  assert.match(actor.system.activityLog.findLast((h) => h.type === "damage").text, /Em Chamas, Corroendo/);

  const tough = hero({ healthDamageReduction: 1 });
  await tough.setCondition("ablaze", true);
  await tough.setCondition("corroding", true);
  assert.equal(await V.applyTurnEndDamage(tough), 5);
});

test("as condições novas têm nome e texto nos dois idiomas, com os números do livro", () => {
  for (const code of ["pt-BR", "en"]) {
    const L = lang(code);
    for (const id of NEW) {
      assert.ok(L.Condition[id]?.name?.length > 2, `${code}: ${id}.name`);
      assert.ok(L.Condition[id]?.text?.length > 60, `${code}: ${id}.text`);
    }
    for (const key of ["Check", "Level", "LevelUp", "LevelDown", "TurnStart"]) assert.ok(L.Conditions[key], `${code}: Conditions.${key}`);
    assert.ok(L.Combat.ExhaustedNote);
    assert.ok(L.Vitals.exhaustedExtra && L.Vitals.exhaustedEnded);
  }
  const pt = lang("pt-BR").Condition;
  assert.deepEqual(NEW.map((id) => pt[id].name), ["Adormecido", "Corroendo", "Exausto", "Assustado", "Infectado", "Envenenado"]);
  assert.match(pt.corroding.text, /5 de Saúde/);
  assert.match(pt.exhausted.text, /\+5 por nível/);
  assert.match(pt.exhausted.text, /ignora o limite/);
  assert.match(pt.exhausted.text, /boa noite de sono/);
  assert.match(pt.asleep.text, /defesas ficam em 10/);
  assert.match(pt.asleep.text, /corpo a corpo acertam sozinhos/);
  assert.match(pt.frightened.text, /NA 13/);
  assert.match(pt.infected.text, /NA 12/);
  assert.match(pt.poisoned.text, /NA 18/);
  assert.match(pt.poisoned.text, /perde 1 de Saúde/);
  const en = lang("en").Condition;
  assert.match(en.corroding.text, /5 Health/);
  assert.match(en.exhausted.text, /\+5 per level/);
  assert.match(en.asleep.text, /defenses are 10/);
  assert.match(en.frightened.text, /TN 13/);
  assert.match(en.infected.text, /TN 12/);
  assert.match(en.poisoned.text, /TN 18/);
});

test("a configuração do fim de turno cita Corroendo nos dois idiomas", () => {
  assert.match(lang("pt-BR").Settings.turnEndDamage.hint, /Corroendo/);
  assert.match(lang("en").Settings.turnEndDamage.hint, /Corroding/);
});
