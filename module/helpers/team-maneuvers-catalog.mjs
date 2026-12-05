/**
 * Manobras de equipe por equipe: o catálogo (sem Foundry).
 *
 * Os livros de expansão (X-Men, Spider-Verse, Vingadores e Secret Wars) trazem, além das nove manobras padrão do Livro Básico,
 * manobras que pertencem a uma equipe específica. Elas são oferecidas ALÉM das padrão: a equipe escolhe uma antes da aventura,
 * respeitando o nível exigido, e anota o nome nas Notas da ficha. Cada uma tem o seu próprio tipo e nível (o tipo e o nível
 * decidem o custo de Foco e o Rank médio exigido, como nas padrão) e o seu próprio efeito, que SUBSTITUI o efeito padrão.
 *
 * Aqui ficam só os dados de cada manobra (equipe, nome, tipo, nível, lado, uma vez por aventura, livros, automação).
 * O resumo do efeito está no idioma, em MARVEL_MULTIVERSE.TeamManeuver.Special.<id> (texto curto, escrito para este sistema,
 * não é o do livro). Os nomes de equipe e de manobra ficam em inglês, como nos livros.
 *
 * Leituras assumidas (estão em docs/PENDENCIAS.md):
 *  - "The Spider-Society — Summon a Spider-Leader" vem sem tipo na tabela do livro (só "Nível 2"); o sistema a trata como
 *    Ofensiva, como a irmã "Summon Spider-Help" do Spider-Army.
 *  - "Uma vez por aventura" aparece no cartão, mas o sistema não controla (não há "aventura" no Foundry).
 */

/** Livros de onde vêm as manobras (a ordem em que a lista aparece). */
export const SPECIAL_BOOKS = Object.freeze(["xmen", "spider", "avengers", "secret"]);

/** O que o sistema faz sozinho na ativação, além de mostrar o texto (o resto fica por conta da mesa). */
export const SPECIAL_AUTO = Object.freeze({
  /** Cada membro que pagou ganha 1 de Karma (Thunderbolts). */
  karmaAll: "karmaAll",
  /** Liga A Primeira Família (qualquer membro sem Karma gasta o de outro), que desliga sozinha quando o combate acaba. */
  sharedKarma: "sharedKarma",
});

const hero = "hero";
const villain = "villain";

/**
 * @typedef {object} SpecialManeuver
 * @property {string} id           Chave estável (também a do texto no idioma)
 * @property {string} team         Equipe (nome em inglês, como nos livros)
 * @property {string} name         Nome da manobra (em inglês, como nos livros)
 * @property {"offensive"|"defensive"|"rally"} type
 * @property {1|2|3} level
 * @property {"hero"|"villain"} side
 * @property {string[]} books      Livros em que aparece (o primeiro é o principal)
 * @property {boolean} [once]      "Só uma vez por aventura"
 * @property {string} [auto]       Valor de SPECIAL_AUTO
 * @property {boolean} [typeAssumed]  O livro não diz o tipo; o sistema assume este
 */

/** @type {readonly SpecialManeuver[]} */
const ENTRIES = [
  /* ---------------- X-Men ---------------- */
  { id: "alpha-flight-need-a-hand", team: "Alpha Flight", name: "Need a Hand, Bub?", type: "offensive", level: 2, side: hero, books: ["xmen"], once: true },
  { id: "exiles-outta-here", team: "Exiles", name: "Outta Here!", type: "defensive", level: 2, side: hero, books: ["xmen"] },
  { id: "marauders-boarding-action", team: "Marauders", name: "Boarding Action", type: "offensive", level: 1, side: hero, books: ["xmen"] },
  { id: "new-mutants-lessons-learned", team: "New Mutants", name: "Lessons Learned", type: "rally", level: 2, side: hero, books: ["xmen"] },
  { id: "x-factor-get-a-clue", team: "X-Factor", name: "Get a Clue", type: "rally", level: 1, side: hero, books: ["xmen"] },
  { id: "x-force-gloves-off", team: "X-Force", name: "Gloves Off", type: "offensive", level: 2, side: hero, books: ["xmen"] },
  { id: "x-men-instant-comeback", team: "X-Men", name: "Instant Comeback", type: "rally", level: 3, side: hero, books: ["xmen"] },

  /* ---------------- Spider-Verse: heróis ---------------- */
  { id: "clones-no-youre-the-clone", team: "Clones Team-Up", name: "No, You're the Clone", type: "defensive", level: 2, side: hero, books: ["spider"] },
  { id: "daredevil-neighborhood-heroes", team: "Daredevil Team-Up", name: "Neighborhood Heroes", type: "offensive", level: 1, side: hero, books: ["spider"] },
  { id: "deadpool-very-funny", team: "Deadpool Team-Up", name: "Very Funny", type: "offensive", level: 2, side: hero, books: ["spider"] },
  { id: "fantastic-four-worlds-greatest", team: "The Fantastic Four", name: "The World's Greatest", type: "rally", level: 2, side: hero, books: ["spider"] },
  { id: "human-torch-haul-them-in", team: "Human Torch Team-Up", name: "Haul Them In", type: "offensive", level: 2, side: hero, books: ["spider"] },
  { id: "spider-army-summon-spider-help", team: "The Spider-Army", name: "Summon Spider-Help", type: "offensive", level: 2, side: hero, books: ["spider"], once: true },
  { id: "spider-society-summon-a-spider-leader", team: "The Spider-Society", name: "Summon a Spider-Leader", type: "offensive", level: 2, side: hero, books: ["spider"], once: true, typeAssumed: true },
  { id: "symbiotes-hive-minding", team: "Symbiotes Team-Up", name: "Hive-Minding", type: "offensive", level: 2, side: hero, books: ["spider"] },
  { id: "web-warriors-life-and-destiny", team: "The Web-Warriors", name: "Life and Destiny", type: "defensive", level: 2, side: hero, books: ["spider"], once: true },

  /* ---------------- Spider-Verse: vilões ---------------- */
  { id: "inheritors-feeding-time", team: "The Inheritors", name: "Feeding Time", type: "offensive", level: 3, side: villain, books: ["spider"] },
  { id: "klyntar-better-together", team: "Klyntar Hive Mind", name: "Better Together", type: "rally", level: 2, side: villain, books: ["spider"] },
  { id: "maggia-our-thing", team: "The Maggia", name: "Our Thing", type: "offensive", level: 1, side: villain, books: ["spider"] },
  { id: "sinister-six-all-together-now", team: "The Sinister Six", name: "All Together Now!", type: "offensive", level: 1, side: villain, books: ["spider"] },
  { id: "sinister-squadron-mirror-mirror", team: "The Sinister Squadron", name: "Mirror Mirror", type: "offensive", level: 2, side: villain, books: ["spider"], once: true },

  /* ---------------- Vingadores: heróis (as duas primeiras também estão no Spider-Verse) ---------------- */
  { id: "avengers-once-an-avenger", team: "The Avengers", name: "Once an Avenger", type: "offensive", level: 2, side: hero, books: ["avengers", "spider"], once: true },
  { id: "champions-reaction-speed", team: "The Champions", name: "Reaction Speed", type: "offensive", level: 2, side: hero, books: ["avengers", "spider"] },
  { id: "new-avengers-battle-suit-shuffle", team: "The New Avengers", name: "Battle Suit Shuffle", type: "rally", level: 2, side: hero, books: ["avengers"] },
  { id: "shield-calling-in-big-backup", team: "S.H.I.E.L.D.", name: "Calling in Big Backup", type: "offensive", level: 3, side: hero, books: ["avengers"], once: true },
  { id: "thunderbolts-justice-like-lightning", team: "Thunderbolts", name: "Justice Like Lightning", type: "rally", level: 1, side: hero, books: ["avengers"], auto: SPECIAL_AUTO.karmaAll },
  { id: "ultimates-1610-the-ultimate-betrayal", team: "Ultimates (Earth-1610)", name: "The Ultimate Betrayal", type: "rally", level: 2, side: hero, books: ["avengers"], once: true },
  { id: "ultimates-616-big-blue-marvel", team: "Ultimates (Earth-616)", name: "Big Blue Marvel", type: "offensive", level: 2, side: hero, books: ["avengers"], once: true },
  { id: "ultimates-6160-a-way-out", team: "Ultimates (Earth-6160)", name: "A Way Out", type: "rally", level: 2, side: hero, books: ["avengers"], once: true },
  { id: "west-coast-avengers-sky-cycling", team: "West Coast Avengers", name: "Sky-Cycling!", type: "rally", level: 2, side: hero, books: ["avengers"] },

  /* ---------------- Vingadores: vilões ---------------- */
  { id: "black-order-enter-thanos", team: "Black Order", name: "Enter Thanos", type: "offensive", level: 3, side: villain, books: ["avengers"], once: true },
  { id: "dark-avengers-void-where-prohibited", team: "Dark Avengers", name: "Void Where Prohibited", type: "offensive", level: 2, side: villain, books: ["avengers"], once: true },
  { id: "hydra-cut-off-one-head", team: "Hydra", name: "Cut Off One Head, Two More Shall Take Its Place!", type: "offensive", level: 2, side: villain, books: ["avengers"] },
  { id: "masters-of-evil-zemo-returns", team: "Masters of Evil", name: "Zemo Returns!", type: "offensive", level: 2, side: villain, books: ["avengers"], once: true },

  /* ---------------- Secret Wars: heróis ---------------- */
  { id: "fantastic-four-the-first-family", team: "Fantastic Four", name: "The First Family", type: "rally", level: 2, side: hero, books: ["secret"], auto: SPECIAL_AUTO.sharedKarma },
  { id: "fantastic-four-first-steps", team: "Fantastic Four", name: "First Steps", type: "offensive", level: 2, side: hero, books: ["secret"] },
  { id: "future-foundation-science", team: "Future Foundation", name: "Science!", type: "rally", level: 1, side: hero, books: ["secret"] },
  { id: "guardians-who-can-it-be-now", team: "Guardians of the Galaxy", name: "Who Can It Be Now?", type: "defensive", level: 2, side: hero, books: ["secret"] },
  { id: "illuminati-hard-choices", team: "Illuminati", name: "Hard Choices", type: "defensive", level: 3, side: hero, books: ["secret"] },
  { id: "secret-wars-heroes-all-together-now", team: "Original Secret Wars Heroes", name: "All Together Now", type: "rally", level: 2, side: hero, books: ["secret"] },
  { id: "thor-corps-krakadoom", team: "Thor Corps", name: "KrakaDOOM!", type: "offensive", level: 3, side: hero, books: ["secret"] },

  /* ---------------- Secret Wars: vilões ---------------- */
  { id: "annihilation-wave-swarm", team: "Annihilation Wave", name: "Swarm", type: "offensive", level: 2, side: villain, books: ["secret"] },
  { id: "cabal-justify-the-means", team: "Cabal", name: "Justify the Means", type: "offensive", level: 3, side: villain, books: ["secret"] },
  { id: "frightful-four-evil-plan", team: "Frightful Four", name: "Evil Plan", type: "offensive", level: 2, side: villain, books: ["secret"] },
  { id: "secret-wars-villains-strange-bedfellows", team: "Original Secret Wars Villains", name: "Strange Bedfellows", type: "rally", level: 2, side: villain, books: ["secret"] },
];

/** O catálogo todo, congelado. */
export const SPECIAL_MANEUVERS = Object.freeze(ENTRIES.map((entry) => Object.freeze({ once: false, auto: "", typeAssumed: false, ...entry })));

const BY_ID = new Map(SPECIAL_MANEUVERS.map((entry) => [entry.id, entry]));

/** A manobra especial com este id (ou null se não existe). */
export function specialById(id) {
  return BY_ID.get(String(id ?? "")) ?? null;
}

/** O id existe no catálogo? (senão, vazio) */
export function normalizeSpecial(id) {
  return BY_ID.has(String(id ?? "")) ? String(id) : "";
}

/** Chave do texto do efeito no idioma. */
export function specialEffectKey(id) {
  return `MARVEL_MULTIVERSE.TeamManeuver.Special.${id}`;
}

/** Texto único para a lista de escolha: "Equipe — Manobra". */
export function specialLabel(entry) {
  return `${entry.team} — ${entry.name}`;
}

/**
 * As manobras de um lado (heróis ou vilões), em ordem alfabética de equipe e depois de manobra.
 * @param {"hero"|"villain"} side
 */
export function specialsBySide(side) {
  return SPECIAL_MANEUVERS.filter((entry) => entry.side === side).sort(
    (a, b) => a.team.localeCompare(b.team, "en") || a.name.localeCompare(b.name, "en")
  );
}
