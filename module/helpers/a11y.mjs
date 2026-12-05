/**
 * Acessibilidade das fichas, feita na hora de desenhar a janela (os modelos continuam como estão):
 *
 *  - `linkLabels`: o rótulo de cada campo passa a ser o dele. Clicar no rótulo foca o campo (ou marca a caixa) e o leitor
 *    de tela diz o nome do campo. Vale para o padrão `.mm-styled-field` (um `<label>` e um campo), usado em todas as fichas.
 *  - `activateByKeyboard`: os links sem destino que fazem papel de botão (abas, editar, apagar, rolar) entram na ordem do
 *    Tab e respondem a Enter e Espaço, como um botão.
 */

/** Campos que um rótulo pode nomear. */
const CONTROL = "input:not([type=hidden]), select, textarea";

/** Links sem destino (`href`) que o Foundry trata por clique e que, para quem usa o teclado, são botões. */
export const BUTTON_LINKS = "a[data-tab], a.rollable, a.item-control, a.effect-control, a.grant-remove";

/**
 * Liga o rótulo de cada `.mm-styled-field` ao campo dele (`for` e `id`). Só mexe no que é claro: um rótulo sem `for` e um único
 * campo na caixa. Campo sem `id` ganha um (`<prefixo>-<n>`); quem já tinha `id` ou `for` fica como estava.
 * @param {ParentNode} root
 * @param {string} [prefix]   Deixa os ids únicos entre as janelas abertas (ex.: `mm-<appId>`)
 * @returns {number} Quantos rótulos foram ligados
 */
export function linkLabels(root, prefix = "mm") {
  let linked = 0;
  let serial = 0;
  for (const field of root?.querySelectorAll?.(".mm-styled-field") ?? []) {
    const label = field.querySelector("label");
    if (!label || label.getAttribute("for")) continue;
    const controls = field.querySelectorAll(CONTROL);
    if (controls.length !== 1) continue;
    const control = controls[0];
    if (label.contains?.(control)) continue; // o rótulo que envolve o campo já o nomeia
    if (!control.id) control.id = `${prefix}-${++serial}`;
    label.setAttribute("for", control.id);
    linked += 1;
  }
  return linked;
}

/**
 * Faz os links-botão alcançáveis pelo Tab e acionáveis por Enter e Espaço.
 * @param {HTMLElement} root   Raiz da janela (recebe um ouvinte de teclado só)
 */
export function activateByKeyboard(root) {
  if (!root?.querySelectorAll) return;
  for (const link of root.querySelectorAll(BUTTON_LINKS)) {
    if (link.hasAttribute("href")) continue;
    if (!link.hasAttribute("tabindex")) link.setAttribute("tabindex", "0");
    if (!link.hasAttribute("role")) link.setAttribute("role", "button");
  }
  root.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const link = event.target?.closest?.(BUTTON_LINKS);
    if (!link || link.hasAttribute("href")) return;
    event.preventDefault();
    link.click();
  });
}
