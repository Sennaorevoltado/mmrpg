/**
 * Itens icônicos (Expansão Avengers): regras puras, sem Foundry.
 *
 * Um item icônico concede poderes e tem restrições. O Valor de Poder (Power Value) é o número de poderes que ele dá
 * menos o número de restrições, com mínimo 1; um poder numerado (Mighty 4) conta um por nível (1 a 4). O dono do item gasta
 * tantas escolhas de poder quanto o Valor de Poder, abatendo os poderes que já tem (o custo mínimo é 1), ganha a origem do
 * item (precisa de Extraordinary Origin se for diferente das que já tem) e ganha de graça o traço Tech Reliance ou
 * Magic Item Reliance, se o item depende de tecnologia ou de magia. Quem só empresta o item não gasta nada.
 *
 * Os poderes e as restrições ficam escritos como o livro e o compêndio os escrevem: uma linha separada por ponto e vírgula
 * ("Mighty 4; Healing Factor; Weapon (Range: Reach/5; Melee Damage Multiplier Bonus: +1)"). Este módulo lê essas linhas.
 *
 * Este arquivo não importa outros módulos do sistema (o `rules.mjs` importa este).
 *
 * Leituras assumidas (estão em docs/PENDENCIAS.md):
 *  - O poder Iconic Item: <nome> que o personagem já tenha na ficha e que bata com um item icônico dele não é contado duas vezes:
 *    vale o custo do item (que já inclui a escolha daquele poder).
 *  - Poderes com elemento entre parênteses (Elemental Protection 3 (Energy)) só abatem poderes do mesmo elemento; se um dos
 *    dois não diz o elemento, abatem.
 *  - Restrição que o sistema não reconhece fica sem tipo: conta no total de 3, mas não entra na conferência de "uma por tipo".
 */

/** Os cinco tipos de restrição. Um item tem no máximo uma de cada tipo, exceto Obvious. */
export const RESTRICTION_KINDS = Object.freeze(["access", "challenging", "obvious", "unattached", "use"]);

/** No máximo três restrições por item. */
export const MAX_RESTRICTIONS = 3;

/** Dependências do item e o traço que cada uma dá de graça. */
export const RELIANCE_TRAITS = Object.freeze({ tech: "Tech Reliance", magic: "Magic Item Reliance" });

/** Dono (gasta escolhas de poder) ou emprestado (só usa). */
export const OWNERSHIP = Object.freeze(["owner", "borrowed"]);

/** Problemas que `itemProblems` pode apontar (cada um tem o seu texto em `Iconic.Problem.*`). */
export const ITEM_PROBLEM_CODES = Object.freeze(["noPowers", "tooManyRestrictions", "repeatedKind", "duplicatePower"]);

/** Rank máximo do jogo (o mesmo de rules.mjs; aqui para não importar). */
const RANK_CAP = 6;

const toInt = (value, fallback = 0) => {
  const n = Math.trunc(Number(value));
  return Number.isFinite(n) ? n : fallback;
};
const norm = (text) => String(text ?? "").trim().toLowerCase().replace(/\s+/g, " ");

/** Nome do traço de dependência para "tech" ou "magic" (senão, vazio). */
export function relianceTrait(reliance) {
  return RELIANCE_TRAITS[reliance] ?? "";
}

/** "tech", "magic" ou vazio. */
export function normalizeReliance(reliance) {
  return Object.hasOwn(RELIANCE_TRAITS, reliance) ? reliance : "";
}

/** "owner" ou "borrowed" (o que não é um dos dois vira "owner"). */
export function normalizeOwnership(value) {
  return value === "borrowed" ? "borrowed" : "owner";
}

/* -------------------------------------------- */
/*  Ler as linhas de poderes e de restrições    */
/* -------------------------------------------- */

/** Separa um texto no `;` de fora dos parênteses ("Weapon (Range: 5; Melee: +1); Flight 2" vira duas partes). */
export function splitTop(text, separator = ";") {
  const parts = [];
  let depth = 0;
  let current = "";
  for (const char of String(text ?? "")) {
    if (char === "(") depth += 1;
    else if (char === ")") depth = Math.max(0, depth - 1);
    if (char === separator && depth === 0) {
      parts.push(current);
      current = "";
    } else current += char;
  }
  parts.push(current);
  return parts.map((part) => part.trim()).filter(Boolean);
}

/** Uma parte que continua o poder anterior, e não é outro poder: texto em minúscula ou os campos de Weapon ("Melee Damage Multiplier +1"). */
function continuesPower(token) {
  return /^\p{Ll}/u.test(token) || /^(melee|agility)\b[^;]*multiplier/i.test(token) || /^damage multiplier/i.test(token) || /^range\s/i.test(token);
}

/**
 * Lê uma linha de poderes: "Mighty 4; Healing Factor; Elemental Protection 3 (Energy); Weapon: Range Reach; Melee Damage Multiplier +1".
 * O número no fim do nome é o nível do poder numerado (0 = poder sem número); o que vem depois do nome ("(...)" ou ":") é a nota,
 * e o primeiro "(...)" da nota é o elemento ou a escolha do poder.
 * @param {string} text
 * @returns {Array<{name: string, level: number, note: string, element: string}>}
 */
export function parsePowerLine(text) {
  const tokens = [];
  for (const part of splitTop(text)) {
    if (tokens.length && continuesPower(part)) tokens[tokens.length - 1] += `; ${part}`;
    else tokens.push(part);
  }
  return tokens.map((token) => {
    const open = token.indexOf("(");
    const colon = token.indexOf(":");
    let head = token;
    let note = "";
    if (colon !== -1 && (open === -1 || colon < open)) {
      head = token.slice(0, colon);
      note = token.slice(colon + 1);
    } else if (open !== -1) {
      head = token.slice(0, open);
      note = token.slice(open);
    }
    head = head.trim();
    note = note.trim();
    // O primeiro "(...)" da nota é o elemento ou a escolha do poder ("(Energy)"); os campos "Range: ...; ..." de Weapon não são.
    const inside = note.match(/^\(([^()]*)\)/)?.[1] ?? "";
    const element = inside.includes(":") ? "" : norm(inside);
    const numbered = head.match(/^(.*\S)\s+(\d+)$/);
    return numbered ? { name: numbered[1].trim(), level: Number(numbered[2]), note, element } : { name: head, level: 0, note, element };
  });
}

/** Quantos poderes uma entrada vale: um poder numerado conta um por nível (Mighty 4 vale 4). */
export function powerEntryCount(entry) {
  return Math.max(1, toInt(entry?.level));
}

/** Total de poderes de uma lista de entradas. */
export function powerCount(entries = []) {
  return entries.reduce((sum, entry) => sum + powerEntryCount(entry), 0);
}

const KIND_WORDS = {
  unattached: ["carried", "driven", "worn"],
  obvious: ["awkward", "flashy", "large", "loud", "menacing", "extreme appearance"],
  challenging: ["anathema", "berserker", "bloodthirsty", "breathe different", "weakness"],
};

/**
 * Tipo de uma restrição pelo texto (vazio se não reconhece).
 * Carried, Driven e Worn são Unattached; Awkward, Flashy, Large, Loud e Menacing são Obvious; Anathema, Berserker, Bloodthirsty,
 * Breathe Different e Weakness são Challenging; "Requires: ...", Tag Required e "só pode ser usado por ..." são Access; os limites
 * de quando e onde o item funciona (e "Requires a Challenging Ability Check") são Use. Quem escreve "Tipo: texto" escolhe o tipo.
 */
export function classifyRestriction(text) {
  const raw = norm(text);
  const name = raw.replace(/\s*[(:].*$/s, "");
  for (const [kind, words] of Object.entries(KIND_WORDS)) if (words.includes(name)) return kind;
  const typed = raw.match(/^(access|challenging|obvious|unattached|use)\s*[:(]/);
  if (typed) return typed[1];
  if (raw === "use") return "use";
  if (/^requires?\b/.test(raw) && /ability check|teste/.test(raw)) return "use";
  if (/^(requires?\b|tag required)/.test(raw)) return "access";
  if (/\b(can only be used by|only usable by|only for|só pode ser usad[oa] por|só para)\b/.test(raw)) return "access";
  if (/\b(only works|does no actual|once per|per day|per hour|home universe|só funciona|só vai)\b/.test(raw)) return "use";
  return "";
}

/**
 * Lê uma linha de restrições: "Carried; Flashy; Requires: Shield 1 power".
 * @param {string} text
 * @returns {Array<{text: string, kind: string}>}
 */
export function parseRestrictionLine(text) {
  return splitTop(text).map((token) => ({ text: token, kind: classifyRestriction(token) }));
}

/* -------------------------------------------- */
/*  Valor de Poder e custo                      */
/* -------------------------------------------- */

/**
 * Valor de Poder: poderes menos restrições, mínimo 1.
 * @param {object} input
 * @param {Array} input.powers          Entradas de `parsePowerLine`
 * @param {Array} input.restrictions    Entradas de `parseRestrictionLine`
 */
export function powerValue({ powers = [], restrictions = [] }) {
  const count = powerCount(powers);
  return { powerCount: count, restrictionCount: restrictions.length, value: Math.max(1, count - restrictions.length) };
}

/**
 * Confere o item contra as regras de construção do livro.
 * @returns {Array<{code: string, restriction?: string, name?: string, count?: number}>}
 */
export function itemProblems({ powers = [], restrictions = [] }) {
  const problems = [];
  if (!powers.length) problems.push({ code: "noPowers" });
  if (restrictions.length > MAX_RESTRICTIONS) problems.push({ code: "tooManyRestrictions", count: restrictions.length });
  const seen = new Set();
  for (const restriction of restrictions) {
    const kind = restriction.kind;
    if (!kind || kind === "obvious") continue;
    if (seen.has(kind)) problems.push({ code: "repeatedKind", restriction: kind });
    seen.add(kind);
  }
  const names = new Set();
  for (const entry of powers) {
    const key = norm(entry.name);
    if (names.has(key)) problems.push({ code: "duplicatePower", name: entry.name });
    names.add(key);
  }
  return problems;
}

/** Os poderes do personagem como `{ base, level, element }` para comparar com os do item ("Shield 2", "Elemental Protection 1 (Fire)"). */
function haveEntries(havePowers) {
  return [...(havePowers ?? [])].map((name) => {
    const text = String(name?.name ?? name ?? "");
    const parsed = parsePowerLine(text)[0] ?? { name: "", level: 0, note: "" };
    return { base: norm(parsed.name), level: parsed.level, element: parsed.element };
  });
}

/**
 * Quantos dos poderes do item o personagem já tem (cada um abate 1 do Valor de Poder).
 * Para um poder numerado conta cada nível que ele já tem (o item com Mighty 4 e o personagem com Mighty 2 abate 2).
 * @param {Array} powers                          Entradas de `parsePowerLine`
 * @param {Iterable<string|{name: string}>} havePowers   Os poderes do personagem
 */
export function overlapCount(powers = [], havePowers = []) {
  const have = haveEntries(havePowers);
  // Sem elemento num dos lados, ou um dentro do outro ("Fire" dentro de "Air, Earth, Fire, Water or Energy"), é o mesmo poder.
  const same = (entry, other) =>
    !entry.element || !other.element || entry.element === other.element || entry.element.includes(other.element) || other.element.includes(entry.element);
  let overlap = 0;
  for (const entry of powers) {
    const base = norm(entry.name);
    if (entry.level > 0) {
      for (let level = 1; level <= entry.level; level += 1) {
        if (have.some((other) => other.base === base && other.level === level && same(entry, other))) overlap += 1;
      }
    } else if (have.some((other) => other.base === base && other.level === 0 && same(entry, other))) overlap += 1;
  }
  return overlap;
}

/**
 * O que custa ser dono do item: o Valor de Poder menos os poderes que o personagem já tem, no mínimo 1.
 * @param {object} input
 * @param {Array} input.powers
 * @param {Array} input.restrictions
 * @param {Iterable<string>} [input.havePowers]
 */
export function ownershipCost({ powers = [], restrictions = [], havePowers = [] }) {
  const base = powerValue({ powers, restrictions });
  const overlap = overlapCount(powers, havePowers);
  return { ...base, overlap, cost: Math.max(1, base.powerCount - overlap - base.restrictionCount) };
}

/* -------------------------------------------- */
/*  Origem                                      */
/* -------------------------------------------- */

/**
 * A origem do item já está coberta pelas do personagem (não precisa de Extraordinary Origin)?
 * Está coberta se o personagem tem a mesma origem, ou uma versão específica dela (a origem geral High-Tech e o personagem
 * High-Tech: Battle Suit), ou se o item é Special Training e o personagem tem qualquer outra origem.
 * @param {string} itemOrigin
 * @param {Iterable<string>} actorOrigins
 */
export function originCovered(itemOrigin, actorOrigins = []) {
  const wanted = norm(itemOrigin).replace(/[-‐]/g, " ");
  if (!wanted) return true;
  const have = [...actorOrigins].map((o) => norm(o).replace(/[-‐]/g, " ")).filter(Boolean);
  if (wanted === "special training") return have.length > 0;
  return have.some((origin) => origin === wanted || origin.startsWith(`${wanted}:`) || origin.startsWith(`${wanted} (`));
}

/* -------------------------------------------- */
/*  Patamar                                     */
/* -------------------------------------------- */

/**
 * Menor Patamar (1 a 6) em que as escolhas de poder cobrem o que o personagem gasta; 0 se nem o Patamar 6 cobre
 * (o livro: o herói não pode ter um item que o leve acima do Patamar 6, senão vira personagem do Narrador).
 * @param {number} used       Escolhas de poder gastas
 * @param {number} [bonus=0]  Bônus temático
 */
export function rankNeeded(used, bonus = 0) {
  for (let rank = 1; rank <= RANK_CAP; rank += 1) if (4 * rank + toInt(bonus) >= toInt(used)) return rank;
  return 0;
}

/* -------------------------------------------- */
/*  A ficha: o que todos os itens do personagem custam */
/* -------------------------------------------- */

/** Nome do poder que representa o item na ficha ("Iconic Item: Black Panther's Claws"). */
export function iconicPowerName(itemName) {
  return `Iconic Item: ${String(itemName ?? "").trim()}`;
}

/**
 * Lê um item icônico (`system`) e diz o que ele é, vale e custa para quem tem estes poderes.
 * @param {object} system        `system` do item (origin, powers, restrictions, reliance, ownership)
 * @param {Iterable<string>} [havePowers]
 */
export function analyzeIconic(system = {}, havePowers = []) {
  const powers = parsePowerLine(system.powers);
  const restrictions = parseRestrictionLine(system.restrictions);
  const owner = normalizeOwnership(system.ownership) === "owner";
  const cost = ownershipCost({ powers, restrictions, havePowers });
  return {
    powers,
    restrictions,
    origin: String(system.origin ?? "").trim(),
    reliance: normalizeReliance(system.reliance),
    owner,
    ...cost,
    // Emprestado não gasta escolha de poder.
    picks: owner ? cost.cost : 0,
    problems: itemProblems({ powers, restrictions }),
  };
}

/** Os poderes de um item como nomes que o personagem passaria a ter ("Mighty 1" e "Mighty 2" para Mighty 2), para abater os do próximo item. */
function powerNames(powers) {
  const names = [];
  for (const entry of powers) {
    const suffix = entry.element ? ` (${entry.element})` : "";
    if (entry.level > 0) for (let level = 1; level <= entry.level; level += 1) names.push(`${entry.name} ${level}${suffix}`);
    else names.push(`${entry.name}${suffix}`);
  }
  return names;
}

/**
 * Soma o que os itens icônicos do personagem pedem da construção.
 *
 * @param {object} input
 * @param {Array<{name: string, system: object}>} [input.items]    Itens icônicos da ficha
 * @param {Iterable<string>} [input.powers]    Poderes do personagem (para abater)
 * @param {Iterable<string>} [input.origins]   Origens do personagem
 * @param {Iterable<string>} [input.traits]    Traços do personagem (não usado nas contas; fica para quem quiser mostrar)
 * @returns {{
 *   picks: number,
 *   entries: Array<{name: string, picks: number, value: number, overlap: number, owner: boolean, origin: string, reliance: string, problems: object[]}>,
 *   origins: string[],
 *   freeTraits: string[],
 *   represented: Set<string>
 * }}
 *   `picks`: escolhas de poder dos itens que ele possui; `origins`: origens dos itens que o personagem ainda não tem;
 *   `freeTraits`: os traços de dependência (Tech Reliance, Magic Item Reliance) que vêm de graça com os itens;
 *   `represented`: nomes (minúsculos) dos poderes "Iconic Item: X" que o item já cobre.
 */
export function iconicBuild({ items = [], powers = [], origins = [] }) {
  const havePowers = [...powers];
  const haveOrigins = [...origins];
  const entries = [];
  const addOrigins = [];
  const freeTraits = [];
  const represented = new Set();
  let picks = 0;

  for (const item of items) {
    const info = analyzeIconic(item.system ?? {}, havePowers);
    entries.push({
      name: item.name,
      picks: info.picks,
      value: info.value,
      overlap: info.overlap,
      owner: info.owner,
      origin: info.origin,
      reliance: info.reliance,
      problems: info.problems,
    });
    if (!info.owner) continue;
    picks += info.picks;
    represented.add(norm(iconicPowerName(item.name)));
    havePowers.push(...powerNames(info.powers));
    if (info.origin && !originCovered(info.origin, [...haveOrigins, ...addOrigins])) addOrigins.push(info.origin);
    const trait = relianceTrait(info.reliance);
    if (trait && !freeTraits.includes(trait)) freeTraits.push(trait);
  }
  return { picks, entries, origins: addOrigins, freeTraits, represented };
}

/* -------------------------------------------- */
/*  Item do compêndio (descrição em texto)      */
/* -------------------------------------------- */

const decode = (text) =>
  String(text ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;|&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();

const LABELS = {
  origin: /(?:Origem(?:\s*\(Origin\))?|Origin)/,
  powers: /(?:Poderes(?:\s*\(Powers\))?|Powers)/,
  restrictions: /(?:Restri[çc][õo]es(?:\s*\(Restrictions\))?|Restrictions)/,
  value: /(?:Valor de Poder(?:\s*\(Power Value\))?|Power Value)/,
};

/** O valor que segue o rótulo (`<strong>Rótulo:</strong> valor`) até a próxima marca. */
function labelled(html, label) {
  const pattern = new RegExp(`<strong>\\s*${label.source}\\s*:\\s*</strong>\\s*([\\s\\S]*?)(?=</li>|$)`, "i");
  const match = String(html ?? "").match(pattern);
  return match ? decode(match[1]) : null;
}

/**
 * Lê a descrição de um item icônico escrita como no livro:
 * "Origem (Origin): X; Poderes (Powers): A; B; Restrições (Restrictions): C; Valor de Poder (Power Value): 2".
 * @param {string} html
 * @returns {{origin: string, powers: string, restrictions: string, stated: number|null}|null}  null se não tem origem e poderes
 */
export function parseIconicDescription(html) {
  const origin = labelled(html, LABELS.origin);
  const powers = labelled(html, LABELS.powers);
  if (origin === null || powers === null) return null;
  const restrictions = labelled(html, LABELS.restrictions) ?? "";
  const stated = labelled(html, LABELS.value);
  const number = stated === null ? NaN : Number(stated.match(/\d+/)?.[0]);
  return {
    origin,
    powers,
    restrictions: /^(nenhuma|none|-|—)$/i.test(restrictions) ? "" : restrictions,
    stated: Number.isFinite(number) ? number : null,
  };
}

/**
 * A descrição sem as linhas de origem, poderes, restrições e Valor de Poder (que viram campos do item icônico):
 * sobra o texto de sabor e o que mais o livro disser.
 * @param {string} html
 * @returns {string}
 */
export function stripIconicLabels(html) {
  const labels = Object.values(LABELS).map((label) => label.source).join("|");
  const line = new RegExp(`<li>\\s*<strong>\\s*(?:${labels})\\s*:\\s*</strong>[\\s\\S]*?</li>`, "gi");
  return String(html ?? "")
    .replace(line, "")
    .replace(/<ul>\s*<\/ul>/gi, "")
    .trim();
}

/**
 * Itens que só dizem "Veja X: funcionalmente idêntico" (Stormbreaker é o Mjolnir com outra forma): o nome do item citado.
 * @param {string} html
 * @returns {string}  nome, ou vazio
 */
export function referencedItem(html) {
  const match = String(html ?? "").match(/Veja\s*<strong>\s*([^<]+?)\s*<\/strong>/i);
  return match ? decode(match[1]) : "";
}

/**
 * A dependência que o texto do item indica (Tech Reliance ou Magic Item Reliance), se a descrição a menciona.
 * @param {string} html
 * @returns {"tech"|"magic"|""}
 */
export function relianceFromText(html) {
  const text = decode(html).toLowerCase();
  if (text.includes("magic item reliance")) return "magic";
  if (text.includes("tech reliance")) return "tech";
  return "";
}
