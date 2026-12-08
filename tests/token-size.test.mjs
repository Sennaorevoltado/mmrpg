import { test } from "node:test";
import assert from "node:assert/strict";
import { loadSystem, sampleCharacter } from "./support/load-system.mjs";

await loadSystem();
const T = await import("../module/helpers/token-size.mjs");
const { sizeEffectData } = await import("../module/helpers/size-effect.mjs");

/** Cena de teste com tokens que guardam o que receberam. */
function scene(tokens, { hex = false, size = 100 } = {}) {
  const parent = { grid: { size, isHexagonal: hex }, tokens: [] };
  for (const data of tokens) {
    const token = {
      ...data,
      parent,
      async update(changes) {
        Object.assign(this, changes);
        return this;
      },
    };
    parent.tokens.push(token);
  }
  return parent;
}

function setup({ enabled = true, max = T.TOKEN_SIZE_MAX_DEFAULT } = {}) {
  game.settings.values.tokenSize = enabled;
  game.settings.values.tokenSizeMax = max;
}

async function resize(actor, sizeKey) {
  const old = actor.effects.filter((e) => e.getFlag("mmrpg", "sizeEffect"));
  if (old.length) await actor.deleteEmbeddedDocuments("ActiveEffect", old.map((e) => e.id));
  const data = sizeEffectData(sizeKey);
  if (data) await actor.createEmbeddedDocuments("ActiveEffect", [data]);
  return T.syncTokenSize(actor);
}

test("lado do token por tamanho, como no livro (Huge ocupa 5 x 5; Big e Small, um espaço), com o teto da mesa", () => {
  setup();
  assert.equal(T.tokenSpaces("average"), 1);
  assert.equal(T.tokenSpaces("big"), 1, "Big: \"They still occupy a single space\"");
  assert.equal(T.tokenSpaces("small"), 1);
  assert.equal(T.tokenSpaces("little"), 0.5, "Little e menores dividem o espaço: meio espaço, o menor do Foundry");
  assert.equal(T.tokenSpaces("microscopic"), 0.5);
  assert.equal(T.tokenSpaces("huge"), 5);
  assert.equal(T.tokenSpaces("gigantic"), 20);
  assert.equal(T.tokenSpaces("titanic"), 20, "teto padrão: 20");
  assert.equal(T.tokenSpaces("gargantuan", 320), 320, "sem teto, como no livro");
  assert.equal(T.tokenSpaces("titanic", 50), 50);
  assert.equal(T.tokenSpaces("desconhecido"), 1);
  assert.equal(T.tokenSpaces("little", 1), 0.5, "o teto não mexe nos pequenos");
});

test("o token acompanha o tamanho: modelo e tokens vinculados nas cenas, crescendo pelo centro", async () => {
  setup();
  const actor = sampleCharacter();
  const map = scene([
    { actorLink: true, actorId: actor.id, width: 1, height: 1, x: 1000, y: 1000 },
    { actorLink: true, actorId: actor.id, width: 3, height: 3, x: 0, y: 0 },
    { actorLink: false, actorId: actor.id, width: 1, height: 1, x: 0, y: 0 },
    { actorLink: true, actorId: "outro", width: 1, height: 1, x: 0, y: 0 },
    { actorLink: false, actorId: actor.id, width: 1, height: 1, x: 0, y: 0, delta: { effects: [{ name: "Encolhido" }] } },
  ]);
  game.scenes = [map];
  try {
    assert.equal(await resize(actor, "huge"), true);
    assert.equal(actor.system.size, "huge");
    assert.equal(actor.prototypeToken.width, 5);
    assert.equal(actor.prototypeToken.height, 5);
    assert.equal(actor.getFlag("mmrpg", "tokenSize"), 5);
    const [linked, manual, unlinked, other, own] = map.tokens;
    assert.deepEqual([linked.width, linked.height, linked.x, linked.y], [5, 5, 800, 800], "cresce 2 espaços para cada lado");
    assert.equal(manual.width, 3, "token redimensionado à mão fica como está");
    assert.equal(unlinked.width, 5, "token sem vínculo (o padrão do Foundry) segue o personagem");
    assert.equal(own.width, 1, "token sem vínculo com efeitos próprios fica com o tamanho dele");
    assert.equal(other.width, 1);

    assert.equal(await T.syncTokenSize(actor), false, "nada a mudar");

    await resize(actor, "gigantic");
    assert.deepEqual([linked.width, linked.x], [20, 800 - 7 * 100], "de 5 para 20: 7 espaços (o meio espaço fica de fora)");
    await resize(actor, "average");
    assert.deepEqual([linked.width, linked.height], [1, 1]);
    assert.equal(actor.prototypeToken.width, 1);
    assert.deepEqual([linked.x, linked.y], [1000, 1000], "1 -> 5 -> 20 -> 1: volta ao lugar de antes (2 + 7 - 9 espaços)");
  } finally {
    delete game.scenes;
  }
});

test("token sem vínculo muda só ele; grade hexagonal não desloca; desligado não mexe", async () => {
  setup();
  const map = scene([{ actorLink: false, width: 1, height: 1, x: 500, y: 500 }], { hex: true });
  const actor = sampleCharacter();
  actor.isToken = true;
  actor.token = map.tokens[0];
  await resize(actor, "huge");
  assert.deepEqual([actor.token.width, actor.token.x], [5, 500]);
  assert.equal(actor.getFlag("mmrpg", "tokenSize"), 5);

  setup({ enabled: false });
  const other = sampleCharacter();
  assert.equal(await resize(other, "huge"), false);
  assert.equal(other.prototypeToken.width ?? 1, 1);
  setup();
});

test("Little: meio espaço; teto da mesa vale para os gigantes", async () => {
  setup({ max: 10 });
  const actor = sampleCharacter();
  await resize(actor, "little");
  assert.equal(actor.prototypeToken.width, 0.5);
  await resize(actor, "titanic");
  assert.equal(actor.prototypeToken.width, 10);
  setup();
});
