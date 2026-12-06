/**
 * Desarmar: atributos aceitos, a conta dos Troubles, o que impede a ação e o que acontece com o objeto. Só as regras puras.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { DISARM_ABILITIES, disarmBlock, disarmOutcome, disarmTroubles, normalizeDisarmAbility } from "../module/helpers/disarm.mjs";

test("a ação aceita só Corpo a Corpo e Agilidade", () => {
  assert.deepEqual([...DISARM_ABILITIES], ["mle", "agl"]);
  assert.equal(normalizeDisarmAbility("agl"), "agl");
  assert.equal(normalizeDisarmAbility("mle"), "mle");
  for (const bad of ["ego", "log", "res", "", undefined, null, "AGL"]) assert.equal(normalizeDisarmAbility(bad), "mle", String(bad));
});

test("Trouble: um de base, nenhum se quem desarma já agarrou o alvo, e um a mais se outro agarrou", () => {
  assert.equal(disarmTroubles(), 1);
  assert.equal(disarmTroubles({}), 1);
  assert.equal(disarmTroubles({ grabbedByAttacker: true }), 0);
  assert.equal(disarmTroubles({ grabbedByOther: true }), 2, "o Trouble soma com o de atacar quem está preso");
  assert.equal(disarmTroubles({ grabbedByAttacker: true, grabbedByOther: true }), 1, "o do agarrão sai, o do outro agarrão fica");
  assert.equal(disarmTroubles({ grabbedByAttacker: false, grabbedByOther: false }), 1);
});

test("arma presa ao corpo e arma montada não podem ser desarmadas", () => {
  assert.equal(disarmBlock({ attached: true }), "attached");
  assert.equal(disarmBlock({ mounted: true }), "mounted");
  assert.equal(disarmBlock({ attached: true, mounted: true }), "attached", "preso ao corpo é o motivo mais forte");
  assert.equal(disarmBlock({}), null);
  assert.equal(disarmBlock(), null);
});

test("errou: nada acontece, mesmo com Fantástico", () => {
  for (const fantastic of [false, true]) {
    assert.deepEqual(disarmOutcome({ hit: false, fantastic, ability: "mle" }), { hit: false, effect: "none", take: false, protectedByIconic: false });
  }
});

test("acertou sem Fantástico: o alvo larga o item", () => {
  assert.deepEqual(disarmOutcome({ hit: true, fantastic: false, ability: "mle" }), { hit: true, effect: "drop", take: false, protectedByIconic: false });
  assert.deepEqual(disarmOutcome({ hit: true, fantastic: false, ability: "agl" }), { hit: true, effect: "drop", take: false, protectedByIconic: false });
});

test("Fantástico: o item é destruído; no corpo a corpo, dá para pegar em vez de destruir", () => {
  assert.deepEqual(disarmOutcome({ hit: true, fantastic: true, ability: "mle" }), { hit: true, effect: "destroy", take: true, protectedByIconic: false });
  assert.deepEqual(disarmOutcome({ hit: true, fantastic: true, ability: "agl" }), { hit: true, effect: "destroy", take: false, protectedByIconic: false }, "Agilidade não pega o item");
});

test("item icônico não é destruído: o Fantástico só o faz cair (e o corpo a corpo ainda pode pegá-lo)", () => {
  assert.deepEqual(disarmOutcome({ hit: true, fantastic: true, ability: "mle", iconic: true }), { hit: true, effect: "drop", take: true, protectedByIconic: true });
  assert.deepEqual(disarmOutcome({ hit: true, fantastic: true, ability: "agl", iconic: true }), { hit: true, effect: "drop", take: false, protectedByIconic: true });
  assert.equal(disarmOutcome({ hit: true, fantastic: false, ability: "mle", iconic: true }).protectedByIconic, false, "sem Fantástico não havia o que proteger");
});

test("sem alvo marcado (acerto desconhecido) o resultado vale 'se acertar'", () => {
  assert.deepEqual(disarmOutcome({ hit: null, fantastic: false, ability: "mle" }), { hit: null, effect: "drop", take: false, protectedByIconic: false });
  assert.deepEqual(disarmOutcome({ hit: undefined, fantastic: true, ability: "mle" }), { hit: null, effect: "destroy", take: true, protectedByIconic: false });
  assert.equal(disarmOutcome({ fantastic: false, ability: "agl" }).hit, null);
});

test("o texto do cartão para cada resultado, e todos estão na lista que o validador confere", async () => {
  const { DISARM_OUTCOME_KEYS, disarmOutcomeKey } = await import("../module/helpers/disarm.mjs");
  const key = (input) => disarmOutcomeKey(disarmOutcome(input), input.fantastic);
  assert.equal(key({ hit: false, fantastic: true, ability: "mle" }), "miss");
  assert.equal(key({ hit: true, fantastic: false, ability: "mle" }), "drop");
  assert.equal(key({ hit: null, fantastic: false, ability: "agl", iconic: true }), "drop", "sem Fantástico o icônico só cai, como qualquer item");
  assert.equal(key({ hit: true, fantastic: true, ability: "agl" }), "destroy");
  assert.equal(key({ hit: true, fantastic: true, ability: "mle" }), "destroyOrTake");
  assert.equal(key({ hit: true, fantastic: true, ability: "agl", iconic: true }), "iconicDrop");
  assert.equal(key({ hit: true, fantastic: true, ability: "mle", iconic: true }), "iconicTake");
  const seen = new Set();
  for (const hit of [true, false, null]) {
    for (const fantastic of [true, false]) {
      for (const ability of ["mle", "agl"]) {
        for (const iconic of [true, false]) seen.add(key({ hit, fantastic, ability, iconic }));
      }
    }
  }
  assert.deepEqual([...seen].sort(), [...DISARM_OUTCOME_KEYS].sort(), "cada resultado possível tem texto, e não sobra texto sem uso");
});
