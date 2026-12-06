/**
 * Desarmar (Vingadores, capítulo 8): uma ação nova, no lugar das regras de atacar objetos que outro personagem usa.
 * Só funções puras (sem Foundry).
 *
 * Regras do livro:
 *  - ataque de Corpo a Corpo ou de Agilidade, com Trouble, contra o objeto ou a arma na mão de outro personagem;
 *  - se quem desarma já agarrou o alvo, o Trouble some; se outro personagem agarrou o alvo, o Trouble soma com o
 *    das regras normais de atacar quem está preso;
 *  - acertou: o alvo larga o que segura, numa casa vizinha; Sucesso Fantástico: o item é destruído;
 *  - Fantástico num ataque corpo a corpo: quem desarma pode pegar o item em vez de destruí-lo (se não está preso ao alvo);
 *  - pegar e preparar de novo um item largado pede uma ação;
 *  - item icônico não é destruído desse jeito;
 *  - só vale contra armas comuns de mão (espadas, armas de fogo, improvisadas): nada de metralhadora montada nem arma presa ao corpo.
 */

/** Os atributos que a ação aceita (Corpo a Corpo e Agilidade). */
export const DISARM_ABILITIES = Object.freeze(["mle", "agl"]);

/** O atributo pedido, ou Corpo a Corpo se não vale. */
export function normalizeDisarmAbility(key) {
  return DISARM_ABILITIES.includes(key) ? key : "mle";
}

/**
 * Quantos Troubles o ataque tem. Um Trouble de base; quem já agarrou o alvo o perde; um alvo preso por outro soma mais um.
 * @param {{grabbedByAttacker?: boolean, grabbedByOther?: boolean}} input
 * @returns {number}  0, 1 ou 2
 */
export function disarmTroubles({ grabbedByAttacker = false, grabbedByOther = false } = {}) {
  return (grabbedByAttacker ? 0 : 1) + (grabbedByOther ? 1 : 0);
}

/**
 * Por que a ação não vale contra aquele objeto (ou `null` se vale).
 * @param {{mounted?: boolean, attached?: boolean}} input
 * @returns {"attached"|"mounted"|null}
 */
export function disarmBlock({ mounted = false, attached = false } = {}) {
  if (attached) return "attached";
  if (mounted) return "mounted";
  return null;
}

/**
 * O que acontece com o objeto se o ataque acerta.
 * @param {object} input
 * @param {boolean|null} input.hit        Acertou? (`null` se ainda não dá para saber: sem alvo marcado)
 * @param {boolean} input.fantastic       O dado Marvel deu o "M"
 * @param {string} input.ability          O atributo do ataque
 * @param {boolean} [input.iconic=false]  O item é icônico (não se destrói)
 * @returns {{hit: boolean|null, effect: "none"|"drop"|"destroy", take: boolean, protectedByIconic: boolean}}
 *   `effect` é o que vale se acertou ("none" só quando errou); `take`: quem desarma pode pegar o item em vez de
 *   destruí-lo (Fantástico em ataque corpo a corpo).
 */
export function disarmOutcome({ hit, fantastic, ability, iconic = false }) {
  if (hit === false) return { hit: false, effect: "none", take: false, protectedByIconic: false };
  const known = hit === true ? true : null;
  if (!fantastic) return { hit: known, effect: "drop", take: false, protectedByIconic: false };
  return { hit: known, effect: iconic ? "drop" : "destroy", take: ability === "mle", protectedByIconic: !!iconic };
}

/** Os textos de resultado do cartão (chaves dentro de `Disarm.Card`). */
export const DISARM_OUTCOME_KEYS = Object.freeze(["miss", "drop", "destroy", "destroyOrTake", "iconicDrop", "iconicTake"]);

/**
 * Qual texto do cartão descreve o resultado (chave dentro de `Disarm.Card`).
 * @param {{effect: string, take: boolean}} outcome   O que `disarmOutcome` devolveu
 * @param {boolean} fantastic
 * @returns {"miss"|"drop"|"destroy"|"destroyOrTake"|"iconicDrop"|"iconicTake"}
 */
export function disarmOutcomeKey(outcome, fantastic) {
  if (outcome.effect === "none") return "miss";
  if (outcome.effect === "destroy") return outcome.take ? "destroyOrTake" : "destroy";
  if (fantastic) return outcome.take ? "iconicTake" : "iconicDrop";
  return "drop";
}
