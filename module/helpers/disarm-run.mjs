/**
 * Desarmar no Foundry: a janela de opções, a conferência do que a regra proíbe e a rolagem (Corpo a Corpo ou Agilidade, com o
 * lembrete do Trouble), que leva no cartão do chat a marca para ele mostrar o que acontece com o objeto.
 * As regras estão em disarm.mjs; o bloco do cartão é desenhado em chat-message.mjs.
 */
import { DISARM_ABILITIES, disarmBlock, disarmTroubles, normalizeDisarmAbility } from "./disarm.mjs";
import { esc, promptForm } from "./karma-dialogs.mjs";

const NS = "MARVEL_MULTIVERSE.Disarm";
const localize = (key) => game.i18n.localize(key);
const format = (key, data) => game.i18n.format(key, data);

/** Campos de "sim ou não" da janela, na ordem em que aparecem. */
export const DISARM_FLAGS = Object.freeze(["grabbedByAttacker", "grabbedByOther", "iconic", "mounted", "attached"]);

/** HTML do formulário da janela. */
export function disarmFormContent({ ability = "mle" } = {}) {
  const chosen = normalizeDisarmAbility(ability);
  const options = DISARM_ABILITIES.map(
    (key) => `<option value="${key}"${key === chosen ? " selected" : ""}>${esc(localize(CONFIG.MARVEL_MULTIVERSE.abilities[key]))}</option>`
  ).join("");
  const checks = DISARM_FLAGS.map(
    (name) => `<div class="form-group"><label class="checkbox"><input type="checkbox" name="${name}"> ${esc(localize(`${NS}.Option.${name}`))}</label><p class="hint">${esc(localize(`${NS}.Hint.${name}`))}</p></div>`
  ).join("");
  return `<div class="mm-disarm-options">
    <p class="notes">${esc(localize(`${NS}.intro`))}</p>
    <div class="form-group"><label>${esc(localize(`${NS}.Option.ability`))}</label><select name="ability" aria-label="${esc(localize(`${NS}.Option.ability`))}">${options}</select></div>
    ${checks}
  </div>`;
}

/**
 * Pergunta como é o desarme.
 * @returns {Promise<object|null|undefined>}  As escolhas; `null` se cancelou; `undefined` se o Foundry não tem diálogo.
 */
export function askDisarm({ ability = "mle", actorName = "" } = {}) {
  return promptForm({
    title: actorName ? format(`${NS}.titleFor`, { name: actorName }) : localize(`${NS}.title`),
    content: disarmFormContent({ ability }),
    okLabel: localize(`${NS}.roll`),
    read: (els) => ({
      ability: normalizeDisarmAbility(els.ability?.value),
      ...Object.fromEntries(DISARM_FLAGS.map((name) => [name, !!els[name]?.checked])),
    }),
  });
}

/**
 * Faz o desarme: pergunta as opções (a não ser que venham prontas), confere o que a regra proíbe e rola.
 *
 * @param {Actor} actor
 * @param {object} [options]
 * @param {boolean} [options.ask=true]        Abrir a janela de opções (com `false`, valem as opções passadas aqui)
 * @param {string} [options.ability]          "mle" ou "agl"
 * @param {boolean} [options.grabbedByAttacker]  Quem desarma já agarrou o alvo (sem Trouble)
 * @param {boolean} [options.grabbedByOther]     Outro personagem agarrou o alvo (Trouble a mais)
 * @param {boolean} [options.iconic]          O item é icônico (não se destrói)
 * @param {boolean} [options.mounted]         O objeto é uma arma montada (não vale)
 * @param {boolean} [options.attached]        O objeto está preso ao corpo do alvo (não vale)
 * @param {number} [options.bonus]            Bônus situacional
 * @returns {Promise<Roll|null>}
 */
export async function rollDisarm(actor, { ask = true, ...given } = {}) {
  let chosen = given;
  if (ask) {
    const answer = await askDisarm({ ability: given.ability, actorName: actor?.name });
    if (answer === null) return null;
    if (answer) chosen = { ...given, ...answer };
  }
  const block = disarmBlock(chosen);
  if (block) {
    ui.notifications.warn(localize(`${NS}.Block.${block}`));
    return null;
  }
  const ability = normalizeDisarmAbility(chosen.ability);
  const troubles = disarmTroubles(chosen);
  const flavor = troubles ? format(`${NS}.flavorTrouble`, { troubles }) : localize(`${NS}.flavorFree`);
  return actor.rollAbility(ability, {
    flavorExtra: flavor,
    bonus: chosen.bonus ?? 0,
    extraFlags: { disarm: { troubles, iconic: !!chosen.iconic } },
  });
}
