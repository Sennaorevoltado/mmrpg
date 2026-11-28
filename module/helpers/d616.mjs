/**
 * Resultados do d616 em funções puras (sem Foundry): qual resultado vale em cada dado, Fantástico,
 * e o que Edge e Trouble fazem depois da rolagem.
 *
 * O d616 são três dados: d6, dado Marvel e d6 (nessa ordem). No dado Marvel o resultado 1 é o "M":
 * conta 6 e é Sucesso Fantástico.
 *
 * Edge: rola o dado de novo e fica com o MELHOR. Trouble: rola de novo e fica com o PIOR.
 * O "M" é o melhor resultado possível do dado Marvel (melhor que um 6 comum).
 * Cada dado só recebe Edge ou Trouble uma vez.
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

/** O dado já recebeu Edge ou Trouble? (ele guarda mais de um resultado) */
export function retroUsed(results) {
  return Array.isArray(results) && results.length > 1;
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
 * Aplica Edge ou Trouble nos resultados de um dado.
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
  if (retroUsed(results)) throw new Error("Este dado já recebeu Edge ou Trouble.");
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
 * Reescreve o dado de uma fórmula d616 como Edge ou Trouble: `{1d6,1dm,1d6}+@x` vira `{2d6kh,1dm,1d6}+@x`.
 * É só o texto da fórmula que aparece ao passar o mouse no total.
 */
export function rewriteFormula(formula, dieIndex, action) {
  const modifier = RETRO_MODIFIER[action];
  if (!modifier || ![0, 1, 2].includes(dieIndex)) return formula;
  const die = String.raw`(\d+d(?:\d|m)[a-z]*)`;
  const re = new RegExp(String.raw`(\(?\{\s*)${die}(\s*,\s*)${die}(\s*,\s*)${die}(\s*\}.*)`);
  return String(formula).replace(re, (match, open, a, sep1, b, sep2, c, rest) => {
    const parts = [a, b, c];
    parts[dieIndex] = parts[dieIndex].replace(/^\d+d(\d|m)[a-z]*/, `2d$1${modifier}`);
    return `${open}${parts[0]}${sep1}${parts[1]}${sep2}${parts[2]}${rest}`;
  });
}
