/**
 * O token acompanha o tamanho do personagem.
 *
 * Livro Básico, cap. 7 (Resize): "Apply a character's size multiplier to their reach, the number of spaces they occupy,
 * their speed and their throwing ranges"; "A huge-size character, for instance, occupies a cube that is 5 spaces on a
 * side". Big e Small "still occupy a single space" (traços Big e Small). Little e menores não ocupam um espaço inteiro
 * (dividem o espaço com outro): o token fica com meio espaço, o menor tamanho que o Foundry aceita.
 */

const SCOPE = "mmrpg";

/** Lado do token (em espaços) de cada tamanho, como no livro. */
export const TOKEN_SPACES = Object.freeze({
  microscopic: 0.5,
  miniature: 0.5,
  tiny: 0.5,
  little: 0.5,
  small: 1,
  average: 1,
  big: 1,
  huge: 5,
  gigantic: 20,
  titanic: 80,
  gargantuan: 320,
});

/** Teto padrão do lado do token: Gigantic (20). Titanic (80) e Gargantuan (320) cobririam o mapa. */
export const TOKEN_SIZE_MAX_DEFAULT = 20;

/** Registra as configurações do token. Chamado no `init`. */
export function registerTokenSizeSettings() {
  const resync = () => {
    if (!game.user?.isGM) return;
    for (const actor of game.actors ?? []) syncTokenSize(actor).catch((err) => console.warn("mmrpg | tamanho do token", err));
  };
  game.settings.register(SCOPE, "tokenSize", {
    name: "MARVEL_MULTIVERSE.Settings.tokenSize.name",
    hint: "MARVEL_MULTIVERSE.Settings.tokenSize.hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: (value) => value && resync(),
  });
  game.settings.register(SCOPE, "tokenSizeMax", {
    name: "MARVEL_MULTIVERSE.Settings.tokenSizeMax.name",
    hint: "MARVEL_MULTIVERSE.Settings.tokenSizeMax.hint",
    scope: "world",
    config: true,
    type: Number,
    default: TOKEN_SIZE_MAX_DEFAULT,
    range: { min: 1, max: 320, step: 1 },
    onChange: resync,
  });
}

/** O token acompanha o tamanho? (padrão: sim) */
export function tokenSizeEnabled() {
  try {
    return game.settings.get(SCOPE, "tokenSize") !== false;
  } catch (err) {
    return true;
  }
}

/** Teto do lado do token, em espaços. */
export function tokenSizeMax() {
  try {
    const value = Number(game.settings.get(SCOPE, "tokenSizeMax"));
    return Number.isFinite(value) && value >= 1 ? value : TOKEN_SIZE_MAX_DEFAULT;
  } catch (err) {
    return TOKEN_SIZE_MAX_DEFAULT;
  }
}

/**
 * Lado do token, em espaços, para um tamanho (com o teto da mesa). Tamanho desconhecido: 1.
 * @param {string} sizeKey
 * @param {number} [max]
 */
export function tokenSpaces(sizeKey, max = tokenSizeMax()) {
  const side = TOKEN_SPACES[sizeKey] ?? 1;
  return side <= 1 ? side : Math.min(side, Math.max(1, Math.floor(max)));
}

/**
 * Tokens do personagem nas cenas. Num token sem vínculo, só ele. No personagem do mundo, os vinculados e os sem vínculo
 * que seguem o personagem: os que não têm efeitos próprios nem um tamanho próprio (o padrão do Foundry é o token sem
 * vínculo, e ele herda os efeitos do personagem).
 */
function tokensOf(actor) {
  if (actor.isToken) return actor.token ? [actor.token] : [];
  const follows = (token) => {
    const delta = token.delta?._source ?? token.delta ?? {};
    return !(delta.effects?.length) && !delta.system?.size;
  };
  const out = [];
  for (const scene of game.scenes ?? []) {
    for (const token of scene.tokens ?? []) {
      if (token.actorId !== actor.id) continue;
      if (token.actorLink || follows(token)) out.push(token);
    }
  }
  return out;
}

/**
 * Deslocamento para o token crescer ou encolher pelo centro, em espaços inteiros (a grade continua alinhada).
 * Em grade hexagonal, o token fica onde está.
 */
export function centerShift(tokenDoc, before, after) {
  const grid = tokenDoc.parent?.grid;
  if (grid?.isHexagonal) return {};
  const size = Number(grid?.size) || 100;
  const steps = Math.trunc((after - before) / 2);
  if (!steps) return {};
  return { x: Math.round(Number(tokenDoc.x ?? 0) - steps * size), y: Math.round(Number(tokenDoc.y ?? 0) - steps * size) };
}

/**
 * Põe o token do personagem (o modelo e os que estão nas cenas) no tamanho de agora. Só mexe no token que está no
 * tamanho que o sistema pôs da última vez (ou 1, o padrão): token que o Narrador redimensionou à mão fica como está.
 * @param {Actor} actor
 * @returns {Promise<boolean>}   Verdadeiro se algo mudou
 */
export async function syncTokenSize(actor) {
  if (!actor?.system || !tokenSizeEnabled()) return false;
  const want = tokenSpaces(actor.system.size);
  const last = Number(actor.getFlag?.(SCOPE, "tokenSize"));
  const before = Number.isFinite(last) && last > 0 ? last : 1;
  if (want === before) return false;

  const ours = (doc) => Number(doc?.width ?? 1) === before && Number(doc?.height ?? 1) === before;
  if (actor.isToken) await actor.setFlag(SCOPE, "tokenSize", want);
  else {
    const proto = actor.prototypeToken?._source ?? actor.prototypeToken;
    const update = { [`flags.${SCOPE}.tokenSize`]: want };
    if (ours(proto)) Object.assign(update, { "prototypeToken.width": want, "prototypeToken.height": want });
    await actor.update(update);
  }
  for (const token of tokensOf(actor)) {
    if (!ours(token)) continue;
    await token.update({ width: want, height: want, ...centerShift(token, before, want) });
  }
  return true;
}
