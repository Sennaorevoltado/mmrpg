import { parseDifficulty, parseModifier } from "./check.mjs";
import { esc, promptForm } from "./karma-dialogs.mjs";

const localize = (key) => game.i18n.localize(key);
const format = (key, data) => game.i18n.format(key, data);

/**
 * Janela "Rolar com opções" (Shift + clique): bônus situacional e NA (dificuldade).
 * Os dois são opcionais; deixar tudo em branco rola como de costume.
 *
 * @param {object} input
 * @param {string} input.abilityName   Atributo (ou o item) que vai ser rolado, para o título
 * @returns {Promise<{bonus: number, difficulty: number|null}|null|undefined>}
 *   `null` se a pessoa cancelou; `undefined` se o Foundry não tem diálogo (quem chamou rola sem opções).
 */
export function askRollOptions({ abilityName = "" } = {}) {
  const content = `<div class="mm-roll-options">
    <div class="form-group">
      <label for="mm-roll-bonus">${esc(localize("MARVEL_MULTIVERSE.RollOptions.bonus"))}</label>
      <input id="mm-roll-bonus" type="number" name="bonus" step="1" value="0" autofocus>
      <p class="hint">${esc(localize("MARVEL_MULTIVERSE.RollOptions.bonusHint"))}</p>
    </div>
    <div class="form-group">
      <label for="mm-roll-difficulty">${esc(localize("MARVEL_MULTIVERSE.RollOptions.difficulty"))}</label>
      <input id="mm-roll-difficulty" type="number" name="difficulty" step="1" min="1" placeholder="&mdash;">
      <p class="hint">${esc(localize("MARVEL_MULTIVERSE.RollOptions.difficultyHint"))}</p>
    </div>
  </div>`;
  return promptForm({
    title: abilityName ? format("MARVEL_MULTIVERSE.RollOptions.titleFor", { name: abilityName }) : localize("MARVEL_MULTIVERSE.RollOptions.title"),
    content,
    okLabel: localize("MARVEL_MULTIVERSE.RollOptions.roll"),
    read: (els) => ({ bonus: parseModifier(els.bonus?.value), difficulty: parseDifficulty(els.difficulty?.value) }),
  });
}
