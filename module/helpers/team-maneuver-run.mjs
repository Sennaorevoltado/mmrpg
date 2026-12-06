/**
 * Manobra de equipe na mesa: a reunião no chat, a entrada dos outros jogadores, o pagamento de Foco ou Karma,
 * a trava de uma manobra por batalha e os efeitos. As regras e contas ficam em team-maneuver.mjs.
 *
 * Como os jogadores só mexem nos próprios personagens, quem muda a reunião e cobra o Foco é o Narrador (o cliente
 * do Narrador ativo): um jogador pede por socket e o Narrador confere e aplica. O estado da reunião mora nas
 * flags da própria mensagem do chat, então todo mundo vê a mesma lista.
 */
import { changeData, roundDuration } from "./compat.mjs";
import { awardKarma, healPool, spendFocus, spendKarma } from "./vitals.mjs";
import { sharedKarmaEnabled } from "./settings.mjs";
import { specialById, SPECIAL_AUTO, specialEffectKey } from "./team-maneuvers-catalog.mjs";
import { maneuverStatus, statusAppliedKey, statusKindKey, statusLastsKey, statusTextKey, statusWhoKey } from "./team-maneuver-status.mjs";
import {
  addMember,
  markUsed,
  MIN_MEMBERS,
  newGathering,
  planActivation,
  refreshSnaps,
  removeMember,
  setChoice,
  STATUS,
  usedActorIds,
} from "./team-maneuver.mjs";
import { toInt } from "./rules.mjs";

const SCOPE = "mmrpg";
export const SOCKET = "system.mmrpg";

const localize = (key) => game.i18n.localize(key);
const format = (key, data) => game.i18n.format(key, data);
const esc = (text) => Handlebars.escapeExpression(String(text ?? ""));

/** Chaves de texto montadas conforme o tipo e os avisos (escritas por extenso para a validação achar). */
const TYPE_KEY = {
  offensive: "MARVEL_MULTIVERSE.TeamManeuver.offensive",
  defensive: "MARVEL_MULTIVERSE.TeamManeuver.defensive",
  rally: "MARVEL_MULTIVERSE.TeamManeuver.rally",
  none: "MARVEL_MULTIVERSE.TeamManeuver.none",
};
const WARN_KEY = {
  notAllowed: "MARVEL_MULTIVERSE.TeamManeuver.notAllowed",
  alreadyIn: "MARVEL_MULTIVERSE.TeamManeuver.alreadyIn",
  closed: "MARVEL_MULTIVERSE.TeamManeuver.closed",
};

/* -------------------------------------------- */
/*  Leitura do estado                           */
/* -------------------------------------------- */

/** A reunião guardada numa mensagem do chat (ou null se a mensagem não é de uma). */
export function stateOf(message) {
  const state = message?.getFlag?.(SCOPE, "teamManeuver");
  return state && typeof state === "object" && Array.isArray(state.members) ? state : null;
}

/** O combate em andamento (o que o usuário está vendo), se houver. */
export function currentCombat() {
  return game.combat ?? game.combats?.active ?? null;
}

/** Quem já participou de uma manobra de equipe nesta batalha. */
export function usedThisBattle(combat = currentCombat()) {
  return usedActorIds(combat?.getFlag?.(SCOPE, "teamManeuver"));
}

/** Rank, Foco e Karma do personagem, como a ficha mostra agora. */
export function actorSnapshot(actor) {
  return {
    rank: toInt(actor?.system?.attributes?.rank?.value, 1),
    focus: toInt(actor?.system?.focus?.value),
    karma: toInt(actor?.system?.karma?.value),
  };
}

/**
 * Os dados dos membros da reunião, por id. Quem enxerga o personagem usa a ficha de verdade; quem não enxerga
 * (o jogador que não tem permissão sobre o personagem de outro) usa o retrato que o Narrador guardou na reunião.
 */
export function snapshotsOf(state) {
  return Object.fromEntries(
    state.members.map((m) => {
      const actor = game.actors?.get(m.actorId);
      return [m.actorId, actor ? actorSnapshot(actor) : { rank: toInt(m.snap?.rank, 1), focus: toInt(m.snap?.focus), karma: toInt(m.snap?.karma) }];
    })
  );
}

/** Retrato de um personagem para guardar na reunião. */
function snapOf(actor) {
  return { ...actorSnapshot(actor), img: actor?.img ?? "" };
}

/** Linha de membro (id, nome, dono e retrato) de um personagem. */
function memberOf(actor, userId = "") {
  return { actorId: actor.id, name: actor.name, userId, snap: snapOf(actor) };
}

/** A conta da ativação com o que a mesa tem agora. */
export function planFor(state, combat = currentCombat()) {
  return planActivation({ state, actors: snapshotsOf(state), used: usedThisBattle(combat) });
}

/** A reunião aberta (ainda juntando gente) em que o personagem já está, a mais recente. */
export function findOpenGathering(actor) {
  if (!actor) return null;
  const messages = [...(game.messages?.contents ?? game.messages ?? [])].reverse();
  for (const message of messages) {
    const state = stateOf(message);
    if (state?.status === STATUS.gathering && state.members.some((m) => m.actorId === actor.id)) return message;
  }
  return null;
}

/* -------------------------------------------- */
/*  Permissões                                  */
/* -------------------------------------------- */

function userById(id) {
  return game.users?.get?.(id) ?? (id === game.user?.id ? game.user : null);
}

/** O usuário é o Narrador ou dono do personagem? */
export function userOwns(user, actor) {
  if (!user) return false;
  return !!user.isGM || actor?.testUserPermission?.(user, "OWNER") === true;
}

/** O usuário manda na reunião (muda tipo e nível, ativa, desfaz)? O Narrador e o dono de quem reuniu a equipe. */
export function userRunsGathering(user, state) {
  return userOwns(user, game.actors?.get(state.initiator));
}

/** O usuário atual pode tirar este membro? O Narrador, o dono dele e quem manda na reunião. */
export function userCanRemove(user, state, actorId) {
  if (actorId === state.initiator) return false;
  return userOwns(user, game.actors?.get(actorId)) || userRunsGathering(user, state);
}

/** Personagens com que o usuário pode entrar na reunião (os dele que ainda não estão; o Narrador pode todos). */
export function joinCandidates(user, state) {
  const inside = new Set(state.members.map((m) => m.actorId));
  return [...(game.actors?.contents ?? game.actors ?? [])]
    .filter((a) => !inside.has(a.id) && (a.type === "character" || (user?.isGM && a.type === "npc")) && userOwns(user, a))
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));
}

/** Algum Narrador conectado para aplicar os pedidos dos jogadores? */
export function gmAvailable() {
  if (game.user?.isGM) return true;
  return !!game.users?.activeGM;
}

/* -------------------------------------------- */
/*  Cartões do chat                             */
/* -------------------------------------------- */

/** Nome do tipo da manobra (ou "Sem tipo"). */
export const typeName = (type) => localize(TYPE_KEY[type] ?? TYPE_KEY.none);

/** HTML do cartão da reunião (a lista de membros e o botão de abrir). */
export function gatheringCardHtml(state) {
  const names = state.members.map((m) => `<li>${esc(m.name)}</li>`).join("");
  const open = state.status === STATUS.gathering
    ? `<button type="button" class="mm-team-open"><i class="fa-solid fa-people-group"></i> ${esc(localize("MARVEL_MULTIVERSE.TeamManeuver.open"))}</button>`
    : "";
  const status = {
    [STATUS.gathering]: "",
    [STATUS.active]: `<p class="mm-team-status -active">${esc(localize("MARVEL_MULTIVERSE.TeamManeuver.statusActive"))}</p>`,
    [STATUS.cancelled]: `<p class="mm-team-status -cancelled">${esc(localize("MARVEL_MULTIVERSE.TeamManeuver.statusCancelled"))}</p>`,
  }[state.status] ?? "";
  const head = titleFor(state, "gatherTitle");
  const caller = format("MARVEL_MULTIVERSE.TeamManeuver.gatherCall", { name: state.members.find((m) => m.actorId === state.initiator)?.name ?? "" });
  const entry = specialById(state.special);
  const preview = `${entry ? `<p class="mm-team-effect">${esc(effectText(state.type, state.level, state.special))}</p>` : ""}${statusCardHtml(state)}`;
  return `<div class="mm-team-card${entry ? " -special" : ""}"><h3>${esc(head)}</h3><p>${esc(caller)}</p>${state.type ? preview : ""}<ul class="mm-team-members">${names}</ul>${status}${open}</div>`;
}

/**
 * Título dos cartões: o de sempre (tipo e nível) ou, com manobra por equipe, o nome dela e o da equipe.
 * @param {object} state
 * @param {"gatherTitle"|"activatedTitle"|"payReason"} base   Chave do título padrão (a da manobra por equipe leva "Special" no fim)
 */
export function titleFor(state, base) {
  const entry = specialById(state.special);
  const keys = {
    gatherTitle: ["MARVEL_MULTIVERSE.TeamManeuver.gatherTitle", "MARVEL_MULTIVERSE.TeamManeuver.gatherTitleSpecial"],
    activatedTitle: ["MARVEL_MULTIVERSE.TeamManeuver.activatedTitle", "MARVEL_MULTIVERSE.TeamManeuver.activatedTitleSpecial"],
    payReason: ["MARVEL_MULTIVERSE.TeamManeuver.payReason", "MARVEL_MULTIVERSE.TeamManeuver.payReasonSpecial"],
  }[base];
  const data = { type: typeName(state.type), level: state.level };
  return entry ? format(keys[1], { ...data, name: entry.name, team: entry.team }) : format(keys[0], data);
}

/** Texto de um motivo de a manobra não poder ser ativada. */
export const problemText = (code) => localize(`MARVEL_MULTIVERSE.TeamManeuver.Problem.${code}`);

/**
 * Texto do efeito da manobra: o resumo da regra da manobra por equipe, se há uma escolhida, ou o que a padrão deste tipo e
 * nível muda em status (o mesmo texto do quadro "Efeito em status").
 */
export function effectText(type, level, special = "") {
  const entry = specialById(special);
  if (entry) return localize(specialEffectKey(entry.id));
  return localize(statusTextKey({ type, level }));
}

/**
 * O quadro "Efeito em status" da manobra escolhida, já no idioma: a etiqueta da mudança, quem recebe, o que muda, por quanto
 * tempo vale, o custo de cada membro e como o sistema trata o efeito (altera a ficha, põe um efeito nela ou só avisa no cartão).
 * É o que justifica o Foco (ou o Karma) que cada membro paga.
 * @param {{type: string, level: number, special?: string}} choice
 * @returns {null|{kind: string, chip: string, who: string, text: string, lasts: string, cost: string, applied: string, appliedText: string, persistent: boolean}}
 */
export function statusBlock(choice) {
  const info = maneuverStatus(choice);
  if (!info) return null;
  return {
    kind: info.kind,
    chip: format(statusKindKey(info.kind), { value: info.value ?? "" }),
    who: localize(statusWhoKey(info.who)),
    text: localize(statusTextKey(choice)),
    lasts: localize(statusLastsKey(info.lasts)),
    cost: format("MARVEL_MULTIVERSE.TeamManeuver.Status.cost", { cost: info.cost }),
    applied: info.applied,
    appliedText: localize(statusAppliedKey(info.applied)),
    persistent: info.persistent,
  };
}

/** HTML do quadro "Efeito em status" dos cartões do chat (vazio se não há manobra escolhida). */
export function statusCardHtml(choice) {
  const block = statusBlock(choice);
  if (!block) return "";
  const title = localize("MARVEL_MULTIVERSE.TeamManeuver.Status.title");
  const duration = localize("MARVEL_MULTIVERSE.TeamManeuver.Status.duration");
  return (
    `<div class="mm-team-status-box"><p class="mm-team-status-head"><b>${esc(title)}</b> <span class="mm-team-kind -${esc(block.kind)}">${esc(block.chip)}</span></p>` +
    `<p class="mm-team-status-line"><b>${esc(block.who)}</b>: ${esc(block.text)}</p>` +
    `<p class="mm-team-status-meta">${esc(duration)}: ${esc(block.lasts)}. ${esc(block.cost)}</p>` +
    `<p class="mm-team-status-meta">${esc(block.appliedText)}</p></div>`
  );
}

/**
 * Avisos do cartão da ativação de uma manobra por equipe: duração, "uma vez por aventura", tipo assumido
 * e o que o sistema fez sozinho (`auto`).
 */
function specialNotes(entry, auto) {
  const notes = [localize("MARVEL_MULTIVERSE.TeamManeuver.noteDistance")];
  if (entry.once) notes.push(localize("MARVEL_MULTIVERSE.TeamManeuver.remindOnce"));
  if (entry.typeAssumed) notes.push(localize("MARVEL_MULTIVERSE.TeamManeuver.assumedType"));
  if (auto?.karma?.length) notes.push(format("MARVEL_MULTIVERSE.TeamManeuver.autoKarma", { names: auto.karma.join(", ") }));
  if (auto?.shared === "on") notes.push(localize("MARVEL_MULTIVERSE.TeamManeuver.autoShared"));
  if (auto?.shared === "noCombat") notes.push(localize("MARVEL_MULTIVERSE.TeamManeuver.autoSharedNoCombat"));
  if (auto?.failed) notes.push(localize("MARVEL_MULTIVERSE.TeamManeuver.autoFailed"));
  return notes;
}

/** HTML do cartão da ativação: quem pagou e como, o efeito e o que a mesa ainda precisa lembrar. */
export function activationCardHtml({ state, plan, paid, hasCombat, auto = null }) {
  const rows = paid
    .map((p) => `<li><b>${esc(p.name)}</b> <small>${esc(format(p.method === "karma" ? "MARVEL_MULTIVERSE.TeamManeuver.costKarma" : "MARVEL_MULTIVERSE.TeamManeuver.costFocus", { cost: plan.cost }))}</small></li>`)
    .join("");
  const left = plan.members.filter((m) => !paid.some((p) => p.actorId === m.actorId));
  const skipped = left.length
    ? `<p class="mm-team-skipped">${esc(format("MARVEL_MULTIVERSE.TeamManeuver.skipped", { names: left.map((m) => m.name).join(", ") }))}</p>`
    : "";
  const entry = specialById(state.special);
  const notes = [entry ? specialNotes(entry, auto) : [localize("MARVEL_MULTIVERSE.TeamManeuver.noteDistance")], hasCombat ? "" : localize("MARVEL_MULTIVERSE.TeamManeuver.remindNoCombat")].flat().filter(Boolean);
  return (
    `<div class="mm-team-card -activated${entry ? " -special" : ""}"><h3>${esc(titleFor(state, "activatedTitle"))}</h3>` +
    `<ul class="mm-team-members">${rows}</ul>${skipped}` +
    (entry ? `<p class="mm-team-effect">${esc(effectText(state.type, state.level, state.special))}</p>` : "") +
    statusCardHtml(state) +
    `<p class="mm-team-note">${esc(notes.join(" "))}</p></div>`
  );
}

/* -------------------------------------------- */
/*  Reunir a equipe                             */
/* -------------------------------------------- */

/**
 * Posta a mensagem da reunião no chat, com o personagem que chamou como primeiro membro.
 * @param {object} input
 * @param {Actor} input.actor
 * @param {string} input.type
 * @param {number} input.level
 * @param {string} [input.special]   Manobra por equipe (do catálogo), que vale no lugar de tipo e nível
 * @returns {Promise<ChatMessage|null>}
 */
export async function postGathering({ actor, type, level, special = "" }) {
  const state = newGathering({ type, level, special, initiator: memberOf(actor, game.user?.id ?? "") });
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: gatheringCardHtml(state),
    flags: { [SCOPE]: { teamManeuver: state } },
  });
}

/* -------------------------------------------- */
/*  Pedidos (jogador -> Narrador)               */
/* -------------------------------------------- */

/**
 * Pede uma mudança na reunião. O Narrador aplica na hora; o jogador manda por socket para o Narrador ativo.
 * @param {{op: "join"|"leave"|"choose"|"activate"|"cancel", messageId: string, actorId?: string, type?: string, level?: number, special?: string}} op
 * @returns {Promise<object|null>}  O resultado, só para quem é Narrador (o jogador acompanha pela mensagem do chat)
 */
export async function requestOp(op) {
  const request = { ...op, userId: game.user?.id };
  if (game.user?.isGM) return applyOp(request);
  if (!gmAvailable()) {
    ui.notifications.warn(localize("MARVEL_MULTIVERSE.TeamManeuver.noGm"));
    return null;
  }
  game.socket.emit(SOCKET, request);
  return null;
}

/**
 * Quem emitiu um pedido que chegou por socket. O Foundry acrescenta o id de quem emitiu depois do que foi enviado (o ouvinte
 * recebe `(pedido, idDeQuem)`) e esse id vem do servidor; o `userId` escrito dentro do pedido é do cliente, e qualquer
 * jogador pode inventá-lo para se passar pelo Narrador. Sem o id do Foundry (um servidor que não o acrescente), vale o do
 * pedido, como antes. Um argumento a mais, posto por um cliente para se passar por outro, recusa o pedido.
 * @param {{userId?: string}} request
 * @param {any[]} [extra]   O que chegou depois do pedido
 * @returns {string|null}
 */
export function socketSender(request, extra = []) {
  if (extra.length > 1) return null;
  if (extra.length === 1 && typeof extra[0] === "string" && extra[0]) return extra[0];
  return typeof request?.userId === "string" && request.userId ? request.userId : null;
}

/** Liga o socket: o Narrador ativo atende os pedidos dos jogadores. */
export function registerTeamManeuverSocket() {
  game.socket?.on?.(SOCKET, (request, ...extra) => {
    if (!request?.op || !request.messageId) return null;
    const active = game.users?.activeGM ? game.users.activeGM.isSelf : game.user?.isGM;
    if (!active) return null;
    const userId = socketSender(request, extra);
    if (!userId) return null;
    return applyOp({ ...request, userId }).catch((err) => console.warn(`${SCOPE} | manobra de equipe`, err));
  });
}

/**
 * Aplica um pedido (só o Narrador chama): confere quem pediu, muda a reunião e atualiza a mensagem.
 * @returns {Promise<{ok: boolean, reason?: string, plan?: object}>}
 */
export async function applyOp(request) {
  const message = game.messages?.get?.(request.messageId);
  const state = stateOf(message);
  if (!state) return { ok: false, reason: "missing" };
  const user = userById(request.userId);
  const warn = (key, data = {}) => {
    ui.notifications.warn(format(WARN_KEY[key], data));
    return { ok: false, reason: key };
  };

  switch (request.op) {
    case "join": {
      const actor = game.actors?.get(request.actorId);
      if (!actor || !userOwns(user, actor)) return warn("notAllowed");
      const out = addMember(state, memberOf(actor, user?.id ?? ""));
      if (!out.ok) return warn(out.reason === "duplicate" ? "alreadyIn" : "closed", { name: actor.name });
      await saveState(message, out.state);
      return { ok: true };
    }
    case "leave": {
      if (!userCanRemove(user, state, request.actorId)) return warn("notAllowed");
      const out = removeMember(state, request.actorId);
      if (!out.ok) return warn("closed");
      await saveState(message, out.state);
      return { ok: true };
    }
    case "choose": {
      if (!userRunsGathering(user, state)) return warn("notAllowed");
      await saveState(message, setChoice(state, { type: request.type, level: request.level, special: request.special }));
      return { ok: true };
    }
    case "cancel": {
      if (!userRunsGathering(user, state)) return warn("notAllowed");
      if (state.status !== STATUS.gathering) return warn("closed");
      await saveState(message, { ...state, status: STATUS.cancelled });
      return { ok: true };
    }
    case "activate": {
      if (!userRunsGathering(user, state)) return warn("notAllowed");
      return activate(message, state);
    }
    default:
      return { ok: false, reason: "unknown" };
  }
}

/** Grava a reunião na mensagem (flag e cartão), com o retrato mais novo de cada membro. */
async function saveState(message, state) {
  const snaps = Object.fromEntries(state.members.filter((m) => game.actors?.get(m.actorId)).map((m) => [m.actorId, snapOf(game.actors.get(m.actorId))]));
  const fresh = refreshSnaps(state, snaps);
  await message.update({ content: gatheringCardHtml(fresh), [`flags.${SCOPE}.teamManeuver`]: fresh });
}

/* -------------------------------------------- */
/*  Ativar                                      */
/* -------------------------------------------- */

/** Avisa que não dá para ativar e devolve o resultado do pedido. */
function refuse(plan, code) {
  ui.notifications.warn(format("MARVEL_MULTIVERSE.TeamManeuver.cannotActivate", { problems: problemText(code) }));
  return { ok: false, reason: code, plan };
}

/**
 * Devolve o que a ativação já cobrou, quando ela não vai adiante (um membro não conseguiu pagar ou algo falhou no meio).
 * Um erro ao devolver só é avisado no console: não pode esconder o erro de quem chamou.
 * @param {Array<{actorId: string, method: "focus"|"karma"}>} paid
 * @param {number} cost   Foco do nível
 */
async function refund(paid, cost) {
  const reason = localize("MARVEL_MULTIVERSE.TeamManeuver.refundReason");
  for (const p of paid) {
    const actor = game.actors?.get(p.actorId);
    if (!actor) continue;
    try {
      await (p.method === "focus" ? healPool(actor, "focus", cost, { reason }) : healPool(actor, "karma", 1, { reason }));
    } catch (err) {
      console.warn(`${SCOPE} | não foi possível devolver o custo da manobra de equipe`, err);
    }
  }
}

/**
 * Ativa a manobra: cada membro paga (Foco, ou 1 Karma se não pode), a trava da batalha marca quem participou,
 * a defensiva dá Redução de Dano na rodada e o chat recebe o cartão com o efeito.
 * @returns {Promise<{ok: boolean, reason?: string, plan: object, paid?: Array}>}
 */
async function activate(message, state) {
  const combat = currentCombat();
  const plan = planFor(state, combat);
  if (!plan.ok) {
    ui.notifications.warn(format("MARVEL_MULTIVERSE.TeamManeuver.cannotActivate", { problems: plan.problems.map(problemText).join("; ") }));
    return { ok: false, reason: plan.problems[0], plan };
  }

  // Quem paga precisa ter a ficha no mundo: um membro cuja ficha foi apagada não paga e não conta para o mínimo de 2.
  const payers = plan.members.filter((m) => m.method !== "none" && game.actors?.get(m.actorId));
  if (payers.length < MIN_MEMBERS) return refuse(plan, "fewPayers");

  const paid = [];
  const reason = titleFor(state, "payReason");
  try {
    for (const member of payers) {
      const actor = game.actors.get(member.actorId);
      const done = member.method === "focus" ? await spendFocus(actor, plan.cost, { reason }) : await spendKarma(actor, 1, { reason });
      if (done) paid.push({ actorId: actor.id, name: actor.name, method: member.method });
    }
  } catch (error) {
    await refund(paid, plan.cost);
    throw error;
  }
  if (paid.length < MIN_MEMBERS) {
    await refund(paid, plan.cost);
    return refuse(plan, "fewPayers");
  }

  const round = toInt(combat?.round);
  if (combat?.setFlag) {
    await combat.setFlag(SCOPE, "teamManeuver", markUsed(combat.getFlag?.(SCOPE, "teamManeuver"), paid.map((p) => p.actorId), { type: state.type, level: state.level, round }));
  }
  // O que dura a rodada ou a batalha vira um Efeito Ativo na ficha de cada membro que pagou (a defensiva padrão também
  // muda a Redução de Dano); o que é imediato ou de outra pessoa fica só no cartão.
  for (const p of paid) await applyManeuverEffect(game.actors.get(p.actorId), { state, round, combatId: combat?.id ?? null });

  await saveState(message, { ...state, status: STATUS.active, round, paid });
  const auto = await applySpecialAuto(state, paid, { hasCombat: !!combat });
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: game.actors?.get(state.initiator) }),
    content: activationCardHtml({ state, plan, paid, hasCombat: !!combat, auto }),
    flags: { [SCOPE]: { teamManeuverResult: { gatheringId: message.id, type: state.type, level: state.level, paid } } },
  });
  return { ok: true, plan, paid };
}

/* -------------------------------------------- */
/*  Automação das manobras por equipe           */
/* -------------------------------------------- */

/**
 * O pouco que o sistema faz sozinho nas manobras por equipe (o resto é texto do cartão):
 *  - Thunderbolts, Justice Like Lightning: cada membro que pagou ganha 1 de Karma;
 *  - Fantastic Four, The First Family: liga A Primeira Família (Karma da equipe), que desliga quando o combate acaba.
 *    Sem combate ativo ela não é ligada, porque nada a desligaria.
 * A manobra já foi paga e gravada: uma falha aqui só é avisada no cartão, sem desfazer a ativação.
 * @returns {Promise<{karma?: string[], shared?: "on"|"noCombat", failed?: boolean}|null>}
 */
async function applySpecialAuto(state, paid, { hasCombat }) {
  const entry = specialById(state.special);
  if (!entry?.auto) return null;
  const out = {};
  try {
    if (entry.auto === SPECIAL_AUTO.karmaAll) {
      out.karma = [];
      const reason = titleFor(state, "payReason");
      for (const p of paid) {
        const actor = game.actors?.get(p.actorId);
        if (!actor) continue;
        await awardKarma(actor, 1, { reason });
        out.karma.push(actor.name);
      }
    } else if (entry.auto === SPECIAL_AUTO.sharedKarma) {
      if (!hasCombat) out.shared = "noCombat";
      else {
        if (!sharedKarmaEnabled()) await game.settings.set(SCOPE, "sharedKarma", true);
        out.shared = "on";
      }
    }
  } catch (error) {
    console.warn(`${SCOPE} | automação da manobra de equipe`, error);
    out.failed = true;
  }
  return out;
}

/* -------------------------------------------- */
/*  Efeitos                                     */
/* -------------------------------------------- */

/** Os efeitos de manobra de equipe que o personagem tem. */
function maneuverEffects(actor) {
  return [...(actor?.effects ?? [])].filter((e) => e.getFlag?.(SCOPE, "teamManeuver"));
}

/** Imagem do efeito, pelo tipo da manobra (ícones do próprio Foundry). */
const EFFECT_ICON = { offensive: "icons/svg/sword.svg", defensive: "icons/svg/shield.svg", rally: "icons/svg/aura.svg" };

/**
 * O efeito da manobra na ficha de um membro que pagou: o que ela muda em status (`maneuverStatus`), com a descrição.
 * Só as manobras que duram a rodada ou a batalha e valem para os membros (ou contra quem age contra eles) criam efeito; as de
 * uma rodada saem quando a rodada passa e as da batalha quando o combate acaba (`cleanupManeuverEffects`).
 * A defensiva padrão também "sobe" a Redução de Dano de Saúde para o valor do nível (efeitos de redução não somam: vale a maior).
 * Um efeito de manobra anterior do mesmo personagem é trocado por este.
 * @returns {Promise<ActiveEffect|null>}  null se a manobra não cria efeito
 */
export async function applyManeuverEffect(actor, { state, round, combatId }) {
  const info = maneuverStatus(state);
  if (!actor || !info?.persistent) return null;
  const stale = maneuverEffects(actor).map((e) => e.id);
  if (stale.length) await actor.deleteEmbeddedDocuments("ActiveEffect", stale);

  const block = statusBlock(state);
  const entry = specialById(state.special);
  const data = {
    name: entry
      ? format("MARVEL_MULTIVERSE.TeamManeuver.effectNameSpecial", { name: entry.name, team: entry.team })
      : format("MARVEL_MULTIVERSE.TeamManeuver.effectName", { type: typeName(state.type), level: state.level }),
    img: EFFECT_ICON[state.type] ?? EFFECT_ICON.rally,
    description: `<p><b>${esc(block.who)}</b>: ${esc(block.text)}</p><p>${esc(localize("MARVEL_MULTIVERSE.TeamManeuver.Status.duration"))}: ${esc(block.lasts)}.</p>`,
    changes: info.changes.map((change) => changeData(change)),
    flags: { [SCOPE]: { teamManeuver: { type: state.type, level: state.level, special: state.special ?? "", kind: info.kind, lasts: info.lasts, round, combatId } } },
  };
  const duration = info.lasts === "round" ? roundDuration(1) : null;
  if (duration) data.duration = duration;
  const [effect] = await actor.createEmbeddedDocuments("ActiveEffect", [data]);
  return effect ?? null;
}

/** Todos os personagens que podem ter efeito de manobra: os do mundo e os do combate (tokens sem ficha própria). */
function actorsToClean(combat) {
  const out = new Set([...(game.actors?.contents ?? game.actors ?? [])]);
  for (const combatant of combat?.combatants ?? []) if (combatant.actor) out.add(combatant.actor);
  return out;
}

/**
 * Tira os efeitos de manobra que já acabaram: os de uma rodada que já passou (ou todos os do combate, se ele acabou; os que
 * duram a batalha só saem quando ela acaba).
 * Só o Narrador ativo chama.
 * @param {Combat} combat
 * @param {{ended?: boolean}} [options]
 */
export async function cleanupManeuverEffects(combat, { ended = false } = {}) {
  const round = toInt(combat?.round);
  for (const actor of actorsToClean(combat)) {
    const ids = maneuverEffects(actor)
      .filter((effect) => {
        const info = effect.getFlag(SCOPE, "teamManeuver");
        if (!info || info.combatId !== (combat?.id ?? null)) return false;
        // O efeito da batalha só sai quando o combate acaba; o de uma rodada, quando ela passa.
        if (info.lasts === "battle") return ended;
        return ended || toInt(info.round) < round;
      })
      .map((effect) => effect.id);
    if (ids.length) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
  }
}
