/**
 * Exportar e importar personagens em JSON (backup, levar a ficha para outro mundo).
 *
 * O arquivo guarda os dados da ficha, os itens (poderes, traços, tags, armas, formas...) e os efeitos
 * que não vêm de formas (o tamanho, por exemplo). Importar substitui a ficha aberta.
 */
import { confirmDialog } from "./compat.mjs";
import { toInt } from "./rules.mjs";

export const CHARACTER_FORMAT = "mmrpg-character";
export const CHARACTER_VERSION = 1;

const localize = (key) => game.i18n.localize(key);
const format = (key, data) => game.i18n.format(key, data);

/** Tira de um item/efeito o que não deve ir para outro mundo. */
function clean(data) {
  const out = foundry.utils.deepClone(data);
  delete out._id;
  delete out.folder;
  delete out.ownership;
  delete out._stats;
  return out;
}

/**
 * Personagem em dados JSON.
 * @param {Actor} actor
 * @returns {object}
 */
export function exportCharacter(actor) {
  const source = actor.toObject();
  const effects = (source.effects ?? []).filter((e) => !e.flags?.mmrpg?.formId).map(clean);
  return {
    format: CHARACTER_FORMAT,
    version: CHARACTER_VERSION,
    system: game.system?.id ?? "mmrpg",
    systemVersion: game.system?.version ?? "",
    exportedAt: new Date().toISOString(),
    actor: {
      name: source.name,
      type: source.type,
      img: source.img,
      system: clean(source.system),
      items: (source.items ?? []).map(clean),
      effects,
      flags: { mmrpg: source.flags?.mmrpg ?? {} },
    },
  };
}

/**
 * Lê e confere o texto de um arquivo de personagem.
 * @param {string} text
 * @returns {object} os dados (`actor`) já conferidos
 * @throws {Error} com a chave de texto em `error.i18n`
 */
export function parseCharacter(text) {
  const fail = (key, message = key) => {
    const error = new Error(message);
    error.i18n = key;
    throw error;
  };
  let data;
  try {
    data = JSON.parse(text);
  } catch (err) {
    fail("MARVEL_MULTIVERSE.Character.BadFile", err.message);
  }
  if (!data || data.format !== CHARACTER_FORMAT || typeof data.actor !== "object" || data.actor === null) {
    fail("MARVEL_MULTIVERSE.Character.NotCharacter");
  }
  const actor = data.actor;
  if (typeof actor.name !== "string" || !actor.name.trim()) fail("MARVEL_MULTIVERSE.Character.NotCharacter");
  if (!["character", "npc"].includes(actor.type)) fail("MARVEL_MULTIVERSE.Character.NotCharacter");
  if (actor.system !== undefined && (typeof actor.system !== "object" || actor.system === null)) fail("MARVEL_MULTIVERSE.Character.NotCharacter");
  const items = Array.isArray(actor.items) ? actor.items : [];
  const valid = items.filter((i) => i && typeof i.name === "string" && typeof i.type === "string");
  return { ...actor, items: valid, skipped: items.length - valid.length, effects: Array.isArray(actor.effects) ? actor.effects : [] };
}

/**
 * Substitui o conteúdo da ficha pelo do arquivo: dados, itens e efeitos. As formas voltam desligadas
 * e as que estavam ligadas são ligadas de novo (para refazer efeitos e concessões).
 *
 * @param {Actor} actor
 * @param {object} data     Resultado de `parseCharacter`
 * @param {object} [options]
 * @param {boolean} [options.keepName=false]   Mantém o nome atual da ficha
 * @returns {Promise<{items: number, skipped: number}>}
 */
export async function importCharacter(actor, data, { keepName = false } = {}) {
  const parsed = data?.format === CHARACTER_FORMAT ? parseCharacter(JSON.stringify(data)) : data;

  // Limpa o que existe (itens e efeitos soltos), menos o que o Foundry cria sozinho.
  const itemIds = actor.items.map((i) => i.id);
  if (itemIds.length) await actor.deleteEmbeddedDocuments("Item", itemIds);
  const effectIds = actor.effects.map((e) => e.id);
  if (effectIds.length) await actor.deleteEmbeddedDocuments("ActiveEffect", effectIds);

  const system = foundry.utils.deepClone(parsed.system ?? {});
  const update = { system };
  if (!keepName) update.name = parsed.name;
  if (parsed.img) update.img = parsed.img;
  await actor.update(update, { recursive: false, diff: false, mmrpgHistory: true });

  const wasActive = [];
  const items = parsed.items.map((i) => {
    const copy = clean(i);
    if (copy.type === "form" && copy.system?.active) {
      wasActive.push({ name: copy.name, at: copy.system.activatedAt ?? 0 });
      copy.system = { ...copy.system, active: false, activatedAt: 0 };
    }
    return copy;
  });
  const created = items.length ? await actor.createEmbeddedDocuments("Item", items) : [];
  if (parsed.effects.length) await actor.createEmbeddedDocuments("ActiveEffect", parsed.effects.map(clean));

  wasActive.sort((a, b) => a.at - b.at);
  for (const { name } of wasActive) {
    const form = actor.items.find((i) => i.type === "form" && i.name === name);
    if (form) await actor.setFormActive(form, true, { announce: false });
  }

  // Ligar uma forma ajusta Saúde e Foco atuais ao novo máximo; o arquivo já traz esses valores
  // como estavam, então voltam exatamente ao que foi exportado (sem passar do máximo).
  const restore = {};
  for (const key of ["health", "focus"]) {
    const saved = parsed.system?.[key]?.value;
    if (saved === undefined || saved === null) continue;
    const value = Math.min(toInt(saved), toInt(actor.system[key]?.max));
    if (value !== toInt(actor.system[key]?.value)) restore[`system.${key}.value`] = value;
  }
  if (Object.keys(restore).length) await actor.update(restore, { mmrpgHistory: true });

  await actor.logHistory?.({ type: "note", text: format("MARVEL_MULTIVERSE.Character.ImportedLog", { count: created.length }) });
  return { items: created.length, skipped: parsed.skipped ?? 0 };
}

/** Abre o seletor de arquivo do navegador. Resolve com o arquivo, ou null se cancelar. */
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

/** Baixa o personagem como arquivo `.json`. */
export function downloadCharacter(actor) {
  const data = exportCharacter(actor);
  const safe = actor.name.replace(/[^\p{L}\p{N}_-]+/gu, "-").replace(/^-+|-+$/g, "") || "personagem";
  const save = foundry.utils.saveDataToFile ?? globalThis.saveDataToFile;
  save(JSON.stringify(data, null, 2), "application/json", `${safe}.mmrpg.json`);
  return data;
}

/** Escolhe um arquivo, confere, pede confirmação e importa na ficha. */
export async function importCharacterFromFile(actor, { file = null } = {}) {
  file ??= await pickFile();
  if (!file) return null;
  let parsed;
  try {
    parsed = parseCharacter(await file.text());
  } catch (err) {
    ui.notifications.error(format(err.i18n ?? "MARVEL_MULTIVERSE.Character.BadFile", { error: err.message }));
    return null;
  }
  const escape = (text) => Handlebars.escapeExpression(String(text));
  const ok = await confirmDialog({
    title: localize("MARVEL_MULTIVERSE.Character.ImportTitle"),
    content: format("MARVEL_MULTIVERSE.Character.ImportConfirm", { name: escape(parsed.name), count: parsed.items.length, actor: escape(actor.name) }),
  });
  if (!ok) return null;
  const result = await importCharacter(actor, parsed);
  ui.notifications.info(format("MARVEL_MULTIVERSE.Character.ImportDone", { name: actor.name, count: result.items }));
  return result;
}
