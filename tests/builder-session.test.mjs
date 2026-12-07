/**
 * O Construtor entre uma abertura e outra: o rascunho guardado no navegador (uma entrada por personagem) e a abertura
 * automática ao criar um personagem. Sobre o Foundry simulado (tests/support).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadSystem } from "./support/load-system.mjs";

const sys = await loadSystem();
const session = await import("../module/helpers/builder-session.mjs");

/** Configurações limpas e registradas de novo, como no `init` de um mundo recém-aberto. */
function freshSettings() {
  game.settings.values = {};
  session.registerBuilderSettings();
}

const newActor = (data = {}) => new CONFIG.Actor.documentClass({ name: "Novato", type: "character", ...data });
const draft = (name = "Aranha") => ({ name, powers: ["p1"], abilities: { mle: 2 } });

/** Relógio que anda um milissegundo a cada leitura, para a ordem dos rascunhos ser exata. */
async function withClock(fn) {
  const real = Date.now;
  let now = 1_000_000;
  Date.now = () => (now += 1);
  try {
    return await fn();
  } finally {
    Date.now = real;
  }
}

/** Troca `console.warn` por uma lista, para conferir o aviso sem sujar a saída dos testes. */
async function collectWarnings(fn) {
  const real = console.warn;
  const warned = [];
  console.warn = (...args) => warned.push(args.map(String).join(" "));
  try {
    await fn();
  } finally {
    console.warn = real;
  }
  return warned;
}

/* -------------------------------------------- */
/*  Configurações                               */
/* -------------------------------------------- */

test("as duas configurações do Construtor são do cliente: os rascunhos escondidos, a abertura automática no menu", () => {
  game.settings.values = {};
  const calls = {};
  const real = game.settings.register;
  game.settings.register = function (scope, key, data) {
    calls[key] = { scope, data };
    return real.call(this, scope, key, data);
  };
  try {
    session.registerBuilderSettings();
  } finally {
    game.settings.register = real;
  }
  assert.deepEqual(Object.keys(calls).sort(), ["autoOpenBuilder", "builderDrafts"]);
  assert.equal(calls.builderDrafts.scope, "mmrpg");
  assert.equal(calls.builderDrafts.data.scope, "client", "o rascunho é deste navegador, não do mundo");
  assert.equal(calls.builderDrafts.data.config, false, "e não aparece no menu de configurações");
  assert.equal(calls.builderDrafts.data.type, Object);
  assert.deepEqual(calls.builderDrafts.data.default, {});
  assert.equal(calls.autoOpenBuilder.data.scope, "client");
  assert.equal(calls.autoOpenBuilder.data.config, true);
  assert.equal(calls.autoOpenBuilder.data.type, Boolean);
  assert.equal(calls.autoOpenBuilder.data.default, false, "como no vídeo de referência, o Construtor abre pelo menu ⋮ da ficha");
  assert.equal(game.i18n.localize(calls.autoOpenBuilder.data.name), "Abrir o Construtor ao criar um personagem");
  assert.match(game.i18n.localize(calls.autoOpenBuilder.data.hint), /menu ⋮ da ficha/);
  assert.match(game.i18n.localize(calls.autoOpenBuilder.data.hint), /abre sozinho/);
  assert.equal(session.DRAFTS_SETTING, "builderDrafts");
  assert.equal(session.AUTO_OPEN_SETTING, "autoOpenBuilder");
});

test("abertura automática: desligada por padrão; ligar na configuração vale; leitura que falha não liga", () => {
  freshSettings();
  assert.equal(session.autoOpenEnabled(), false);
  game.settings.values.autoOpenBuilder = false;
  assert.equal(session.autoOpenEnabled(), false);
  game.settings.values.autoOpenBuilder = true;
  assert.equal(session.autoOpenEnabled(), true);

  const real = game.settings.get;
  game.settings.get = () => {
    throw new Error("configuração ainda não registrada");
  };
  try {
    assert.equal(session.autoOpenEnabled(), false, "se a leitura falha, segue o padrão");
    assert.equal(session.loadSavedDraft("a1"), null, "e a leitura de rascunhos também não quebra");
  } finally {
    game.settings.get = real;
  }
});

/* -------------------------------------------- */
/*  Rascunho guardado                           */
/* -------------------------------------------- */

test("guardar o rascunho: uma entrada por personagem, com o passo e a hora; ler devolve o que foi guardado", async () => {
  freshSettings();
  assert.equal(session.loadSavedDraft("a1"), null, "nada guardado ainda");
  await withClock(async () => {
    assert.equal(await session.saveDraft("a1", { draft: draft("Aranha"), step: "powers" }), true);
    assert.equal(await session.saveDraft("a2", { draft: draft("Viúva"), step: "origin" }), true);
  });
  const one = session.loadSavedDraft("a1");
  assert.deepEqual(one.draft, draft("Aranha"));
  assert.equal(one.step, "powers");
  assert.ok(Number.isFinite(one.savedAt) && one.savedAt > 0);
  assert.equal(session.loadSavedDraft("a2").draft.name, "Viúva", "cada personagem tem o seu");
  assert.equal(session.loadSavedDraft("a3"), null);

  // guardar de novo troca o rascunho daquele personagem e não mexe nos outros
  assert.equal(await session.saveDraft("a1", { draft: draft("Aranha 2"), step: "review" }), true);
  assert.equal(session.loadSavedDraft("a1").draft.name, "Aranha 2");
  assert.equal(session.loadSavedDraft("a1").step, "review");
  assert.equal(session.loadSavedDraft("a2").draft.name, "Viúva");
});

test("o rascunho guardado é uma cópia: mexer no rascunho da janela depois não muda o que está guardado", async () => {
  freshSettings();
  const live = draft("Aranha");
  await session.saveDraft("a1", { draft: live, step: "traits" });
  live.name = "Mudou";
  live.powers.push("p2");
  live.abilities.mle = 9;
  const kept = session.loadSavedDraft("a1").draft;
  assert.deepEqual(kept, draft("Aranha"));
  assert.notEqual(kept.powers, live.powers);
});

test("guardar sem personagem ou sem rascunho não grava nada; um passo que não é texto vira texto", async () => {
  freshSettings();
  assert.equal(await session.saveDraft("", { draft: draft(), step: "x" }), false);
  assert.equal(await session.saveDraft(undefined, { draft: draft(), step: "x" }), false);
  assert.equal(await session.saveDraft("a1", { draft: null, step: "x" }), false);
  assert.deepEqual(game.settings.values.builderDrafts, {});
  await session.saveDraft("a1", { draft: draft(), step: undefined });
  assert.equal(session.loadSavedDraft("a1").step, "");
  await session.saveDraft("a1", { draft: draft(), step: 3 });
  assert.equal(session.loadSavedDraft("a1").step, "3");
});

test("leitura tolerante: valor torto na configuração, ou entrada sem rascunho, conta como nada guardado", async () => {
  freshSettings();
  for (const bad of ["publicroll", 7, null, [], true]) {
    game.settings.values.builderDrafts = bad;
    assert.equal(session.loadSavedDraft("a1"), null, `configuração ${JSON.stringify(bad)}`);
  }
  game.settings.values.builderDrafts = { a1: "texto", a2: { step: "origin" }, a3: { draft: "x" }, a4: null, a5: { draft: draft(), step: "origin", savedAt: 5 }, a6: { draft: null, step: "origin" } };
  for (const id of ["a1", "a2", "a3", "a4", "a6"]) assert.equal(session.loadSavedDraft(id), null, id);
  assert.equal(session.loadSavedDraft("a5").draft.name, "Aranha");

  // guardar sobre uma configuração torta recomeça do zero em vez de quebrar
  game.settings.values.builderDrafts = "publicroll";
  assert.equal(await session.saveDraft("a6", { draft: draft("Nova"), step: "concept" }), true);
  assert.deepEqual(Object.keys(game.settings.values.builderDrafts), ["a6"]);
});

test("passando de 30 personagens, o rascunho mais antigo sai; o que acabou de ser guardado fica", async () => {
  freshSettings();
  assert.equal(session.MAX_SAVED_DRAFTS, 30);
  await withClock(async () => {
    for (let n = 1; n <= 30; n++) await session.saveDraft(`a${n}`, { draft: draft(`P${n}`), step: "concept" });
    assert.equal(Object.keys(game.settings.values.builderDrafts).length, 30);
    // atualizar um antigo o torna o mais novo; quem sai é o próximo mais antigo
    await session.saveDraft("a1", { draft: draft("P1 de novo"), step: "concept" });
    assert.equal(Object.keys(game.settings.values.builderDrafts).length, 30, "atualizar não aumenta");
    await session.saveDraft("a31", { draft: draft("P31"), step: "concept" });
  });
  const ids = Object.keys(game.settings.values.builderDrafts);
  assert.equal(ids.length, 30);
  assert.ok(!ids.includes("a2"), "a2 era o mais antigo depois que a1 foi atualizada");
  assert.ok(ids.includes("a1") && ids.includes("a31") && ids.includes("a3"));
});

test("o rascunho que acabou de ser guardado nunca é o que sai, nem com o relógio atrasado; excesso antigo é aparado de uma vez", async () => {
  freshSettings();
  const future = 9_000_000_000_000;
  const crowded = {};
  for (let n = 1; n <= 34; n++) crowded[`velho${n}`] = { draft: draft(`V${n}`), step: "concept", savedAt: future + n };
  game.settings.values.builderDrafts = crowded;
  await withClock(() => session.saveDraft("novo", { draft: draft("Novo"), step: "concept" }));
  const ids = Object.keys(game.settings.values.builderDrafts);
  assert.equal(ids.length, 30, "35 viraram 30");
  assert.ok(ids.includes("novo"), "o guardado agora fica, mesmo com a data mais antiga de todas");
  assert.ok(!ids.includes("velho1") && !ids.includes("velho5") && ids.includes("velho6"), "saem os cinco mais antigos");
});

test("apagar o rascunho guardado: só o daquele personagem; sem nada guardado nem mexe na configuração", async () => {
  freshSettings();
  await session.saveDraft("a1", { draft: draft("A"), step: "concept" });
  await session.saveDraft("a2", { draft: draft("B"), step: "concept" });

  let writes = 0;
  const real = game.settings.set;
  game.settings.set = async function (...args) {
    writes += 1;
    return real.apply(this, args);
  };
  try {
    assert.equal(await session.clearSavedDraft("nao-tem"), false, "nada para apagar");
    assert.equal(writes, 0, "e nenhuma gravação à toa");
    assert.equal(await session.clearSavedDraft("a1"), true);
    assert.equal(writes, 1);
  } finally {
    game.settings.set = real;
  }
  assert.equal(session.loadSavedDraft("a1"), null);
  assert.equal(session.loadSavedDraft("a2").draft.name, "B");
});

test("se o navegador não deixa gravar, o aviso vai para o console e nada quebra", async () => {
  freshSettings();
  const real = game.settings.set;
  game.settings.set = async () => {
    throw new Error("cota do armazenamento estourada");
  };
  try {
    let saved;
    const warned = await collectWarnings(async () => {
      saved = await session.saveDraft("a1", { draft: draft(), step: "concept" });
    });
    assert.equal(saved, false);
    assert.equal(warned.length, 1);
    assert.match(warned[0], /não foi possível guardar o rascunho do Construtor/);

    game.settings.values.builderDrafts = { a1: { draft: draft(), step: "concept", savedAt: 1 } };
    let cleared;
    const again = await collectWarnings(async () => {
      cleared = await session.clearSavedDraft("a1");
    });
    assert.equal(cleared, false, "falhou ao apagar");
    assert.equal(again.length, 1);
  } finally {
    game.settings.set = real;
  }
});

/* -------------------------------------------- */
/*  Abrir ao criar um personagem                */
/* -------------------------------------------- */

test("abre sozinho só para o personagem novo e vazio, criado por esta pessoa, na ficha travada", () => {
  freshSettings();
  game.settings.values.autoOpenBuilder = true; // quem ligou a configuração
  const mine = game.user.id;
  assert.equal(session.shouldAutoOpen(newActor(), mine), true, "personagem novo, de quem criou");

  // outro usuário criou (o gancho roda em todos os clientes)
  assert.equal(session.shouldAutoOpen(newActor(), "outro-usuario"), false);
  assert.equal(session.shouldAutoOpen(newActor(), undefined), false);
  assert.equal(session.shouldAutoOpen(newActor(), mine, null), false, "sem usuário");
  assert.equal(session.shouldAutoOpen(newActor(), "u9", { id: "u9" }), true, "o usuário pode vir de fora");

  // não é personagem ou não é dono
  assert.equal(session.shouldAutoOpen(new CONFIG.Actor.documentClass({ name: "Capanga", type: "npc" }), mine), false);
  assert.equal(session.shouldAutoOpen(null, mine), false);
  const alheio = newActor();
  Object.defineProperty(alheio, "isOwner", { get: () => false });
  assert.equal(session.shouldAutoOpen(alheio, mine), false, "sem permissão de dono");

  // ficha que não é de personagem novo: livre, com itens, com atributos ou com Rank acima de 1
  assert.equal(session.shouldAutoOpen(newActor({ system: { freeEdit: true } }), mine), false, "edição livre ligada");
  assert.equal(session.shouldAutoOpen(newActor({ items: [{ name: "Durão", type: "trait" }] }), mine), false, "já tem itens (cópia ou importação)");
  assert.equal(session.shouldAutoOpen(newActor({ system: { abilities: { mle: { value: 2 } }, freeEdit: false } }), mine), false, "já tem atributos");
  assert.equal(session.shouldAutoOpen(newActor({ system: { attributes: { rank: { value: 2 } }, freeEdit: false } }), mine), false, "Rank 2");
  assert.equal(session.shouldAutoOpen(newActor({ system: { attributes: { rank: { value: 3 } }, freeEdit: false } }), mine), false, "Rank acima de 1");
  assert.equal(session.shouldAutoOpen(newActor({ system: { attributes: { rank: { value: 1 } } } }), mine), true, "Rank 1 é o de um personagem novo");

  // a pessoa desligou na configuração
  game.settings.values.autoOpenBuilder = false;
  assert.equal(session.shouldAutoOpen(newActor(), mine), false);
});

test("por padrão, criar um personagem não abre o Construtor: ele abre pelo menu ⋮ da ficha", async () => {
  freshSettings();
  const opened = [];
  assert.equal(session.shouldAutoOpen(newActor(), game.user.id), false);
  assert.equal(await session.autoOpenBuilder(newActor(), game.user.id, async (actor) => opened.push(actor.id)), false);
  assert.deepEqual(opened, []);
});

test("o gancho abre o Construtor do personagem novo uma vez e diz se abriu", async () => {
  freshSettings();
  game.settings.values.autoOpenBuilder = true; // quem ligou a configuração
  const opened = [];
  const open = async (actor) => opened.push(actor.id);
  const actor = newActor();
  assert.equal(await session.autoOpenBuilder(actor, game.user.id, open), true);
  assert.deepEqual(opened, [actor.id]);

  // quando não é o caso, não abre e não é erro
  assert.equal(await session.autoOpenBuilder(newActor(), "outro-usuario", open), false);
  assert.equal(await session.autoOpenBuilder(newActor({ items: [{ name: "Durão", type: "trait" }] }), game.user.id, open), false);
  assert.equal(opened.length, 1);
});

test("criar um personagem nunca falha por causa da janela: erro ao abrir só vira aviso no console", async () => {
  freshSettings();
  game.settings.values.autoOpenBuilder = true; // quem ligou a configuração
  const warned = await collectWarnings(async () => {
    assert.equal(await session.autoOpenBuilder(newActor(), game.user.id, async () => { throw new Error("sem ApplicationV2"); }), false);
    assert.equal(await session.autoOpenBuilder(newActor(), game.user.id, () => { throw new Error("falha síncrona"); }), false);
  });
  assert.equal(warned.length, 2);
  assert.match(warned[0], /não foi possível abrir o Construtor ao criar o personagem/);
});

test("o sistema liga as configurações no init e o gancho createActor ao Construtor", () => {
  const source = readFileSync(new URL("../mmrpg.mjs", import.meta.url), "utf8");
  assert.match(source, /registerBuilderSettings\(\);/);
  assert.match(source, /Hooks\.on\("createActor", \(actor, options, userId\) => autoOpenBuilder\(actor, userId, openLevelUp\)\);/);
  assert.match(source, /import \{ autoOpenBuilder, registerBuilderSettings \} from "\.\/module\/helpers\/builder-session\.mjs";/);
  assert.match(source, /import \{[^}]*\bopenLevelUp\b[^}]*\} from "\.\/module\/helpers\/levelup-app\.mjs";/);
});
