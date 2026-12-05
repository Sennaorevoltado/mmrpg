/**
 * Botão "Aplicar ícones padrão" da aba Itens.
 *
 * Itens criados antes dos ícones (ou importados de uma versão antiga) continuam com a imagem de sacola do
 * Foundry, ou com o ícone padrão de antes (o do tipo, que era um só para todos). O botão põe o ícone padrão
 * de hoje (o desenho do nome do item) nesses itens do mundo; quem já tem uma imagem escolhida pela pessoa
 * nunca é tocado.
 */
import { rootOf } from "./compat.mjs";
import { defaultIconForItem, isSystemIcon, isUnsetImage } from "./item-icons.mjs";

/** Quantos itens vão por vez ao banco de dados do Foundry. */
const BATCH_SIZE = 100;

const localize = (key) => game.i18n.localize(key);
const format = (key, data) => game.i18n.format(key, data);

/**
 * Lista o que mudaria: itens do mundo sem imagem própria (ou com um ícone padrão que não é mais o de hoje)
 * e o ícone que cada um receberia.
 * @param {Iterable<object>} items
 * @returns {Array<{_id: string, img: string}>}
 */
export function planDefaultIcons(items) {
  const updates = [];
  for (const item of items) {
    if (!isUnsetImage(item.img) && !isSystemIcon(item.img)) continue;
    const icon = defaultIconForItem(item);
    if (icon !== item.img) updates.push({ _id: item.id, img: icon });
  }
  return updates;
}

/**
 * Aplica o ícone padrão de hoje aos itens do mundo sem imagem própria.
 * @returns {Promise<{updated: number}|null>}   null quando quem clicou não é o Narrador
 */
export async function applyDefaultIcons() {
  if (!game.user?.isGM) {
    ui.notifications.warn(localize("MARVEL_MULTIVERSE.Icons.OnlyGM"));
    return null;
  }

  const updates = planDefaultIcons(game.items);
  if (!updates.length) {
    ui.notifications.info(localize("MARVEL_MULTIVERSE.Icons.Nothing"));
    return { updated: 0 };
  }

  let updated = 0;
  try {
    for (let start = 0; start < updates.length; start += BATCH_SIZE) {
      const batch = updates.slice(start, start + BATCH_SIZE);
      const docs = await Item.updateDocuments(batch);
      updated += docs?.length ?? batch.length;
    }
  } catch (err) {
    console.error("mmrpg | falha ao aplicar os ícones padrão", err);
    ui.notifications.error(format("MARVEL_MULTIVERSE.Icons.Failed", { error: err.message }));
    return null;
  }
  ui.notifications.info(format("MARVEL_MULTIVERSE.Icons.Done", { count: updated }));
  return { updated };
}

/**
 * Põe o botão "Aplicar ícones padrão" ao lado do "Importar conteúdo" (só para o Narrador).
 * @param {Application} app
 * @param {HTMLElement|object} html
 */
export function addIconsButton(app, html) {
  if (!game.user?.isGM) return;
  const root = rootOf(html);
  if (!root?.querySelector || root.querySelector(".mmrpg-icons")) return;

  const button = document.createElement("button");
  button.type = "button";
  button.classList.add("mmrpg-icons");
  button.title = localize("MARVEL_MULTIVERSE.Icons.Hint");
  button.innerHTML = `<i class="fa-solid fa-image"></i> ${Handlebars.escapeExpression(localize("MARVEL_MULTIVERSE.Icons.Button"))}`;
  button.addEventListener("click", (event) => {
    event.preventDefault();
    applyDefaultIcons();
  });

  const target =
    root.querySelector(".header-actions") ?? root.querySelector(".directory-header .action-buttons") ?? root.querySelector("header");
  if (target) target.append(button);
  else root.prepend(button);
}
