/**
 * Ícones padrão dos itens.
 *
 * Todo item sem imagem própria usa um ícone do sistema (pasta `icons/default`): um por tipo, um por
 * conjunto de poderes e um por categoria de item do compêndio. A ordem de prioridade é:
 *
 *   1. a imagem do próprio item (qualquer coisa que não seja "sem imagem");
 *   2. o ícone do conjunto de poderes (poder) ou da categoria/pasta (item);
 *   3. o ícone do tipo.
 *
 * Os ícones são de game-icons.net (CC BY 3.0); os créditos ficam no arquivo NOTICE.
 * Este arquivo só decide qual caminho usar: não depende de nada do Foundry, para ser testado à parte.
 */

export const ICON_ROOT = "systems/mmrpg/icons/default";

/** Imagem padrão do próprio Foundry para item sem imagem. */
const FOUNDRY_DEFAULT = "icons/svg/item-bag.svg";

/** Tipo de item -> arquivo em `padrao/`. */
export const TYPE_ICONS = Object.freeze({
  power: "poder",
  trait: "traco",
  tag: "tag",
  origin: "origem",
  occupation: "ocupacao",
  weapon: "arma",
  item: "equipamento",
  form: "forma",
});

/** Conjuntos de poderes que têm ícone em `conjuntos/` (o nome gravado no poder, sem acento, em minúsculas e com hífen). */
export const POWER_SET_ICONS = Object.freeze([
  "basic",
  "elemental-control",
  "healing",
  "illusion",
  "luck",
  "magic",
  "martial-arts",
  "melee-weapons",
  "narrative",
  "omniversal-travel",
  "phasing",
  "plasticity",
  "power-control",
  "ranged-weapons",
  "resize",
  "shield-bearer",
  "sixth-sense",
  "spider-powers",
  "super-speed",
  "super-strength",
  "tactics",
  "telekinesis",
  "telepathy",
  "teleportation",
  "translation",
  "weather-control",
  "poderes-de-item-iconico",
]);

/** O poder de item icônico fica em seu próprio "conjunto" no compêndio. */
const ICONIC_POWER_SETS = new Set(["itens-iconicos", "iconic-items", "iconic-item-powers", "poderes-de-item-iconico"]);

/**
 * Nome de pasta (sem acento, minúsculo, com hífen) -> arquivo em `categorias/`.
 * Aceita o nome em português e o em inglês, para o conteúdo escrito em qualquer idioma.
 */
export const CATEGORY_ICONS = Object.freeze({
  regras: "regras",
  rules: "regras",
  acoes: "acoes",
  actions: "acoes",
  condicoes: "condicoes",
  conditions: "condicoes",
  "facanhas-stunts": "facanhas-stunts",
  facanhas: "facanhas-stunts",
  stunts: "facanhas-stunts",
  "manobras-de-equipe": "manobras-de-equipe",
  "team-ups": "manobras-de-equipe",
  "team-up-maneuvers": "manobras-de-equipe",
  "itens-iconicos": "itens-iconicos",
  "iconic-items": "itens-iconicos",
  veiculos: "veiculos",
  vehicles: "veiculos",
  "sedes-headquarters": "sedes-headquarters",
  sedes: "sedes-headquarters",
  headquarters: "sedes-headquarters",
  equipamento: "equipamento",
  equipment: "equipamento",
  "itens-narrativos": "itens-narrativos",
  "narrative-items": "itens-narrativos",
  "naves-estelares": "naves-estelares",
  starships: "naves-estelares",
});

/** "Façanhas (Stunts)" -> "facanhas-stunts": minúsculo, sem acento, só letras e números separados por hífen. */
export function slug(text) {
  return String(text ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Caminho de um ícone: `iconPath("padrao", "poder")`. */
export const iconPath = (group, name) => `${ICON_ROOT}/${group}/${name}.svg`;

/** A pessoa não escolheu imagem: vazio ou a imagem padrão do Foundry. */
export function isUnsetImage(img) {
  const value = String(img ?? "").trim();
  return !value || value === FOUNDRY_DEFAULT || value === (globalThis.Item?.DEFAULT_ICON ?? FOUNDRY_DEFAULT);
}

/** A imagem é um dos ícones padrão deste sistema. */
export const isSystemIcon = (img) => String(img ?? "").startsWith(`${ICON_ROOT}/`);

/** Primeiro conjunto de um poder ("Magic, Telepathy" -> "Magic"); vazio quando não há. */
function firstSet(powerSet) {
  return String(powerSet ?? "").split(",")[0].trim();
}

/** Ícone do conjunto de poderes, ou null quando o conjunto não tem. */
export function powerSetIcon(powerSet) {
  const key = slug(firstSet(powerSet));
  if (ICONIC_POWER_SETS.has(key)) return iconPath("conjuntos", "poderes-de-item-iconico");
  return POWER_SET_ICONS.includes(key) ? iconPath("conjuntos", key) : null;
}

/** Ícone da categoria pelo nome das pastas do item (da mais próxima do item para a raiz), ou null. */
export function categoryIcon(folderNames = []) {
  for (const name of folderNames) {
    const file = CATEGORY_ICONS[slug(name)];
    if (file) return iconPath("categorias", file);
  }
  return null;
}

/**
 * Ícone padrão de um item.
 *
 * @param {object} data
 * @param {string} data.type            Tipo do item
 * @param {string} [data.powerSet]      Conjunto (poderes)
 * @param {string[]} [data.folderNames] Nomes das pastas do item, da mais próxima para a raiz
 * @returns {string}
 */
export function defaultIconFor({ type, powerSet = "", folderNames = [] } = {}) {
  if (type === "power") {
    const byPowerSet = powerSetIcon(powerSet);
    if (byPowerSet) return byPowerSet;
  }
  // Só os itens do compêndio (tipo "item") têm categoria; armas, traços, tags... ficam com o ícone do tipo.
  if (type === "item") {
    const byCategory = categoryIcon(folderNames);
    if (byCategory) return byCategory;
  }
  return iconPath("padrao", TYPE_ICONS[type] ?? TYPE_ICONS.item);
}

/** Pasta-mãe de uma pasta, em qualquer versão (`folder` é o documento ou o id). */
function parentOf(folder) {
  const parent = folder?.folder;
  if (!parent) return null;
  return typeof parent === "string" ? (globalThis.game?.folders?.get?.(parent) ?? null) : parent;
}

/**
 * Nomes de uma pasta e das pastas-mãe, da mais próxima para a raiz. Protegido contra laço.
 * @param {object|string|null} folder   Pasta (documento) ou o id dela
 * @returns {string[]}
 */
export function folderNamesOf(folder) {
  if (typeof folder === "string") folder = globalThis.game?.folders?.get?.(folder) ?? null;
  const names = [];
  const seen = new Set();
  while (folder && !seen.has(folder)) {
    seen.add(folder);
    if (folder.name) names.push(folder.name);
    folder = parentOf(folder);
  }
  return names;
}

/** Ícone padrão de um item do Foundry (documento) ou de seus dados (`toObject()`, com o id da pasta). */
export function defaultIconForItem(item) {
  return defaultIconFor({
    type: item?.type,
    powerSet: item?.system?.powerSet,
    folderNames: folderNamesOf(item?.folder),
  });
}

/**
 * Imagem a mostrar para um item: a dele, se tiver; senão o ícone padrão.
 * @param {object} item   Documento ou dados (`toObject()`)
 * @returns {string}
 */
export function itemImage(item) {
  return isUnsetImage(item?.img) ? defaultIconForItem(item) : item.img;
}
