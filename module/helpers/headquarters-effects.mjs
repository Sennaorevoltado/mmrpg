/**
 * Intervalo na sede: os Efeitos Ativos que a atividade de cada personagem deixa na ficha dele (sem depender de vitals.mjs,
 * para o descanso e a rolagem poderem consultar sem importação circular).
 *
 * Cada atividade vira um efeito descritivo, com a marca `flags.mmrpg.downtime`:
 *   { hq, hqName, downtimeId, activity, trait, kind, ability?, attacksOnly?, pool?, remaining?, total? }
 *  - `edge`      o Edge grátis nos primeiros 1d6 testes de um atributo (`remaining` conta o que resta; sai ao zerar);
 *  - `rest`      a cura de descanso e de sono da reserva (`pool`) vale o dobro enquanto o efeito existir;
 *  - `security`  a atividade de reforçar as Medidas de Segurança (soma +2 de TN, que a ficha da sede mostra);
 *  - `note`      só o registro (trocar de veículo, falar com alguém de fora...).
 * Todos saem quando o Narrador começa o próximo intervalo da mesma sede ("até o próximo intervalo").
 */
import { toInt } from "./rules.mjs";

export const SCOPE = "mmrpg";
export const FLAG = "downtime";
/** A cura de descanso dobra (Enfermaria e Consultório de Terapia). */
export const REST_MULTIPLIER = 2;
/** As reservas que a cura de descanso do intervalo pode dobrar. */
const REST_POOLS = ["health", "focus"];

const format = (key, data) => game.i18n.format(key, data);
const esc = (text) => Handlebars.escapeExpression(String(text ?? ""));

/** A marca de intervalo de um efeito (ou null se o efeito não é de intervalo). */
export function downtimeInfo(effect) {
  const info = effect?.getFlag?.(SCOPE, FLAG);
  return info && typeof info === "object" && info.activity ? info : null;
}

/** Os efeitos de intervalo de um personagem (os de uma sede só, se `hqUuid` for dado). */
export function downtimeEffects(actor, hqUuid = null) {
  return [...(actor?.effects ?? [])].filter((effect) => {
    const info = downtimeInfo(effect);
    return info && (!hqUuid || info.hq === hqUuid);
  });
}

/** Quanto a cura de descanso vale agora: Saúde e Foco (1 ou 2 vezes) e de quais efeitos vem o bônus. */
export function restMultipliers(actor) {
  const out = { health: 1, focus: 1, sources: [] };
  for (const effect of downtimeEffects(actor)) {
    const info = downtimeInfo(effect);
    if (info.kind !== "rest" || !REST_POOLS.includes(info.pool)) continue;
    out[info.pool] = REST_MULTIPLIER;
    out.sources.push(info.activity);
  }
  return out;
}

/** O texto de um efeito de Edge (conta o que resta). */
export function edgeDescription(info, text) {
  const remaining = Math.max(0, toInt(info.remaining));
  return `<p>${esc(text)}</p><p><b>${esc(format("MARVEL_MULTIVERSE.Headquarters.edgeLeft", { left: remaining, total: toInt(info.total) }))}</b></p>`;
}

/**
 * Usa um Edge grátis do intervalo, se o personagem tem um para este atributo: tira 1 do contador (e o efeito, no último).
 * @param {Actor} actor
 * @param {{ability: string, attack?: boolean}} roll   O atributo rolado e se é um ataque (o Edge do Centro de Treinamento só vale em ataques)
 * @returns {Promise<{left: number, name: string}|null>}  null se não há Edge para usar
 */
export async function consumeDowntimeEdge(actor, { ability, attack = false } = {}) {
  const effect = downtimeEffects(actor).find((e) => {
    const info = downtimeInfo(e);
    return info.kind === "edge" && info.ability === ability && toInt(info.remaining) > 0 && (!info.attacksOnly || attack);
  });
  if (!effect) return null;
  const info = downtimeInfo(effect);
  const left = toInt(info.remaining) - 1;
  const name = effect.name;
  if (left <= 0) {
    await actor.deleteEmbeddedDocuments("ActiveEffect", [effect.id]);
  } else {
    const text = effect.getFlag(SCOPE, `${FLAG}.text`) ?? "";
    await effect.update({ [`flags.${SCOPE}.${FLAG}.remaining`]: left, description: edgeDescription({ ...info, remaining: left }, text) });
  }
  return { left, name };
}

/** A nota do cartão de rolagem quando um Edge grátis do intervalo foi usado. */
export function edgeNote({ left, name }) {
  return format("MARVEL_MULTIVERSE.Headquarters.edgeUsed", { left, name });
}

/** Os traços de Medidas de Segurança que os personagens reforçaram: quantos membros reforçaram cada um (efeitos do intervalo). */
export function securityBoosts(actors, hqUuid) {
  const out = { "security-active": 0, "security-passive": 0 };
  for (const actor of actors ?? []) {
    for (const effect of downtimeEffects(actor, hqUuid)) {
      const info = downtimeInfo(effect);
      if (info.kind === "security" && Object.hasOwn(out, info.activity)) out[info.activity] += 1;
    }
  }
  return out;
}
