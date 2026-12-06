/**
 * Trama Sinistra (Spider-Verse, página 125, e Vingadores, capítulo 8): o Narrador pode dar aos vilões pontos de
 * planejamento, que eles gastam para virar o jogo contra os heróis. Só funções puras (sem Foundry).
 *
 * Regras do livro:
 *  - só quem tem a tag Villainous (Vilão) usa os pontos;
 *  - cada vilão pode ter até 1 ponto por Rank (quem apenas esbarra nos heróis não tem nenhum);
 *  - os vilões de uma equipe podem juntar os pontos: o líder gasta os dos outros e vice-versa;
 *  - vilão inconsciente não gasta os próprios pontos nem deixa um aliado gastá-los.
 *
 * O que fica ao critério da mesa (e o sistema escolhe): a ordem em que a equipe paga um gasto (os pontos de quem gasta
 * primeiro, depois os de quem tem mais) e "equipe" é o mesmo nome digitado na ficha dos vilões.
 */
import { MAX_RANK, toInt } from "./rules.mjs";

/** Os efeitos da tabela do livro, do mais barato ao mais caro. */
export const SINISTER_EFFECTS = Object.freeze([
  Object.freeze({ id: "trouble", cost: 1 }),
  Object.freeze({ id: "edge", cost: 2 }),
  Object.freeze({ id: "reaction", cost: 2 }),
  Object.freeze({ id: "action", cost: 2 }),
  Object.freeze({ id: "recovery", cost: 2 }),
  Object.freeze({ id: "marvel", cost: 3 }),
  Object.freeze({ id: "refill", cost: 4 }),
  Object.freeze({ id: "reset", cost: 6 }),
]);

export const SINISTER_IDS = Object.freeze(SINISTER_EFFECTS.map((effect) => effect.id));

/** O efeito inteiro (ou `null` se o id não existe). */
export function effectById(id) {
  return SINISTER_EFFECTS.find((effect) => effect.id === id) ?? null;
}

/** Custo de um efeito (0 se o id não existe). */
export function effectCost(id) {
  return effectById(id)?.cost ?? 0;
}

/** Texto sem acento, em minúsculas e sem espaços nas pontas: para comparar nomes de tag e de equipe. */
export function plain(text) {
  return String(text ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Nomes que valem como a tag Villainous (em inglês e nas traduções mais comuns). */
export const VILLAIN_TAGS = Object.freeze(["villainous", "vilao", "vilanesco", "malvado"]);

/** O nome de tag é o de Vilão? */
export function isVillainTag(name) {
  return VILLAIN_TAGS.includes(plain(name));
}

/** Entre os nomes de tag do personagem há o de Vilão? */
export function hasVillainTag(names) {
  return (names ?? []).some((name) => isVillainTag(name));
}

/** Máximo de pontos de um vilão: 1 por Rank. */
export function maxPoints(rank) {
  return Math.min(MAX_RANK, Math.max(0, toInt(rank)));
}

/** Pontos dentro de 0 e do máximo do Rank. */
export function clampPoints(points, rank) {
  return Math.min(maxPoints(rank), Math.max(0, toInt(points)));
}

/** A chave que agrupa a equipe (o mesmo nome, sem acento nem caixa). Vazio quer dizer "sem equipe". */
export function teamKey(team) {
  return plain(team);
}

/** Condições em que o vilão está fora de combate e não gasta nem empresta pontos. */
export const DOWN_CONDITIONS = Object.freeze(["unconscious", "killed"]);

/** O vilão pode agir com os pontos (não está inconsciente nem morto)? */
export function canUsePoints(statuses) {
  const have = new Set(statuses ?? []);
  return !DOWN_CONDITIONS.some((id) => have.has(id));
}

/**
 * Quem paga um gasto, e quanto cada um dá.
 *
 * @param {object} input
 * @param {number} input.cost
 * @param {{id: string, name?: string, points: number, villain: boolean, able: boolean, team?: string}} input.spender
 * @param {Array<{id: string, name?: string, points: number, villain: boolean, able: boolean, team?: string}>} [input.others]
 *   Os outros vilões que estão no mundo (a função escolhe só os da mesma equipe)
 * @param {boolean} [input.pooled=true]   Usar também os pontos da equipe
 * @returns {{ok: true, parts: Array<{id: string, name: string, take: number}>, pooled: boolean}
 *   | {ok: false, reason: "cost"|"notVillain"|"down"|"short", missing?: number, have?: number}}
 */
export function planSpend({ cost, spender, others = [], pooled = true }) {
  const need = toInt(cost);
  if (need < 1) return { ok: false, reason: "cost" };
  if (!spender?.villain) return { ok: false, reason: "notVillain" };
  if (!spender.able) return { ok: false, reason: "down" };

  const parts = [];
  let left = need;
  const own = Math.max(0, toInt(spender.points));
  const takeOwn = Math.min(own, left);
  if (takeOwn > 0) parts.push({ id: spender.id, name: spender.name ?? "", take: takeOwn });
  left -= takeOwn;

  let usedTeam = false;
  const key = teamKey(spender.team);
  if (left > 0 && pooled && key) {
    const mates = (others ?? [])
      .filter((mate) => mate && mate.id !== spender.id && mate.villain && mate.able && teamKey(mate.team) === key && toInt(mate.points) > 0)
      .sort((a, b) => toInt(b.points) - toInt(a.points) || String(a.name ?? "").localeCompare(String(b.name ?? "")));
    for (const mate of mates) {
      if (left <= 0) break;
      const take = Math.min(toInt(mate.points), left);
      parts.push({ id: mate.id, name: mate.name ?? "", take });
      left -= take;
      usedTeam = true;
    }
  }

  if (left > 0) return { ok: false, reason: "short", missing: left, have: need - left };
  return { ok: true, parts, pooled: usedTeam };
}

/** Quantos pontos o vilão tem para gastar agora: os dele e, se a equipe junta, os dos aliados em pé. */
export function availablePoints({ spender, others = [], pooled = true }) {
  if (!spender?.villain || !spender.able) return 0;
  let total = Math.max(0, toInt(spender.points));
  const key = teamKey(spender.team);
  if (pooled && key) {
    for (const mate of others ?? []) {
      if (mate && mate.id !== spender.id && mate.villain && mate.able && teamKey(mate.team) === key) total += Math.max(0, toInt(mate.points));
    }
  }
  return total;
}

/** Os efeitos que cabem nos pontos que há (para o menu mostrar o que dá e o que não dá). */
export function affordableEffects(available) {
  const have = toInt(available);
  return SINISTER_EFFECTS.map((effect) => ({ ...effect, affordable: effect.cost <= have }));
}

/**
 * O que o gasto exige do jogador além de escolher o efeito: a reserva (Saúde ou Foco), a condição, o alvo.
 * @returns {{pool: boolean, condition: boolean, target: boolean}}
 */
export function effectNeeds(id) {
  return {
    pool: id === "recovery" || id === "refill",
    condition: id === "recovery",
    target: id === "trouble",
  };
}

/** Reservas que a recuperação e o "tudo de volta" aceitam. */
export const PLOT_POOLS = Object.freeze(["health", "focus"]);

/** A reserva pedida, ou "health" se for inválida. */
export function normalizePool(pool) {
  return PLOT_POOLS.includes(pool) ? pool : "health";
}
