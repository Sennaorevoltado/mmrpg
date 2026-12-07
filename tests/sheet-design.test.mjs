/**
 * Visual escuro da ficha (v1.9.0): o que mudou de lugar no cabeçalho (ações rápidas, barras de Saúde e Foco,
 * letras dos atributos, manobra de equipe na aba Combate), a ficha de NPC na mesma disposição e o CSS do tema.
 * Roda sobre o Foundry simulado (tests/support): confere o código e a marcação, não substitui olhar no Foundry.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { loadSystem } from "./support/load-system.mjs";
import { renderTemplate, ROOT } from "./support/foundry-stub.mjs";
import { FakeElement, makeRoot, eventOn } from "./support/fake-dom.mjs";

const sys = await loadSystem();
const { MarvelMultiverseCharacterSheet, MarvelMultiverseNPCSheet } = sys.sheets;

const css = fs.readFileSync(`${ROOT}/css/mmrpg.css`, "utf8");

function hero(system = {}, type = "character") {
  return new CONFIG.Actor.documentClass({
    name: "Aranha de Teste",
    type,
    system: {
      attributes: { rank: { value: 3 } },
      abilities: { mle: { value: 4 }, agl: { value: 5 }, res: { value: 2 }, vig: { value: 1 }, ego: { value: 1 }, log: { value: 2 } },
      health: { value: 60 },
      focus: { value: 30 },
      karma: { value: 3 },
      ...system,
    },
  });
}

async function render(actor, Sheet = MarvelMultiverseCharacterSheet) {
  const sheet = new Sheet(actor);
  const html = await renderTemplate(sheet.template, sheet.getData());
  return { sheet, html };
}

/** O pedaço do HTML entre dois marcadores (o cabeçalho, uma aba...). */
function between(html, from, to) {
  const a = html.indexOf(from);
  assert.ok(a >= 0, `marcador ${from}`);
  const b = html.indexOf(to, a);
  return html.slice(a, b < 0 ? undefined : b);
}

/* -------------------------------------------- */
/*  Cabeçalho                                   */
/* -------------------------------------------- */

test("o cabeçalho tem as cinco ações rápidas e cada botão fala a língua da ficha", async () => {
  const { html } = await render(hero());
  const quick = between(html, 'class="mm-quick-actions"', "mm-vitals");
  const buttons = [...quick.matchAll(/<button type="button" class="([^"]+)"([^>]*)>/g)];
  assert.equal(buttons.length, 5);
  assert.equal(buttons[0][1], "mm-team-open-sheet");
  const vital = buttons.slice(1).map((m) => ({
    action: m[2].match(/data-action="([^"]+)"/)?.[1],
    pool: m[2].match(/data-pool="([^"]+)"/)?.[1],
    hours: m[2].match(/data-hours="([^"]+)"/)?.[1],
    label: m[2].match(/aria-label="([^"]+)"/)?.[1],
  }));
  assert.deepEqual(
    vital.map((v) => [v.action, v.pool ?? null, v.hours ?? null]),
    [["recover", "health", null], ["recover", "focus", null], ["rest", null, "1"], ["sleep", null, "8"]]
  );
  assert.ok(vital.every((v) => v.label && !v.label.includes("MARVEL_MULTIVERSE")), "todos têm nome para leitor de tela");
});

test("o cabeçalho tem o codinome e o nome real, e o nome real mora só aí (não repete na Biografia)", async () => {
  const { html } = await render(hero({ realname: "Peter Parker" }));
  const header = between(html, '<header class="sheet-header">', "</header>");
  assert.match(header, /<input id="name" name="name" type="text" value="Aranha de Teste"/, "o codinome é o nome do ator");
  assert.match(header, /<input id="system\.realname" name="system\.realname" type="text" value="Peter Parker"/);
  assert.ok(header.indexOf('name="name"') < header.indexOf('name="system.realname"'), "o nome real vem depois do codinome");
  assert.match(header, /<span>Codinome<\/span>/);
  assert.match(header, /<span>Nome real<\/span>/);
  // O mesmo nome em dois campos do formulário faria o Foundry gravar o de baixo e perder a edição do de cima.
  assert.equal([...html.matchAll(/name="system\.realname"/g)].length, 1);
  const biography = between(html, 'data-tab="biography"', 'data-tab="effects"');
  assert.doesNotMatch(biography, /realname/);
});

test("as ações rápidas do cabeçalho chamam a recuperação, o descanso e o sono do personagem", async () => {
  const actor = hero();
  const calls = [];
  actor.recover = async (pool) => calls.push(["recover", pool]);
  actor.rest = async (opts) => calls.push(["rest", opts]);
  const { sheet, html } = await render(actor);
  const root = makeRoot();
  sheet.activateListeners(root);

  const quick = between(html, 'class="mm-quick-actions"', "mm-vitals");
  for (const m of quick.matchAll(/<button type="button" class="mm-vital"([^>]*)>/g)) {
    const dataset = Object.fromEntries([...m[1].matchAll(/data-([a-z]+)="([^"]*)"/g)].map(([, k, v]) => [k, v]));
    const el = new FakeElement({ tag: "button", classes: ["mm-vital"], dataset });
    el.closest = (sel) => (sel === ".mm-vital" ? el : null);
    root.fire("click", eventOn(el));
  }
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(calls, [["recover", "health"], ["recover", "focus"], ["rest", { restHours: 1 }], ["rest", { sleepHours: 8 }]]);
});

test("a manobra de equipe saiu do cabeçalho e mora na aba Combate, uma vez só", async () => {
  const { html } = await render(hero());
  const header = between(html, "<header", "</header>");
  assert.ok(!header.includes("system.teamManeuver"), "o cabeçalho não tem mais os seletores");
  assert.equal((html.match(/name="system\.teamManeuver\.maneuverType"/g) ?? []).length, 1);
  assert.equal((html.match(/name="system\.teamManeuver\.level"/g) ?? []).length, 1);
  const combat = between(html, 'class="tab combat"', 'class="tab conditions"');
  assert.match(combat, /mm-team-prefs/);
  assert.match(combat, /class="mm-team-open-sheet"/);
  assert.equal((html.match(/class="mm-team-open-sheet"/g) ?? []).length, 2, "um no cabeçalho, outro na aba");
});

test("Saúde e Foco ganham barra proporcional e o Foco não some quando está cheio", async () => {
  const actor = hero({ health: { value: 15 }, focus: { value: 30 } });
  const { html } = await render(actor);
  const bars = [...html.matchAll(/class="mm-bar mm-stat-bar"><i style="width: (\d+)%"/g)].map((m) => Number(m[1]));
  assert.deepEqual(bars, [25, 100]);
  assert.match(between(html, "mm-stat-block -health", "mm-stat-block -focus"), /RD<\/span>/);
});

test("a Redução de Dano aparece ao lado do título de cada reserva, com o sinal", async () => {
  const actor = hero();
  actor.system.healthDamageReduction = 4;
  const { html } = await render(actor);
  assert.match(between(html, "mm-stat-block -health", "mm-stat-block -focus"), /class="mm-dr-value">-4</);
  assert.match(between(html, "mm-stat-block -focus", "mm-stat-block -speed"), /class="mm-dr-value">0</);
});

test("a Iniciativa fica dentro do bloco de Velocidade e continua rolável", async () => {
  const { html } = await render(hero());
  const speed = between(html, "mm-stat-block -speed", 'mm-styled-container mm-abilities-block');
  assert.match(speed, /class="mm-initiative rollable roll-initiative"/);
  assert.match(speed, /<b>[+-]?\d+<\/b>/);
});

/* -------------------------------------------- */
/*  Atributos e Dano                            */
/* -------------------------------------------- */

test("cada atributo tem a letra inicial, o nome, o dado e o campo de valor", async () => {
  const actor = hero();
  const { sheet, html } = await render(actor);
  const rows = sheet.getData().abilityRows;
  assert.equal(rows.length, 6);
  assert.ok(rows.every((r) => r.letter === r.label.trim().charAt(0).toUpperCase() && r.letter.length === 1));
  const letters = [...html.matchAll(/<b class="mm-ability-letter">(.)<\/b>/g)].map((m) => m[1]);
  assert.deepEqual(letters, rows.map((r) => r.letter));
  assert.equal(letters.join(""), "MARVEL", "Melee, Agility, Resilience, Vigilance, Ego, Logic");
  assert.equal((html.match(/name="system\.abilities\.[a-z]+\.value"/g) ?? []).length, 6);
  assert.equal((html.match(/data-kind="noncom"/g) ?? []).length, 6);
});

test("o painel de Dano mostra o nome inteiro do atributo e deixa a sigla na dica", async () => {
  const { html } = await render(hero());
  const damage = between(html, "mm-damage-block", "</ul>");
  assert.match(damage, /<h6 [^>]*data-tooltip="[^"]+"[^>]*>Melee<\/h6>/);
  assert.match(damage, /<h6 [^>]*data-tooltip="MEL"/);
  assert.ok(!/<h6[^>]*>MEL<\/h6>/.test(damage));
  // O título do painel é nível 3: cada linha vem logo abaixo (nível 4), sem pular níveis para quem usa leitor de tela.
  const rows = [...damage.matchAll(/<h6 ([^>]*)>/g)];
  assert.equal(rows.length, (damage.match(/<li>/g) ?? []).length, "cada linha do painel tem o seu título");
  assert.ok(rows.length >= 4);
  assert.ok(rows.every(([, attrs]) => /aria-level="4"/.test(attrs)));
});

/* -------------------------------------------- */
/*  Ficha de NPC                                */
/* -------------------------------------------- */

test("a ficha de NPC usa a mesma disposição: retrato e Dano de um lado, Saúde, Foco, atributos e poderes do outro", async () => {
  const { html } = await render(hero({}, "npc"), MarvelMultiverseNPCSheet);
  assert.ok(!html.includes("mm-npchealth-block") && !html.includes("mm-npcfocus-block"), "sem os octógonos antigos");
  assert.ok(!html.includes("mm-karma-block"), "NPC não tem Karma");
  assert.match(html, /mm-stat-block -health/);
  assert.match(html, /mm-stat-block -focus/);
  assert.ok(!html.includes("mm-stat-block -speed"), "NPC não tem o bloco de Velocidade");
  assert.match(html, /name="system\.health\.max"/);
  assert.match(html, /name="system\.focus\.max"/);
  assert.equal((html.match(/class="mm-ability-name mm-npc-ability-name rollable"/g) ?? []).length, 6);
  assert.equal((html.match(/data-kind="noncom"/g) ?? []).length, 0, "sem coluna fora de combate");
  for (const block of ["mm-powers-block", "mm-traitstags-block", "mm-forms-block"]) assert.match(html, new RegExp(block));
  assert.ok(!/undefined|\[object/.test(html));
  assert.equal(sys.missingKeys.size, 0, [...sys.missingKeys].join(", "));
});

test("as duas fichas abrem largas o bastante para as duas colunas do cabeçalho", () => {
  assert.equal(MarvelMultiverseCharacterSheet.defaultOptions.width, 820);
  assert.equal(MarvelMultiverseNPCSheet.defaultOptions.width, 820);
  const tpl = fs.readFileSync(`${ROOT}/templates/actor/actor-character-sheet.hbs`, "utf8");
  assert.match(tpl, /class="flexrow -gap-md -nowrap"/, "o cabeçalho não quebra em duas linhas");
});

/* -------------------------------------------- */
/*  CSS do tema                                 */
/* -------------------------------------------- */

test("todo var(--mm-*) usado no CSS está definido nas janelas que o usam", () => {
  const start = css.indexOf("/* Tema escuro das fichas (v1.9.0)");
  assert.ok(start > 0, "bloco do tema escuro");
  const used = new Set([...css.slice(start).matchAll(/var\((--mm-[a-z-]+)\)/g)].map((m) => m[1]));
  assert.ok(used.size >= 10);
  // As variáveis são declaradas em `.marvel-multiverse.sheet` e repetidas nas duas janelas próprias.
  const blocks = [
    css.match(/\.marvel-multiverse\.sheet \{\s*(--mm-[^}]*)\}/)?.[1],
    css.match(/\.mm-levelup,\s*\.mm-team-maneuver \{\s*(--mm-[^}]*)\}/)?.[1],
  ];
  for (const [i, block] of blocks.entries()) {
    assert.ok(block, `bloco de variáveis ${i}`);
    const defined = new Set([...block.matchAll(/(--mm-[a-z-]+):/g)].map((m) => m[1]));
    for (const name of used) assert.ok(defined.has(name), `${name} falta no bloco ${i}`);
  }
});

test("o tema escuro pinta a janela, os painéis com etiqueta vermelha e as abas inclinadas", () => {
  assert.match(css, /\.marvel-multiverse\.sheet \.window-content \{[^}]*background:\s*var\(--mm-bg\)/);
  assert.match(css, /\.marvel-multiverse\.sheet \.mm-styled-container h3,[^{]*\{[^}]*background:\s*var\(--mm-red\)/);
  assert.match(css, /\.marvel-multiverse\.sheet nav\.mm-tabs \.item\.active \{[^}]*background:\s*var\(--mm-red\)/);
  assert.match(css, /\.marvel-multiverse\.sheet nav\.mm-tabs \.item:nth-of-type\(n\) \{[^}]*clip-path:\s*polygon\(12px 0/);
  // Karma amarelo e barras de Saúde (vermelha) e Foco (azul).
  assert.match(css, /\.mm-karma-block \.mm-label \{[^}]*background:\s*var\(--mm-yellow\)/);
  assert.match(css, /\.mm-stat-block\.-health \.mm-stat-bar > i \{[^}]*var\(--mm-red\)/);
  assert.match(css, /\.mm-stat-block\.-focus \.mm-stat-bar > i \{[^}]*var\(--mm-blue\)/);
});

test("o tema desliga o brilho de texto e o vermelho dos links do Foundry sobre o fundo escuro", () => {
  assert.match(css, /\.marvel-multiverse\.sheet h3,[\s\S]*?text-shadow:\s*none/);
  assert.match(css, /\.marvel-multiverse\.sheet a,\s*\.mm-levelup a,\s*\.mm-team-maneuver a \{\s*color:\s*var\(--mm-text\)/);
});

test("Construtor: na coluna que rola nada encolhe, e 'Suas escolhas' com várias linhas não cobre a busca", () => {
  // A coluna do passo é flex em coluna com rolagem; sem isto, "Suas escolhas" encolhia até a altura mínima e as
  // escolhas da segunda linha ficavam por cima da busca e da lista (traços e tags, vídeo de 06/12/2026).
  assert.match(css, /\.mm-levelup \.mm-lu-scroll > \*\s*\{\s*flex-shrink:\s*0;/);
  assert.match(css, /\.mm-levelup \.mm-lu-choices \{[^}]*flex-wrap:\s*wrap;/);
});
