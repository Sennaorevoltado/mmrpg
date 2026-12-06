/**
 * Sedes (Headquarters) da Expansão Avengers: o catálogo (sem Foundry).
 *
 * O livro monta a sede de uma equipe com TRAÇOS (cada um é um espaço ou serviço e tem uma atividade de intervalo) e TAGS
 * (o jeito do lugar: Cozy, Public Location...). A equipe escolhe 3 traços por Rank; as tags são livres. O livro traz ainda seis
 * sedes prontas (Avengers Mansion, Avengers Tower...).
 *
 * Aqui ficam só os dados (nomes em inglês, como no livro, regras de convivência entre as tags e o que cada atividade de
 * intervalo faz). Os textos (nome em português, o que o traço dá e a atividade) estão no idioma, em
 * `MARVEL_MULTIVERSE.Headquarters.Trait.<id>` e `.Tag.<id>`, escritos para este sistema (não são os do livro).
 */

/** Tipos de atividade de intervalo (o que o sistema faz com ela). */
export const ACTIVITY_KINDS = Object.freeze({
  /** Edge grátis nos primeiros 1d6 testes de um atributo na próxima missão (Efeito Ativo com contador). */
  edge: "edge",
  /** Dobra a cura de descanso e de sono (Saúde na Enfermaria, Foco no Consultório de Terapia) no intervalo. */
  rest: "rest",
  /** Mais 2 de TN nas Medidas de Segurança até o próximo intervalo. */
  security: "security",
  /** Só uma anotação (o resto fica por conta da mesa): trocar de veículo, de armadura, falar com alguém de fora... */
  note: "note",
});

/**
 * @typedef {object} HqActivity
 * @property {string} id            `<traço>` ou `<traço>:<variação>`
 * @property {"edge"|"rest"|"security"|"note"} kind
 * @property {string} [ability]     Atributo do Edge (mle, agl, res, vig, ego, log)
 * @property {boolean} [attacksOnly]  O Edge só vale em ataques (Centro de Treinamento)
 * @property {"health"|"focus"} [pool]  Reserva que a cura dobrada atinge
 */

/**
 * @typedef {object} HqTrait
 * @property {string} id
 * @property {string} name          Nome no livro (inglês)
 * @property {number} max           Quantas vezes a equipe pode escolher o traço
 * @property {boolean} [transport]  Serve de "transporte" para quem mora num lugar isolado (Dock, Garage, Hangar, Teleportation)
 * @property {boolean} [monitor]    Se há prisioneiros, alguém precisa vigiar no intervalo (Holding Cells)
 * @property {HqActivity[]} activities  A atividade de intervalo (uma, ou duas alternativas)
 */

const trait = (id, name, activities, extra = {}) => ({ id, name, max: 1, ...extra, activities: activities.map((a) => ({ ...a })) });
const edge = (id, ability, extra = {}) => ({ id, kind: ACTIVITY_KINDS.edge, ability, ...extra });
const note = (id) => ({ id, kind: ACTIVITY_KINDS.note });

/** @type {readonly HqTrait[]} Os 18 traços, na ordem do livro. */
const TRAITS = [
  trait("armory", "Armory", [note("armory")]),
  trait("communications-center", "Communications Center", [note("communications-center")]),
  trait("dock", "Dock", [note("dock")], { transport: true }),
  trait("firing-range", "Firing Range", [edge("firing-range", "agl")]),
  trait("garage", "Garage", [note("garage")], { transport: true }),
  trait("hangar", "Hangar", [note("hangar")], { transport: true }),
  trait("holding-cells", "Holding Cells", [note("holding-cells")], { monitor: true }),
  trait("kitchen", "Kitchen", [edge("kitchen", "res")]),
  trait("laboratory", "Laboratory", [note("laboratory")]),
  trait("library", "Library", [edge("library", "log")]),
  trait("medical-bay", "Medical Bay", [{ id: "medical-bay", kind: ACTIVITY_KINDS.rest, pool: "health" }]),
  trait("recreation-room", "Recreation Room", [edge("recreation-room", "ego")]),
  trait("security-active", "Security Measures (Active)", [{ id: "security-active", kind: ACTIVITY_KINDS.security }], { max: 3 }),
  trait("security-passive", "Security Measures (Passive)", [{ id: "security-passive", kind: ACTIVITY_KINDS.security }], { max: 3 }),
  trait("situation-room", "Situation Room", [edge("situation-room", "vig")]),
  trait("teleportation", "Teleportation", [note("teleportation")], { transport: true }),
  trait("therapy-office", "Therapy Office", [{ id: "therapy-office", kind: ACTIVITY_KINDS.rest, pool: "focus" }]),
  trait("training-center", "Training Center", [edge("training-center:melee", "mle", { attacksOnly: true }), note("training-center:schooling")]),
];

export const HQ_TRAITS = Object.freeze(TRAITS.map((t) => Object.freeze({ ...t, activities: Object.freeze(t.activities.map((a) => Object.freeze(a))) })));

/** Os ids dos traços, na ordem do livro. */
export const HQ_TRAIT_IDS = Object.freeze(HQ_TRAITS.map((t) => t.id));

const TRAIT_BY_ID = new Map(HQ_TRAITS.map((t) => [t.id, t]));
const ACTIVITY_BY_ID = new Map(HQ_TRAITS.flatMap((t) => t.activities.map((a) => [a.id, { ...a, trait: t.id }])));

/** O traço pelo id (ou `undefined`). */
export function traitById(id) {
  return TRAIT_BY_ID.get(String(id ?? ""));
}

/** A atividade de intervalo pelo id (`kitchen`, `training-center:melee`...), com o traço a que pertence. */
export function activityById(id) {
  return ACTIVITY_BY_ID.get(String(id ?? ""));
}

/** Os ids de todas as atividades de intervalo. */
export const HQ_ACTIVITY_IDS = Object.freeze([...ACTIVITY_BY_ID.keys()]);

/**
 * @typedef {object} HqTag
 * @property {string} id
 * @property {string} name
 * @property {string[]} [excludes]  Tags com as quais ela não convive (o livro proíbe)
 * @property {string[]} [rarely]    Tags com as quais ela raramente aparece (só aviso)
 * @property {boolean} [needsTransport]  Pede um traço de transporte (ou ser Mobile)
 * @property {boolean} [vehicle]    O Narrador monta um perfil de veículo para a sede
 * @property {boolean} [funding]    Tem fonte de financiamento (corporativo, governamental ou privado)
 * @property {boolean} [note]       Aceita uma anotação (quem é a equipe de apoio, quem é a IA...)
 */

/** @type {readonly HqTag[]} As 18 tags, em ordem alfabética (como no livro). */
const TAGS = [
  { id: "arcane", name: "Arcane", rarely: ["high-tech"], note: true },
  { id: "central-location", name: "Central Location", excludes: ["isolated-location"] },
  { id: "contains-secrets", name: "Contains Secrets", note: true },
  { id: "cozy", name: "Cozy", excludes: ["roomy"] },
  { id: "embedded-assistance", name: "Embedded Assistance", note: true },
  { id: "high-tech", name: "High-Tech", excludes: ["low-tech"], rarely: ["arcane"] },
  { id: "interdimensional", name: "Interdimensional", note: true },
  { id: "isolated-location", name: "Isolated Location", excludes: ["central-location"], needsTransport: true, note: true },
  { id: "low-tech", name: "Low-Tech", excludes: ["high-tech"] },
  { id: "mobile", name: "Mobile", excludes: ["stationary"], vehicle: true },
  { id: "outside-funding", name: "Outside Funding", funding: true },
  { id: "public-location", name: "Public Location", excludes: ["secret-location"] },
  { id: "repurposed", name: "Repurposed", note: true },
  { id: "roomy", name: "Roomy", excludes: ["cozy"] },
  { id: "secret-location", name: "Secret Location", excludes: ["public-location"] },
  { id: "shared", name: "Shared", note: true },
  { id: "staff", name: "Staff", note: true },
  { id: "stationary", name: "Stationary", excludes: ["mobile"] },
];

export const HQ_TAGS = Object.freeze(TAGS.map((t) => Object.freeze({ ...t })));

/** Os ids das tags. */
export const HQ_TAG_IDS = Object.freeze(HQ_TAGS.map((t) => t.id));

const TAG_BY_ID = new Map(HQ_TAGS.map((t) => [t.id, t]));

/** A tag pelo id (ou `undefined`). */
export function tagById(id) {
  return TAG_BY_ID.get(String(id ?? ""));
}

/** Tipos de financiamento externo (Outside Funding). */
export const FUNDING_KINDS = Object.freeze(["corporate", "governmental", "private"]);

/**
 * @typedef {object} HqProfile
 * @property {string} id
 * @property {string} name
 * @property {number} rank                    Rank da equipe do perfil
 * @property {Array<[string, number, string?]>} traits   [traço, vezes, anotação]
 * @property {Array<[string, string?]>} tags  [tag, anotação]
 * @property {{kind: string, source: string}} [funding]
 */

const T = (id, count = 1, note = "") => [id, count, note];
const G = (id, note = "") => [id, note];

/** @type {readonly HqProfile[]} As seis sedes prontas do livro. */
const PROFILES = [
  {
    id: "avengers-academy",
    name: "Avengers Academy",
    rank: 3,
    traits: [T("kitchen"), T("laboratory"), T("library"), T("recreation-room"), T("security-passive", 2), T("teleportation"), T("training-center")],
    tags: [G("arcane"), G("contains-secrets"), G("embedded-assistance"), G("high-tech"), G("interdimensional"), G("isolated-location"), G("roomy")],
  },
  {
    id: "avengers-mansion",
    name: "Avengers Mansion",
    rank: 6,
    traits: [
      T("armory"),
      T("communications-center"),
      T("dock", 1, "subbasement"),
      T("firing-range"),
      T("garage"),
      T("hangar", 1, "Quinjets, Sky-Cycles"),
      T("kitchen"),
      T("laboratory"),
      T("library"),
      T("medical-bay"),
      T("recreation-room"),
      T("security-active"),
      T("security-passive", 3),
      T("situation-room"),
      T("training-center"),
    ],
    tags: [G("central-location"), G("public-location"), G("repurposed"), G("staff", "Edwin Jarvis"), G("stationary")],
  },
  {
    id: "avengers-tower",
    name: "Avengers Tower",
    rank: 6,
    traits: [
      T("armory"),
      T("communications-center"),
      T("firing-range"),
      T("garage"),
      T("hangar"),
      T("holding-cells"),
      T("kitchen"),
      T("laboratory"),
      T("library"),
      T("medical-bay"),
      T("recreation-room"),
      T("security-active"),
      T("security-passive", 3),
      T("situation-room"),
      T("therapy-office"),
      T("training-center"),
    ],
    tags: [
      G("central-location"),
      G("embedded-assistance"),
      G("high-tech"),
      G("outside-funding", "Stark Enterprises"),
      G("public-location"),
      G("repurposed"),
      G("roomy"),
      G("shared"),
      G("staff"),
      G("stationary"),
    ],
    funding: { kind: "corporate", source: "Stark Enterprises" },
  },
  {
    id: "champions-mobile-bunker",
    name: "Champions Mobile Bunker",
    rank: 3,
    traits: [T("communications-center"), T("kitchen"), T("laboratory"), T("library"), T("recreation-room"), T("security-passive", 3), T("situation-room")],
    tags: [G("cozy"), G("high-tech"), G("isolated-location"), G("mobile")],
  },
  {
    id: "helicarrier",
    name: "Helicarrier",
    rank: 6,
    traits: [
      T("armory"),
      T("communications-center"),
      T("firing-range"),
      T("hangar"),
      T("holding-cells"),
      T("kitchen"),
      T("laboratory"),
      T("library"),
      T("medical-bay"),
      T("recreation-room"),
      T("security-active", 3),
      T("security-passive", 2),
      T("situation-room"),
      T("therapy-office"),
      T("training-center"),
    ],
    tags: [G("contains-secrets"), G("high-tech"), G("isolated-location"), G("mobile"), G("outside-funding", "U.S. government"), G("roomy")],
    funding: { kind: "governmental", source: "U.S. government" },
  },
  {
    id: "west-coast-avengers-compound",
    name: "West Coast Avengers Compound",
    rank: 4,
    traits: [
      T("armory"),
      T("communications-center"),
      T("garage"),
      T("hangar"),
      T("kitchen"),
      T("laboratory"),
      T("library"),
      T("medical-bay"),
      T("recreation-room"),
      T("security-passive"),
      T("situation-room"),
      T("training-center"),
    ],
    tags: [G("high-tech"), G("isolated-location"), G("public-location"), G("repurposed"), G("roomy"), G("shared"), G("stationary")],
  },
];

/** Uma sede pronta já no formato dos dados do ator (`traits: [{id, count, note}]`, `tags: [{id, note}]`). */
function profileData(p) {
  return {
    id: p.id,
    name: p.name,
    rank: p.rank,
    traits: p.traits.map(([id, count, noteText]) => ({ id, count, note: noteText })),
    tags: p.tags.map(([id, noteText]) => ({ id, note: noteText })),
    funding: { kind: p.funding?.kind ?? "", source: p.funding?.source ?? "" },
  };
}

export const HQ_PROFILES = Object.freeze(PROFILES.map((p) => Object.freeze(profileData(p))));

/** O perfil pelo id (ou `undefined`). */
export function profileById(id) {
  return HQ_PROFILES.find((p) => p.id === id);
}
