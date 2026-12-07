import { loadTemplates } from "./compat.mjs";

/** Caminhos dos templates parciais (pré-carregados para a ficha abrir mais rápido). */
export const TEMPLATE_PATHS = [
  "actor/parts/actor-attacks.hbs",
  "actor/parts/actor-biography.hbs",
  "actor/parts/actor-combat.hbs",
  "actor/parts/actor-conditions.hbs",
  "actor/parts/actor-damage.hbs",
  "actor/parts/actor-details.hbs",
  "actor/parts/actor-effects.hbs",
  "actor/parts/actor-forms.hbs",
  "actor/parts/actor-history.hbs",
  "actor/parts/actor-iconic.hbs",
  "actor/parts/actor-items.hbs",
  "actor/parts/actor-occupation.hbs",
  "actor/parts/actor-origin.hbs",
  "actor/parts/actor-powers.hbs",
  "actor/parts/actor-sinister-plot.hbs",
  "actor/parts/actor-special-actions.hbs",
  "actor/parts/actor-tags.hbs",
  "actor/parts/actor-traits.hbs",
  "actor/parts/actor-rank-x.hbs",
  "actor/parts/actor-weapons.hbs",
  "actor/parts/levelup-rows.hbs",
  "actor/parts/levelup-choices.hbs",
  "actor/parts/levelup-background.hbs",
  "actor/levelup.hbs",
  "actor/actor-headquarters-sheet.hbs",
  "apps/narrator-tools.hbs",
  "apps/team-maneuver.hbs",
  "item/parts/item-effects.hbs",
].map((p) => `systems/mmrpg/templates/${p}`);

/**
 * Pré-carrega os templates parciais.
 * @return {Promise}
 */
export const preloadHandlebarsTemplates = async () => loadTemplates(TEMPLATE_PATHS);
