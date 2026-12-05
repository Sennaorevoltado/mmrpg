/**
 * Resultados do d616 em funções puras (sem Foundry): qual resultado vale em cada dado, Fantástico,
 * e o que Edge e Trouble fazem depois da rolagem.
 *
 * O d616 são três dados: d6, dado Marvel e d6 (nessa ordem). No dado Marvel o resultado 1 é o "M":
 * conta 6 e é Sucesso Fantástico.
 *
 * Edge: rola o dado de novo e fica com o MELHOR. Trouble: rola de novo e fica com o PIOR.
 * O "M" é o melhor resultado possível do dado Marvel (melhor que um 6 comum).
 * Edges e troubles se empilham (Livro Básico): dá para re-rolar o mesmo dado de novo ou dados diferentes.
 * Um Fantástico Supremo (6, M, 6) é sucesso automático e ignora qualquer Trouble.
 */

import { toInt } from "./rules.mjs";

/** Posição do dado Marvel no grupo {d6, dM, d6}. */
export const MARVEL_INDEX = 1;

/** Modificador que o Foundry usa para cada ação: Edge mantém o maior (kh), Trouble o menor (kl). */
export const RETRO_MODIFIER = Object.freeze({ edge: "kh", trouble: "kl" });

/** Resultado que vale num dado: o último ativo e não descartado (null se não houver). */
export function activeResult(results) {
  const list = Array.isArray(results) ? results : [];
  for (let i = list.length - 1; i >= 0; i--) {
    const r = list[i];
    if (r && r.active !== false && !r.discarded) return r;
  }
  return null;
}

/** Valor que o resultado soma no total (no dado Marvel o "M" vale 6). */
export function countedValue(result, { marvel = false } = {}) {
  const face = toInt(result?.result);
  return marvel && face === 1 ? 6 : face;
}

/** O resultado é o "M" do dado Marvel? */
export function isFantasticResult(result) {
  return toInt(result?.result) === 1;
}

/** Edge ou Trouble que o dado já recebeu, olhando o modificador dele (kh ou kl). */
export function retroKind(modifiers) {
  const list = Array.isArray(modifiers) ? modifiers : [];
  if (list.includes(RETRO_MODIFIER.edge)) return "edge";
  if (list.includes(RETRO_MODIFIER.trouble)) return "trouble";
  return null;
}

/** O dado já foi re-rolado alguma vez? (ele guarda mais de um resultado) */
export function retroUsed(results) {
  return Array.isArray(results) && results.length > 1;
}

/**
 * Quantas vezes e como o dado foi re-rolado, na ordem: "edge", "trouble", "karma-edge", "karma-trouble".
 * Vem do que a rolagem guardou no dado; rolagens antigas só sabem o último (pelo modificador).
 * @param {{results?: object[], modifiers?: string[], options?: {retro?: string[]}}} die
 * @returns {string[]}
 */
export function retroActions(die) {
  const saved = Array.isArray(die?.options?.retro) ? die.options.retro.filter((a) => typeof a === "string") : [];
  if (saved.length) return saved;
  const extra = Math.max(0, (die?.results?.length ?? 1) - 1);
  const kind = retroKind(die?.modifiers);
  return kind ? Array.from({ length: extra || 1 }, () => kind) : [];
}

/** Motivo pelo qual Edge ou Trouble não valem nesta rolagem ("supreme": o 6, M, 6 ignora Trouble), ou null. */
export function retroBlockedReason(action, summary) {
  if (action === "trouble" && summary?.supreme) return "supreme";
  return null;
}

/**
 * O dado que o Trouble obriga a re-rolar: o MELHOR dos três ("M" é sempre o melhor).
 * Se mais de um empata, o dado Marvel vai primeiro (é o que decide dano e Fantástico), depois o da esquerda.
 * @param {Array<{results: object[]}>} dice   Os três dados na ordem {d6, dM, d6}
 * @returns {number} Posição do dado, ou -1 se não houver resultado
 */
export function bestDieIndex(dice) {
  const priority = [MARVEL_INDEX, 0, 2];
  let best = -1;
  let bestRank = -1;
  for (const i of priority) {
    const r = activeResult(dice?.[i]?.results);
    if (!r) continue;
    const rank = rankOf(toInt(r.result), i === MARVEL_INDEX);
    if (rank > bestRank) {
      best = i;
      bestRank = rank;
    }
  }
  return best;
}

/**
 * O dado que mais vale a pena re-rolar com um Edge: o PIOR dos três ("M" é sempre o melhor).
 * No empate, o d6 da esquerda vai primeiro, depois o da direita; o dado Marvel só se for o único pior.
 * @param {Array<{results: object[]}>} dice   Os três dados na ordem {d6, dM, d6}
 * @returns {number} Posição do dado, ou -1 se não houver resultado
 */
export function worstDieIndex(dice) {
  const priority = [0, 2, MARVEL_INDEX];
  let worst = -1;
  let worstRank = Infinity;
  for (const i of priority) {
    const r = activeResult(dice?.[i]?.results);
    if (!r) continue;
    const rank = rankOf(toInt(r.result), i === MARVEL_INDEX);
    if (rank < worstRank) {
      worst = i;
      worstRank = rank;
    }
  }
  return worst;
}

/** Ordem para comparar: no dado Marvel o "M" ganha de um 6 comum. */
function rankOf(face, marvel) {
  return marvel && face === 1 ? 7 : face;
}

/**
 * Entre o resultado que já estava e o novo, qual fica?
 * Empate fica com o que já estava.
 * @param {"edge"|"trouble"} action
 * @returns {"current"|"rolled"}
 */
export function chooseRetro(action, currentFace, rolledFace, { marvel = false } = {}) {
  const current = rankOf(toInt(currentFace), marvel);
  const rolled = rankOf(toInt(rolledFace), marvel);
  const takeRolled = action === "edge" ? rolled > current : rolled < current;
  return takeRolled ? "rolled" : "current";
}

/**
 * Aplica Edge ou Trouble nos resultados de um dado. Vale também para um dado que já foi re-rolado:
 * o resultado que está valendo disputa com a nova rolagem e os antigos continuam descartados.
 *
 * @param {Array<{result:number, active?:boolean, discarded?:boolean, count?:number}>} results
 * @param {"edge"|"trouble"} action
 * @param {number} rolledFace    Face que saiu na nova rolagem
 * @param {object} [options]
 * @param {boolean} [options.marvel=false]
 * @returns {{results: object[], kept: "current"|"rolled", before: number, after: number, delta: number}}
 *   `delta` é quanto o total da rolagem muda.
 */
export function applyRetro(results, action, rolledFace, { marvel = false } = {}) {
  if (!Object.hasOwn(RETRO_MODIFIER, action)) throw new Error(`Ação desconhecida: ${action}`);
  const list = (results ?? []).map((r) => ({ ...r }));
  const current = activeResult(list);
  if (!current) throw new Error("Este dado ainda não foi rolado.");

  const rolled = { result: toInt(rolledFace), active: true };
  if (marvel && rolled.result === 1) rolled.count = 6;

  const kept = chooseRetro(action, current.result, rolled.result, { marvel });
  const winner = kept === "rolled" ? rolled : current;
  const loser = kept === "rolled" ? current : rolled;
  winner.active = true;
  delete winner.discarded;
  loser.active = false;
  loser.discarded = true;

  list.push(rolled);
  const before = countedValue(current, { marvel });
  const after = countedValue(winner, { marvel });
  return { results: list, kept, before, after, delta: after - before };
}

/**
 * Resumo de uma rolagem d616.
 * @param {Array<{results: object[]}>} dice   Os três dados na ordem {d6, dM, d6}
 * @returns {{values:number[], marvelValue:number, fantastic:boolean, supreme:boolean, sum:number}}
 *   `values` é o que cada dado soma; `supreme` é o Fantástico Supremo (6, M, 6).
 */
export function summarizeD616(dice) {
  const list = Array.isArray(dice) ? dice : [];
  const picked = [0, 1, 2].map((i) => activeResult(list[i]?.results));
  const values = picked.map((r, i) => countedValue(r, { marvel: i === MARVEL_INDEX }));
  const fantastic = isFantasticResult(picked[MARVEL_INDEX]);
  return {
    values,
    marvelValue: values[MARVEL_INDEX],
    fantastic,
    supreme: fantastic && values[0] === 6 && values[2] === 6,
    sum: values.reduce((a, b) => a + b, 0),
  };
}

/**
 * O que um resultado Fantástico na iniciativa dá: "supreme" (6M6: rodada bônus e o dado Marvel vira M em uma ação
 * dela, regra da Iniciativa Fantástica Suprema), "fantastic" (rodada bônus antes do combate) ou null.
 * @param {{fantastic?: boolean, supreme?: boolean}} summary   O que `summarizeD616` devolve
 * @returns {"supreme"|"fantastic"|null}
 */
export function initiativeBonus(summary) {
  if (summary?.supreme) return "supreme";
  return summary?.fantastic ? "fantastic" : null;
}

/** Edge ou Trouble de uma ação guardada ("karma-edge" vale como "edge"). */
export function baseAction(action) {
  return String(action ?? "").replace(/^karma-/, "");
}

/**
 * Como o dado aparece depois de re-rolado: `2d6kh` com um Edge, `3d6khkl` com um Edge e um Trouble.
 * É só texto de exibição (o Foundry não rola isto de novo).
 * @param {"6"|"m"} face
 * @param {string[]} actions   O que o dado recebeu até agora, na ordem
 */
export function retroExpression(face, actions) {
  const list = (actions ?? []).map(baseAction).filter((a) => Object.hasOwn(RETRO_MODIFIER, a));
  const modifiers = [];
  for (const a of list) if (modifiers.at(-1) !== RETRO_MODIFIER[a]) modifiers.push(RETRO_MODIFIER[a]);
  return `${list.length + 1}d${face}${modifiers.join("")}`;
}

/**
 * Reescreve o dado de uma fórmula d616 depois de Edge ou Trouble: `{1d6,1dm,1d6}+@x` vira `{2d6kh,1dm,1d6}+@x`.
 * É só o texto da fórmula que aparece ao passar o mouse no total.
 * @param {string} formula
 * @param {number} dieIndex
 * @param {string|string[]} actions   Tudo o que o dado recebeu (uma ação só também vale)
 */
export function rewriteFormula(formula, dieIndex, actions) {
  const list = (Array.isArray(actions) ? actions : [actions]).map(baseAction).filter((a) => Object.hasOwn(RETRO_MODIFIER, a));
  if (!list.length || ![0, 1, 2].includes(dieIndex)) return formula;
  const die = String.raw`(\d+d(?:\d|m)[a-z]*)`;
  const re = new RegExp(String.raw`(\(?\{\s*)${die}(\s*,\s*)${die}(\s*,\s*)${die}(\s*\}.*)`);
  return String(formula).replace(re, (match, open, a, sep1, b, sep2, c, rest) => {
    const parts = [a, b, c];
    parts[dieIndex] = retroExpression(dieIndex === MARVEL_INDEX ? "m" : "6", list);
    return `${open}${parts[0]}${sep1}${parts[1]}${sep2}${parts[2]}${rest}`;
  });
}
