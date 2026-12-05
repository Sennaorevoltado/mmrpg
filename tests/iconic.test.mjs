/**
 * Itens icônicos (Expansão Avengers): as regras puras (Valor de Poder, custo, origem, dependência), a conta da construção,
 * a ficha do item, a lista na ficha do personagem e a conversão de um equipamento escrito no formato do livro.
 * Os dados dos testes são inventados: o conteúdo do livro não vai no pacote.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadSystem, sampleCharacter } from "./support/load-system.mjs";
import { renderTemplate } from "./support/foundry-stub.mjs";
import { accessibilityProblems, balanceProblems, leakedText } from "./support/html.mjs";
import { FakeElement, makeRoot, eventOn } from "./support/fake-dom.mjs";

const sys = await loadSystem();
const { MarvelMultiverseCharacterSheet, MarvelMultiverseItemSheet } = sys.sheets;
const I = await import("../module/helpers/iconic.mjs");
const R = await import("../module/helpers/rules.mjs");
const data = await import("../module/helpers/sheet-data.mjs");
const view = await import("../module/helpers/levelup-view.mjs");
const L = await import("../module/helpers/levelup.mjs");
const icons = await import("../module/helpers/item-icons.mjs");
const fs = await import("node:fs");

const ROOT = new URL("..", import.meta.url).pathname;
const pt = JSON.parse(fs.readFileSync(`${ROOT}lang/pt-BR.json`, "utf8"));
const en = JSON.parse(fs.readFileSync(`${ROOT}lang/en.json`, "utf8"));

function reset() {
  game.items.clear();
  sys.notices.warn.length = 0;
  sys.notices.info.length = 0;
  sys.notices.error.length = 0;
}

const abilities = (over = {}) => ({ mle: 0, agl: 0, res: 0, vig: 0, ego: 0, log: 0, ...over });
const power = (name, system = {}, granted = false) => ({ name, system: { powerSet: "Basic", ...system }, granted });
const iconic = (name, system = {}) => ({ name, system: { origin: "Magic", ownership: "owner", ...system } });
const codes = (report) => report.problems.map((p) => p.code);

/** Item icônico simples: n poderes e m restrições (de tipos diferentes), Valor de Poder = n - m. */
const SPEC = {
  powers: "Reduced Focus; Shield 1; Stackable (Shield 1); Weapon (Range: Reach)",
  restrictions: "Carried; Flashy; Requires: Shield 1 power",
};

/* -------------------------------------------- */
/*  Ler as linhas                               */
/* -------------------------------------------- */

test("poderes: o número no fim é o nível, o parêntese é a nota e o ponto e vírgula de dentro dele não separa", () => {
  const list = I.parsePowerLine("Mighty 4; Healing Factor; Elemental Protection 3 (Energy); Weapon (Range: Reach/5; Melee Damage Multiplier Bonus: +1)");
  assert.deepEqual(
    list.map((p) => [p.name, p.level, p.element]),
    [
      ["Mighty", 4, ""],
      ["Healing Factor", 0, ""],
      ["Elemental Protection", 3, "energy"],
      ["Weapon", 0, ""],
    ]
  );
  assert.match(list[3].note, /Melee Damage Multiplier Bonus/);
});

test("poderes: 'Weapon: Range ...; Melee Damage Multiplier ...' e frases com ponto e vírgula continuam o mesmo poder", () => {
  const weapon = I.parsePowerLine("Accuracy 1; Stackable; Weapon: Range Reach +1; Melee Damage Multiplier +1");
  assert.deepEqual(weapon.map((p) => p.name), ["Accuracy", "Stackable", "Weapon"]);
  assert.equal(I.powerCount(weapon), 3);

  const long = I.parsePowerLine("Godkiller; Power Slider (Bloodied): se o usuário tira Sucesso Fantástico; se for nocauteado, morre; Uru");
  assert.deepEqual(long.map((p) => p.name), ["Godkiller", "Power Slider", "Uru"]);

  // "Range 10" não vira um poder numerado de nível 10.
  const ranged = I.parsePowerLine("Ranged; Weapon: Range 10; Agility Damage Multiplier ×0");
  assert.deepEqual(ranged.map((p) => [p.name, p.level]), [["Ranged", 0], ["Weapon", 0]]);
});

test("restrições: o tipo vem do nome (Carried é Unattached, Flashy é Obvious, Requires é Access...)", () => {
  const kind = (text) => I.classifyRestriction(text);
  assert.equal(kind("Carried"), "unattached");
  assert.equal(kind("Worn"), "unattached");
  assert.equal(kind("Driven"), "unattached");
  assert.equal(kind("Flashy"), "obvious");
  assert.equal(kind("Menacing"), "obvious");
  assert.equal(kind("Bloodthirsty"), "challenging");
  assert.equal(kind("Challenging: traço Bloodthirsty"), "challenging");
  assert.equal(kind("Requires: Shield 1 power"), "access");
  assert.equal(kind("Tag Required (Worthy)"), "access");
  assert.equal(kind("Can only be used by the wise"), "access");
  assert.equal(kind("Requires a Challenging Ability Check"), "use");
  assert.equal(kind("Does No Actual Damage"), "use");
  assert.equal(kind("Use (precisa usar as mesmas opções)"), "use");
  assert.equal(kind("o poder X só funciona contra criaturas mágicas"), "use");
  assert.equal(kind("Algo que ninguém previu"), "");
  assert.deepEqual(I.parseRestrictionLine("Carried; Flashy").map((r) => r.kind), ["unattached", "obvious"]);
});

/* -------------------------------------------- */
/*  Valor de Poder, custo e problemas           */
/* -------------------------------------------- */

test("Valor de Poder: poderes menos restrições, com mínimo 1, e o poder numerado vale um por nível", () => {
  const spec = I.analyzeIconic(SPEC);
  assert.equal(spec.powerCount, 4);
  assert.equal(spec.restrictionCount, 3);
  assert.equal(spec.value, 1, "4 poderes - 3 restrições");

  assert.equal(I.analyzeIconic({ powers: "Mighty 4; Healing Factor", restrictions: "Carried" }).value, 4, "Mighty 4 vale 4: 5 poderes - 1 restrição");
  assert.equal(I.analyzeIconic({ powers: "Flight 1", restrictions: "Carried; Flashy; Loud" }).value, 1, "nunca abaixo de 1");
  assert.equal(I.analyzeIconic({ powers: "", restrictions: "" }).value, 1);
});

test("custo de ser dono: abate os poderes que o personagem já tem (no mínimo 1), por nível e por elemento", () => {
  const item = { powers: "Mighty 4; Healing Factor; Elemental Protection 2 (Energy)", restrictions: "Carried" };
  assert.equal(I.analyzeIconic(item).cost, 7 - 1, "sem nada: 7 poderes - 1 restrição");

  assert.equal(I.analyzeIconic(item, ["Mighty 1", "Mighty 2"]).overlap, 2, "tem os níveis 1 e 2 de Mighty");
  assert.equal(I.analyzeIconic(item, ["Mighty 2"]).overlap, 1, "só o nível 2");
  assert.equal(I.analyzeIconic(item, ["Healing Factor"]).overlap, 1);
  assert.equal(I.analyzeIconic(item, ["healing factor"]).overlap, 1, "sem diferença de maiúsculas");

  // Elemento: Fire não abate Energy; sem elemento num dos lados abate.
  assert.equal(I.analyzeIconic(item, ["Elemental Protection 1 (Fire)", "Elemental Protection 2 (Fire)"]).overlap, 0);
  assert.equal(I.analyzeIconic(item, ["Elemental Protection 1 (Energy)", "Elemental Protection 2 (Energy)"]).overlap, 2);
  assert.equal(I.analyzeIconic(item, ["Elemental Protection 1"]).overlap, 1);

  // Tudo igual: o custo mínimo é 1.
  const all = I.analyzeIconic({ powers: "Flight 1; Healing Factor", restrictions: "Carried" }, ["Flight 1", "Healing Factor"]);
  assert.equal(all.cost, 1);
  assert.equal(all.picks, 1);
});

test("emprestado não gasta nada; o dono gasta o custo", () => {
  assert.equal(I.analyzeIconic({ ...SPEC, ownership: "borrowed" }).picks, 0);
  assert.equal(I.analyzeIconic({ ...SPEC, ownership: "owner" }).picks, 1);
  assert.equal(I.analyzeIconic({ ...SPEC }).owner, true, "sem posse escrita, é dono");
  assert.equal(I.normalizeOwnership("qualquer coisa"), "owner");
});

test("o livro: no máximo 3 restrições, uma de cada tipo (Obvious pode repetir), poderes sem repetição, ao menos um poder", () => {
  const problems = (powers, restrictions) => I.itemProblems({ powers: I.parsePowerLine(powers), restrictions: I.parseRestrictionLine(restrictions) }).map((p) => p.code);
  assert.deepEqual(problems("Flight 1", "Carried"), []);
  assert.deepEqual(problems("", "Carried"), ["noPowers"]);
  assert.deepEqual(problems("Flight 1", "Carried; Flashy; Loud"), [], "Obvious pode repetir");
  assert.deepEqual(problems("Flight 1", "Carried; Worn"), ["repeatedKind"], "duas Unattached");
  assert.deepEqual(problems("Flight 1", "Carried; Flashy; Requires: X; Use (um)"), ["tooManyRestrictions"]);
  assert.deepEqual(problems("Flight 1; Flight 1", "Carried"), ["duplicatePower"]);
  // Restrição sem tipo conhecido não acusa repetição.
  assert.deepEqual(problems("Flight 1", "Sacrifice; Paired Item"), []);
});

test("origem: a do item só é nova se o personagem não tem a mesma, uma versão específica dela ou (Special Training) qualquer outra", () => {
  assert.equal(I.originCovered("Magic", ["Magic"]), true);
  assert.equal(I.originCovered("Magic", ["Magic: Sorcery"]), true, "versão específica da geral");
  assert.equal(I.originCovered("High-Tech", ["High Tech: Battle Suit"]), true, "hífen ou espaço");
  assert.equal(I.originCovered("High Tech", ["High-Tech"]), true);
  assert.equal(I.originCovered("Magic: Sorcery", ["Magic"]), false, "a geral não cobre a específica");
  assert.equal(I.originCovered("Alien", ["Mutant"]), false);
  assert.equal(I.originCovered("Special Training", ["Mutant"]), true, "exceção do livro");
  assert.equal(I.originCovered("Special Training", []), false);
  assert.equal(I.originCovered("", []), true, "item sem origem escrita não pede nada");
});

test("Patamar mínimo para o custo: 4 escolhas por Patamar, mais o bônus temático; zero se passa do Patamar 6", () => {
  assert.equal(I.rankNeeded(4), 1);
  assert.equal(I.rankNeeded(5), 2);
  assert.equal(I.rankNeeded(24), 6);
  assert.equal(I.rankNeeded(25), 0, "o herói não pode passar do Patamar 6");
  assert.equal(I.rankNeeded(26, 2), 6);
});

/* -------------------------------------------- */
/*  A soma da ficha                             */
/* -------------------------------------------- */

test("a soma dos itens: escolhas, origens novas (uma só vez), traços grátis e o poder 'Iconic Item: nome' que já está representado", () => {
  const items = [
    iconic("Espada", { origin: "Mythic: Asgardian", powers: "Mighty 2; Godkiller", restrictions: "Carried", reliance: "magic" }),
    iconic("Escudo", { ...SPEC, origin: "Mythic: Asgardian" }),
    iconic("Emprestado", { origin: "Alien", powers: "Flight 3", restrictions: "", ownership: "borrowed", reliance: "tech" }),
  ];
  const sum = I.iconicBuild({ items, powers: [], origins: ["Mutant"] });
  assert.equal(sum.picks, 2 + 1, "Espada: 3 poderes - 1; Escudo: 1; emprestado: 0");
  assert.deepEqual(sum.origins, ["Mythic: Asgardian"], "a mesma origem nova entra uma vez, e a do emprestado não entra");
  assert.deepEqual(sum.freeTraits, ["Magic Item Reliance"], "o emprestado não dá o traço de tecnologia");
  assert.ok(sum.represented.has("iconic item: espada") && sum.represented.has("iconic item: escudo"));
  assert.ok(!sum.represented.has("iconic item: emprestado"));
});

test("dois itens com poderes em comum: o segundo abate o que o primeiro já deu", () => {
  const items = [iconic("A", { powers: "Flight 2; Healing Factor", restrictions: "" }), iconic("B", { powers: "Flight 2; Stackable", restrictions: "" })];
  const sum = I.iconicBuild({ items });
  assert.deepEqual(sum.entries.map((e) => [e.name, e.picks, e.overlap]), [["A", 3, 0], ["B", 1, 2]]);
});

/* -------------------------------------------- */
/*  A conferência da construção                 */
/* -------------------------------------------- */

test("construção: os itens gastam escolhas de poder do dono e passam do limite como qualquer poder", () => {
  const base = R.buildReport({ rank: 1, abilities: abilities(), powers: [power("A"), power("B")] });
  assert.equal(base.powers.used, 2);
  const withItem = R.buildReport({ rank: 1, abilities: abilities(), powers: [power("A"), power("B")], iconic: [iconic("Escudo", SPEC)] });
  assert.equal(withItem.powers.used, 3, "o escudo custa 1");
  assert.equal(withItem.iconic.picks, 1);
  assert.ok(!codes(withItem).includes("powersOver"));

  const heavy = R.buildReport({ rank: 1, abilities: abilities(), powers: [power("A")], iconic: [iconic("Pesado", { powers: "Mighty 5", restrictions: "Carried" })] });
  assert.equal(heavy.powers.used, 1 + 4);
  assert.ok(codes(heavy).includes("powersOver"), "1 + 4 = 5 passa das 4 escolhas do Rank 1");

  const borrowed = R.buildReport({ rank: 1, abilities: abilities(), powers: [power("A")], iconic: [iconic("Pesado", { powers: "Mighty 5", restrictions: "Carried", ownership: "borrowed" })] });
  assert.equal(borrowed.powers.used, 1);
});

test("construção: o poder 'Iconic Item: nome' de um item que está na ficha não conta duas vezes", () => {
  const legacy = power("Iconic Item: Escudo", { powerSet: "Basic" });
  const only = R.buildReport({ rank: 1, abilities: abilities(), powers: [legacy] });
  assert.equal(only.powers.used, 1, "sem o item, o poder antigo conta como sempre");
  const both = R.buildReport({ rank: 1, abilities: abilities(), powers: [legacy], iconic: [iconic("Escudo", SPEC)] });
  assert.equal(both.powers.used, 1, "vale o custo do item (1), não o do item mais o do poder");
  const other = R.buildReport({ rank: 1, abilities: abilities(), powers: [power("Iconic Item: Outro")], iconic: [iconic("Escudo", SPEC)] });
  assert.equal(other.powers.used, 2, "o de outro item continua contando");
});

test("construção: os poderes que o personagem já tem abatem o custo do item", () => {
  const item = iconic("Martelo", { powers: "Flight 2; Healing Factor; Stackable", restrictions: "Carried" });
  const without = R.buildReport({ rank: 3, abilities: abilities(), iconic: [item] });
  assert.equal(without.iconic.picks, 3, "4 poderes - 1 restrição");
  const withPowers = R.buildReport({ rank: 3, abilities: abilities(), powers: [power("Flight 1"), power("Flight 2"), power("Healing Factor")], iconic: [item] });
  assert.equal(withPowers.iconic.picks, 1, "3 abatidos: sobra o mínimo de 1");
});

test("construção: a origem nova do item ocupa um lugar de origem (Extraordinary Origin libera) e a coberta não", () => {
  const item = iconic("Anel", { origin: "Alien", powers: "Flight 1", restrictions: "" });
  const none = R.buildReport({ rank: 2, abilities: abilities(), origins: ["Mutant"], iconic: [item] });
  assert.ok(codes(none).includes("originsOver"));
  assert.equal(none.origins.used, 2);
  const withTrait = R.buildReport({ rank: 2, abilities: abilities(), origins: ["Mutant"], traits: [{ name: "Extraordinary Origin" }], iconic: [item] });
  assert.ok(!codes(withTrait).includes("originsOver"));
  const same = R.buildReport({ rank: 2, abilities: abilities(), origins: ["Alien: Kree"], iconic: [item] });
  assert.ok(!codes(same).includes("originsOver"), "uma versão específica da origem do item cobre");
  const special = R.buildReport({ rank: 2, abilities: abilities(), origins: ["Mutant"], iconic: [iconic("Treino", { origin: "Special Training", powers: "Flight 1" })] });
  assert.ok(!codes(special).includes("originsOver"), "Special Training não pede origem extra");
});

test("construção: o traço de dependência vem de graça e não conta nas escolhas de traço", () => {
  const traits = [{ name: "A" }, { name: "Tech Reliance" }];
  const free = R.buildReport({ rank: 1, abilities: abilities(), traits, iconic: [iconic("Armadura", { powers: "Flight 1", reliance: "tech" })] });
  assert.equal(free.traits.used, 1, "só o A conta");
  assert.ok(!codes(free).includes("traitsOver"));
  const normal = R.buildReport({ rank: 1, abilities: abilities(), traits, iconic: [iconic("Armadura", { powers: "Flight 1", reliance: "" })] });
  assert.equal(normal.traits.used, 2);
  assert.ok(codes(normal).includes("traitsOver"), "sem a dependência no item, o traço gasta uma escolha");
  const borrowed = R.buildReport({ rank: 1, abilities: abilities(), traits, iconic: [iconic("Armadura", { powers: "Flight 1", reliance: "tech", ownership: "borrowed" })] });
  assert.equal(borrowed.traits.used, 2, "quem só empresta não ganha o traço de graça");
});

test("construção: o item mal montado avisa (sem poderes, restrições demais, tipo repetido, poder repetido)", () => {
  const report = R.buildReport({
    rank: 6,
    abilities: abilities(),
    iconic: [
      iconic("Vazio", { powers: "", restrictions: "Carried" }),
      iconic("Pesado", { powers: "Flight 1; Flight 1", restrictions: "Carried; Worn; Flashy; Loud" }),
    ],
  });
  const have = codes(report);
  for (const code of ["iconicNoPowers", "iconicTooManyRestrictions", "iconicRepeatedKind", "iconicDuplicatePower"]) assert.ok(have.includes(code), code);
  assert.ok(report.problems.filter((p) => p.code.startsWith("iconic")).every((p) => p.level === "warn" && p.item));
  assert.ok(report.ok, "são avisos: não travam");
});

test("os textos dos problemas existem nos dois idiomas, com o nome do item", () => {
  for (const lang of [pt, en]) {
    for (const code of ["iconicNoPowers", "iconicTooManyRestrictions", "iconicRepeatedKind", "iconicDuplicatePower"]) {
      assert.match(lang.MARVEL_MULTIVERSE.Build.Problem[code], /\{item\}/, code);
    }
  }
  const text = data.problemText({ level: "warn", code: "iconicRepeatedKind", item: "Escudo", restriction: "unattached" });
  assert.match(text, /Escudo/);
  assert.match(text, /Unattached/);
});

test("as listas de textos do item icônico têm as mesmas chaves em português e em inglês", () => {
  const keys = (obj, prefix = "") => Object.entries(obj).flatMap(([k, v]) => (v && typeof v === "object" ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`]));
  assert.deepEqual(keys(pt.MARVEL_MULTIVERSE.Iconic).sort(), keys(en.MARVEL_MULTIVERSE.Iconic).sort());
  assert.ok(pt.TYPES.Item.iconic && en.TYPES.Item.iconic);
});

/* -------------------------------------------- */
/*  O livro, em texto (compêndio)               */
/* -------------------------------------------- */

const BOOK = (extra = "") =>
  `<p><em>Sabor.</em></p><ul><li><strong>Origem (Origin):</strong> Magic</li><li><strong>Poderes (Powers):</strong> Flight 2; <strong>Weapon:</strong> Range Reach; Melee Damage Multiplier +1</li><li><strong>Restrições (Restrictions):</strong> Carried; Flashy</li><li><strong>Valor de Poder (Power Value):</strong> 1</li></ul>${extra}`;

test("a descrição escrita como no livro vira origem, poderes, restrições e Valor de Poder (inclusive com negrito dentro da lista)", () => {
  const parsed = I.parseIconicDescription(BOOK());
  assert.equal(parsed.origin, "Magic");
  assert.equal(parsed.powers, "Flight 2; Weapon: Range Reach; Melee Damage Multiplier +1");
  assert.equal(parsed.restrictions, "Carried; Flashy");
  assert.equal(parsed.stated, 1);
  const info = I.analyzeIconic(parsed);
  assert.equal(info.value, parsed.stated, "a conta bate com o Valor de Poder escrito");

  assert.equal(I.parseIconicDescription(BOOK().replace("Carried; Flashy", "Nenhuma")).restrictions, "", "'Nenhuma' é sem restrição");
  assert.equal(I.parseIconicDescription(BOOK().replace("</strong> 1</li>", "</strong> 15.</li>")).stated, 15, "ponto final depois do número");
  assert.equal(I.parseIconicDescription("<p>Só texto.</p>"), null);
  assert.equal(I.parseIconicDescription(""), null);
});

test("'Veja X: funcionalmente idêntico' aponta para o item citado; a descrição sem as linhas fica só com o texto", () => {
  assert.equal(I.referencedItem("<p><em>Outro.</em> Veja <strong>Mjolnir</strong>: funcionalmente idêntico.</p>"), "Mjolnir");
  assert.equal(I.referencedItem("<p>Nada.</p>"), "");
  assert.equal(I.stripIconicLabels(BOOK()), "<p><em>Sabor.</em></p>");
  assert.match(I.stripIconicLabels(BOOK("<ul><li><strong>Nota:</strong> fica.</li></ul>")), /Nota/, "o que não é rótulo do item continua");
  assert.equal(I.relianceFromText("<p>Precisa de Tech Reliance.</p>"), "tech");
  assert.equal(I.relianceFromText("<p>Magic Item Reliance.</p>"), "magic");
  assert.equal(I.relianceFromText(BOOK()), "");
});

/* -------------------------------------------- */
/*  O tipo de item                              */
/* -------------------------------------------- */

test("o tipo 'iconic' está registrado e nasce dono, sem dependência, com o ícone da categoria", async () => {
  reset();
  const json = JSON.parse(fs.readFileSync(`${ROOT}system.json`, "utf8"));
  assert.ok("iconic" in json.documentTypes.Item);
  const item = await Item.create({ name: "Escudo", type: "iconic" });
  assert.equal(item.system.ownership, "owner");
  assert.equal(item.system.reliance, "");
  assert.equal(item.system.powers, "");
  assert.equal(item.img, `${icons.ICON_ROOT}/categorias/itens-iconicos.svg`);
  assert.ok(fs.existsSync(`${ROOT}icons/default/categorias/itens-iconicos.svg`));
});

test("o importador aceita o tipo", async () => {
  const { ITEM_TYPES } = await import("../module/helpers/importer.mjs");
  assert.ok(ITEM_TYPES.includes("iconic"));
});

/* -------------------------------------------- */
/*  A ficha do item                             */
/* -------------------------------------------- */

async function renderIconic(system = {}, { actor = null } = {}) {
  const item = actor ? actor.items.contents.find((i) => i.type === "iconic") : new CONFIG.Item.documentClass({ name: "Escudo de teste", type: "iconic", system });
  const sheet = new MarvelMultiverseItemSheet(item);
  const html = await renderTemplate(sheet.template, sheet.getData());
  return { sheet, html, item };
}

test("ficha do item icônico: mostra a conta, o tipo de cada restrição, a origem e os campos com nome", async () => {
  reset();
  const { html, sheet } = await renderIconic({ ...SPEC, origin: "Magic", reliance: "magic" });
  assert.deepEqual(balanceProblems(html), []);
  assert.deepEqual(leakedText(html), []);
  assert.deepEqual(accessibilityProblems(html), []);
  assert.match(html, /Valor de Poder 1/);
  assert.match(html, /Poderes 4 − restrições 3/);
  assert.match(html, /Carried: Unattached/);
  assert.match(html, /Flashy: Obvious/);
  assert.match(html, /Requires: Shield 1 power: Access/);
  assert.match(html, /Magic Item Reliance/);
  assert.match(html, /name="system\.origin"/);
  assert.match(html, /name="system\.powers"/);
  assert.match(html, /name="system\.restrictions"/);
  assert.match(html, /<option value="borrowed"/);
  assert.equal(sheet.options.width, 560);
});

test("ficha do item icônico: item sem poderes e com restrição repetida mostra os avisos", async () => {
  reset();
  const { html } = await renderIconic({ powers: "", restrictions: "Carried; Worn" });
  assert.match(html, /não dá nenhum poder/);
  assert.match(html, /mais de uma restrição do tipo Unattached/);
});

test("ficha do item icônico dentro de uma ficha: custo com os poderes que o personagem já tem, origem nova e posse emprestada", async () => {
  reset();
  const actor = sampleCharacter({
    items: [
      { name: "Flight 1", type: "power", system: { powerSet: "Flight" } },
      { name: "Mutant", type: "origin" },
      { name: "Anel", type: "iconic", system: { origin: "Alien", powers: "Flight 1; Healing Factor", restrictions: "Carried", reliance: "tech" } },
    ],
  });
  let { html } = await renderIconic({}, { actor });
  assert.match(html, /Custa [^<]*1 escolha\(s\) de poder/, "2 poderes - 1 restrição = 1; abate Flight 1 mas o mínimo é 1");
  assert.match(html, /já tem 1 dos poderes/);
  assert.match(html, /A origem Alien é nova/);
  assert.match(html, /Tech Reliance/);

  actor.items.contents.find((i) => i.type === "iconic").system.ownership = "borrowed";
  ({ html } = await renderIconic({}, { actor }));
  assert.match(html, /Emprestado: não gasta escolhas/);
  assert.doesNotMatch(html, /A origem Alien é nova/);
});

/* -------------------------------------------- */
/*  A ficha do personagem                       */
/* -------------------------------------------- */

const render = async (actor) => {
  const sheet = new MarvelMultiverseCharacterSheet(actor);
  return { sheet, html: await renderTemplate(sheet.template, sheet.getData()) };
};

test("ficha do personagem: aba Equipamento lista os itens icônicos com valor, custo e posse, e dá o botão de criar", async () => {
  reset();
  const actor = sampleCharacter({
    items: [
      { name: "Escudo", type: "iconic", system: { ...SPEC, origin: "Magic" } },
      { name: "Tocha", type: "iconic", system: { powers: "Flight 3", restrictions: "", ownership: "borrowed" } },
    ],
  });
  const { html } = await render(actor);
  assert.deepEqual(balanceProblems(html), []);
  assert.deepEqual(leakedText(html), []);
  assert.match(html, /mm-iconic-list/);
  assert.match(html, /Itens icônicos/);
  assert.match(html, /Valor 1 · custa 1/);
  assert.match(html, /Valor 3/);
  assert.match(html, />Dono</);
  assert.match(html, />Emprestado</);
  assert.match(html, /data-type="iconic"/);
  assert.doesNotMatch(html, /Nenhum item icônico/);

  const empty = (await render(sampleCharacter())).html;
  assert.match(empty, /Nenhum item icônico/);
});

test("ficha do personagem: a conferência da construção conta o item", () => {
  reset();
  const actor = sampleCharacter({ items: [{ name: "Escudo", type: "iconic", system: { ...SPEC, origin: "Magic" } }] });
  const report = data.buildSummary(actor);
  assert.equal(report.iconic.picks, 1);
  assert.ok(report.powers.used >= 1);
  const without = data.buildSummary(sampleCharacter());
  assert.equal(report.powers.used, without.powers.used + 1);
});

test("o Construtor lê os itens icônicos da ficha e conta o custo deles", () => {
  reset();
  const actor = sampleCharacter({ items: [{ name: "Escudo", type: "iconic", system: { ...SPEC, origin: "Magic" } }] });
  const state = view.captureState(actor);
  assert.equal(state.iconic.length, 1);
  assert.equal(state.iconic[0].system.origin, "Magic");
  const plain = view.captureState(sampleCharacter());
  const baseUsed = R.buildReport({ rank: plain.rank, abilities: plain.abilities, powers: plain.powers, traits: plain.traits, iconic: plain.iconic }).powers.used;
  const used = L.previewReport(state, { powers: [], traits: [], tags: [], origins: [], occupations: [] }, L.newDraft(state)).powers.used;
  assert.equal(used, baseUsed + 1, "o rascunho conta o item");
  // Origem do item ocupa um lugar de origem no Construtor.
  const alien = view.captureState(sampleCharacter({ items: [{ name: "Anel", type: "iconic", system: { origin: "Alien", powers: "Flight 1" } }] }));
  const world = { powers: [], traits: [], tags: [], origins: [], occupations: [] };
  assert.equal(L.backgroundRoom(alien, world, L.newDraft(alien), "origin"), 0 - 0 + Math.max(0, 1 - alien.origins.length - 1));
});

test("o Construtor sugere o próximo Rank quando o item icônico completa as escolhas de poder", () => {
  const points = R.abilityPointsForRank(1);
  const state = (iconicItems) => ({
    rank: 1,
    rankCap: 6,
    abilities: abilities({ mle: points }),
    powers: [power("A"), power("B"), power("C")],
    traits: [{ name: "T" }],
    tags: [],
    origins: [],
    occupations: [],
    iconic: iconicItems,
    powerTraitSwaps: 0,
    powerPointSwaps: 0,
    extraPoints: 0,
  });
  assert.equal(L.suggestedRank(state([])), 1, "3 de 4 escolhas: ainda falta uma");
  assert.equal(L.suggestedRank(state([iconic("Escudo", SPEC)])), 2, "o escudo custa a quarta: construção completa, sugere o Rank 2");
});

/* -------------------------------------------- */
/*  Usar o item no chat                         */
/* -------------------------------------------- */

test("usar o item icônico mostra no chat a origem, os poderes, as restrições e o Valor de Poder", async () => {
  reset();
  const { ChatMessage } = await import("./support/foundry-stub.mjs");
  ChatMessage.created.length = 0;
  const actor = sampleCharacter({ items: [{ name: "Escudo", type: "iconic", system: { ...SPEC, origin: "Magic", description: "<p>Texto.</p>" } }] });
  await actor.items.contents.find((i) => i.type === "iconic").roll();
  assert.equal(ChatMessage.created.length, 1);
  const card = ChatMessage.created[0].content;
  assert.match(card, /Origem:<\/b> Magic/);
  assert.match(card, /Poderes:<\/b> Reduced Focus; Shield 1/);
  assert.match(card, /Restrições:<\/b> Carried; Flashy/);
  assert.match(card, /Valor de Poder:<\/b> 1/);
  assert.match(card, /Texto\./);
});

/* -------------------------------------------- */
/*  Converter o equipamento                     */
/* -------------------------------------------- */

const gear = (name, description) => ({ name, type: "item", system: { description } });

test("converter: o equipamento escrito como item icônico vira item icônico na ficha, no lugar dele", async () => {
  reset();
  const actor = sampleCharacter({ items: [gear("Escudo do Teste", BOOK("<ul><li><strong>Nota:</strong> fica.</li></ul>"))] });
  const item = actor.items.contents[0];
  const created = await item.toIconic();
  assert.equal(created.type, "iconic");
  assert.equal(created.name, "Escudo do Teste");
  assert.equal(created.system.origin, "Magic");
  assert.equal(created.system.powers, "Flight 2; Weapon: Range Reach; Melee Damage Multiplier +1");
  assert.equal(created.system.restrictions, "Carried; Flashy");
  assert.equal(created.system.ownership, "owner");
  assert.match(created.system.description, /Sabor/);
  assert.doesNotMatch(created.system.description, /Origem \(Origin\)/);
  assert.match(created.system.description, /Nota/);
  assert.equal(actor.items.contents.filter((i) => i.type === "item").length, 0, "o equipamento saiu da ficha");
  assert.equal(actor.items.contents.filter((i) => i.type === "iconic").length, 1);
  assert.match(sys.notices.info.at(-1), /virou item icônico/);
  assert.equal(I.analyzeIconic(created.system).value, 1, "o mesmo Valor de Poder do livro");
});

test("converter: um equipamento que só remete a outro usa os poderes do citado", async () => {
  reset();
  const actor = sampleCharacter({
    items: [gear("Modelo", BOOK()), gear("Cópia", "<p><em>Outra forma.</em> Veja <strong>Modelo</strong>: funcionalmente idêntico.</p>")],
  });
  const copy = actor.items.contents.find((i) => i.name === "Cópia");
  const created = await copy.toIconic();
  assert.equal(created.name, "Cópia");
  assert.equal(created.system.origin, "Magic");
  assert.match(created.system.description, /Outra forma/);
  assert.equal(actor.items.contents.find((i) => i.name === "Modelo")?.type, "item", "o citado fica como está");
});

test("converter: sem o item citado, ou sem o formato do livro, avisa e não muda nada", async () => {
  reset();
  const actor = sampleCharacter({
    items: [gear("Cópia", "<p>Veja <strong>Inexistente</strong>: igual.</p>"), gear("Corda", "<p>Uma corda.</p>")],
  });
  assert.equal(await actor.items.contents.find((i) => i.name === "Cópia").toIconic(), null);
  assert.match(sys.notices.warn.at(-1), /Inexistente/);
  assert.equal(await actor.items.contents.find((i) => i.name === "Corda").toIconic(), null);
  assert.match(sys.notices.warn.at(-1), /Corda/);
  assert.equal(actor.items.contents.length, 2);
  assert.equal(await new CONFIG.Item.documentClass({ name: "Arma", type: "weapon" }).toIconic(), null, "só equipamento converte");
});

test("converter no mundo: o equipamento original não é apagado", async () => {
  reset();
  const world = new CONFIG.Item.documentClass({ name: "Do Mundo", type: "item", system: { description: BOOK() } });
  game.items.set(world.id, world);
  const created = await world.toIconic();
  assert.equal(created.type, "iconic");
  assert.ok(game.items.get(world.id), "o original continua no mundo");
});

test("ficha do personagem: só o equipamento no formato do livro ganha o botão de converter, e o clique converte", async () => {
  reset();
  const actor = sampleCharacter({ items: [gear("Escudo do Teste", BOOK()), gear("Corda", "<p>Uma corda.</p>")] });
  const { html, sheet } = await render(actor);
  const buttons = [...html.matchAll(/iconic-convert/g)];
  assert.equal(buttons.length, 1);
  assert.match(html, /aria-label="Converter em item icônico"/);

  const row = new FakeElement({ tag: "li", classes: ["item"], dataset: { itemId: actor.items.contents.find((i) => i.name === "Escudo do Teste").id } });
  const button = new FakeElement({ tag: "a", classes: ["item-control", "iconic-convert"], parent: row });
  const root = makeRoot();
  sheet.activateListeners(root);
  root.fire("click", eventOn(button));
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(actor.items.contents.filter((i) => i.type === "iconic").length, 1);
});
