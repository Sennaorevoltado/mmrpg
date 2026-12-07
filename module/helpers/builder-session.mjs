/**
 * O Construtor de Personagem entre uma abertura e outra:
 *  - o **rascunho guardado**: ao fechar a janela pelo X (ou pela tecla Esc) com escolhas que ainda não foram para a ficha, o
 *    rascunho fica guardado neste navegador (configuração de cliente, uma entrada por personagem) e volta na próxima abertura;
 *  - a **abertura automática**: quando a pessoa cria um personagem novo, o Construtor abre sozinho (ela pode desligar).
 * Nada daqui toca na ficha: só lê e grava a configuração de cliente.
 */
import { isBuildLocked } from "./levelup.mjs";
import { toInt } from "./rules.mjs";

const SCOPE = "mmrpg";

/** Chave da configuração (de cliente, sem tela) com os rascunhos guardados, por id de personagem. */
export const DRAFTS_SETTING = "builderDrafts";

/** Chave da opção "abrir o Construtor ao criar um personagem". */
export const AUTO_OPEN_SETTING = "autoOpenBuilder";

/** Quantos rascunhos de personagens diferentes ficam guardados (o mais antigo sai quando passa). */
export const MAX_SAVED_DRAFTS = 30;

/** Registra as configurações do Construtor. Chamado no `init`. */
export function registerBuilderSettings() {
  game.settings.register(SCOPE, DRAFTS_SETTING, {
    scope: "client",
    config: false,
    type: Object,
    default: {},
  });
  game.settings.register(SCOPE, AUTO_OPEN_SETTING, {
    name: "MARVEL_MULTIVERSE.Settings.autoOpenBuilder.name",
    hint: "MARVEL_MULTIVERSE.Settings.autoOpenBuilder.hint",
    scope: "client",
    config: true,
    type: Boolean,
    default: false,
  });
}

/**
 * Abrir o Construtor sozinho ao criar um personagem? Padrão: não. Como no vídeo de referência, ele abre pelo
 * menu ⋮ da ficha ("Construtor de Personagem"); quem quiser liga a configuração.
 */
export function autoOpenEnabled() {
  try {
    return game.settings.get(SCOPE, AUTO_OPEN_SETTING) === true;
  } catch (err) {
    return false;
  }
}

/** Todos os rascunhos guardados, `{ [actorId]: { draft, step, savedAt } }` (vazio se a leitura falha ou vem torta). */
function readDrafts() {
  try {
    const raw = game.settings.get(SCOPE, DRAFTS_SETTING);
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  } catch (err) {
    return {};
  }
}

/**
 * O rascunho guardado de um personagem, ou null.
 * @param {string} actorId
 * @returns {{draft: object, step: string, savedAt: number}|null}
 */
export function loadSavedDraft(actorId) {
  const entry = readDrafts()[actorId];
  return entry && typeof entry === "object" && entry.draft && typeof entry.draft === "object" ? entry : null;
}

/** Grava a configuração; uma falha só é avisada no console (o rascunho é um conforto, nunca pode travar a janela). */
async function writeDrafts(drafts) {
  try {
    await game.settings.set(SCOPE, DRAFTS_SETTING, drafts);
    return true;
  } catch (err) {
    console.warn(`${SCOPE} | não foi possível guardar o rascunho do Construtor`, err);
    return false;
  }
}

/**
 * Guarda o rascunho de um personagem (troca o que já havia). Passando de `MAX_SAVED_DRAFTS` personagens, o mais antigo sai.
 * @param {string} actorId
 * @param {{draft: object, step: string}} payload
 * @returns {Promise<boolean>}
 */
export async function saveDraft(actorId, { draft, step }) {
  if (!actorId || !draft) return false;
  const drafts = { ...readDrafts(), [actorId]: { draft: JSON.parse(JSON.stringify(draft)), step: String(step ?? ""), savedAt: Date.now() } };
  const ids = Object.keys(drafts);
  if (ids.length > MAX_SAVED_DRAFTS) {
    const oldest = ids.filter((id) => id !== actorId).sort((a, b) => toInt(drafts[a]?.savedAt) - toInt(drafts[b]?.savedAt));
    for (const id of oldest.slice(0, ids.length - MAX_SAVED_DRAFTS)) delete drafts[id];
  }
  return writeDrafts(drafts);
}

/**
 * Apaga o rascunho guardado de um personagem (ao concluir, ao cancelar ou quando ele ficou igual à ficha).
 * @param {string} actorId
 * @returns {Promise<boolean>}   `false` se não havia nada para apagar
 */
export async function clearSavedDraft(actorId) {
  const drafts = readDrafts();
  if (!(actorId in drafts)) return false;
  const { [actorId]: removed, ...rest } = drafts;
  return writeDrafts(rest);
}

/* -------------------------------------------- */
/*  Abrir ao criar um personagem                */
/* -------------------------------------------- */

/**
 * O personagem acabou de ser criado por esta pessoa e está vazio (sem itens, atributos em zero, Rank 1), então vale abrir o
 * Construtor? Cópias, importações e fichas que já têm itens ficam de fora.
 * @param {Actor} actor
 * @param {string} userId   Quem criou (o `createActor` roda em todos os clientes)
 * @param {User} [user]
 */
export function shouldAutoOpen(actor, userId, user = game.user) {
  if (!autoOpenEnabled()) return false;
  if (actor?.type !== "character" || !user || userId !== user.id) return false;
  if (!actor.isOwner || !isBuildLocked(actor)) return false;
  if ((actor.items?.size ?? 0) > 0) return false;
  const abilities = Object.values(actor.system?.abilities ?? {});
  return abilities.every((ability) => toInt(ability?.value) === 0) && toInt(actor.system?.attributes?.rank?.value, 1) <= 1;
}

/**
 * O que o gancho `createActor` faz: abre o Construtor do personagem novo. Nunca lança erro (criar um personagem não pode
 * falhar por causa da janela).
 * @param {Actor} actor
 * @param {object} options
 * @param {string} userId
 * @param {(actor: Actor) => Promise<unknown>} open   Abre o Construtor (`openLevelUp`)
 * @returns {Promise<boolean>}   A janela foi aberta?
 */
export async function autoOpenBuilder(actor, userId, open) {
  try {
    if (!shouldAutoOpen(actor, userId)) return false;
    await open(actor);
    return true;
  } catch (err) {
    console.warn(`${SCOPE} | não foi possível abrir o Construtor ao criar o personagem`, err);
    return false;
  }
}
