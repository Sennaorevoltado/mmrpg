/**
 * Sedes (Headquarters) da Expansão Avengers: o catálogo (18 traços, 18 tags e as 6 sedes do livro) e as regras puras (Rank da
 * equipe, capacidade de traços, tags que não convivem, TN das Medidas de Segurança, dano e reparo). Sem Foundry.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ACTIVITY_KINDS,
  FUNDING_KINDS,
  HQ_ACTIVITY_IDS,
  HQ_PROFILES,
  HQ_TAGS,
  HQ_TAG_IDS,
  HQ_TRAITS,
  HQ_TRAIT_IDS,
  activityById,
  profileById,
  tagById,
  traitById,
} from "../module/helpers/headquarters-catalog.mjs";
import * as hq from "../module/helpers/headquarters.mjs";

const ids = (list) => list.map((x) => x.id);

/* -------------------------------------------- */
/*  Catálogo                                    */
/* -------------------------------------------- */

test("o catálogo tem os 18 traços e as 18 tags do livro, sem repetição", () => {
  assert.equal(HQ_TRAITS.length, 18);
  assert.equal(HQ_TAGS.length, 18);
  assert.equal(new Set(HQ_TRAIT_IDS).size, 18);
  assert.equal(new Set(HQ_TAG_IDS).size, 18);
  assert.deepEqual(
    HQ_TRAITS.map((t) => t.name),
    [
      "Armory",
      "Communications Center",
      "Dock",
      "Firing Range",
      "Garage",
      "Hangar",
      "Holding Cells",
      "Kitchen",
      "Laboratory",
      "Library",
      "Medical Bay",
      "Recreation Room",
      "Security Measures (Active)",
      "Security Measures (Passive)",
      "Situation Room",
      "Teleportation",
      "Therapy Office",
      "Training Center",
    ]
  );
  assert.deepEqual(
    HQ_TAGS.map((t) => t.name),
    [
      "Arcane",
      "Central Location",
      "Contains Secrets",
      "Cozy",
      "Embedded Assistance",
      "High-Tech",
      "Interdimensional",
      "Isolated Location",
      "Low-Tech",
      "Mobile",
      "Outside Funding",
      "Public Location",
      "Repurposed",
      "Roomy",
      "Secret Location",
      "Shared",
      "Staff",
      "Stationary",
    ]
  );
});

test("cada traço tem ao menos uma atividade de intervalo, de um tipo conhecido, e os ids das atividades não se repetem", () => {
  const kinds = new Set(Object.values(ACTIVITY_KINDS));
  for (const t of HQ_TRAITS) {
    assert.ok(t.activities.length >= 1, t.id);
    for (const a of t.activities) {
      assert.ok(kinds.has(a.kind), `${t.id}: ${a.kind}`);
      assert.ok(a.id === t.id || a.id.startsWith(`${t.id}:`), `${a.id} pertence a ${t.id}`);
      assert.equal(activityById(a.id).trait, t.id);
    }
  }
  assert.equal(new Set(HQ_ACTIVITY_IDS).size, HQ_ACTIVITY_IDS.length);
  assert.equal(HQ_ACTIVITY_IDS.length, 19, "18 traços + a segunda opção do Centro de Treinamento");
});

test("as atividades do livro: Edge nos atributos certos, cura dobrada, segurança e o Centro de Treinamento com duas opções", () => {
  const edgeOf = (id) => {
    const a = activityById(id);
    return a.kind === "edge" ? a.ability : null;
  };
  assert.equal(edgeOf("firing-range"), "agl");
  assert.equal(edgeOf("kitchen"), "res");
  assert.equal(edgeOf("library"), "log");
  assert.equal(edgeOf("recreation-room"), "ego");
  assert.equal(edgeOf("situation-room"), "vig");
  assert.equal(edgeOf("training-center:melee"), "mle");
  assert.equal(activityById("training-center:melee").attacksOnly, true);
  assert.equal(activityById("training-center:schooling").kind, "note");
  assert.deepEqual([activityById("medical-bay").kind, activityById("medical-bay").pool], ["rest", "health"]);
  assert.deepEqual([activityById("therapy-office").kind, activityById("therapy-office").pool], ["rest", "focus"]);
  assert.equal(activityById("security-active").kind, "security");
  assert.equal(activityById("security-passive").kind, "security");
  // Só as Medidas de Segurança podem ser escolhidas mais de uma vez (até 3).
  assert.deepEqual(HQ_TRAITS.filter((t) => t.max > 1).map((t) => [t.id, t.max]), [["security-active", 3], ["security-passive", 3]]);
  assert.deepEqual(HQ_TRAITS.filter((t) => t.transport).map((t) => t.id), ["dock", "garage", "hangar", "teleportation"]);
  assert.deepEqual(HQ_TRAITS.filter((t) => t.monitor).map((t) => t.id), ["holding-cells"]);
});

test("tags que não convivem: os pares do livro, nos dois sentidos, e só eles", () => {
  const pairs = [
    ["cozy", "roomy"],
    ["central-location", "isolated-location"],
    ["high-tech", "low-tech"],
    ["mobile", "stationary"],
    ["public-location", "secret-location"],
  ];
  for (const [a, b] of pairs) {
    assert.ok(tagById(a).excludes.includes(b), `${a} exclui ${b}`);
    assert.ok(tagById(b).excludes.includes(a), `${b} exclui ${a}`);
  }
  const found = HQ_TAGS.flatMap((t) => (t.excludes ?? []).map((o) => [t.id, o].sort().join("|")));
  assert.deepEqual([...new Set(found)].sort(), pairs.map((p) => [...p].sort().join("|")).sort());
  // Toda exclusão aponta para uma tag que existe.
  for (const t of HQ_TAGS) for (const o of [...(t.excludes ?? []), ...(t.rarely ?? [])]) assert.ok(tagById(o), `${t.id} -> ${o}`);
  assert.deepEqual(tagById("arcane").rarely, ["high-tech"]);
  assert.deepEqual(tagById("high-tech").rarely, ["arcane"]);
  assert.deepEqual(FUNDING_KINDS, ["corporate", "governmental", "private"]);
});

/* -------------------------------------------- */
/*  Rank e capacidade                           */
/* -------------------------------------------- */

test("Rank da equipe: média dos Ranks arredondada para cima, só os 6 maiores contam", () => {
  assert.equal(hq.teamRank([]), 0);
  assert.equal(hq.teamRank([3]), 3);
  assert.equal(hq.teamRank([1, 2]), 2, "1,5 sobe para 2");
  assert.equal(hq.teamRank([4, 4, 4, 5]), 5, "4,25 sobe para 5");
  assert.equal(hq.teamRank([6, 6, 6, 6, 6, 6]), 6);
  // Com mais de 6 membros, só os 6 de maior Rank entram: (6+5+5+4+4+3)/6 = 4,5 -> 5 (o Rank 1 e o 2 ficam de fora).
  assert.equal(hq.teamRank([1, 2, 3, 4, 4, 5, 5, 6]), 5);
  assert.equal(hq.teamRank([6, 5, 5, 4, 4, 3, 1, 1, 1]), 5);
  // Valores fora da faixa não quebram.
  assert.equal(hq.teamRank([0, "x", null, 9]), 6);
  assert.equal(hq.teamRank(undefined), 0);
});

test("o Rank que vale: o anotado à mão ou o da média (no mínimo 1)", () => {
  assert.equal(hq.effectiveRank({ override: 0, ranks: [2, 3] }), 3);
  assert.equal(hq.effectiveRank({ override: 4, ranks: [2, 3] }), 4);
  assert.equal(hq.effectiveRank({ override: 9, ranks: [] }), 6);
  assert.equal(hq.effectiveRank({}), 1);
});

test("capacidade: 3 traços por Rank da equipe", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6].map(hq.traitCapacity), [3, 6, 9, 12, 15, 18]);
  assert.equal(hq.traitCapacity(0), 3);
  assert.equal(hq.traitCapacity(99), 18);
});

test("limpar traços: tira desconhecidos, junta repetidos e respeita o máximo de cada traço", () => {
  const out = hq.normalizeTraits([
    { id: "kitchen", count: 5 },
    { id: "kitchen", count: 1 },
    { id: "security-passive", count: 2, note: "a" },
    { id: "security-passive", count: 2, note: "b" },
    { id: "nope", count: 1 },
    { id: "library" },
    null,
  ]);
  assert.deepEqual(out, [
    { id: "kitchen", count: 1, note: "" },
    { id: "security-passive", count: 3, note: "a" },
    { id: "library", count: 1, note: "" },
  ]);
  assert.equal(hq.countTraits(out), 5);
  assert.equal(hq.traitCount(out, "security-passive"), 3);
  assert.equal(hq.traitCount(out, "armory"), 0);
  assert.equal(hq.hasTrait(out, "library"), true);
  assert.equal(hq.hasTrait(out, "armory"), false);
});

/* -------------------------------------------- */
/*  Medidas de Segurança                        */
/* -------------------------------------------- */

test("Medidas de Segurança: TN 15, +2 por seleção e +2 por quem reforça no intervalo, teto 25", () => {
  assert.equal(hq.securityTN({ count: 0 }), null);
  assert.equal(hq.securityTN({}), null);
  assert.equal(hq.securityTN({ count: 1 }), 15);
  assert.equal(hq.securityTN({ count: 2 }), 17);
  assert.equal(hq.securityTN({ count: 3 }), 19);
  assert.equal(hq.securityTN({ count: 1, participants: 1 }), 17);
  assert.equal(hq.securityTN({ count: 1, participants: 3 }), 21);
  assert.equal(hq.securityTN({ count: 3, participants: 3 }), 25);
  assert.equal(hq.securityTN({ count: 3, participants: 4 }), 25, "o teto é 25");
  assert.equal(hq.securityTN({ count: 1, participants: 99 }), 25);
  assert.equal(hq.securityTN({ count: 9 }), 19, "no máximo 3 seleções");
  assert.equal(hq.securityTN({ count: 1, participants: -2 }), 15);
});

/* -------------------------------------------- */
/*  Dano e reparo                               */
/* -------------------------------------------- */

test("dano: uma rodada por traço até seriamente danificada, o dobro até destruída (exemplo do livro: 6 traços, 6 e 12 rodadas)", () => {
  assert.deepEqual(hq.damageThresholds(6), { serious: 6, destroyed: 12 });
  const status = (rounds) => hq.damageStatus({ traits: 6, rounds });
  assert.equal(status(0), "ok");
  assert.equal(status(5), "ok");
  assert.equal(status(6), "serious");
  assert.equal(status(11), "serious");
  assert.equal(status(12), "destroyed");
  assert.equal(status(40), "destroyed");
  assert.equal(status(-3), "ok");
  // Também aceita a lista de traços (uma Segurança ×3 conta 3).
  const list = [{ id: "kitchen", count: 1 }, { id: "security-passive", count: 3 }];
  assert.equal(hq.damageStatus({ traits: list, rounds: 3 }), "ok");
  assert.equal(hq.damageStatus({ traits: list, rounds: 4 }), "serious");
  assert.equal(hq.damageStatus({ traits: list, rounds: 8 }), "destroyed");
  // Sem traços, ainda assim a conta não quebra.
  assert.equal(hq.damageStatus({ traits: 0, rounds: 0 }), "ok");
  assert.equal(hq.damageStatus({ traits: 0, rounds: 1 }), "serious");
});

test("reparo: uma semana por traço (por rodada) de dano", () => {
  assert.equal(hq.repairWeeks(0), 0);
  assert.equal(hq.repairWeeks(4), 4);
  assert.equal(hq.repairWeeks(-1), 0);
});

/* -------------------------------------------- */
/*  Conferência                                 */
/* -------------------------------------------- */

const codes = (list) => list.map((p) => p.code);

test("conferência: sede em ordem não tem erro nem aviso", () => {
  const r = hq.buildReport({
    rank: 2,
    traits: [{ id: "kitchen" }, { id: "library" }, { id: "security-passive", count: 2 }],
    tags: [{ id: "public-location" }, { id: "stationary" }],
    funded: true,
    members: 3,
  });
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.warnings, []);
  assert.deepEqual([r.rank, r.capacity, r.used, r.left], [2, 6, 4, 2]);
});

test("conferência: erros (mais traços que o Rank permite, traço demais, tags que não convivem, ids que não existem)", () => {
  const over = hq.buildReport({ rank: 1, traits: [{ id: "kitchen" }, { id: "library" }, { id: "armory" }, { id: "dock" }] });
  assert.deepEqual(over.errors, [{ code: "overCapacity", used: 4, capacity: 3 }]);
  assert.equal(over.left, -1);

  const many = hq.buildReport({ rank: 6, traits: [{ id: "kitchen", count: 2 }] });
  assert.deepEqual(many.errors, [{ code: "traitMax", id: "kitchen", max: 1 }]);

  const clash = hq.buildReport({ rank: 3, tags: ["cozy", "roomy", "high-tech", "low-tech", "mobile", "stationary", "public-location", "secret-location", "central-location", "isolated-location"] });
  assert.deepEqual(
    clash.errors.map((e) => [e.code, e.a, e.b]).sort(),
    [
      ["incompatible", "central-location", "isolated-location"],
      ["incompatible", "cozy", "roomy"],
      ["incompatible", "high-tech", "low-tech"],
      ["incompatible", "mobile", "stationary"],
      ["incompatible", "public-location", "secret-location"],
    ].sort()
  );

  const unknown = hq.buildReport({ rank: 3, traits: [{ id: "bar" }], tags: ["foo", { id: "baz" }] });
  assert.deepEqual(codes(unknown.errors), ["unknownTrait", "unknownTag", "unknownTag"]);
  assert.equal(unknown.used, 0);
});

test("conferência: avisos do livro (isolada sem transporte, Mobile, Arcane com High-Tech, sem quem pague, prisioneiros sem celas)", () => {
  const w = (input) => codes(hq.buildReport({ rank: 3, ...input }).warnings);
  assert.deepEqual(w({ tags: ["isolated-location"] }), ["isolatedTransport"]);
  assert.deepEqual(w({ tags: ["isolated-location"], traits: [{ id: "teleportation" }] }), []);
  assert.deepEqual(w({ tags: ["isolated-location"], traits: [{ id: "hangar" }] }), []);
  assert.deepEqual(w({ tags: ["isolated-location", "mobile"] }), ["mobileVehicle"], "uma sede Mobile já é o próprio transporte");
  assert.deepEqual(w({ tags: ["mobile"] }), ["mobileVehicle"]);
  assert.deepEqual(w({ tags: ["arcane", "high-tech"] }), ["arcaneHighTech"]);
  assert.deepEqual(w({ prisoners: true }), ["prisonersNoCells"]);
  assert.deepEqual(w({ prisoners: true, traits: [{ id: "holding-cells" }] }), []);
  assert.deepEqual(w({ funded: false }), ["noFunding"]);
  assert.deepEqual(w({ funded: false, squatting: true }), [], "ocupação irregular: o aviso some");
  assert.deepEqual(w({ funded: true }), []);
  assert.deepEqual(w({ funded: null }), [], "sem membros não dá para saber");
  assert.deepEqual(w({ members: 0, funded: null }), ["noMembers"]);
});

test("quem sustenta a sede: Rich, Patron ou Powerful (sem diferenciar maiúsculas)", () => {
  assert.equal(hq.fundedByTags(["Rich"]), true);
  assert.equal(hq.fundedByTags([" patron "]), true);
  assert.equal(hq.fundedByTags(["POWERFUL", "Poor"]), true);
  assert.equal(hq.fundedByTags(["Poor", "Public Identity"]), false);
  assert.equal(hq.fundedByTags([]), false);
  assert.equal(hq.fundedByTags(undefined), false);
});

test("atividades que a sede oferece: uma por traço (duas no Centro de Treinamento), na ordem do catálogo", () => {
  const list = hq.availableActivities([{ id: "training-center" }, { id: "kitchen" }, { id: "medical-bay" }, { id: "nope" }]);
  assert.deepEqual(ids(list), ["kitchen", "medical-bay", "training-center:melee", "training-center:schooling"]);
  assert.equal(list[0].trait, "kitchen");
  assert.equal(list[3].trait, "training-center");
  assert.deepEqual(hq.availableActivities([]), []);
});

/* -------------------------------------------- */
/*  As seis sedes do livro                      */
/* -------------------------------------------- */

test("as seis sedes do livro estão no catálogo, com Rank e contas certas", () => {
  assert.deepEqual(
    HQ_PROFILES.map((p) => [p.id, p.rank, hq.countTraits(p.traits), p.tags.length]),
    [
      ["avengers-academy", 3, 8, 7],
      ["avengers-mansion", 6, 17, 5],
      ["avengers-tower", 6, 18, 10],
      ["champions-mobile-bunker", 3, 9, 4],
      ["helicarrier", 6, 18, 6],
      ["west-coast-avengers-compound", 4, 12, 7],
    ]
  );
  assert.equal(profileById("helicarrier").name, "Helicarrier");
  assert.equal(profileById("nope"), undefined);
});

test("toda sede do livro passa na conferência, sem erro (e os avisos são só os do próprio livro)", () => {
  for (const p of HQ_PROFILES) {
    const r = hq.buildReport({ rank: p.rank, traits: p.traits, tags: p.tags });
    assert.deepEqual(r.errors, [], p.id);
    assert.ok(r.left >= 0, `${p.id} cabe no Rank ${p.rank}`);
  }
  const warn = (id) => codes(hq.buildReport({ rank: profileById(id).rank, traits: profileById(id).traits, tags: profileById(id).tags }).warnings);
  assert.deepEqual(warn("avengers-academy"), ["arcaneHighTech"], "o livro mesmo junta as duas tags na Academia");
  assert.deepEqual(warn("avengers-mansion"), []);
  assert.deepEqual(warn("champions-mobile-bunker"), ["mobileVehicle"]);
  assert.deepEqual(warn("helicarrier"), ["mobileVehicle"]);
  assert.deepEqual(warn("west-coast-avengers-compound"), []);
  // Tower e Helicarrier usam todos os traços que o Rank 6 dá; a Mansão deixa 1 livre.
  assert.equal(hq.buildReport({ rank: 6, traits: profileById("avengers-tower").traits }).left, 0);
  assert.equal(hq.buildReport({ rank: 6, traits: profileById("avengers-mansion").traits }).left, 1);
});

test("as sedes do livro só usam traços e tags que existem, e o financiamento bate com a tag Outside Funding", () => {
  for (const p of HQ_PROFILES) {
    for (const t of p.traits) assert.ok(traitById(t.id), `${p.id}: ${t.id}`);
    for (const t of p.tags) assert.ok(tagById(t.id), `${p.id}: ${t.id}`);
    const funded = p.tags.some((t) => t.id === "outside-funding");
    assert.equal(!!p.funding.kind, funded, `${p.id}: financiamento`);
    if (funded) assert.ok(FUNDING_KINDS.includes(p.funding.kind));
  }
  assert.deepEqual(profileById("avengers-tower").funding, { kind: "corporate", source: "Stark Enterprises" });
  assert.deepEqual(profileById("helicarrier").funding, { kind: "governmental", source: "U.S. government" });
  assert.equal(profileById("avengers-mansion").tags.find((t) => t.id === "staff").note, "Edwin Jarvis");
  assert.equal(profileById("avengers-mansion").traits.find((t) => t.id === "dock").note, "subbasement");
});
