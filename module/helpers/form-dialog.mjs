/**
 * Diálogo "Nova forma": pergunta o nome, a categoria e o nome do token antes de criar a forma.
 * Sem o DialogV2 (ou com ele sem o `prompt`), devolve `undefined` e quem chamou cria a forma com o nome padrão.
 */

import { FORM_KINDS, formKind } from "./forms.mjs";

const localize = (key) => game.i18n.localize(key);

const esc = (text) =>
  String(text ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** HTML do formulário do diálogo (nomes de campo sem ponto, para não colidir com o formulário). */
export function newFormContent({ kind = "suit", name = "" } = {}) {
  const selected = formKind(kind);
  const options = FORM_KINDS.map(
    (value) => `<option value="${value}"${value === selected ? " selected" : ""}>${esc(localize(`MARVEL_MULTIVERSE.Form.Kind.${value}`))}</option>`
  ).join("");
  return `
    <div class="form-group"><label>${esc(localize("MARVEL_MULTIVERSE.Form.NewName"))}</label>
      <input type="text" name="formName" value="${esc(name)}" autofocus></div>
    <div class="form-group"><label>${esc(localize("MARVEL_MULTIVERSE.Form.NewKind"))}</label>
      <select name="formKind">${options}</select></div>
    <div class="form-group"><label>${esc(localize("MARVEL_MULTIVERSE.Form.NewTokenName"))}</label>
      <input type="text" name="formTokenName" value="" placeholder="${esc(localize("MARVEL_MULTIVERSE.Form.TokenNameHint"))}"></div>`;
}

/**
 * Pergunta os dados da forma nova.
 *
 * @param {object} [options]
 * @param {string} [options.kind]   Categoria sugerida
 * @param {string} [options.name]   Nome sugerido
 * @returns {Promise<{name: string, kind: string, tokenName: string}|null|undefined>}
 *   Os dados; `null` se o jogador cancelou; `undefined` se não há diálogo disponível.
 */
export async function askNewForm({ kind = "suit", name = "" } = {}) {
  const DialogV2 = foundry.applications?.api?.DialogV2;
  if (typeof DialogV2?.prompt !== "function") return undefined;
  try {
    const result = await DialogV2.prompt({
      window: { title: localize("MARVEL_MULTIVERSE.Form.NewTitle") },
      content: newFormContent({ kind, name }),
      ok: {
        label: localize("MARVEL_MULTIVERSE.Form.NewCreate"),
        callback: (event, button) => {
          const els = button.form.elements;
          return { name: els.formName.value.trim(), kind: formKind(els.formKind.value), tokenName: els.formTokenName.value.trim() };
        },
      },
      rejectClose: false,
      modal: true,
    });
    return result ?? null;
  } catch (err) {
    return null;
  }
}
