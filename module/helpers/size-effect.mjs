/**
 * O efeito de tamanho da ficha (Defesas, alcance, Corrida...), como a ficha o cria quando o tamanho muda.
 * Usado também pelo importador de fichas prontas: um personagem Grande já chega com o -1 nas Defesas.
 */

/**
 * Dados do efeito do tamanho, prontos para criar. Null para um tamanho que o sistema não conhece.
 * @param {string} sizeKey   Chave de CONFIG.MARVEL_MULTIVERSE.sizes ("big", "small"...)
 * @returns {object|null}
 */
export function sizeEffectData(sizeKey) {
  const effect = CONFIG.MARVEL_MULTIVERSE?.sizeEffects?.[sizeKey];
  if (!effect) return null;
  const data = foundry.utils.deepClone(effect);
  data.name = game.i18n.localize(effect.name);
  data.flags = { ...(data.flags ?? {}), mmrpg: { ...(data.flags?.mmrpg ?? {}), sizeEffect: sizeKey } };
  return data;
}
