/**
 * Ficha da sede: o quadro que o modelo (template) mostra (sem Foundry de verdade; lê o ator e o idioma).
 * Reúne o Rank da equipe e a capacidade de traços, os traços e as tags com o texto de cada um, a conferência (erros e avisos
 * do livro), o dano, os membros com a atividade de intervalo de cada um e o estado do intervalo.
 */
import { ACTIVITY_KINDS, FUNDING_KINDS, HQ_PROFILES, HQ_TAGS, HQ_TRAITS, tagById, traitById } from "./headquarters-catalog.mjs";
import {
  PROBLEM_CODES,
  buildReport,
  countTraits,
  damageStatus,
  damageThresholds,
  effectiveRank,
  fundedByTags,
  incompatiblePairs,
  repairWeeks,
  securityTN,
  teamRank,
  traitCount,
} from "./headquarters.mjs";
import { downtimeEffects, downtimeInfo } from "./headquarters-effects.mjs";
import { actorFromUuid, activityName, activityText, downtimeOpen } from "./headquarters-run.mjs";
import { availableActivities } from "./headquarters.mjs";
import { toInt } from "./rules.mjs";

const localize = (key) => game.i18n.localize(key);
const format = (key, data) => game.i18n.format(key, data);

/** Chaves montadas por extenso (a validação confere que todas existem no idioma). */
export const PROBLEM_KEYS = Object.freeze(
  Object.fromEntries([...PROBLEM_CODES.errors, ...PROBLEM_CODES.warnings].map((code) => [code, `MARVEL_MULTIVERSE.Headquarters.Problem.${code}`]))
);

/** Texto de um problema da conferência (traço e tag aparecem pelo nome no idioma). */
export function problemText(problem) {
  const key = PROBLEM_KEYS[problem.code];
  if (!key) return String(problem.code);
  const data = { ...problem };
  if (problem.id) data.name = nameOf(problem.id);
  if (problem.a) data.a = tagName(problem.a);
  if (problem.b) data.b = tagName(problem.b);
  return format(key, data);
}

/** Nome do traço ou da tag no idioma (cai no próprio id se não existe). */
function nameOf(id) {
  if (traitById(id)) return traitName(id);
  if (tagById(id)) return tagName(id);
  return String(id);
}

export function traitName(id) {
  return localize(`MARVEL_MULTIVERSE.Headquarters.Trait.${id}.name`);
}

export function tagName(id) {
  return localize(`MARVEL_MULTIVERSE.Headquarters.Tag.${id}.name`);
}

const kindLabel = (kind) => localize(`MARVEL_MULTIVERSE.Headquarters.ActivityKind.${kind}`);
const statusLabel = (status) => localize(`MARVEL_MULTIVERSE.Headquarters.Damage.${status}`);

/** Linha de uma atividade de intervalo (para listas). */
function activityRow(activity) {
  return { id: activity.id, name: activityName(activity.id), text: activityText(activity.id), kind: activity.kind, kindLabel: kindLabel(activity.kind) };
}

/**
 * O quadro da ficha.
 * @param {Actor} actor  A sede
 * @returns {object}
 */
export function buildHeadquartersView(actor) {
  const system = actor.system;
  const isGM = !!game.user?.isGM;
  const uuids = system.members ?? [];
  const actors = uuids.map((uuid) => ({ uuid, actor: actorFromUuid(uuid) }));
  const present = actors.map((m) => m.actor).filter(Boolean);
  const ranks = present.map((a) => toInt(a.system?.attributes?.rank?.value));
  const auto = teamRank(ranks);
  const manual = toInt(system.rank);
  const rank = effectiveRank({ override: manual, ranks });

  const traitsRaw = system.traits ?? [];
  const tagsRaw = system.tags ?? [];
  const tagIds = tagsRaw.map((t) => t.id);

  // Quem sustenta a sede: algum membro com Rich, Patron ou Powerful (nas tags do personagem).
  const memberTagNames = present.flatMap((a) => [...(a.items ?? [])].filter((i) => i.type === "tag").map((i) => i.name));
  const funded = present.length ? fundedByTags(memberTagNames) : null;

  const report = buildReport({
    rank,
    traits: traitsRaw,
    tags: tagsRaw,
    funded,
    squatting: !!system.squatting,
    prisoners: !!system.prisoners,
    members: present.length,
  });
  const used = report.used;
  const capacity = report.capacity;

  const status = damageStatus({ traits: used, rounds: system.damage });
  const limits = damageThresholds(used);
  const open = downtimeOpen(actor);
  const downtimeId = system.downtime?.id ?? "";

  /* ---------- Membros e participação no intervalo ---------- */
  const members = actors.map(({ uuid, actor: member }) => {
    if (!member) return { uuid, missing: true, name: uuid, img: "icons/svg/mystery-man.svg", rank: 0, mine: false, activity: null, canChoose: false };
    const effects = downtimeEffects(member, actor.uuid);
    const effect = effects.find((e) => downtimeInfo(e).downtimeId === downtimeId) ?? effects[0] ?? null;
    const info = effect ? downtimeInfo(effect) : null;
    const mine = isGM || !!member.isOwner;
    return {
      uuid,
      missing: false,
      name: member.name,
      img: member.img,
      rank: toInt(member.system?.attributes?.rank?.value),
      karma: toInt(member.system?.karma?.value),
      mine,
      activity: info
        ? {
            name: activityName(info.activity),
            kind: info.kind,
            kindLabel: kindLabel(info.kind),
            current: !!downtimeId && info.downtimeId === downtimeId,
            left: info.kind === "edge" ? toInt(info.remaining) : null,
            total: info.kind === "edge" ? toInt(info.total) : null,
          }
        : null,
      canChoose: mine && open && !(info && info.downtimeId === downtimeId),
    };
  });

  /* ---------- Traços ---------- */
  const boosts = { "security-active": 0, "security-passive": 0 };
  for (const member of present) {
    for (const effect of downtimeEffects(member, actor.uuid)) {
      const info = downtimeInfo(effect);
      if (info.kind === "security" && info.activity in boosts) boosts[info.activity] += 1;
    }
  }
  const traits = traitsRaw.map((entry) => {
    const info = traitById(entry.id);
    const count = Math.max(1, toInt(entry.count));
    const row = {
      id: entry.id,
      known: !!info,
      name: info ? traitName(entry.id) : entry.id,
      english: info?.name ?? "",
      text: info ? localize(`MARVEL_MULTIVERSE.Headquarters.Trait.${entry.id}.text`) : "",
      count,
      max: info?.max ?? 1,
      multi: (info?.max ?? 1) > 1,
      note: entry.note ?? "",
      canAdd: !!info && count < info.max && report.left > 0,
      activities: info ? info.activities.map(activityRow) : [],
    };
    if (info?.activities.some((a) => a.kind === ACTIVITY_KINDS.security)) {
      const participants = boosts[entry.id] ?? 0;
      row.security = {
        base: securityTN({ count }),
        now: securityTN({ count, participants }),
        boosts: participants,
        tip: format("MARVEL_MULTIVERSE.Headquarters.securityTip", { base: securityTN({ count }), boosts: participants, now: securityTN({ count, participants }) }),
      };
    }
    return row;
  });

  const traitChoices = HQ_TRAITS.map((info) => {
    const have = traitCount(traitsRaw, info.id);
    let reason = "";
    if (have >= info.max) reason = localize("MARVEL_MULTIVERSE.Headquarters.choiceHave");
    else if (report.left <= 0) reason = localize("MARVEL_MULTIVERSE.Headquarters.choiceFull");
    return { id: info.id, name: traitName(info.id), english: info.name, disabled: !!reason, reason, have };
  });

  /* ---------- Tags ---------- */
  const tags = tagsRaw.map((entry) => {
    const info = tagById(entry.id);
    return {
      id: entry.id,
      known: !!info,
      name: info ? tagName(entry.id) : entry.id,
      english: info?.name ?? "",
      text: info ? localize(`MARVEL_MULTIVERSE.Headquarters.Tag.${entry.id}.text`) : "",
      note: entry.note ?? "",
      hasNote: !!info?.note || !!info?.funding,
      clash: incompatiblePairs(tagIds).some((pair) => pair.includes(entry.id)),
    };
  });
  const tagChoices = HQ_TAGS.map((info) => {
    const have = tagIds.includes(info.id);
    const clash = (info.excludes ?? []).find((other) => tagIds.includes(other));
    let reason = "";
    if (have) reason = localize("MARVEL_MULTIVERSE.Headquarters.choiceHave");
    else if (clash) reason = format("MARVEL_MULTIVERSE.Headquarters.choiceClash", { tag: tagName(clash) });
    return { id: info.id, name: tagName(info.id), english: info.name, disabled: !!reason, reason };
  });

  /* ---------- Intervalo ---------- */
  const offered = availableActivities(traitsRaw).map(activityRow);
  const monitored = present.some((member) => downtimeEffects(member, actor.uuid).some((e) => downtimeInfo(e).activity === "holding-cells"));
  const hasCells = traitCount(traitsRaw, "holding-cells") > 0;
  const security = ["security-active", "security-passive"]
    .filter((id) => traitCount(traitsRaw, id) > 0)
    .map((id) => {
      const count = traitCount(traitsRaw, id);
      return { id, name: traitName(id), count, base: securityTN({ count }), now: securityTN({ count, participants: boosts[id] }), boosts: boosts[id] };
    });

  const profiles = HQ_PROFILES.map((p) => ({
    id: p.id,
    name: p.name,
    rank: p.rank,
    summary: format("MARVEL_MULTIVERSE.Headquarters.profileSummary", { rank: p.rank, traits: countTraits(p.traits), tags: p.tags.length }),
  }));

  const memberUuids = new Set(uuids);
  const memberChoices = [...(game.actors?.contents ?? game.actors ?? [])]
    .filter((a) => a.type === "character" && !memberUuids.has(a.uuid))
    .map((a) => ({ uuid: a.uuid, name: a.name, rank: toInt(a.system?.attributes?.rank?.value) }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    isGM,
    hq: { uuid: actor.uuid, name: actor.name, img: actor.img },
    description: system.description ?? "",
    location: system.location ?? "",
    rank: { value: rank, auto, manual, isManual: manual >= 1, options: [0, 1, 2, 3, 4, 5, 6].map((n) => ({ value: n, label: n ? String(n) : format("MARVEL_MULTIVERSE.Headquarters.rankAuto", { rank: auto || 1 }), selected: n === manual })) },
    capacity: {
      total: capacity,
      used,
      left: report.left,
      pct: Math.min(100, Math.round((used / Math.max(1, capacity)) * 100)),
      tone: report.left < 0 ? "over" : report.left === 0 ? "full" : "ok",
    },
    status: {
      id: status,
      label: statusLabel(status),
      text: localize(`MARVEL_MULTIVERSE.Headquarters.Damage.${status}Text`),
    },
    damage: {
      rounds: toInt(system.damage),
      serious: limits.serious,
      destroyed: limits.destroyed,
      weeks: repairWeeks(system.damage),
      pct: Math.min(100, Math.round((toInt(system.damage) / Math.max(1, limits.destroyed)) * 100)),
      status,
      line: format("MARVEL_MULTIVERSE.Headquarters.Sheet.damageLine", { serious: limits.serious, destroyed: limits.destroyed, weeks: repairWeeks(system.damage) }),
    },
    members,
    memberChoices,
    squatting: !!system.squatting,
    prisoners: !!system.prisoners,
    funding: {
      show: tagIds.includes("outside-funding"),
      kind: system.funding?.kind ?? "",
      source: system.funding?.source ?? "",
      kinds: [{ value: "", label: localize("MARVEL_MULTIVERSE.Headquarters.Funding.none"), selected: !system.funding?.kind }, ...FUNDING_KINDS.map((kind) => ({ value: kind, label: localize(`MARVEL_MULTIVERSE.Headquarters.Funding.${kind}`), selected: system.funding?.kind === kind }))],
    },
    traits,
    traitChoices,
    tags,
    tagChoices,
    problems: {
      errors: report.errors.map((p) => ({ code: p.code, text: problemText(p) })),
      warnings: report.warnings.map((p) => ({ code: p.code, text: problemText(p) })),
      ok: !report.errors.length && !report.warnings.length,
      hasErrors: report.errors.length > 0,
    },
    downtime: {
      open,
      startedAt: system.downtime?.startedAt ?? 0,
      canStart: isGM && status !== "destroyed",
      canEnd: isGM && open,
      destroyed: status === "destroyed",
      activities: offered,
      security,
      prisoners: { show: !!system.prisoners && hasCells, monitored },
      none: !offered.length,
    },
    profiles,
    hasTraits: traits.length > 0,
    hasTags: tags.length > 0,
    hasMembers: members.length > 0,
    memberCount: present.length,
  };
}

/** As atividades que um personagem pode escolher agora (para a lista de escolha de cada linha de membro). */
export function activityChoices(actor) {
  return availableActivities(actor.system.traits ?? []).map(activityRow);
}
