/**
 * Dados da janela da manobra de equipe: o que cada linha, seletor e botão mostra e se o usuário pode usá-lo.
 * Só monta dados (o desenho fica no template), então roda no Foundry simulado dos testes.
 */
import {
  currentCombat,
  gmAvailable,
  joinCandidates,
  planFor,
  problemText,
  stateOf,
  statusBlock,
  typeName,
  userCanRemove,
  userRunsGathering,
} from "./team-maneuver-run.mjs";
import { specialById, specialLabel, specialsBySide, specialEffectKey } from "./team-maneuvers-catalog.mjs";
import {
  maneuverFocusCost,
  MANEUVER_LEVELS,
  MANEUVER_TYPES,
  MIN_MEMBERS,
  newGathering,
  normalizeLevel,
  normalizeType,
  STATUS,
} from "./team-maneuver.mjs";

const localize = (key) => game.i18n.localize(key);
const format = (key, data) => game.i18n.format(key, data);

/** Média com uma casa decimal, no jeito do idioma. */
function averageText(value) {
  const rounded = Math.round(Number(value) * 10) / 10;
  try {
    return rounded.toLocaleString(game.i18n?.lang || "pt-BR", { maximumFractionDigits: 1 });
  } catch (err) {
    return String(rounded);
  }
}

/** Como a linha do membro diz que ele paga. */
function payLabel(member, cost) {
  if (member.locked) return { text: localize("MARVEL_MULTIVERSE.TeamManeuver.costLocked"), tone: "bad" };
  if (member.method === "focus") return { text: format("MARVEL_MULTIVERSE.TeamManeuver.costFocus", { cost }), tone: "ok" };
  if (member.method === "karma") return { text: format("MARVEL_MULTIVERSE.TeamManeuver.costKarma", { cost }), tone: "warn" };
  return { text: localize("MARVEL_MULTIVERSE.TeamManeuver.costNone"), tone: "bad" };
}

/** "Ofensiva, nível 2": o tipo e o nível de uma manobra por equipe. */
function typeAndLevel(entry) {
  return format("MARVEL_MULTIVERSE.TeamManeuver.specialMeta", { type: typeName(entry.type), level: entry.level });
}

/** As opções da lista de manobras por equipe, em dois grupos (heróis e vilões). */
export function specialGroups(selected) {
  const group = (side, label) => ({
    label: localize(label),
    options: specialsBySide(side).map((entry) => ({
      value: entry.id,
      label: format("MARVEL_MULTIVERSE.TeamManeuver.specialOption", { label: specialLabel(entry), meta: typeAndLevel(entry) }),
      selected: entry.id === selected,
    })),
  });
  return [group("hero", "MARVEL_MULTIVERSE.TeamManeuver.specialHeroes"), group("villain", "MARVEL_MULTIVERSE.TeamManeuver.specialVillains")];
}

/** O quadro da manobra por equipe escolhida (nome, equipe, tipo e nível, avisos e efeito), ou null. */
function specialInfo(entry) {
  if (!entry) return null;
  const flags = [
    entry.once ? localize("MARVEL_MULTIVERSE.TeamManeuver.remindOnce") : "",
    entry.typeAssumed ? localize("MARVEL_MULTIVERSE.TeamManeuver.assumedType") : "",
    entry.auto ? localize("MARVEL_MULTIVERSE.TeamManeuver.autoHint") : "",
  ].filter(Boolean);
  return { name: entry.name, team: entry.team, meta: typeAndLevel(entry), effect: localize(specialEffectKey(entry.id)), flags };
}

/**
 * @param {object} input
 * @param {string|null} input.messageId    Mensagem da reunião (nada enquanto é rascunho)
 * @param {Actor} input.actor              Personagem de quem abriu a janela
 * @param {{type: string, level: number, special?: string}} [input.draft]   Escolha de quem ainda não reuniu a equipe
 * @param {User} [input.user]
 */
export function buildManeuverView({ messageId, actor, draft = { type: "", level: 1, special: "" }, user = game.user }) {
  const message = messageId ? game.messages?.get?.(messageId) : null;
  let state = stateOf(message);
  const isDraft = !state;
  if (isDraft) {
    state = newGathering({ type: draft.type, level: draft.level, special: draft.special, initiator: { actorId: actor.id, name: actor.name, userId: user?.id } });
  }
  const entries = new Map(state.members.map((m) => [m.actorId, m]));
  const combat = currentCombat();
  const plan = planFor(state, combat);
  const open = state.status === STATUS.gathering;
  const canRun = isDraft ? true : userRunsGathering(user, state);

  const members = plan.members.map((m) => {
    const source = game.actors?.get(m.actorId);
    const pay = payLabel(m, plan.cost);
    return {
      actorId: m.actorId,
      name: m.name,
      img: source?.img || entries.get(m.actorId)?.snap?.img || "icons/svg/mystery-man.svg",
      rank: m.rank,
      focus: m.focus,
      karma: m.karma,
      payText: pay.text,
      payTone: pay.tone,
      isInitiator: m.actorId === state.initiator,
      canRemove: !isDraft && open && userCanRemove(user, state, m.actorId),
    };
  });

  const typeOptions = [
    ...(state.type ? [] : [{ value: "", label: localize("MARVEL_MULTIVERSE.TeamManeuver.pickType"), selected: true }]),
    ...MANEUVER_TYPES.map((type) => ({ value: type, label: typeName(type), selected: state.type === type })),
  ];
  const special = specialById(state.special);
  const levelOptions = MANEUVER_LEVELS.map((level) => ({
    value: level,
    label: format("MARVEL_MULTIVERSE.TeamManeuver.levelOption", { level, cost: maneuverFocusCost(level) }),
    selected: state.level === level,
    // A manobra por equipe fixa o nível: o nível dela aparece mesmo que o Rank médio não alcance (o problema fica no aviso).
    disabled: level > plan.maxLevel && !(special && state.level === level),
  }));

  const candidates = !isDraft && open ? joinCandidates(user, state) : [];
  const problems = plan.problems.filter((p) => !(isDraft && p === "fewMembers")).map(problemText);
  const notes = [format("MARVEL_MULTIVERSE.TeamManeuver.noteMin", { min: MIN_MEMBERS }), localize("MARVEL_MULTIVERSE.TeamManeuver.noteDistance"), localize("MARVEL_MULTIVERSE.TeamManeuver.noteRound")];
  if (!combat) notes.push(localize("MARVEL_MULTIVERSE.TeamManeuver.noteNoCombat"));
  if (!gmAvailable()) notes.push(localize("MARVEL_MULTIVERSE.TeamManeuver.noGm"));

  return {
    mode: isDraft ? "draft" : state.status,
    hasMessage: !isDraft,
    open,
    closedText: state.status === STATUS.active ? localize("MARVEL_MULTIVERSE.TeamManeuver.statusActive") : state.status === STATUS.cancelled ? localize("MARVEL_MULTIVERSE.TeamManeuver.statusCancelled") : "",
    canChoose: open && canRun,
    canChooseTypeLevel: open && canRun && !special,
    specialValue: special?.id ?? "",
    specialGroups: specialGroups(special?.id ?? ""),
    specialInfo: specialInfo(special),
    status: statusBlock({ type: state.type, level: state.level, special: state.special }),
    typeValue: normalizeType(state.type),
    levelValue: normalizeLevel(state.level),
    typeOptions,
    levelOptions,
    average: averageText(plan.average),
    maxLevel: plan.maxLevel,
    cost: plan.cost,
    members,
    memberCount: members.length,
    problems,
    canGather: isDraft && !!state.type,
    showActivate: !isDraft && open && canRun,
    canActivate: !isDraft && open && canRun && plan.ok,
    canCancel: !isDraft && open && canRun,
    joinOptions: candidates.map((a) => ({ id: a.id, name: a.name })),
    canJoin: candidates.length > 0,
    notes,
  };
}
