/**
 * Cartão de rolagem do chat: Edge e Trouble depois da rolagem, leitura do dado que vale (para o Dano)
 * e o cartão de dano. Tudo em funções puras ou com objetos de mentira: o Foundry de verdade
 * não roda aqui (ver README, "O que os testes NÃO cobrem").
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadSystem } from "./support/load-system.mjs";
import { renderTemplate } from "./support/foundry-stub.mjs";

await loadSystem();

const D = await import("../module/helpers/d616.mjs");
const { applyRetroToRoll, buildDamageCard, computeDamage, isFantasticPool, isSupremePool, poolDice } = await import("../module/documents/chat-message.mjs");

const R = (result, extra = {}) => ({ result, active: true, ...extra });
const M = () => R(1, { count: 6 });

/** Um grupo {d6, dM, d6} de mentira, com as mesmas peças que o código do cartão usa. */
function fakeRoll(first, marvel, second, bonus = 0) {
  const dice = [first, marvel, second].map((results) => ({ results: results.map((r) => ({ ...r })), number: 1, modifiers: [] }));
  const pool = { terms: ["1d6", "1dm", "1d6"], rolls: dice.map((die) => ({ dice: [die], _formula: "1d6" })) };
  const sum = D.summarizeD616(dice).sum;
  return { roll: { _total: sum + bonus, _formula: `{1d6,1dm,1d6} + ${bonus}`, formula: `{1d6,1dm,1d6} + ${bonus}` }, pool, dice };
}

/* -------------------------------------------- */
/*  Edge e Trouble: qual resultado fica         */
/* -------------------------------------------- */

test("Edge fica com o maior resultado e Trouble com o menor", () => {
  assert.equal(D.chooseRetro("edge", 3, 5), "rolled");
  assert.equal(D.chooseRetro("edge", 5, 3), "current");
  assert.equal(D.chooseRetro("trouble", 5, 3), "rolled");
  assert.equal(D.chooseRetro("trouble", 3, 5), "current");
  assert.equal(D.chooseRetro("edge", 4, 4), "current", "empate fica com o que já estava");
  assert.equal(D.chooseRetro("trouble", 4, 4), "current");
});

test("no dado Marvel o M é o melhor resultado: Edge nunca troca o M por um 6 comum", () => {
  const marvel = { marvel: true };
  assert.equal(D.chooseRetro("edge", 1, 6, marvel), "current", "antes o 6 novo apagava o Fantástico");
  assert.equal(D.chooseRetro("edge", 6, 1, marvel), "rolled");
  assert.equal(D.chooseRetro("edge", 1, 5, marvel), "current");
  assert.equal(D.chooseRetro("trouble", 1, 6, marvel), "rolled", "Trouble tira o Fantástico");
  assert.equal(D.chooseRetro("trouble", 6, 1, marvel), "current");
  assert.equal(D.chooseRetro("trouble", 1, 1, marvel), "current");
  // Num d6 comum o 1 é só o pior resultado.
  assert.equal(D.chooseRetro("edge", 1, 2), "rolled");
  assert.equal(D.chooseRetro("trouble", 2, 1), "rolled");
});

test("applyRetro deixa um resultado ativo e um descartado e diz quanto o total muda", () => {
  const edge = D.applyRetro([R(3)], "edge", 5);
  assert.equal(edge.kept, "rolled");
  assert.deepEqual(edge.results, [{ result: 3, active: false, discarded: true }, { result: 5, active: true }]);
  assert.deepEqual([edge.before, edge.after, edge.delta], [3, 5, 2]);

  const trouble = D.applyRetro([R(3)], "trouble", 5);
  assert.equal(trouble.kept, "current");
  assert.deepEqual(trouble.results, [{ result: 3, active: true }, { result: 5, active: false, discarded: true }]);
  assert.equal(trouble.delta, 0);
});

test("applyRetro no dado Marvel: o M conta 6 e guarda o count", () => {
  const fromM = D.applyRetro([M()], "trouble", 4, { marvel: true });
  assert.equal(fromM.kept, "rolled");
  assert.deepEqual([fromM.before, fromM.after, fromM.delta], [6, 4, -2]);
  assert.equal(D.summarizeD616([{ results: [R(2)] }, { results: fromM.results }, { results: [R(2)] }]).fantastic, false);

  const toM = D.applyRetro([R(2)], "edge", 1, { marvel: true });
  assert.equal(toM.kept, "rolled");
  assert.deepEqual(toM.results.at(-1), { result: 1, active: true, count: 6 });
  assert.deepEqual([toM.before, toM.after, toM.delta], [2, 6, 4]);
});

test("cada dado só recebe Edge ou Trouble uma vez", () => {
  const once = D.applyRetro([R(3)], "edge", 5).results;
  assert.equal(D.retroUsed(once), true);
  assert.equal(D.retroUsed([R(3)]), false);
  assert.throws(() => D.applyRetro(once, "trouble", 2), /já recebeu/);
  assert.throws(() => D.applyRetro([R(3)], "sorte", 2), /desconhecida/);
  assert.throws(() => D.applyRetro([], "edge", 2), /não foi rolado/);
});

test("applyRetro não altera a lista original", () => {
  const original = [R(3)];
  D.applyRetro(original, "edge", 6);
  assert.deepEqual(original, [R(3)]);
});

/* -------------------------------------------- */
/*  O que vale na rolagem                       */
/* -------------------------------------------- */

test("activeResult pega o resultado ativo e ignora os descartados", () => {
  assert.equal(D.activeResult([{ result: 2, active: false, discarded: true }, R(5)]).result, 5);
  assert.equal(D.activeResult([R(2), { result: 6, active: false, discarded: true }]).result, 2);
  assert.equal(D.activeResult([]), null);
  assert.equal(D.activeResult(undefined), null);
});

test("summarizeD616: valores, Fantástico e Fantástico Supremo", () => {
  const dice = (a, m, b) => [{ results: [R(a)] }, { results: [m] }, { results: [R(b)] }];
  assert.deepEqual(D.summarizeD616(dice(4, R(5), 3)), { values: [4, 5, 3], marvelValue: 5, fantastic: false, supreme: false, sum: 12 });
  const fantastic = D.summarizeD616(dice(4, M(), 3));
  assert.equal(fantastic.fantastic, true);
  assert.equal(fantastic.marvelValue, 6);
  assert.equal(fantastic.supreme, false);
  assert.equal(D.summarizeD616(dice(6, M(), 6)).supreme, true);
});

test("depois do Edge no dado Marvel, o dano lê o dado novo (antes o botão Dano não funcionava)", () => {
  const { roll, pool, dice } = fakeRoll([R(4)], [R(2)], [R(3)], 1);
  applyRetroToRoll(roll, pool, 1, "edge", 6);
  const after = D.summarizeD616(poolDice(pool));
  assert.equal(after.marvelValue, 6);
  assert.equal(after.fantastic, false);
  assert.equal(dice[1].results.length, 2);
  assert.equal(roll._total, 4 + 6 + 3 + 1);
});

test("Fantástico por Edge no dado Marvel é visto pelo cartão", () => {
  const { roll, pool } = fakeRoll([R(6)], [R(3)], [R(6)]);
  assert.equal(isFantasticPool(pool), false);
  applyRetroToRoll(roll, pool, 1, "edge", 1);
  assert.equal(isFantasticPool(pool), true);
  assert.equal(isSupremePool(pool), true, "6, M, 6");
  assert.equal(roll._total, 6 + 6 + 6);
});

test("Trouble num d6 que estava com 6 deixa o Fantástico Supremo de fora", () => {
  const { roll, pool } = fakeRoll([R(6)], [M()], [R(6)]);
  assert.equal(isSupremePool(pool), true);
  applyRetroToRoll(roll, pool, 0, "trouble", 2);
  assert.equal(isSupremePool(pool), false);
  assert.equal(isFantasticPool(pool), true);
  assert.equal(roll._total, 18 - 4);
});

/* -------------------------------------------- */
/*  Edge e Trouble na rolagem                   */
/* -------------------------------------------- */

test("applyRetroToRoll muda os resultados, a fórmula, o dado e o total", () => {
  const { roll, pool, dice } = fakeRoll([R(3)], [R(5)], [R(4)], 2);
  const out = applyRetroToRoll(roll, pool, 0, "edge", 5);
  assert.equal(out.delta, 2);
  assert.equal(roll._total, 3 + 5 + 4 + 2 + 2);
  assert.equal(roll._formula, "{2d6kh,1dm,1d6} + 2");
  assert.deepEqual(pool.terms, ["2d6kh", "1dm", "1d6"]);
  assert.equal(dice[0].number, 2);
  assert.deepEqual(dice[0].modifiers, ["kh"]);
  assert.deepEqual(dice[0].results, [{ result: 3, active: false, discarded: true }, { result: 5, active: true }]);
  assert.equal(D.retroKind(dice[0].modifiers), "edge");
});

test("Trouble no dado Marvel escreve 2dmkl e mantém o pior", () => {
  const { roll, pool, dice } = fakeRoll([R(4)], [R(5)], [R(4)]);
  applyRetroToRoll(roll, pool, 1, "trouble", 2);
  assert.equal(roll._formula, "{1d6,2dmkl,1d6} + 0");
  assert.equal(roll._total, 4 + 2 + 4);
  assert.equal(D.retroKind(dice[1].modifiers), "trouble");
});

test("applyRetroToRoll recusa um dado que já recebeu Edge ou Trouble", () => {
  const { roll, pool } = fakeRoll([R(3)], [R(5)], [R(4)]);
  applyRetroToRoll(roll, pool, 2, "edge", 6);
  const total = roll._total;
  assert.throws(() => applyRetroToRoll(roll, pool, 2, "trouble", 1), /já recebeu/);
  assert.equal(roll._total, total, "o total não muda numa recusa");
});

test("rewriteFormula troca só o dado pedido", () => {
  assert.equal(D.rewriteFormula("{1d6,1dm,1d6}+3", 0, "edge"), "{2d6kh,1dm,1d6}+3");
  assert.equal(D.rewriteFormula("({1d6, 1dm, 1d6}) + 3", 2, "trouble"), "({1d6, 1dm, 2d6kl}) + 3");
  assert.equal(D.rewriteFormula("{1d6,1dm,1d6}+3", 1, "edge"), "{1d6,2dmkh,1d6}+3");
  assert.equal(D.rewriteFormula("1d20", 0, "edge"), "1d20");
});

/* -------------------------------------------- */
/*  Dano                                        */
/* -------------------------------------------- */

test("a Redução de Dano que deixa o multiplicador abaixo de 1 anula o dano, mesmo com atributo alto", () => {
  assert.equal(computeDamage({ marvelValue: 2, multiplier: 2, reduction: 4, abilityScore: 8 }).dmg, 0);
  assert.equal(computeDamage({ marvelValue: 6, multiplier: 3, reduction: 3, abilityScore: 8, fantastic: true }).dmg, 0);
  assert.equal(computeDamage({ marvelValue: 6, multiplier: 3, reduction: 2, abilityScore: 1 }).dmg, 7);
});

/** O Handlebars escreve "=" como &#x3D;: o navegador mostra igual, o teste compara o texto que se lê. */
const text = (html) => html.replaceAll("&#x3D;", "=");

const base = { attackerName: "Herói", abilityName: "Corpo a Corpo", abilityScore: 4, typeName: "Saúde", damageType: "health", multiplier: 3 };

test("cartão de dano sem alvo mostra o dano e a conta", () => {
  const html = text(buildDamageCard({ ...base, marvelValue: 5, fantastic: false }));
  assert.match(html, /<span class="mm-damage-amount">19<\/span>/);
  assert.match(html, /Dado Marvel 5 × 3 \+ Corpo a Corpo 4 = 19/);
  assert.match(html, /data-amount="19"/);
  assert.match(html, /data-uuid=""/);
  assert.doesNotMatch(html, /mm-damage-badge/);
});

test("cartão de dano mostra a Redução de Dano e o dobro do Fantástico", () => {
  const html = text(buildDamageCard({ ...base, marvelValue: 6, fantastic: true, targets: [{ uuid: "Actor.abc", name: "Capanga <b>", reduction: 1 }] }));
  assert.match(html, /Dado Marvel 6 × 2 \(multiplicador 3 − Redução de Dano 1\) \+ Corpo a Corpo 4 = 16/);
  assert.match(html, /Fantástico dobra o dano: 16 × 2 = 32/);
  assert.match(html, /<span class="mm-damage-amount">32<\/span>/);
  assert.match(html, /Fantástico ×2/);
  assert.match(html, /data-uuid="Actor.abc"/);
  assert.match(html, /Capanga &lt;b&gt;/, "o nome do alvo é escapado");
});

test("cartão de dano sem dano explica e não oferece o botão Aplicar", () => {
  const html = buildDamageCard({ ...base, abilityScore: 8, multiplier: 2, marvelValue: 2, fantastic: false, targets: [{ uuid: "a", name: "Tanque", reduction: 4 }] });
  assert.match(html, /mm-damage-row -none/);
  assert.match(html, /não causa dano/);
  assert.doesNotMatch(html, /mm-apply-damage/);
});

test("um bloco por alvo", () => {
  const html = buildDamageCard({ ...base, marvelValue: 3, fantastic: false, targets: [{ uuid: "a", name: "A", reduction: 0 }, { uuid: "b", name: "B", reduction: 3 }] });
  assert.equal((html.match(/class="mm-damage-row/g) ?? []).length, 2);
});

/* -------------------------------------------- */
/*  Modelos                                     */
/* -------------------------------------------- */

test("o cartão de rolagem tem total, botão de Dano e, por dado, os botões Edge e Trouble", async () => {
  const tooltip = await renderTemplate("systems/mmrpg/templates/chat/roll-breakdown.hbs", {
    parts: [0, 1, 2].map(() => ({ rolls: [{ result: 4, classes: "die d6" }] })),
  });
  assert.equal((tooltip.match(/class="tooltip-part mm-die"/g) ?? []).length, 3);
  assert.equal((tooltip.match(/data-retro-action="edge"/g) ?? []).length, 3);
  assert.equal((tooltip.match(/data-retro-action="trouble"/g) ?? []).length, 3);
  for (const i of [0, 1, 2]) assert.match(tooltip, new RegExp(`data-index="${i}"`));
  assert.match(tooltip, /data-die-index="2"/);

  const card = await renderTemplate("systems/mmrpg/templates/dice/roll.hbs", { formula: "{1d6,1dm,1d6} + 2", total: 14, tooltip });
  assert.match(card, /class="dice-total" title="\{1d6,1dm,1d6\} \+ 2"/);
  assert.match(card, /<span class="mm-total-value">14<\/span>/);
  assert.match(card, /<button type="button" class="damage"/);
  assert.match(card, /class="mm-roll-foot"/);
});

test("os textos novos do cartão existem nos dois idiomas", async () => {
  const fs = await import("node:fs");
  const read = (lang) => JSON.parse(fs.readFileSync(new URL(`../lang/${lang}.json`, import.meta.url), "utf8")).MARVEL_MULTIVERSE;
  for (const lang of ["pt-BR", "en"]) {
    const l = read(lang);
    for (const key of ["to", "badgeFantastic", "calc", "calcReduced", "calcFantastic", "calcBlocked", "apply", "noTarget"]) assert.ok(l.Damage[key], `${lang}: Damage.${key}`);
    for (const key of ["noRollActor", "noMarvelDie", "retroUsed", "retroNotYours", "chatActionFailed"]) assert.ok(l.Warn[key], `${lang}: Warn.${key}`);
    for (const key of ["total", "edgeApplied", "troubleApplied"]) assert.ok(l.Roll[key], `${lang}: Roll.${key}`);
  }
});
