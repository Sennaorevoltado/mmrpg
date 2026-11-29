/**
 * Configurações de regras da mesa (Narrador) e leitura segura delas.
 */
import { BATTLE_MULTIPLIER } from "./rules.mjs";

const SCOPE = "mmrpg";

/** Registra as configurações de regras. Chamado no `init`. */
export function registerRuleSettings() {
  game.settings.register(SCOPE, "battleMultiplier", {
    name: "MARVEL_MULTIVERSE.Settings.battleMultiplier.name",
    hint: "MARVEL_MULTIVERSE.Settings.battleMultiplier.hint",
    scope: "world",
    config: true,
    type: Number,
    default: BATTLE_MULTIPLIER,
    range: { min: 10, max: 100, step: 5 },
    onChange: () => game.actors?.forEach((actor) => actor.prepareData?.()),
  });
  game.settings.register(SCOPE, "recoveryAddsAbility", {
    name: "MARVEL_MULTIVERSE.Settings.recoveryAddsAbility.name",
    hint: "MARVEL_MULTIVERSE.Settings.recoveryAddsAbility.hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
  });
  game.settings.register(SCOPE, "turnEndDamage", {
    name: "MARVEL_MULTIVERSE.Settings.turnEndDamage.name",
    hint: "MARVEL_MULTIVERSE.Settings.turnEndDamage.hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
  });
  game.settings.register(SCOPE, "sharedKarma", {
    name: "MARVEL_MULTIVERSE.Settings.sharedKarma.name",
    hint: "MARVEL_MULTIVERSE.Settings.sharedKarma.hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
  });
}

/** Multiplicador de batalha da mesa (Saúde = Resiliência x M). Padrão 30. */
export function battleMultiplier() {
  try {
    const value = Number(game.settings.get(SCOPE, "battleMultiplier"));
    return Number.isFinite(value) && value > 0 ? value : BATTLE_MULTIPLIER;
  } catch (err) {
    return BATTLE_MULTIPLIER;
  }
}

/** A recuperação com Karma soma o atributo do teste? (o exemplo do livro soma) */
export function recoveryAddsAbility() {
  try {
    return game.settings.get(SCOPE, "recoveryAddsAbility") !== false;
  } catch (err) {
    return true;
  }
}

/** O dano de Em Chamas e Sangrando é aplicado sozinho no fim do turno? */
export function turnEndDamageEnabled() {
  try {
    return game.settings.get(SCOPE, "turnEndDamage") !== false;
  } catch (err) {
    return true;
  }
}

/** A Primeira Família está valendo? (quem ficou sem Karma gasta o de outro membro da equipe; desliga ao fim do combate) */
export function sharedKarmaEnabled() {
  try {
    return game.settings.get(SCOPE, "sharedKarma") === true;
  } catch (err) {
    return false;
  }
}
