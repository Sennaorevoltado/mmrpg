/**
 * Poderes em que gastar mais Foco melhora o resultado ("Custo: 5 ou mais de Foco").
 *
 * As regras são as do texto de cada poder:
 *  - Ataques (Elemental Blast, Supernova, Bolts of Balthakk, Focused Strike, Focused Fury, Furious Attacks, Smash):
 *    +1 no bônus de dano do atributo para cada 2 pontos de Foco gastos (conta todo o Foco do poder, o mínimo também).
 *  - Anger: para cada 10 de Foco, +15 no bônus de dano de Corpo a Corpo e -2 em Lógica (o que baixa a Defesa de Lógica).
 *  - Brace for Impact: ignora 1 ponto de dano à Saúde do ataque para cada ponto de Foco.
 *  - Do This All Day: recupera 2 de Saúde para cada ponto de Foco.
 *  - Healing Hands: o alvo recupera 1 de Saúde para cada ponto de Foco (mínimo 10).
 *  - Soothing Touch: o alvo recupera 1 de Foco para cada ponto de Foco (mínimo 10).
 *
 * O acréscimo do Exausto (+5 por nível) é pago à parte e não melhora nada.
 */
import { focusSpendLimit, powerFocusCost, toInt } from "./rules.mjs";
import { isInfinite, isRankX, RANK_X } from "./rank-x.mjs";
import { changeData } from "./compat.mjs";

/** Poderes do livro em que mais Foco muda o resultado (chave: nome do poder, sem acento e em minúsculas). */
export const FOCUS_BOOSTS = Object.freeze({
  "elemental blast": { kind: "damage", per: 2, min: 5 },
  supernova: { kind: "damage", per: 2, min: 15 },
  "bolts of balthakk": { kind: "damage", per: 2, min: 5 },
  "focused strike": { kind: "damage", per: 2, min: 10 },
  "focused fury": { kind: "damage", per: 2, min: 5 },
  "furious attacks": { kind: "damage", per: 2, min: 10 },
  smash: { kind: "damage", per: 2, min: 5 },
  anger: { kind: "anger", per: 10, min: 10, damage: 15, logic: 2 },
  "brace for impact": { kind: "brace", per: 1, min: 5 },
  "do this all day": { kind: "selfHeal", per: 1, min: 5, gain: 2 },
  "healing hands": { kind: "heal", pool: "health", per: 1, min: 10, gain: 1 },
  "soothing touch": { kind: "heal", pool: "focus", per: 1, min: 10, gain: 1 },
});

/** Texto de poder de outro conteúdo que segue a regra dos ataques: "+1 ... bônus de dano ... para cada 2 ... Foco". */
const DAMAGE_TEXT = [
  /\+\s*1\s+(?:a[o]?|no)\s+b[ôo]nus\s+de\s+dano[^.]*?para\s+cada\s+2\s+(?:pontos\s+de\s+)?foco/i,
  /\+\s*1\s+to\s+[^.]*?damage\s+bonus\s+for\s+every\s+2\s+(?:points\s+of\s+)?focus/i,
];

/** Nome do poder como chave: sem acento, minúsculas, sem o que vem entre parênteses ("Elemental Blast (Fogo)"). */
export function boostKey(name) {
  return String(name ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\(.*?\)/g, "")
    .replace(/[^a-z0-9& ]/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

const stripTags = (html) => String(html ?? "").replace(/<[^>]*>/g, " ");

/**
 * Este poder fica melhor com mais Foco? Devolve a regra (com o mínimo de Foco) ou null.
 * @param {{type?: string, name?: string, system?: object}} item
 * @returns {{kind: string, per: number, min: number, damage?: number, logic?: number, gain?: number, pool?: string}|null}
 */
export function focusBoost(item) {
  if (!item || (item.type && item.type !== "power")) return null;
  const system = typeof item.system?.toObject === "function" ? item.system.toObject() : item.system ?? {};
  const { cost, variable } = powerFocusCost(system);
  const known = FOCUS_BOOSTS[boostKey(item.name)];
  if (known) return { ...known, min: Math.max(known.min, cost) };
  // Outro poder de custo variável que diz "+1 no bônus de dano para cada 2 de Foco".
  if (!variable) return null;
  const text = `${stripTags(system.effect)} ${stripTags(system.description)}`;
  if (DAMAGE_TEXT.some((re) => re.test(text))) return { kind: "damage", per: 2, min: cost };
  return null;
}

/**
 * Quanto Foco o personagem pode pôr neste poder de uma vez: do mínimo do poder até 5 x Rank
 * (Rank X falível: 100 por rodada; infinito: sem limite prático).
 * @returns {{min: number, max: number}}
 */
export function focusRange(actor, boost) {
  const min = Math.max(0, toInt(boost?.min));
  let max;
  if (isRankX(actor)) max = isInfinite(actor) ? 999 : RANK_X.focusPerRound;
  else max = focusSpendLimit(actor?.system?.attributes?.rank?.value);
  return { min, max: Math.max(min, max) };
}

/**
 * O que o Foco gasto faz neste poder.
 * @param {object} boost     Regra de `focusBoost`
 * @param {number} amount    Foco gasto no poder (sem o acréscimo do Exausto)
 * @returns {{damageBonus?: number, meleeBonus?: number, logicPenalty?: number, ignore?: number, heal?: number, pool?: string, steps?: number}}
 */
export function boostResult(boost, amount) {
  const spent = Math.max(0, toInt(amount));
  if (!boost) return {};
  const steps = Math.floor(spent / Math.max(1, toInt(boost.per)));
  switch (boost.kind) {
    case "damage":
      return { damageBonus: steps };
    case "anger":
      return { steps, meleeBonus: steps * boost.damage, logicPenalty: steps * boost.logic };
    case "brace":
      return { ignore: steps };
    case "selfHeal":
      return { heal: steps * boost.gain, pool: "health" };
    case "heal":
      return { heal: steps * boost.gain, pool: boost.pool };
    default:
      return {};
  }
}

/**
 * Frase curta do que o Foco faz ("+6 no dano", "recupera 20 de Saúde"...), para a ficha e o chat.
 * @param {object} boost
 * @param {number} amount
 * @returns {string}
 */
export function boostSummary(boost, amount) {
  if (!boost) return "";
  const r = boostResult(boost, amount);
  const fmt = (key, data) => game.i18n.format(key, data);
  switch (boost.kind) {
    case "damage":
      return fmt("MARVEL_MULTIVERSE.FocusBoost.damage", { bonus: r.damageBonus });
    case "anger":
      return fmt("MARVEL_MULTIVERSE.FocusBoost.anger", { damage: r.meleeBonus, logic: r.logicPenalty });
    case "brace":
      return fmt("MARVEL_MULTIVERSE.FocusBoost.brace", { amount: r.ignore });
    case "selfHeal":
      return fmt("MARVEL_MULTIVERSE.FocusBoost.selfHeal", { amount: r.heal });
    case "heal":
      return fmt(r.pool === "focus" ? "MARVEL_MULTIVERSE.FocusBoost.healFocus" : "MARVEL_MULTIVERSE.FocusBoost.healHealth", { amount: r.heal });
    default:
      return "";
  }
}

/** A regra de cada tipo, para a dica da ficha ("+1 no dano a cada 2 de Foco"). */
export function boostRule(boost) {
  if (!boost) return "";
  const keys = {
    damage: "MARVEL_MULTIVERSE.FocusBoost.rule.damage",
    anger: "MARVEL_MULTIVERSE.FocusBoost.rule.anger",
    brace: "MARVEL_MULTIVERSE.FocusBoost.rule.brace",
    selfHeal: "MARVEL_MULTIVERSE.FocusBoost.rule.selfHeal",
    healHealth: "MARVEL_MULTIVERSE.FocusBoost.rule.healHealth",
    healFocus: "MARVEL_MULTIVERSE.FocusBoost.rule.healFocus",
  };
  const kind = boost.kind === "heal" ? (boost.pool === "focus" ? "healFocus" : "healHealth") : boost.kind;
  if (!keys[kind]) return "";
  return game.i18n.format(keys[kind], { per: boost.per, damage: boost.damage ?? 0, logic: boost.logic ?? 0, gain: boost.gain ?? 1 });
}

/** Efeitos de Foco extra que este poder deixou na ficha (o Anger). */
export const boostEffects = (actor, item) =>
  [...(actor?.effects ?? [])].filter((e) => (e.getFlag?.("mmrpg", "focusBoost") ?? e.flags?.mmrpg?.focusBoost) === item.id);

/**
 * Anger: deixa na ficha um efeito com +15 no bônus de dano de Corpo a Corpo e -2 na Defesa de Lógica a cada 10 de Foco.
 * O -2 nos testes de Lógica fica escrito no efeito (o valor do atributo não muda, para a ficha não gravar o número
 * alterado). Usar o poder de novo troca o efeito anterior; o jogador apaga o efeito quando a raiva acaba.
 * @returns {Promise<ActiveEffect|null>}
 */
export async function applyAngerEffect(actor, item, spent, result) {
  if (!actor || !result?.steps) return null;
  const stale = boostEffects(actor, item).map((e) => e.id);
  if (stale.length) await actor.deleteEmbeddedDocuments("ActiveEffect", stale);
  const esc = (text) => Handlebars.escapeExpression(String(text ?? ""));
  const data = {
    name: game.i18n.format("MARVEL_MULTIVERSE.FocusBoost.angerEffect", { name: item.name, focus: spent }),
    img: item.img,
    origin: item.uuid,
    description: `<p>${esc(game.i18n.format("MARVEL_MULTIVERSE.FocusBoost.angerNote", { damage: result.meleeBonus, logic: result.logicPenalty }))}</p>`,
    changes: [
      changeData({ key: "system.abilities.mle.damageBonus", type: "add", value: result.meleeBonus }),
      changeData({ key: "system.abilities.log.defense", type: "add", value: -result.logicPenalty }),
    ],
    flags: { mmrpg: { focusBoost: item.id } },
  };
  const [effect] = await actor.createEmbeddedDocuments("ActiveEffect", [data]);
  return effect ?? null;
}
