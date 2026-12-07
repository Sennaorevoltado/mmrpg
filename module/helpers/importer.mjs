/**
 * Importação de conteúdo.
 *
 * O sistema não traz texto de livro. Quem tem o conteúdo (poderes, traços, tags, origens... e fichas prontas de
 * personagens) recebe um arquivo `.json` do próprio grupo e o importa com o botão "Importar conteúdo" da aba Itens
 * ou da aba Personagens. O arquivo é uma lista de itens e de personagens no mesmo formato que o sistema grava; nada
 * é executado.
 */
import { confirmDialog, rootOf } from "./compat.mjs";
import { defaultIconFor, isSystemIcon, isUnsetImage } from "./item-icons.mjs";

export const CONTENT_FORMAT = "mmrpg-content";

/** Tipos de item que o sistema entende. */
export const ITEM_TYPES = ["power", "trait", "tag", "origin", "occupation", "weapon", "item", "form", "iconic"];

/** Tipos de personagem que um arquivo de conteúdo pode criar. */
export const ACTOR_TYPES = ["character", "npc"];

/** Quantos itens vão por vez ao banco de dados do Foundry. */
const BATCH_SIZE = 100;

/** Quantos personagens (cada um com os seus itens) vão por vez. */
const ACTOR_BATCH_SIZE = 20;

const localize = (key) => game.i18n.localize(key);
const format = (key, data) => game.i18n.format(key, data);

/**
 * Lê e confere o texto de um arquivo de conteúdo.
 *
 * @param {string} text
 * @returns {{items: Array<object>, skipped: number}}
 * @throws {Error} com a chave de texto em `error.i18n` quando o arquivo não serve
 */
export function parseContent(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (err) {
    const error = new Error(err.message);
    error.i18n = "MARVEL_MULTIVERSE.Import.BadFile";
    throw error;
  }

  if (!data || data.format !== CONTENT_FORMAT || !(Array.isArray(data.items) || Array.isArray(data.actors))) {
    const error = new Error("formato");
    error.i18n = "MARVEL_MULTIVERSE.Import.NotContent";
    throw error;
  }

  const items = [];
  let skipped = 0;
  for (const entry of data.items ?? []) {
    const valid =
      entry &&
      typeof entry.name === "string" &&
      entry.name.trim() &&
      ITEM_TYPES.includes(entry.type) &&
      (entry.system === undefined || (typeof entry.system === "object" && entry.system !== null));
    if (!valid) {
      skipped++;
      continue;
    }
    items.push({
      type: entry.type,
      name: entry.name.trim(),
      folder: typeof entry.folder === "string" ? entry.folder : "",
      img: typeof entry.img === "string" ? entry.img : undefined,
      system: entry.system ?? {},
    });
  }

  const actors = [];
  for (const entry of Array.isArray(data.actors) ? data.actors : []) {
    const valid =
      entry &&
      typeof entry.name === "string" &&
      entry.name.trim() &&
      ACTOR_TYPES.includes(entry.type) &&
      (entry.system === undefined || (typeof entry.system === "object" && entry.system !== null && !Array.isArray(entry.system)));
    if (!valid) {
      skipped++;
      continue;
    }
    const own = [];
    for (const it of Array.isArray(entry.items) ? entry.items : []) {
      if (!it || typeof it.name !== "string" || !it.name.trim() || !ITEM_TYPES.includes(it.type)) continue;
      own.push({
        type: it.type,
        name: it.name.trim(),
        from: typeof it.from === "string" ? it.from.trim() : "",
        system: it.system && typeof it.system === "object" && !Array.isArray(it.system) ? it.system : {},
      });
    }
    actors.push({
      type: entry.type,
      name: entry.name.trim(),
      folder: typeof entry.folder === "string" ? entry.folder : "",
      img: typeof entry.img === "string" ? entry.img : undefined,
      system: entry.system ?? {},
      items: own,
    });
  }

  if (!items.length && !actors.length) {
    const error = new Error("vazio");
    error.i18n = "MARVEL_MULTIVERSE.Import.Empty";
    throw error;
  }
  return { items, actors, skipped };
}

/** Campos de um item do mundo que vão para a cópia dentro do personagem (sem id, pasta, ordem nem permissões). */
function itemCopy(doc) {
  const data = doc.toObject?.() ?? { ...doc };
  for (const key of ["_id", "folder", "sort", "ownership", "_stats", "pack"]) delete data[key];
  return data;
}

/**
 * Os itens de um personagem do arquivo: cada um copiado do item do mundo com o mesmo tipo e nome (ou, para um nome
 * com nota, como "Connections: Espionage", do item base indicado em `from`), com as descrições e regras que o mundo
 * tem; o que o mundo não tem vira um item só com o nome.
 * @param {Array<{type: string, name: string, from?: string, system?: object}>} list
 * @param {Map<string, object>} index   `tipo\u0000nome em minúsculas` → item do mundo
 * @returns {{data: object[], missing: string[]}}
 */
export function actorItems(list, index) {
  const data = [];
  const missing = [];
  for (const entry of list) {
    const found = index.get(`${entry.type}\u0000${entry.name.toLowerCase()}`) ?? (entry.from ? index.get(`${entry.type}\u0000${entry.from.toLowerCase()}`) : null);
    if (found) {
      const copy = itemCopy(found);
      copy.name = entry.name;
      copy.system = foundry.utils.mergeObject(copy.system ?? {}, entry.system ?? {}, { inplace: false });
      data.push(copy);
    } else {
      missing.push(`${entry.type}: ${entry.name}`);
      data.push({ type: entry.type, name: entry.name, img: contentIcon({ type: entry.type, name: entry.name, system: entry.system }), system: entry.system ?? {} });
    }
  }
  return { data, missing };
}

/**
 * Cria os personagens do arquivo (fichas prontas), em pastas na aba Personagens. Um personagem com o mesmo nome na
 * mesma pasta não é criado de novo. Os itens de cada um saem dos itens do mundo (importe o conteúdo antes).
 * @param {Array<object>} actors   Personagens já conferidos por `parseContent`
 * @returns {Promise<{created: number, skipped: number, missing: number}>}
 */
export async function importActors(actors) {
  const root = localize("MARVEL_MULTIVERSE.Import.ActorRoot");
  const folderIds = new Map();
  const ensureFolder = async (path) => {
    const key = path.join("/");
    if (folderIds.has(key)) return folderIds.get(key);
    const parentId = path.length > 1 ? await ensureFolder(path.slice(0, -1)) : null;
    const name = path[path.length - 1];
    let folder = game.folders.find((f) => f.type === "Actor" && f.name === name && parentIdOf(f) === parentId);
    folder ??= await Folder.create({ name, type: "Actor", folder: parentId });
    folderIds.set(key, folder.id);
    return folder.id;
  };

  const index = new Map();
  for (const item of game.items ?? []) {
    const key = `${item.type}\u0000${item.name.toLowerCase()}`;
    if (!index.has(key)) index.set(key, item);
  }
  const existing = new Set([...(game.actors ?? [])].map((a) => `${a.name}\u0000${a.folder?.id ?? ""}`));

  const toCreate = [];
  let skipped = 0;
  const missing = new Set();
  for (const entry of actors) {
    const path = [root, ...String(entry.folder ?? "").split("/").map((p) => p.trim()).filter(Boolean)];
    const folderId = await ensureFolder(path);
    const key = `${entry.name}\u0000${folderId}`;
    if (existing.has(key)) {
      skipped++;
      continue;
    }
    existing.add(key);
    const { data, missing: lost } = actorItems(entry.items, index);
    for (const m of lost) missing.add(m);
    const actor = { name: entry.name, type: entry.type, folder: folderId, system: entry.system, items: data };
    if (!isUnsetImage(entry.img)) actor.img = entry.img;
    toCreate.push(actor);
  }

  let created = 0;
  for (let start = 0; start < toCreate.length; start += ACTOR_BATCH_SIZE) {
    const batch = toCreate.slice(start, start + ACTOR_BATCH_SIZE);
    const docs = await Actor.createDocuments(batch);
    created += docs.length;
  }
  if (missing.size) console.info("mmrpg | itens que o mundo não tem (criados só com o nome):", [...missing].sort());
  return { created, skipped, missing: missing.size };
}

/**
 * Caminho de pastas de um item: raiz, pasta do tipo e as subpastas do próprio arquivo.
 * @param {{type: string, folder: string}} entry
 * @param {string} root         Nome da pasta raiz
 * @param {(type: string) => string} typeName
 * @returns {string[]}
 */
export function folderPath(entry, root, typeName) {
  const own = String(entry.folder ?? "")
    .split("/")
    .map((part) => part.trim())
    .filter(Boolean);
  return [root, typeName(entry.type), ...own];
}

/** Ícone padrão de um item do arquivo de conteúdo: pelo tipo, pelo conjunto de poderes e pelas pastas dele. */
export function contentIcon(entry) {
  const folderNames = String(entry.folder ?? "")
    .split("/")
    .map((part) => part.trim())
    .filter(Boolean)
    .reverse();
  return defaultIconFor({ type: entry.type, name: entry.name, kind: entry.system?.kind, powerSet: entry.system?.powerSet, folderNames });
}

/** Vazio para o Foundry: nada digitado, zero, falso, lista ou objeto sem nada. */
export function isEmptyValue(value) {
  if (value === null || value === undefined || value === "" || value === 0 || value === false) return true;
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === "object") return Object.keys(value).length === 0;
  return false;
}

/**
 * O que um arquivo de conteúdo acrescenta a um item que já existe no mundo, sem tirar nada.
 *
 * Só campos de `system` que estão **vazios** no item e **preenchidos** no arquivo entram. Um campo que a
 * pessoa já preencheu nunca é trocado. A imagem só é trocada quando ainda é o ícone padrão do sistema (ou a
 * sacola do Foundry): pela do arquivo, se ele traz `img`; senão pelo ícone padrão de hoje (`defaultImg`), que
 * pode ser um desenho próprio do nome do item.
 *
 * @param {{img?: string, system?: object}} current   O item existente (`img` e `system` como objeto simples)
 * @param {{img?: string, system?: object}} entry     O item do arquivo
 * @param {string} [defaultImg]                       Ícone padrão do item do arquivo (`contentIcon`)
 * @returns {Record<string, unknown>}                 Mudanças em caminho pontilhado, vazio se não há nada
 */
export function fillPatch(current, entry, defaultImg = "") {
  const patch = {};
  const have = current?.system ?? {};
  for (const [key, value] of Object.entries(entry?.system ?? {})) {
    if (isEmptyValue(value) || !isEmptyValue(have[key])) continue;
    patch[`system.${key}`] = value;
  }
  const img = isUnsetImage(entry?.img) ? defaultImg : entry.img;
  if (!isUnsetImage(img) && img !== current?.img && (isUnsetImage(current?.img) || isSystemIcon(current?.img))) patch.img = img;
  return patch;
}

/** Id da pasta-mãe de uma pasta, em qualquer versão (`folder` é o documento ou o id). */
const parentIdOf = (folder) => folder.folder?.id ?? (typeof folder.folder === "string" ? folder.folder : null) ?? null;

/**
 * Importa os itens para o mundo, criando as pastas que faltarem. O que já existe não é duplicado nem
 * sobrescrito: só ganha os campos que estavam vazios (veja `fillPatch`).
 *
 * @param {Array<object>} items   Itens já conferidos por `parseContent`
 * @returns {Promise<{created: number, updated: number, skipped: number}>}
 */
export async function importItems(items) {
  const root = localize("MARVEL_MULTIVERSE.Import.Root");
  const typeName = (type) => localize(`MARVEL_MULTIVERSE.Import.Folder.${type}`);

  // Pastas: uma consulta por caminho distinto, em ordem, da raiz para dentro.
  const folderIds = new Map();
  const ensureFolder = async (path) => {
    const key = path.join("/");
    if (folderIds.has(key)) return folderIds.get(key);
    const parentId = path.length > 1 ? await ensureFolder(path.slice(0, -1)) : null;
    const name = path[path.length - 1];
    let folder = game.folders.find((f) => f.type === "Item" && f.name === name && parentIdOf(f) === parentId);
    folder ??= await Folder.create({ name, type: "Item", folder: parentId });
    folderIds.set(key, folder.id);
    return folder.id;
  };

  const existing = new Map(game.items.map((i) => [`${i.type}\u0000${i.name}\u0000${i.folder?.id ?? ""}`, i]));
  const toCreate = [];
  const toUpdate = [];
  let skipped = 0;

  for (const entry of items) {
    const folderId = await ensureFolder(folderPath(entry, root, typeName));
    const key = `${entry.type}\u0000${entry.name}\u0000${folderId}`;
    if (existing.has(key)) {
      const doc = existing.get(key);
      const patch = doc ? fillPatch({ img: doc.img, system: doc.system?.toObject?.() ?? doc.system }, entry, contentIcon(entry)) : {};
      if (Object.keys(patch).length) toUpdate.push({ _id: doc.id, ...patch });
      else skipped++;
      existing.set(key, null);
      continue;
    }
    existing.set(key, null);
    const data = { name: entry.name, type: entry.type, folder: folderId, system: entry.system };
    // A imagem do conteúdo vale mais; sem ela, vai o ícone padrão (do conjunto ou da categoria).
    data.img = isUnsetImage(entry.img) ? contentIcon(entry) : entry.img;
    toCreate.push(data);
  }

  let created = 0;
  for (let start = 0; start < toCreate.length; start += BATCH_SIZE) {
    const batch = toCreate.slice(start, start + BATCH_SIZE);
    const docs = await Item.createDocuments(batch);
    created += docs.length;
  }

  let updated = 0;
  for (let start = 0; start < toUpdate.length; start += BATCH_SIZE) {
    const batch = toUpdate.slice(start, start + BATCH_SIZE);
    const docs = await Item.updateDocuments(batch);
    updated += docs?.length ?? batch.length;
  }
  return { created, updated, skipped };
}

/**
 * Abre o seletor de arquivo, confere o conteúdo, pede confirmação e importa.
 * @param {object} [options]
 * @param {File} [options.file]   Arquivo já escolhido (pula o seletor)
 * @returns {Promise<{created: number, updated: number, skipped: number}|null>}
 */
export async function importContent({ file = null } = {}) {
  if (!game.user.isGM) {
    ui.notifications.warn(localize("MARVEL_MULTIVERSE.Import.OnlyGM"));
    return null;
  }

  file ??= await pickFile();
  if (!file) return null;

  let parsed;
  try {
    parsed = parseContent(await file.text());
  } catch (err) {
    const key = err.i18n ?? "MARVEL_MULTIVERSE.Import.BadFile";
    ui.notifications.error(format(key, { error: err.message }));
    return null;
  }

  const escape = (text) => Handlebars.escapeExpression(String(text));
  const content = [];
  if (parsed.items.length) content.push(format("MARVEL_MULTIVERSE.Import.Confirm", { count: parsed.items.length, file: escape(file.name) }));
  if (parsed.actors.length) content.push(format("MARVEL_MULTIVERSE.Import.ConfirmActors", { count: parsed.actors.length, file: escape(file.name) }));
  // O diálogo já põe o texto num parágrafo: os dois avisos vão separados por uma linha.
  const ok = await confirmDialog({ title: localize("MARVEL_MULTIVERSE.Import.Title"), content: content.join("<br><br>") });
  if (!ok) return null;

  ui.notifications.info(localize("MARVEL_MULTIVERSE.Import.Running"));
  try {
    const result = parsed.items.length ? await importItems(parsed.items) : { created: 0, updated: 0, skipped: 0 };
    result.skipped += parsed.skipped;
    if (parsed.items.length || !parsed.actors.length) ui.notifications.info(format("MARVEL_MULTIVERSE.Import.Done", result));
    if (parsed.actors.length) {
      // Os personagens vêm depois dos itens: as fichas copiam os itens que o mundo acabou de ganhar.
      const people = await importActors(parsed.actors);
      result.actors = people;
      ui.notifications.info(format("MARVEL_MULTIVERSE.Import.DoneActors", people));
      if (people.missing) ui.notifications.warn(format("MARVEL_MULTIVERSE.Import.MissingItems", people));
    }
    return result;
  } catch (err) {
    console.error("mmrpg | falha ao importar o conteúdo", err);
    ui.notifications.error(format("MARVEL_MULTIVERSE.Import.Failed", { error: err.message }));
    return null;
  }
}

/** Abre o seletor de arquivo do navegador. Resolve com o arquivo, ou null se a pessoa cancelar. */
function pickFile() {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.addEventListener("change", () => resolve(input.files?.[0] ?? null), { once: true });
    input.addEventListener("cancel", () => resolve(null), { once: true });
    input.click();
  });
}

/**
 * Põe o botão "Importar conteúdo" no cabeçalho da aba Itens e da aba Personagens (só para o Narrador).
 * @param {Application} app
 * @param {HTMLElement|object} html
 */
export function addImportButton(app, html) {
  if (!game.user?.isGM) return;
  const root = rootOf(html);
  if (!root?.querySelector || root.querySelector(".mmrpg-import")) return;

  const button = document.createElement("button");
  button.type = "button";
  button.classList.add("mmrpg-import");
  button.innerHTML = `<i class="fa-solid fa-file-import"></i> ${Handlebars.escapeExpression(localize("MARVEL_MULTIVERSE.Import.Button"))}`;
  button.addEventListener("click", (event) => {
    event.preventDefault();
    importContent();
  });

  const target =
    root.querySelector(".header-actions") ?? root.querySelector(".directory-header .action-buttons") ?? root.querySelector("header");
  if (target) target.append(button);
  else root.prepend(button);
}
