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
import { sizeEffectData } from "./size-effect.mjs";
import { tokenSizeEnabled, tokenSpaces } from "./token-size.mjs";

export const CONTENT_FORMAT = "mmrpg-content";

/** Tipos de item que o sistema entende. */
export const ITEM_TYPES = ["power", "trait", "tag", "origin", "occupation", "weapon", "item", "form", "iconic"];

/** Tipos de personagem que um arquivo de conteúdo pode criar. */
export const ACTOR_TYPES = ["character", "npc"];

/** Quantos itens vão por vez ao banco de dados do Foundry. */
const BATCH_SIZE = 100;

/** Quantos personagens (cada um com os seus itens) vão por vez. */
const ACTOR_BATCH_SIZE = 20;

/** Pasta do armazenamento do Foundry onde ficam as imagens que vêm no arquivo (retratos das fichas prontas). */
export const ASSET_ROOT = "mmrpg-fichas-prontas";

/** Compêndio (do mundo) das fichas prontas. */
export const ACTOR_PACK = "mmrpg-fichas-prontas";

/** Nome de imagem aceito no arquivo: pastas e nome simples, sem "..", e só formatos de imagem. */
const ASSET_KEY = /^[a-z0-9][a-z0-9_-]*(?:\/[a-z0-9][a-z0-9_-]*)*\.(?:webp|png|jpe?g)$/i;
const ASSET_DATA = /^data:image\/(?:webp|png|jpeg);base64,[a-z0-9+/=]+$/i;

/** Quantas imagens sobem ao mesmo tempo. */
const UPLOAD_PARALLEL = 4;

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
      // Das marcas do arquivo, só a de concessão (de onde o item veio: "origin", "occupation", "iconic", "item").
      const granted = it.flags?.mmrpg?.granted;
      own.push({
        type: it.type,
        name: it.name.trim(),
        from: typeof it.from === "string" ? it.from.trim() : "",
        system: it.system && typeof it.system === "object" && !Array.isArray(it.system) ? it.system : {},
        ...(typeof granted === "string" && /^[a-z]{1,20}$/.test(granted) ? { flags: { mmrpg: { granted } } } : {}),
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

  // Imagens que vêm dentro do arquivo (`assets`: nome → data URL) e as cores das pastas do compêndio.
  const assets = {};
  if (data.assets && typeof data.assets === "object" && !Array.isArray(data.assets)) {
    for (const [key, value] of Object.entries(data.assets)) {
      if (ASSET_KEY.test(key) && typeof value === "string" && ASSET_DATA.test(value)) assets[key] = value;
      else skipped++;
    }
  }
  const folderColors = {};
  if (data.folderColors && typeof data.folderColors === "object" && !Array.isArray(data.folderColors)) {
    for (const [name, color] of Object.entries(data.folderColors)) {
      if (typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color)) folderColors[name] = color;
    }
  }
  return { items, actors, skipped, assets, folderColors };
}

/** Um data URL (`data:image/webp;base64,...`) como arquivo para enviar ao Foundry. */
export function dataUrlToFile(url, name) {
  const [head, payload] = String(url).split(",", 2);
  const type = /^data:([^;]+)/.exec(head)?.[1] ?? "application/octet-stream";
  const binary = atob(payload ?? "");
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new File([bytes], name, { type });
}

/**
 * Envia as imagens do arquivo para o armazenamento do Foundry, em `mmrpg-fichas-prontas/...`. A que já está lá
 * não é enviada de novo. Precisa da permissão de enviar arquivos (o Narrador tem).
 * @param {Record<string, string>} assets   nome → data URL
 * @returns {Promise<{paths: Map<string, string>, uploaded: number, existing: number, failed: number}>}
 */
export async function uploadAssets(assets) {
  const keys = Object.keys(assets ?? {});
  const result = { paths: new Map(), uploaded: 0, existing: 0, failed: 0 };
  if (!keys.length) return result;
  const Picker = foundry.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker?.implementation ?? globalThis.FilePicker;
  if (typeof Picker?.upload !== "function") {
    result.failed = keys.length;
    return result;
  }
  const dirs = new Map();
  const ensureDir = (dir) => {
    if (!dirs.has(dir)) {
      dirs.set(
        dir,
        (async () => {
          const parent = dir.includes("/") ? dir.slice(0, dir.lastIndexOf("/")) : null;
          if (parent) await ensureDir(parent);
          try {
            const found = await Picker.browse("data", dir);
            return new Set((found?.files ?? []).map((f) => decodeURIComponent(String(f).split("/").pop())));
          } catch (err) {
            try {
              await Picker.createDirectory("data", dir);
            } catch (err2) {
              // Já existe (ou outro cliente criou agora): segue.
            }
            return new Set();
          }
        })(),
      );
    }
    return dirs.get(dir);
  };
  const send = async (key) => {
    const full = `${ASSET_ROOT}/${key}`;
    const dir = full.slice(0, full.lastIndexOf("/"));
    const name = full.slice(full.lastIndexOf("/") + 1);
    try {
      const files = await ensureDir(dir);
      if (files.has(name)) {
        result.existing++;
      } else {
        const sent = await Picker.upload("data", dir, dataUrlToFile(assets[key], name), {}, { notify: false });
        if (!sent || sent.status === "error") throw new Error(sent?.message ?? "upload");
        files.add(name);
        result.uploaded++;
      }
      result.paths.set(key, full);
    } catch (err) {
      result.failed++;
      console.warn(`mmrpg | não foi possível enviar a imagem ${full}`, err);
    }
  };
  for (let start = 0; start < keys.length; start += UPLOAD_PARALLEL) {
    await Promise.all(keys.slice(start, start + UPLOAD_PARALLEL).map(send));
  }
  return result;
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
 * @param {Array<{type: string, name: string, from?: string, system?: object, flags?: object}>} list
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
      // Marcas do arquivo (por exemplo, `mmrpg.granted: "iconic"` nos poderes que um item icônico dá).
      if (entry.flags) copy.flags = foundry.utils.mergeObject(copy.flags ?? {}, entry.flags, { inplace: false });
      data.push(copy);
    } else {
      missing.push(`${entry.type}: ${entry.name}`);
      data.push({ type: entry.type, name: entry.name, img: contentIcon({ type: entry.type, name: entry.name, system: entry.system }), system: entry.system ?? {}, ...(entry.flags ? { flags: entry.flags } : {}) });
    }
  }
  return { data, missing };
}

/**
 * O compêndio do mundo das fichas prontas ("Fichas prontas"), criado na primeira vez, destrancado e posto na pasta
 * de compêndios do conteúdo ("MMRPG Content"). Null se esta versão do Foundry não deixa criar compêndios.
 */
export async function actorPack() {
  const Compendiums = foundry.documents?.collections?.CompendiumCollection ?? globalThis.CompendiumCollection;
  if (!game.packs || typeof Compendiums?.createCompendium !== "function") return null;
  let pack = game.packs.get(`world.${ACTOR_PACK}`);
  pack ??= await Compendiums.createCompendium({ type: "Actor", label: localize("MARVEL_MULTIVERSE.Import.ActorRoot"), name: ACTOR_PACK, package: "world" });
  if (pack.locked) await pack.configure({ locked: false });
  const name = localize("MARVEL_MULTIVERSE.Import.PackFolder");
  let folder = game.folders.find((f) => f.type === "Compendium" && f.name === name && !parentIdOf(f));
  folder ??= await Folder.create({ name, type: "Compendium", color: "#b3121f" });
  const current = pack.folder?.id ?? (typeof pack.folder === "string" ? pack.folder : null);
  if (current !== folder.id) {
    if (typeof pack.setFolder === "function") await pack.setFolder(folder);
    else await pack.configure({ folder: folder.id });
  }
  return pack;
}

/**
 * Cria os personagens do arquivo (fichas prontas) no compêndio "Fichas prontas", com as pastas do arquivo (livro,
 * Heróis/Vilões) e as cores delas. Sem compêndio (Foundry antigo), vão para a pasta "Fichas prontas" da aba
 * Personagens. Um personagem com o mesmo nome na mesma pasta não é criado de novo. Os itens de cada um saem dos
 * itens do mundo (importe o conteúdo antes); a imagem que veio no arquivo vira o retrato e o token.
 * @param {Array<object>} actors   Personagens já conferidos por `parseContent`
 * @param {object} [options]
 * @param {Map<string, string>} [options.images]          nome da imagem no arquivo → caminho enviado
 * @param {Iterable<string>} [options.assets]              nomes das imagens que vieram no arquivo (enviadas ou não)
 * @param {Record<string, string>} [options.folderColors]  nome da pasta → cor
 * @returns {Promise<{created: number, skipped: number, missing: number, pack: string|null}>}
 */
export async function importActors(actors, { images = new Map(), assets = [], folderColors = {} } = {}) {
  const assetKeys = new Set(assets);
  const pack = await actorPack();
  const where = pack ? { pack: pack.collection } : {};
  const folderList = () => (pack ? pack.folders : game.folders);
  const root = pack ? [] : [localize("MARVEL_MULTIVERSE.Import.ActorRoot")];

  const folderIds = new Map();
  const ensureFolder = async (path) => {
    if (!path.length) return null;
    const key = path.join("/");
    if (folderIds.has(key)) return folderIds.get(key);
    const parentId = path.length > 1 ? await ensureFolder(path.slice(0, -1)) : null;
    const name = path[path.length - 1];
    let folder = [...folderList()].find((f) => f.type === "Actor" && f.name === name && parentIdOf(f) === parentId);
    const data = { name, type: "Actor", folder: parentId };
    if (folderColors[name]) data.color = folderColors[name];
    folder ??= await Folder.create(data, where);
    folderIds.set(key, folder.id);
    return folder.id;
  };

  const index = new Map();
  for (const item of game.items ?? []) {
    const key = `${item.type}\u0000${item.name.toLowerCase()}`;
    if (!index.has(key)) index.set(key, item);
  }
  const have = pack ? [...((await pack.getIndex({ fields: ["folder"] })) ?? [])] : [...(game.actors ?? [])];
  const existing = new Set(have.map((a) => `${a.name}\u0000${a.folder?.id ?? a.folder ?? ""}`));

  const toCreate = [];
  let skipped = 0;
  const missing = new Set();
  for (const entry of actors) {
    const path = [...root, ...String(entry.folder ?? "").split("/").map((p) => p.trim()).filter(Boolean)];
    const folderId = await ensureFolder(path);
    const key = `${entry.name}\u0000${folderId ?? ""}`;
    if (existing.has(key)) {
      skipped++;
      continue;
    }
    existing.add(key);
    const { data, missing: lost } = actorItems(entry.items, index);
    for (const m of lost) missing.add(m);
    const actor = { name: entry.name, type: entry.type, folder: folderId, system: entry.system, items: data };
    // Tamanho diferente do Médio: o personagem já chega com o efeito de tamanho (Defesas, alcance, Corrida), como
    // se o tamanho tivesse sido escolhido na ficha.
    const size = String(entry.system?.size ?? "");
    const sizeEffect = size && size !== "average" ? sizeEffectData(size) : null;
    if (sizeEffect) actor.effects = [sizeEffect];
    // Imagem do arquivo: o caminho enviado; se ela não subiu, fica a imagem padrão (nunca o nome solto do arquivo).
    const img = images.get(entry.img) ?? (assetKeys.has(entry.img) ? null : entry.img);
    if (!isUnsetImage(img) && !/^data:/i.test(img)) {
      actor.img = img;
      actor.prototypeToken = { name: entry.name, texture: { src: img } };
    }
    // O token já chega no tamanho do personagem (Huge ocupa 5 x 5 espaços), se a mesa usa o token com o tamanho.
    const side = tokenSizeEnabled() ? tokenSpaces(size || "average") : 1;
    if (side !== 1) {
      actor.prototypeToken = { ...(actor.prototypeToken ?? {}), width: side, height: side };
      actor.flags = { mmrpg: { tokenSize: side } };
    }
    toCreate.push(actor);
  }

  let created = 0;
  for (let start = 0; start < toCreate.length; start += ACTOR_BATCH_SIZE) {
    const batch = toCreate.slice(start, start + ACTOR_BATCH_SIZE);
    const docs = await Actor.createDocuments(batch, where);
    created += docs.length;
  }
  if (missing.size) console.info("mmrpg | itens que o mundo não tem (criados só com o nome):", [...missing].sort());
  return { created, skipped, missing: missing.size, pack: pack?.collection ?? null };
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
    let images = new Map();
    const assetCount = Object.keys(parsed.assets ?? {}).length;
    if (assetCount) {
      ui.notifications.info(format("MARVEL_MULTIVERSE.Import.Uploading", { count: assetCount }));
      const sent = await uploadAssets(parsed.assets);
      images = sent.paths;
      result.images = { uploaded: sent.uploaded, existing: sent.existing, failed: sent.failed };
      if (sent.failed) ui.notifications.warn(format("MARVEL_MULTIVERSE.Import.ImagesFailed", { count: sent.failed, folder: ASSET_ROOT }));
    }
    if (parsed.actors.length) {
      // Os personagens vêm depois dos itens: as fichas copiam os itens que o mundo acabou de ganhar.
      const people = await importActors(parsed.actors, { images, assets: Object.keys(parsed.assets ?? {}), folderColors: parsed.folderColors });
      result.actors = people;
      ui.notifications.info(format(people.pack ? "MARVEL_MULTIVERSE.Import.DoneActorsPack" : "MARVEL_MULTIVERSE.Import.DoneActors", people));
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
