/**
 * Gera páginas HTML estáticas das fichas, com os modelos e o CSS reais do sistema, sobre um Foundry
 * simulado. Serve para olhar o resultado num navegador sem abrir o Foundry.
 *
 *   node tests/support/preview.mjs <pasta-de-saída> [--hostile]
 *
 * --hostile liga um CSS que imita (de forma exagerada) o CSS geral do Foundry.
 */
import fs from "node:fs";
import path from "node:path";
import { loadSystem } from "./load-system.mjs";
import { renderTemplate, ROOT, ChatMessage } from "./foundry-stub.mjs";

const out = path.resolve(process.argv[2] ?? "preview");
const hostile = process.argv.includes("--hostile");
// --content <arquivo>: carrega no mundo de mentira um arquivo de conteúdo (formato do botão Importar conteúdo).
const contentFlag = process.argv.indexOf("--content");
const contentFile = contentFlag > -1 ? process.argv[contentFlag + 1] : null;
fs.mkdirSync(out, { recursive: true });

const sys = await loadSystem();
const { MarvelMultiverseCharacterSheet, MarvelMultiverseNPCSheet, MarvelMultiverseItemSheet } = sys.sheets;

const avatar = (bg, fg) =>
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="${bg}"/><circle cx="150" cy="115" r="58" fill="${fg}"/><rect x="60" y="190" width="180" height="110" rx="30" fill="${fg}"/></svg>`
  );

const power = (name, set, system = {}) => ({ name, type: "power", system: { powerSet: set, ...system } });

// Itens de exemplo no mundo (para os seletores e a biblioteca de poderes). Com --content, vem do arquivo.
if (contentFile) {
  const content = JSON.parse(fs.readFileSync(contentFile, "utf8"));
  for (const item of content.items) await Item.create({ name: item.name, type: item.type, system: item.system });
} else {
  const world = [
    { name: "Mutação", type: "origin", system: { traits: [{ name: "Durão" }], tags: [{ name: "Urbano" }] } },
    { name: "Treinamento Especial", type: "origin" },
    { name: "Mutante", type: "origin" },
    { name: "Alienígena", type: "origin" },
    { name: "Estudante", type: "occupation" },
    { name: "Detetive", type: "occupation" },
    { name: "Espião", type: "occupation" },
    { name: "Cientista", type: "occupation" },
    { name: "Jornalista", type: "occupation" },
    { name: "Durão", type: "trait" },
    { name: "Reflexos Rápidos", type: "trait" },
    { name: "Sorrateiro", type: "trait" },
    { name: "Destemido", type: "trait" },
    { name: "Memória Eidética", type: "trait" },
    { name: "Urbano", type: "tag" },
    { name: "Herói de Rua", type: "tag" },
    { name: "Mentor", type: "tag" },
    { name: "Rico", type: "tag" },
    { name: "Identidade Secreta", type: "tag" },
    power("Super-Força 1", "Super-Strength", { cost: "1", focusCost: 1 }),
    power("Super-Força 2", "Super-Strength", { minRank: 2, prereqPowers: ["Super-Força 1"] }),
    power("Super-Força 3", "Super-Strength", { minRank: 4, prereqPowers: ["Super-Força 2"] }),
    power("Voo 1", "Basic", { focusCost: 2, focusVariable: true }),
    power("Evasion 1", "Basic"),
    power("Heightened Senses 1", "Basic"),
    power("Healing Factor 1", "Healing"),
    power("Telepatia Básica", "Telepathy", { prereqTags: ["Mental"] }),
    power("Destino Cósmico", "Narrative", { narrative: true }),
  ];
  for (const item of world) await Item.create(item);
}

const hero = new CONFIG.Actor.documentClass({
  name: "Aranha de Teste",
  type: "character",
  img: avatar("#4a4a62", "#b9b9d0"),
  system: {
    attributes: { rank: { value: 3 } },
    abilities: { mle: { value: 4 }, agl: { value: 5 }, res: { value: 2 }, vig: { value: 1 }, ego: { value: 1 }, log: { value: 2 } },
    health: { value: 45 },
    focus: { value: 22 },
    karma: { value: 2, bad: 1, borrowed: 1 },
    realname: "Fulano de Tal",
    gender: "Livre",
    height: "1,75 m",
    weight: "70 kg",
    eyes: "Castanhos",
    hair: "Pretos",
    teams: "Os Testadores",
    base: "Brooklyn",
    history: "<p>Uma história de teste, com duas linhas para mostrar o campo de texto.</p>",
    personality: "<p>Bem-humorado.</p>",
    teamManeuver: { maneuverType: "offensive", level: 2 },
    defaultElement: "electricity",
  },
  items: [
    power("Ataque Surpresa", "Basic", { ability: "mle", attack: true, cost: "1", damageType: "health", description: "<p>Descrição.</p>" }),
    power("Esquiva", "Basic", { ability: "agl" }),
    power("Descarga", "Elemental Control", { ability: "ego", attack: true, cost: "2", focusCost: 2, isElemental: true, element: "electricity", damageType: "focus" }),
    power("Escudo de Energia", "Elemental Control", { cost: "3" }),
    power("Teia Resistente", "Spider-Powers", { ability: "agl", cost: "1" }),
    power("Speed Run 1", "Super-Speed"),
    power("Flight 1", "Basic"),
    power("Webslinging", "Spider-Powers"),
    power("Webgliding", "Spider-Powers"),
    power("Levitation", "Telekinesis"),
    power("Jump 2", "Spider-Powers"),
    { name: "Reflexos Rápidos", type: "trait", system: { description: "<p>Sempre o primeiro.</p>" } },
    { name: "Durão", type: "trait" },
    { name: "Weird", type: "trait" },
    { name: "Sorrateiro", type: "trait" },
    { name: "Urbano", type: "tag" },
    { name: "Herói de Rua", type: "tag" },
    { name: "Identidade Secreta", type: "tag" },
    { name: "Escudo Improvisado", type: "weapon", system: { ability: "mle", attack: true, damageMultiplierBonus: "+1" } },
    { name: "Pistola (Pistol)", type: "weapon", system: { ability: "agl", attack: true, kind: "ranged", range: "10", damageMultiplierBonus: "+1" } },
    { name: "Corda", type: "item", system: { quantity: 2 } },
    { name: "Comunicador", type: "item" },
    { name: "Mutação", type: "origin" },
    { name: "Estudante", type: "occupation" },
    {
      name: "Armadura Mark III",
      type: "form",
      system: {
        kind: "suit",
        active: false,
        activatedAt: 0,
        rank: { mode: "set", value: 5 },
        restrictions: "Precisa de energia no reator",
        changes: [
          { key: "system.health.max", type: "add", value: "20" },
        ],
        powers: [{ name: "Flight 2" }, { name: "Elemental Blast", note: "Energy" }, { name: "Sturdy 1" }],
        traits: [{ name: "Tech Reliance" }],
        tags: [{ name: "Extreme Appearance", note: "Flashy" }],
        description: "<p>A armadura de combate do herói.</p>",
      },
    },
    { name: "Armadura Hulkbuster", type: "form", system: { kind: "suit", rank: { mode: "set", value: 6 }, borrowed: true } },
    { name: "Forma Bestial", type: "form", system: { kind: "alternate", rank: { mode: "add", value: 1 } } },
    { name: "Simbionte", type: "form", system: { kind: "transformation", rank: { mode: "add", value: 2 } } },
  ],
});

// Uma sessão de jogo de mentira: dano, gasto de Foco, condições e rolagens (para o histórico e as abas).
await hero.logHistory({ type: "roll", text: "Teste de Agility (Esquiva): 15 (dados 4 · 3 · 3; Marvel 3)" });
await hero.applyDamage(15, "health", { source: "Rinoceronte" });
await hero.spendFocus(8, { reason: "Descarga" });
await hero.setCondition("bleeding", true);
await hero.setCondition("poisoned", true);
await hero.setExhaustion(2);
await hero.logHistory({ type: "roll", text: "Teste de Melee: 22 (dados 6 · M · 6; Marvel M) Fantástico Supremo (6, M, 6)" });

const npc = new CONFIG.Actor.documentClass({
  name: "Brutamontes",
  type: "npc",
  img: avatar("#5a3030", "#d0b9b9"),
  system: {
    attributes: { rank: { value: 4 } },
    abilities: { mle: { value: 6 }, agl: { value: 1 }, res: { value: 5 }, vig: { value: 2 }, ego: { value: 1 }, log: { value: 0 } },
    health: { value: 80, max: 90 },
    focus: { value: 10, max: 10 },
    healthDamageReduction: 1,
  },
  items: [power("Investida", "Super-Strength", { ability: "mle", cost: "2" }), { name: "Pele Dura", type: "trait" }, { name: "Vilão", type: "tag" }],
});

const css = fs
  .readFileSync(path.join(ROOT, "css/mmrpg.css"), "utf8")
  .replace(/url\(["']?\.\.\/fonts/g, `url("file://${ROOT}/fonts`);
const fontFaces = [
  ["Roboto", 400, "normal", "roboto/Roboto-Regular.woff2"],
  ["Roboto", 700, "normal", "roboto/Roboto-Bold.woff2"],
  ["Roboto", 400, "italic", "roboto/Roboto-Italic.woff2"],
  ["Roboto Condensed", 400, "normal", "roboto-condensed/RobotoCondensed-Regular.woff2"],
  ["Roboto Condensed", 700, "normal", "roboto-condensed/RobotoCondensed-Bold.woff2"],
  ["Roboto Slab", 400, "normal", "roboto-slab/RobotoSlab-Regular.ttf"],
  ["Roboto Slab", 700, "normal", "roboto-slab/RobotoSlab-Bold.ttf"],
]
  .map(([family, weight, style, file]) => `@font-face{font-family:"${family}";font-weight:${weight};font-style:${style};src:url("file://${ROOT}/fonts/${file}")}`)
  .join("\n");
const core = hostile ? fs.readFileSync(new URL("./preview-core.css", import.meta.url), "utf8") : "";

/** Na prévia os caminhos `systems/mmrpg/...` apontam para a pasta do projeto. */
const withLocalPaths = (html) =>
  html
    .replaceAll('src="systems/mmrpg/', `src="file://${ROOT}/`)
    // Os ícones de condição (icons/svg/*.svg) são do Foundry: na prévia viram um círculo.
    .replace(/src="icons\/svg\/[^"]+"/g, `src="${statusDot}"`)
    // O <file-picker> é do Foundry (campo de texto com botão de procurar): aqui vira um campo simples.
    .replace(/<file-picker[^>]*name="([^"]+)"[^>]*value="([^"]*)"[^>]*><\/file-picker>/g, '<input type="text" name="$1" value="$2"/>');

const statusDot =
  "data:image/svg+xml;utf8," +
  encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle cx="12" cy="12" r="10" fill="#8b0502"/><circle cx="12" cy="12" r="4" fill="#fff2ec"/></svg>');

/** Ícones do Font Awesome (que o Foundry traz) trocados por símbolos simples. */
const iconCss = `.fas::before{font-style:normal;font-family:Arial,sans-serif;font-weight:bold}
.fa-toggle-on::before{content:"\\25CF"}.fa-circle-check::before{content:"\\2713"}.fa-circle-xmark::before{content:"\\2715"}.fa-triangle-exclamation::before{content:"!"}.fa-circle-info::before{content:"i"}.fa-burst::before{content:"\\2738"}.fa-heart-pulse::before{content:"\\2665"}.fa-brain::before{content:"\\2699"}.fa-star::before{content:"\\2605"}.fa-bolt::before{content:"\\26A1"}.fa-dice::before{content:"\\2684"}.fa-people-group::before{content:"\\2689"}.fa-bed::before{content:"z"}.fa-couch::before{content:"~"}.fa-kit-medical::before{content:"+"}.fa-spa::before{content:"*"}.fa-rotate::before{content:"\\21BB"}.fa-arrow-up::before{content:"\\2191"}.fa-eraser::before{content:"\\232B"}.fa-file-export::before{content:"\\2197"}.fa-file-import::before{content:"\\2199"}.fa-note-sticky::before{content:"\\270E"}.fa-toggle-off::before{content:"\\25CB"}.fa-plus::before{content:"+"}.fa-edit::before{content:"\\270E"}.fa-trash::before{content:"\\2715"}.fa-times::before{content:"\\2715"}.fa-check::before{content:"\\2713"}.fa-lock::before{content:"\\25A0"}.fa-lock-open::before{content:"\\25A1"}.fa-arrow-left::before{content:"\\2190"}.fa-arrow-right::before{content:"\\2192"}.fa-square::before{content:"\\2610"}.fa-square-check::before{content:"\\2611"}.fa-image::before{content:"\\25A3"}.fa-xmark::before{content:"\\2715"}.fa-user-plus::before{content:"\\263A"}`;

/** Envolve o formulário da ficha na "janela" do Foundry. */
function windowHtml({ title, classes, width, height, body, tab }) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>
${fontFaces}
${iconCss}
${core}
${hostile ? "" : "*,*::before,*::after{box-sizing:border-box}body{margin:0;background:#2b2b30}.tab{display:none}.tab.active{display:block}.flexrow{display:flex;flex-direction:row;flex-wrap:wrap}.flexcol{display:flex;flex-direction:column}.window-app{margin:8px;display:flex;flex-direction:column;width:" + width + "px;height:" + height + "px}.window-content{flex:1;overflow-y:auto;padding:8px}"}
.window-app { width: ${width}px; height: ${height}px; }
${css}
</style></head><body>
<div class="app window-app ${classes}"><header class="window-header"><h4 class="window-title">${title}</h4></header><section class="window-content">${body}</section></div>
<script>
const tab = ${JSON.stringify(tab ?? null)};
if (tab) {
  document.querySelectorAll(".tab").forEach((el) => el.classList.toggle("active", el.dataset.tab === tab));
  document.querySelectorAll("nav .item").forEach((el) => el.classList.toggle("active", el.dataset.tab === tab));
}
</script></body></html>`;
}

async function sheetPage(name, SheetClass, doc, { tab, title } = {}) {
  const sheet = new SheetClass(doc);
  const body = withLocalPaths(await renderTemplate(sheet.template, sheet.getData()));
  const opts = sheet.options;
  const initial = tab ?? opts.tabs?.[0]?.initial;
  fs.writeFileSync(
    path.join(out, `${name}.html`),
    windowHtml({
      title: title ?? doc.name,
      classes: opts.classes.join(" "),
      width: opts.width,
      height: opts.height,
      body,
      tab: initial,
    })
  );
}

await sheetPage("personagem-poderes", MarvelMultiverseCharacterSheet, hero, { tab: "abilities" });
await sheetPage("personagem-combate", MarvelMultiverseCharacterSheet, hero, { tab: "combat" });
await sheetPage("personagem-condicoes", MarvelMultiverseCharacterSheet, hero, { tab: "conditions" });
await sheetPage("personagem-historico", MarvelMultiverseCharacterSheet, hero, { tab: "history" });
await sheetPage("personagem-biografia", MarvelMultiverseCharacterSheet, hero, { tab: "biography" });
await sheetPage("personagem-equipamento", MarvelMultiverseCharacterSheet, hero, { tab: "gear" });
await sheetPage("personagem-efeitos", MarvelMultiverseCharacterSheet, hero, { tab: "effects" });
await sheetPage("personagem-formas", MarvelMultiverseCharacterSheet, hero, { tab: "forms" });
await sheetPage("npc", MarvelMultiverseNPCSheet, npc);

// Personagem novo, com a construção travada (Rank e atributos só leitura, sem criar nem apagar).
const novato = new CONFIG.Actor.documentClass({
  name: "Novato",
  type: "character",
  img: avatar("#3d5a3d", "#b9d0b9"),
  items: [power("Super-Força 1", "Super-Strength", { cost: "1" }), { name: "Durão", type: "trait" }, { name: "Urbano", type: "tag" }, { name: "Mutação", type: "origin" }],
});
await sheetPage("personagem-travado", MarvelMultiverseCharacterSheet, novato, { tab: "abilities", title: "Novato (travado)" });

// Construtor de Personagem, um passo por página (o personagem novo sobe do Rank 1 ao 2 com escolhas em todos os passos).
{
  const L = await import("../../module/helpers/levelup.mjs");
  const view = await import("../../module/helpers/levelup-view.mjs");
  const byName = (name) => game.items.find((i) => i.name === name)?.id;
  const state = view.captureState(novato);
  const world = view.loadWorld();
  let draft = L.newDraft(state);
  draft = L.setTargetRank(state, draft, 2);
  draft = L.setConcept(L.setConcept(draft, "name", "Homem-Aranha Mirim"), "highConcept", "Estudante que ganhou reflexos de aranha");
  draft = L.toggleBackground(state, world, draft, "origin", byName("Mutação"));
  draft = L.toggleBackground(state, world, draft, "occupation", byName("Detetive"));
  draft = L.adjustAbility(L.adjustAbility(L.adjustAbility(draft, "mle", 1), "mle", 1), "vig", 1);
  draft = L.togglePick(L.togglePick(draft, "powers", byName("Super-Força 2")), "powers", byName("Voo 1"));
  draft = L.togglePick(L.togglePick(draft, "traits", byName("Reflexos Rápidos")), "tags", byName("Herói de Rua"));
  draft = L.setPersonal(L.setPersonal(L.setPersonal(draft, "realname", "Miguel Teixeira"), "eyes", "Castanhos"), "base", "Brooklyn");
  for (const step of L.WIZARD_STEPS) {
    const data = view.buildWizardView({ state, world, draft, step });
    const body = withLocalPaths(await renderTemplate("systems/mmrpg/templates/actor/levelup.hbs", data));
    fs.writeFileSync(
      path.join(out, `construtor-${step}.html`),
      windowHtml({ title: `Construtor de Personagem: ${novato.name}`, classes: "marvel-multiverse mm-levelup", width: 1040, height: 780, body, tab: null })
    );
  }
}

const items = {
  "item-poder": new CONFIG.Item.documentClass({ name: "Descarga", type: "power", img: "icons/svg/item-bag.svg", system: hero.items.find((i) => i.name === "Descarga").system.toObject() }),
  "item-arma": new CONFIG.Item.documentClass({ name: "Escudo Improvisado", type: "weapon", system: { ability: "mle", category: "Escudo", attackKind: "close", description: "<p>Serve de escudo.</p>" } }),
  "item-trait": new CONFIG.Item.documentClass({ name: "Reflexos Rápidos", type: "trait", system: { description: "<p>Sempre o primeiro.</p>", restriction: "Nenhuma" } }),
  "item-origem": new CONFIG.Item.documentClass({
    name: "Mutação",
    type: "origin",
    system: { examples: "Exemplos", minimumRank: 1, traits: [{ name: "Durão" }], tags: [{ name: "Urbano" }], powers: [{ name: "Teia" }, "Salto"] },
  }),
};
// Poder de teia: a ficha mostra a nota "Regra atualizada" depois do Efeito.
items["item-poder-teia"] = new CONFIG.Item.documentClass({
  name: "Webcasting",
  type: "power",
  system: {
    powerSet: "Spider-Powers",
    action: "Padrão",
    duration: "Instantâneo",
    range: "10 casas",
    effect: "<p>O personagem faz um ataque à distância contra um inimigo. Com sucesso, a teia paralisa o inimigo. Para se libertar, é preciso obter sucesso em um teste de Corpo a Corpo com NA 20.</p>",
  },
});
for (const [name, item] of Object.entries(items)) await sheetPage(name, MarvelMultiverseItemSheet, item, { title: item.name });

// Ficha da forma (a armadura ligada que está na ficha do herói), uma página por aba.
const suit = hero.items.find((i) => i.name === "Armadura Mark III");
for (const tab of ["attributes", "changes", "grants"]) {
  await sheetPage(`item-forma-${tab}`, MarvelMultiverseItemSheet, suit, { tab, title: suit.name });
}
const looseSuit = new CONFIG.Item.documentClass({ name: "Armadura Solta", type: "form", system: { kind: "alternate" } });
await sheetPage("item-forma-solta", MarvelMultiverseItemSheet, looseSuit, { tab: "attributes", title: looseSuit.name });

// Cartão de rolagem no chat.
const roll = await renderTemplate("systems/mmrpg/templates/dice/roll.hbs", {
  formula: "{1d6,1dm,1d6}+@abilities.mle.value",
  total: 14,
  tooltip: await renderTemplate("systems/mmrpg/templates/chat/roll-breakdown.hbs", {
    parts: [
      { rolls: [{ result: 4, classes: "d6" }] },
      { rolls: [{ result: "m", classes: "marvel-roll die d6 fantastic" }] },
      { rolls: [{ result: 3, classes: "d6" }] },
    ],
  }),
});
// O mesmo cartão com NA e dois alvos marcados (um acertado, um não), como o Narrador vê.
const { buildCheckBlock } = await import("../../module/documents/chat-message.mjs");
const foes = {
  "Actor.capanga": { name: "Capanga", system: { abilities: { mle: { defense: 12 } } } },
  "Actor.chefao": { name: "Chefão da Gangue de Rua", system: { abilities: { mle: { defense: 19 } } } },
};
const check = buildCheckBlock({
  total: 14,
  difficulty: 12,
  abilityKey: "mle",
  targets: Object.entries(foes).map(([uuid, { name }]) => ({ uuid, name })),
  resolve: (uuid) => foes[uuid],
  canSeeDefense: () => true,
});
const rollWithCheck = roll.replace(/(<div class="mm-roll-foot">[\s\S]*?<\/button>\s*<\/div>)/, `$1${check}`);
const chatPage = (inner) =>
  `<!doctype html><html><head><meta charset="utf-8"><style>${fontFaces}${iconCss}${core}body{margin:0;background:#2b2b30;width:320px;padding:8px}.chat{background:#ddd;padding:8px;margin-bottom:8px}${css}</style></head><body>${inner}</body></html>`;
fs.writeFileSync(path.join(out, "chat.html"), chatPage(`<div class="chat">${roll}</div><div class="chat">${rollWithCheck}</div>`));

// Cartão de uso de um poder de teia (com a nota "Regra atualizada") e a nota da iniciativa Fantástica.
const webber = new CONFIG.Actor.documentClass({
  name: "Aranha de Teste",
  type: "character",
  system: { focus: { value: 40, max: 60 } },
  items: [{ name: "Hurled Shield Bash", type: "power", system: { powerSet: "Shield Bearer", action: "Padrão", range: "10 casas por Patamar", cost: "5 de Foco", effect: "<p>Ataque à distância. O escudo ricocheteia e retorna ao personagem.</p>" } }],
});
ChatMessage.created.length = 0;
await webber.items.contents[0].roll();
const ruleCard = ChatMessage.created.at(-1).content;
const initNote = (key) => `<div class="mm-initiative-note">${game.i18n.localize(`MARVEL_MULTIVERSE.Roll.${key}`)}</div>`;
fs.writeFileSync(
  path.join(out, "chat-regra.html"),
  chatPage(
    `<div class="chat">${ruleCard}</div><div class="chat">${roll.replace('<div class="mm-roll-foot">', `${initNote("initiativeFantastic")}<div class="mm-roll-foot">`)}</div><div class="chat">${roll.replace('<div class="mm-roll-foot">', `${initNote("initiativeSupreme")}<div class="mm-roll-foot">`)}</div>`
  )
);

// Aviso de forma no chat.
const caster = new CONFIG.Actor.documentClass({
  name: "Aranha de Teste",
  type: "character",
  system: { attributes: { rank: { value: 3 } }, health: { value: 38, max: 50 } },
  items: [{ name: "Armadura Mark III", type: "form", system: { kind: "suit", rank: { mode: "set", value: 5 }, powers: [{ name: "Flight 2" }, { name: "Sturdy 1" }] } }],
});
ChatMessage.created.length = 0;
await caster.setFormActive(caster.forms[0], true);
const card = ChatMessage.created.at(-1).content;
fs.writeFileSync(
  path.join(out, "chat-forma.html"),
  `<!doctype html><html><head><meta charset="utf-8"><style>${fontFaces}${iconCss}${core}body{margin:0;background:#2b2b30;width:320px;padding:8px}.chat{background:#ddd;padding:8px}${css}</style></head><body><div class="chat">${card}</div></body></html>`
);

// Manobra de equipe: a janela de reunião (rascunho e com a equipe reunida), o cartão da reunião e o da ativação.
{
  const run = await import("../../module/helpers/team-maneuver-run.mjs");
  const tmView = await import("../../module/helpers/team-maneuver-view.mjs");
  const member = (name, rank, focus, karma) => {
    const actor = new CONFIG.Actor.documentClass({
      name,
      type: "character",
      img: avatar("#3d4a6b", "#c7d0ea"),
      system: { attributes: { rank: { value: rank } }, abilities: { vig: { value: 3 } }, health: { value: 60 }, focus: { value: focus }, karma: { value: karma } },
    });
    game.actors.set(actor.id, actor);
    return actor;
  };
  const lider = member("Capitã Estelar", 4, 40, 3);
  const apoio = member("Sombra Urbana", 3, 3, 2);
  const tanque = member("Muralha", 2, 25, 1);
  game.users = { get: () => null, activeGM: null };
  game.combat = { id: "c1", round: 2, combatants: [], getFlag: () => undefined, setFlag: async () => {} };
  const teamWindow = async (name, data) => {
    const body = withLocalPaths(await renderTemplate("systems/mmrpg/templates/apps/team-maneuver.hbs", data));
    fs.writeFileSync(path.join(out, `manobra-${name}.html`), windowHtml({ title: "Manobra de equipe", classes: "marvel-multiverse mm-team-maneuver", width: 560, height: 520, body, tab: null }));
  };
  await teamWindow("rascunho", tmView.buildManeuverView({ messageId: null, actor: lider, draft: { type: "defensive", level: 2 } }));

  ChatMessage.created.length = 0;
  const gathering = await run.postGathering({ actor: lider, type: "defensive", level: 2 });
  for (const actor of [apoio, tanque]) await run.applyOp({ op: "join", messageId: gathering.id, actorId: actor.id, userId: game.user.id });
  await teamWindow("reuniao", tmView.buildManeuverView({ messageId: gathering.id, actor: lider }));
  const gatherCard = gathering.content;
  await run.applyOp({ op: "activate", messageId: gathering.id, userId: game.user.id });
  const activationCard = ChatMessage.created.at(-1).content;
  fs.writeFileSync(
    path.join(out, "manobra-chat.html"),
    chatPage(`<div class="chat">${gatherCard}</div><div class="chat">${activationCard}</div>`)
  );
}

console.log(`Prévia gerada em ${out}`);
