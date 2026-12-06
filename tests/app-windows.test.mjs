/**
 * As janelas ApplicationV2 do sistema (Construtor, Ferramentas do Narrador, Manobra de Equipe) abrem numa
 * ApplicationV2 simulada fiel ao Foundry: propriedades só de leitura, ações reservadas e "uma parte, um elemento".
 * Foi o que faltou na 1.14.0: `this.state = ...` quebrava o construtor das janelas e nada abria.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { loadSystem } from "./support/load-system.mjs";
import { ROOT } from "./support/foundry-stub.mjs";
import { FakeApplicationV2, RESERVED_ACTIONS, clickAction, renderParts, withApplications } from "./support/fake-app-v2.mjs";
import { accessibilityProblems, balanceProblems, leakedText } from "./support/html.mjs";

const sys = await loadSystem();
const levelup = await import("../module/helpers/levelup-app.mjs");
const narrator = await import("../module/helpers/narrator-tools-app.mjs");
const maneuver = await import("../module/helpers/team-maneuver-app.mjs");

function freshActor() {
  const actor = new CONFIG.Actor.documentClass({ name: "Novata", type: "character" });
  game.actors.set(actor.id, actor);
  return actor;
}

/** As janelas, abertas como o jogador abre. */
const WINDOWS = {
  construtor: (actor) => levelup.openLevelUp(actor),
  narrador: () => narrator.openNarratorTools({ tab: "plot" }),
  manobra: (actor) => maneuver.openTeamManeuver({ actor }),
};

/**
 * Os `data-action` escritos no modelo e nos pedaços que ele inclui (todos, inclusive os que só aparecem em alguns passos).
 * Um `data-action="{{...}}"` vem de quem inclui o pedaço: os valores passados (`action="toggle"`) também contam.
 */
function templateActions(template, seen = new Set()) {
  if (seen.has(template)) return [];
  seen.add(template);
  const file = path.join(ROOT, template.replace(/^systems\/mmrpg\//, ""));
  const text = readFileSync(file, "utf8");
  const found = [...text.matchAll(/data-action="([^"{}]+)"/g)].map((m) => m[1]);
  for (const m of text.matchAll(/\{\{>\s*"([^"]+)"([^}]*)\}\}/g)) {
    found.push(...templateActions(m[1], seen));
    for (const arg of m[2].matchAll(/\baction="([^"]+)"/g)) found.push(arg[1]);
  }
  return [...new Set(found)];
}

for (const [name, open] of Object.entries(WINDOWS)) {
  test(`${name}: abre na ApplicationV2 fiel, desenha uma parte com um elemento só e todas as ações têm tratador`, async () => {
    await withApplications(async () => {
      const actor = freshActor();
      const errorsBefore = sys.notices.error.length;
      const win = await open(actor);
      assert.ok(win instanceof FakeApplicationV2, "a janela abriu");
      assert.equal(win.state, FakeApplicationV2.RENDER_STATES.RENDERED);
      assert.equal(sys.notices.error.length, errorsBefore, sys.notices.error.join(" | "));

      const parts = await renderParts(win);
      for (const html of Object.values(parts)) {
        assert.deepEqual(balanceProblems(html), []);
        assert.deepEqual(leakedText(html), []);
        assert.deepEqual(accessibilityProblems(html), []);
      }

      const actions = win.options.actions ?? {};
      for (const reserved of RESERVED_ACTIONS) {
        assert.ok(!Object.hasOwn(actions, reserved), `"${reserved}" é ação da própria ApplicationV2: o tratador da janela nunca roda`);
      }
      for (const part of Object.values(win.constructor.PARTS)) {
        for (const action of templateActions(part.template)) {
          assert.ok(!RESERVED_ACTIONS.includes(action), `o modelo usa a ação reservada "${action}"`);
          assert.equal(typeof actions[action], "function", `o modelo pede a ação "${action}", que a janela não trata`);
        }
      }
      await win.close({ force: true });
    });
  });
}

test("as abas das Ferramentas do Narrador trocam pelo clique (sem cair na ação 'tab' do Foundry)", async () => {
  await withApplications(async () => {
    const win = await narrator.openNarratorTools({ tab: "plot" });
    await clickAction(win, { dataset: { action: "switchTab", ntTab: "fight" } });
    assert.equal(win.choices.tab, "fight");
    const { body } = await renderParts(win);
    assert.match(body, /data-nt-tab="fight" aria-selected="true"/);
    await assert.rejects(() => clickAction(win, { dataset: { action: "tab", tab: "plot" } }), /tab group/, "a simulação pega o erro do Foundry");
    await win.close();
  });
});

test("se a janela não consegue abrir, o erro aparece na tela e o botão volta a tentar", async () => {
  const saved = foundry.applications;
  let fail = true;
  class Breaking extends FakeApplicationV2 {
    constructor(...args) {
      super(...args);
      if (fail) throw new Error("quebrou");
    }
  }
  foundry.applications = { api: { ApplicationV2: Breaking, HandlebarsApplicationMixin: (Base) => class extends Base {} } };
  const errors = console.error;
  console.error = () => {};
  try {
    // As classes das janelas já existem (dos testes de cima): para usar a ApplicationV2 que quebra, carrega de novo.
    const stamp = `?fresh=${Date.now()}`;
    const freshLevelup = await import(`../module/helpers/levelup-app.mjs${stamp}`);
    const freshNarrator = await import(`../module/helpers/narrator-tools-app.mjs${stamp}`);
    const freshManeuver = await import(`../module/helpers/team-maneuver-app.mjs${stamp}`);
    const actor = freshActor();
    const before = sys.notices.error.length;
    assert.equal(await freshLevelup.openLevelUp(actor), null);
    assert.equal(await freshNarrator.openNarratorTools(), null);
    assert.equal(await freshManeuver.openTeamManeuver({ actor }), null);
    const shown = sys.notices.error.slice(before);
    assert.equal(shown.length, 3);
    for (const message of shown) assert.match(message, /quebrou/);

    fail = false;
    assert.ok(await freshLevelup.openLevelUp(actor), "o Construtor abre na tentativa seguinte");
    assert.ok(await freshNarrator.openNarratorTools(), "as Ferramentas abrem na tentativa seguinte");
    assert.ok(await freshManeuver.openTeamManeuver({ actor }), "a Manobra abre na tentativa seguinte");
  } finally {
    console.error = errors;
    foundry.applications = saved;
  }
});
