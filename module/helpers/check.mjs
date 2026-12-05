/**
 * Testes contra um número: a NA (dificuldade) que o Narrador pede e a Defesa de quem é atacado.
 * Só funções puras (sem Foundry), para os testes automáticos cobrirem.
 *
 * Regras assumidas (ver docs/PENDENCIAS.md):
 *  - o total da rolagem tem de igualar ou passar o número ("igual ou maior" acerta);
 *  - o Fantástico Supremo (6, M, 6) é sucesso automático;
 *  - um ataque encara a Defesa do mesmo atributo com que foi feito (Corpo a Corpo contra a Defesa de Corpo a Corpo).
 */

/** Lê um bônus ou penalidade digitado: aceita "+2", "-3", "−3" e vazio (vira 0). */
export function parseModifier(value) {
  const text = String(value ?? "")
    .replace(/[−‒–]/g, "-")
    .replace(/\s+/g, "")
    .replace(/^\+/, "");
  if (!/^-?\d+$/.test(text)) return 0;
  const n = Number(text);
  return Number.isSafeInteger(n) ? n : 0;
}

/** Lê a NA digitada: um inteiro de 1 para cima, ou `null` (sem NA). */
export function parseDifficulty(value) {
  const n = parseModifier(value);
  return n >= 1 ? n : null;
}

/** "+2" ou "−3" (com o sinal de menos de verdade); zero vira "0". */
export function formatSigned(n) {
  const value = Math.trunc(Number(n)) || 0;
  if (value > 0) return `+${value}`;
  if (value < 0) return `−${Math.abs(value)}`;
  return "0";
}

/**
 * Parte da fórmula que soma o bônus situacional: `+2`, `-3` ou vazio.
 * @param {number} bonus
 */
export function bonusFormula(bonus) {
  const n = Math.trunc(Number(bonus)) || 0;
  if (!n) return "";
  return n > 0 ? `+${n}` : `-${Math.abs(n)}`;
}

/**
 * A rolagem passou do número?
 * @param {object} input
 * @param {number} input.total      Total da rolagem agora (depois de Edge e Trouble)
 * @param {boolean} [input.supreme] Fantástico Supremo (6, M, 6): sucesso automático
 * @param {number} input.target     NA ou Defesa
 * @returns {{success: boolean, auto: boolean, margin: number}}  `margin` = total − número (negativo na falha)
 */
export function checkOutcome({ total, supreme = false, target }) {
  const sum = Number(total);
  const need = Number(target);
  const margin = Number.isFinite(sum) && Number.isFinite(need) ? sum - need : 0;
  if (supreme) return { success: true, auto: margin < 0, margin };
  return { success: Number.isFinite(sum) && Number.isFinite(need) && sum >= need, auto: false, margin };
}

/**
 * Atributo cuja Defesa o ataque confere. Por regra é o do próprio ataque (Corpo a Corpo contra Corpo a Corpo,
 * Agilidade contra Agilidade), mas vários poderes mandam outra (um ataque de Ego contra a Defesa de Agilidade).
 * @param {string} [requested]    Atributo da Defesa pedido pelo poder (vazio = o do ataque)
 * @param {string} abilityKey     Atributo do ataque
 * @param {string[]} validKeys    Atributos que existem
 * @returns {string}
 */
export function defenseKeyFor(requested, abilityKey, validKeys = []) {
  return requested && validKeys.includes(requested) ? requested : abilityKey;
}

/**
 * Defesa do alvo contra um atributo de ataque, ou `null` se o alvo não tem esse dado.
 * @param {Actor|object|null} actor
 * @param {string} abilityKey
 * @returns {number|null}
 */
export function defenseAgainst(actor, abilityKey) {
  const defense = Number(actor?.system?.abilities?.[abilityKey]?.defense);
  return Number.isFinite(defense) ? Math.trunc(defense) : null;
}

/**
 * Quem estava marcado como alvo na hora da rolagem, para o cartão conferir depois.
 * Guarda só o essencial (o nome e o endereço do personagem); a Defesa é lida na hora de mostrar.
 * @param {Iterable<{actor?: Actor|null}>} tokens   Normalmente `game.user.targets`
 * @returns {Array<{uuid: string, name: string}>}
 */
export function snapshotTargets(tokens) {
  const seen = new Set();
  const out = [];
  for (const token of tokens ?? []) {
    const actor = token?.actor;
    if (!actor?.uuid || seen.has(actor.uuid)) continue;
    seen.add(actor.uuid);
    out.push({ uuid: String(actor.uuid), name: String(actor.name ?? "") });
  }
  return out;
}

/**
 * Resultado do ataque contra cada alvo guardado.
 * @param {object} input
 * @param {number} input.total
 * @param {boolean} [input.supreme]
 * @param {string} input.abilityKey
 * @param {Array<{uuid: string, name: string}>} input.targets
 * @param {(uuid: string) => Actor|null} input.resolve   Acha o personagem pelo endereço
 * @returns {Array<{uuid: string, name: string, defense: number|null, hit: boolean|null, auto: boolean, actor: Actor|null}>}
 *   `hit` é `null` quando não deu para achar a Defesa do alvo.
 */
export function evaluateTargets({ total, supreme = false, abilityKey, targets, resolve }) {
  return (targets ?? []).map(({ uuid, name }) => {
    const found = resolve?.(uuid) ?? null;
    const actor = found?.actor ?? found;
    const defense = defenseAgainst(actor, abilityKey);
    if (defense === null) return { uuid, name: actor?.name ?? name, defense: null, hit: null, auto: false, actor: actor ?? null };
    const { success, auto } = checkOutcome({ total, supreme, target: defense });
    return { uuid, name: actor?.name ?? name, defense, hit: success, auto, actor };
  });
}
