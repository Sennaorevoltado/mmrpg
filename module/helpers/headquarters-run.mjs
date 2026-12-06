/**
 * Sedes na mesa: o intervalo (downtime), a escolha de atividade de cada personagem e a aplicação de uma sede do livro.
 *
 * O Narrador começa um intervalo na sede; cada membro escolhe UMA atividade (de um traço que a sede tem) e paga 1 de Karma.
 * Como os jogadores só mexem nos próprios personagens, quem escolhe cria o Efeito Ativo na própria ficha (`headquarters-effects.mjs`)
 * e a ficha da sede lê esses efeitos para mostrar quem escolheu o quê. Só começar e encerrar o intervalo mexem na sede (Narrador).
 * As contas e as regras estão em `headquarters.mjs`.
 */
import { activityById, profileById, traitById } from "./headquarters-catalog.mjs";
import {
  DOWNTIME_KARMA,
  availableActivities,
  countTraits,
  damageStatus,
  securityTN,
  traitCount,
} from "./headquarters.mjs";
import { FLAG, SCOPE, downtimeEffects, downtimeInfo, edgeDescription, securityBoosts } from "./headquarters-effects.mjs";
import { logHistory, spendKarma } from "./vitals.mjs";
import { toInt } from "./rules.mjs";

const localize = (key) => game.i18n.localize(key);
const format = (key, data) => game.i18n.format(key, data);
const esc = (text) => Handlebars.escapeExpression(String(text ?? ""));

/** Imagem do efeito, pelo tipo da atividade (ícones do próprio Foundry). */
const EFFECT_ICON = {
  edge: "icons/svg/d6-grey.svg",
  rest: "icons/svg/heal.svg",
  security: "icons/svg/shield.svg",
  note: "icons/svg/aura.svg",
};

/** Avisos (escritos por extenso para a validação achar as chaves). */
const WARN_KEY = {
  noDowntime: "MARVEL_MULTIVERSE.Headquarters.Warn.noDowntime",
  destroyed: "MARVEL_MULTIVERSE.Headquarters.Warn.destroyed",
  notMember: "MARVEL_MULTIVERSE.Headquarters.Warn.notMember",
  notYours: "MARVEL_MULTIVERSE.Headquarters.Warn.notYours",
  unknownActivity: "MARVEL_MULTIVERSE.Headquarters.Warn.unknownActivity",
  alreadyIn: "MARVEL_MULTIVERSE.Headquarters.Warn.alreadyIn",
  notAllowed: "MARVEL_MULTIVERSE.Headquarters.Warn.notAllowed",
};

/** Os códigos de aviso de uma participação (para a conferência das chaves do idioma). */
export const WARN_CODES = Object.freeze(Object.keys(WARN_KEY));

/* -------------------------------------------- */
/*  Textos de traços e atividades               */
/* -------------------------------------------- */

/** Parte final da chave do idioma de uma atividade: vazia no traço comum, "Melee" em `training-center:melee`. */
function variantOf(activityId) {
  const variant = String(activityId).split(":")[1] ?? "";
  return variant ? variant.charAt(0).toUpperCase() + variant.slice(1) : "";
}

/** Chave do nome (traço) de uma atividade. */
export function activityNameKey(activityId) {
  const activity = activityById(activityId);
  return `MARVEL_MULTIVERSE.Headquarters.Trait.${activity?.trait ?? activityId}.name${variantOf(activityId)}`;
}

/** Chave do texto do que a atividade faz. */
export function activityTextKey(activityId) {
  const activity = activityById(activityId);
  return `MARVEL_MULTIVERSE.Headquarters.Trait.${activity?.trait ?? activityId}.downtime${variantOf(activityId)}`;
}

/** Nome do traço (ou da atividade) no idioma. */
export function activityName(activityId) {
  return localize(activityNameKey(activityId));
}

/** Texto do que a atividade faz, no idioma. */
export function activityText(activityId) {
  return localize(activityTextKey(activityId));
}

/* -------------------------------------------- */
/*  Membros                                     */
/* -------------------------------------------- */

/** O ator de um UUID da lista de membros (só atores do mundo; null se não existe mais). */
export function actorFromUuid(uuid) {
  const text = String(uuid ?? "");
  const id = text.startsWith("Actor.") ? text.slice("Actor.".length) : "";
  if (id && !id.includes(".")) return game.actors?.get(id) ?? null;
  return globalThis.fromUuidSync?.(text) ?? null;
}

/** Os atores dos membros da sede (sem os que não existem mais). */
export function memberActors(hq) {
  return (hq?.system?.members ?? []).map(actorFromUuid).filter(Boolean);
}

/** Todos os atores do mundo (para limpar os efeitos de uma sede de quem já saiu da lista). */
function worldActors() {
  return [...(game.actors?.contents ?? game.actors ?? [])];
}

/** Rank de um personagem (0 se o ator não tem Rank). */
export function actorRank(actor) {
  return toInt(actor?.system?.attributes?.rank?.value);
}

/* -------------------------------------------- */
/*  Intervalo                                   */
/* -------------------------------------------- */

/** O intervalo está aberto (o Narrador começou e ainda não encerrou)? */
export function downtimeOpen(hq) {
  return !!hq?.system?.downtime?.id;
}

/** A situação da sede quanto ao dano (ok, serious ou destroyed). */
export function hqDamageStatus(hq) {
  return damageStatus({ traits: hq?.system?.traits ?? [], rounds: hq?.system?.damage });
}

/** O que a sede escolheu em cada traço de Medidas de Segurança e quantos reforçaram (para o TN de agora). */
export function securityNow(hq, actors = memberActors(hq)) {
  const boosts = securityBoosts(actors, hq.uuid);
  const traits = hq.system.traits ?? [];
  return Object.fromEntries(
    Object.entries(boosts).map(([id, participants]) => [id, securityTN({ count: traitCount(traits, id), participants })])
  );
}

/** Tira os efeitos de intervalo desta sede de todos os personagens (`only`: só de um tipo). */
async function clearEffects(hq, { only = null } = {}) {
  for (const actor of worldActors()) {
    const ids = downtimeEffects(actor, hq.uuid)
      .filter((effect) => !only || downtimeInfo(effect).kind === only)
      .map((effect) => effect.id);
    if (ids.length) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
  }
}

async function say(content, { speaker = null, flags = null } = {}) {
  const data = { content, speaker: speaker ?? ChatMessage.getSpeaker?.() ?? {} };
  if (flags) data.flags = { [SCOPE]: flags };
  return ChatMessage.create(data);
}

/**
 * O Narrador começa um intervalo na sede: o que os personagens ganharam no intervalo anterior sai ("até o próximo intervalo") e
 * cada membro pode escolher uma atividade.
 * @returns {Promise<string|null>}  O id do novo intervalo, ou null se não deu (sede destruída ou usuário sem permissão)
 */
export async function startDowntime(hq) {
  if (!game.user?.isGM) {
    ui.notifications.warn(localize(WARN_KEY.notAllowed));
    return null;
  }
  if (hqDamageStatus(hq) === "destroyed") {
    ui.notifications.warn(localize(WARN_KEY.destroyed));
    return null;
  }
  const id = `dt-${Date.now().toString(36)}`;
  await clearEffects(hq);
  await hq.update({ "system.downtime": { id, startedAt: Date.now() } });
  await say(
    `<div class="mm-hq-card"><p><b>${esc(format("MARVEL_MULTIVERSE.Headquarters.Card.started", { hq: hq.name }))}</b></p><p>${esc(
      format("MARVEL_MULTIVERSE.Headquarters.Card.startedHint", { karma: DOWNTIME_KARMA })
    )}</p></div>`,
    { flags: { hq: hq.uuid, downtime: id } }
  );
  return id;
}

/**
 * O Narrador encerra o intervalo: ninguém mais escolhe atividade e a cura dobrada (Enfermaria, Terapia) acaba. O Edge grátis e o
 * reforço das Medidas de Segurança continuam até o próximo intervalo, como diz o livro.
 */
export async function endDowntime(hq) {
  if (!game.user?.isGM) {
    ui.notifications.warn(localize(WARN_KEY.notAllowed));
    return false;
  }
  if (!downtimeOpen(hq)) return false;
  const actors = memberActors(hq);
  const monitored = actors.some((actor) => downtimeEffects(actor, hq.uuid).some((effect) => downtimeInfo(effect).activity === "holding-cells"));
  await clearEffects(hq, { only: "rest" });
  await hq.update({ "system.downtime": { id: "", startedAt: hq.system.downtime.startedAt } });
  const lines = [format("MARVEL_MULTIVERSE.Headquarters.Card.ended", { hq: hq.name })];
  const escape = hq.system.prisoners && traitCount(hq.system.traits, "holding-cells") > 0 && !monitored;
  const html = `<div class="mm-hq-card"><p><b>${esc(lines[0])}</b></p>${
    escape ? `<p class="-warn">${esc(format("MARVEL_MULTIVERSE.Headquarters.Card.escape", { tn: 20 }))}</p>` : ""
  }</div>`;
  await say(html, { flags: { hq: hq.uuid, downtimeEnded: true } });
  return true;
}

/**
 * Por que este personagem não pode escolher esta atividade agora (ou null se pode).
 * @returns {"noDowntime"|"destroyed"|"notMember"|"notYours"|"unknownActivity"|"alreadyIn"|null}
 */
export function participationProblem(hq, actor, activityId) {
  if (!downtimeOpen(hq)) return "noDowntime";
  if (hqDamageStatus(hq) === "destroyed") return "destroyed";
  if (!actor || !(hq.system.members ?? []).includes(actor.uuid)) return "notMember";
  if (!game.user?.isGM && !actor.isOwner) return "notYours";
  if (!availableActivities(hq.system.traits).some((a) => a.id === activityId)) return "unknownActivity";
  const id = hq.system.downtime.id;
  if (downtimeEffects(actor, hq.uuid).some((effect) => downtimeInfo(effect).downtimeId === id)) return "alreadyIn";
  return null;
}

/** Rola 1d6 de verdade (aparece no chat). */
async function rollD6(actor, flavor) {
  const roll = await new Roll("1d6").evaluate();
  await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor }, { rollMode: game.settings.get("core", "rollMode") });
  return toInt(roll.total);
}

/** Frases do cartão (escritas por extenso para a validação achar as chaves). */
const CARD_KEY = {
  edge: "MARVEL_MULTIVERSE.Headquarters.Card.edge",
  edgeAttacks: "MARVEL_MULTIVERSE.Headquarters.Card.edgeAttacks",
  rest: "MARVEL_MULTIVERSE.Headquarters.Card.rest",
  security: "MARVEL_MULTIVERSE.Headquarters.Card.security",
};

/** A frase do cartão: o que a atividade escolhida deu. */
function resultLine(hq, activity, info, actors) {
  switch (activity.kind) {
    case "edge":
      return format(activity.attacksOnly ? CARD_KEY.edgeAttacks : CARD_KEY.edge, {
        count: info.total,
        ability: localize(CONFIG.MARVEL_MULTIVERSE.abilities[activity.ability]),
      });
    case "rest":
      return format(CARD_KEY.rest, { pool: localize(`MARVEL_MULTIVERSE.Resource.${activity.pool}`) });
    case "security": {
      const tn = securityNow(hq, actors)[activity.id];
      return format(CARD_KEY.security, { tn });
    }
    default:
      return localize(activityTextKey(activity.id));
  }
}

/**
 * Um membro escolhe a atividade do intervalo: paga 1 de Karma, ganha o efeito na ficha e o cartão conta o resultado.
 * Um personagem escolhe uma atividade por intervalo.
 *
 * @param {Actor} hq
 * @param {Actor} actor
 * @param {string} activityId
 * @param {object} [options]
 * @param {(actor: Actor, flavor: string) => Promise<number>} [options.roll]  Como rolar o 1d6 do Edge (os testes trocam)
 * @returns {Promise<boolean>}  Verdadeiro se a atividade foi escolhida
 */
export async function participate(hq, actor, activityId, { roll = rollD6 } = {}) {
  const problem = participationProblem(hq, actor, activityId);
  if (problem) {
    ui.notifications.warn(localize(WARN_KEY[problem]));
    return false;
  }
  const activity = { ...activityById(activityId), id: activityId };
  const paid = await spendKarma(actor, DOWNTIME_KARMA, { reason: localize("MARVEL_MULTIVERSE.Headquarters.karmaReason") });
  if (!paid) return false;

  const name = activityName(activityId);
  const text = activityText(activityId);
  const info = {
    hq: hq.uuid,
    hqName: hq.name,
    downtimeId: hq.system.downtime.id,
    activity: activityId,
    trait: activity.trait,
    kind: activity.kind,
    text,
  };
  if (activity.kind === "edge") {
    const flavor = format("MARVEL_MULTIVERSE.Headquarters.Card.edgeRoll", { hq: hq.name, activity: name });
    const count = Math.max(1, Math.min(6, await roll(actor, flavor)));
    Object.assign(info, { ability: activity.ability, attacksOnly: !!activity.attacksOnly, remaining: count, total: count });
  } else if (activity.kind === "rest") {
    info.pool = activity.pool;
  }

  const description = activity.kind === "edge" ? edgeDescription(info, text) : `<p>${esc(text)}</p>`;
  await actor.createEmbeddedDocuments("ActiveEffect", [
    {
      name: format("MARVEL_MULTIVERSE.Headquarters.effectName", { activity: name, hq: hq.name }),
      img: EFFECT_ICON[activity.kind] ?? EFFECT_ICON.note,
      description,
      flags: { [SCOPE]: { [FLAG]: info } },
    },
  ]);

  const result = resultLine(hq, activity, info, memberActors(hq));
  await say(
    `<div class="mm-hq-card"><p><b>${esc(format("MARVEL_MULTIVERSE.Headquarters.Card.chose", { name: actor.name, activity: name, hq: hq.name }))}</b></p><p>${esc(result)}</p><p class="-cost">${esc(
      format("MARVEL_MULTIVERSE.Headquarters.Card.cost", { karma: DOWNTIME_KARMA })
    )}</p></div>`,
    { speaker: ChatMessage.getSpeaker({ actor }), flags: { hq: hq.uuid, downtime: info.downtimeId, activity: activityId } }
  );
  await logHistory(actor, {
    type: "rest",
    text: format("MARVEL_MULTIVERSE.Headquarters.History.downtime", { hq: hq.name, activity: name }),
  });
  return true;
}

/** Quem já escolheu o quê neste intervalo: `[{actor, activity, effect}]`, na ordem dos membros. */
export function participation(hq, actors = memberActors(hq)) {
  const id = hq.system.downtime?.id;
  const out = [];
  for (const actor of actors) {
    const effect = downtimeEffects(actor, hq.uuid).find((e) => !id || downtimeInfo(e).downtimeId === id) ?? downtimeEffects(actor, hq.uuid)[0];
    if (effect) out.push({ actor, effect, info: downtimeInfo(effect), current: !!id && downtimeInfo(effect).downtimeId === id });
  }
  return out;
}

/* -------------------------------------------- */
/*  Sede do livro                               */
/* -------------------------------------------- */

/**
 * Coloca na sede os traços, as tags, o financiamento e o Rank de uma das seis sedes do livro (os membros, o dano e os textos
 * continuam).
 * @returns {Promise<boolean>}
 */
export async function applyProfile(hq, profileId) {
  const profile = profileById(profileId);
  if (!profile) return false;
  await hq.update({
    "system.traits": profile.traits.map((t) => ({ ...t })),
    "system.tags": profile.tags.map((t) => ({ ...t })),
    "system.funding": { ...profile.funding },
    "system.rank": profile.rank,
  });
  return true;
}

/** Quantos traços a sede usa (para o resumo). */
export function usedTraits(hq) {
  return countTraits(hq?.system?.traits ?? []);
}

/** O nome do traço no idioma (para listas). */
export function traitName(traitId) {
  return traitById(traitId) ? localize(`MARVEL_MULTIVERSE.Headquarters.Trait.${traitId}.name`) : String(traitId);
}
