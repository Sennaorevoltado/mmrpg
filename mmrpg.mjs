/**
 * Marvel Multiverse RPG (não oficial) para Foundry VTT, em português do Brasil.
 *
 * Base: sistema de mjording / Rollbones Projects (licença MIT). Veja NOTICE e LICENSE.
 */

// Documentos
import { MarvelMultiverseActor } from "./module/documents/actor.mjs";
import { MarvelMultiverseItem } from "./module/documents/item.mjs";
import { ChatMessageMarvel } from "./module/documents/chat-message.mjs";
// Fichas
import { MarvelMultiverseCharacterSheet } from "./module/sheets/character-sheet.mjs";
import { MarvelMultiverseNPCSheet } from "./module/sheets/npc-sheet.mjs";
import { MarvelMultiverseHeadquartersSheet } from "./module/sheets/headquarters-sheet.mjs";
import { MarvelMultiverseItemSheet } from "./module/sheets/item-sheet.mjs";
// Apoio
import { preloadHandlebarsTemplates } from "./module/helpers/templates.mjs";
import { registerDocumentSheet, unregisterCoreSheets, foundryGeneration, rootOf } from "./module/helpers/compat.mjs";
import { addImportButton, importContent } from "./module/helpers/importer.mjs";
import { addIconsButton } from "./module/helpers/item-icons-apply.mjs";
import { registerFormHooks, registerFormSettings } from "./module/helpers/form-hooks.mjs";
import { registerRuleSettings, sharedKarmaEnabled, turnEndDamageEnabled } from "./module/helpers/settings.mjs";
import { announceTurnStart, applyTurnEndDamage, clearStaleExhaustion } from "./module/helpers/vitals.mjs";
import { cleanupManeuverEffects, registerTeamManeuverSocket } from "./module/helpers/team-maneuver-run.mjs";
import { cleanupPlotEffects } from "./module/helpers/sinister-plot-effects.mjs";
import { capGroupFocus, registerBigFightSetting } from "./module/helpers/big-fight-run.mjs";
import { addNarratorToolsButton, openNarratorTools } from "./module/helpers/narrator-tools-app.mjs";
import { autoOpenBuilder, registerBuilderSettings } from "./module/helpers/builder-session.mjs";
import { registerTokenSizeSettings } from "./module/helpers/token-size.mjs";
import { openLevelUp } from "./module/helpers/levelup-app.mjs";
import { resetRankXRound } from "./module/helpers/rank-x.mjs";
import { statusEffectDefs } from "./module/helpers/rules.mjs";
import { MARVEL_MULTIVERSE } from "./module/config.mjs";
// Modelos de dados e dados
import * as models from "./module/data/_module.mjs";
import * as dice from "./module/dice/_module.mjs";

const SYSTEM_ID = "mmrpg";
const REPO_URL = "https://github.com/Sennaorevoltado/mmrpg";

globalThis.MarvelMultiverse = {
  MarvelMultiverseActor,
  MarvelMultiverseItem,
  rollItemMacro,
  importContent,
  openNarratorTools,
  config: MARVEL_MULTIVERSE,
  dice,
  models,
  MarvelMultiverseCharacterSheet,
  MarvelMultiverseNPCSheet,
  MarvelMultiverseHeadquartersSheet,
  MarvelMultiverseItemSheet,
  ChatMessageMarvel,
};

/* -------------------------------------------- */
/*  Init                                        */
/* -------------------------------------------- */

Hooks.once("init", () => {
  globalThis.MarvelMultiverse = game.MarvelMultiverse = Object.assign(game.system, globalThis.MarvelMultiverse);

  console.log(`${SYSTEM_ID} | iniciando o sistema Marvel Multiverse RPG (Foundry v${foundryGeneration()}), versão ${game.system.version}`);

  CONFIG.MARVEL_MULTIVERSE = MARVEL_MULTIVERSE;

  // Iniciativa: d616 + bônus de iniciativa.
  CONFIG.Combat.initiative = {
    formula: "{1d6,1dm,1d6} + @attributes.init.value",
    decimals: 2,
  };

  // Documentos e modelos de dados.
  CONFIG.Actor.documentClass = MarvelMultiverseActor;
  CONFIG.Actor.dataModels = {
    character: models.MarvelMultiverseCharacter,
    npc: models.MarvelMultiverseNPC,
    headquarters: models.MarvelMultiverseHeadquarters,
  };
  CONFIG.ChatMessage.documentClass = ChatMessageMarvel;
  CONFIG.Item.documentClass = MarvelMultiverseItem;
  CONFIG.Item.dataModels = {
    item: models.MarvelMultiverseItem,
    weapon: models.MarvelMultiverseWeapon,
    trait: models.MarvelMultiverseTrait,
    origin: models.MarvelMultiverseOrigin,
    occupation: models.MarvelMultiverseOccupation,
    tag: models.MarvelMultiverseTag,
    power: models.MarvelMultiversePower,
    form: models.MarvelMultiverseForm,
    iconic: models.MarvelMultiverseIconic,
  };

  // Dado Marvel (dm) e rolagem d616.
  CONFIG.Dice.MarvelDie = dice.MarvelDie;
  CONFIG.Dice.types.push(dice.MarvelDie);
  Roll.TOOLTIP_TEMPLATE = `systems/${SYSTEM_ID}/templates/chat/roll-breakdown.hbs`;
  Roll.CHAT_TEMPLATE = `systems/${SYSTEM_ID}/templates/dice/roll.hbs`;
  CONFIG.Dice.MarvelMultiverseRoll = dice.MarvelMultiverseRoll;
  CONFIG.Dice.rolls.push(dice.MarvelMultiverseRoll);
  CONFIG.Dice.terms.m = dice.MarvelDie;

  _configureFonts();

  // Formas (armaduras, formas alternativas e transformações).
  registerFormSettings();
  registerFormHooks();

  // Regras da mesa (multiplicador de Saúde/Foco, recuperação, dano no fim do turno) e condições.
  registerRuleSettings();
  registerBigFightSetting();
  registerBuilderSettings();
  registerTokenSizeSettings();
  _configureConditions();

  // Fichas: tira as do núcleo e registra as do sistema.
  unregisterCoreSheets("Actor");
  unregisterCoreSheets("Item");
  registerDocumentSheet("Actor", SYSTEM_ID, MarvelMultiverseCharacterSheet, {
    types: ["character"],
    makeDefault: true,
    label: "MARVEL_MULTIVERSE.SheetLabels.Actor",
  });
  registerDocumentSheet("Actor", SYSTEM_ID, MarvelMultiverseNPCSheet, {
    types: ["npc"],
    makeDefault: true,
    label: "MARVEL_MULTIVERSE.SheetLabels.NPC",
  });
  registerDocumentSheet("Actor", SYSTEM_ID, MarvelMultiverseHeadquartersSheet, {
    types: ["headquarters"],
    makeDefault: true,
    label: "MARVEL_MULTIVERSE.SheetLabels.Headquarters",
  });
  registerDocumentSheet("Item", SYSTEM_ID, MarvelMultiverseItemSheet, {
    makeDefault: true,
    label: "MARVEL_MULTIVERSE.SheetLabels.Item",
  });

  return preloadHandlebarsTemplates();
});

/* -------------------------------------------- */
/*  Handlebars                                  */
/* -------------------------------------------- */

Handlebars.registerHelper("toLowerCase", (value) => String(value ?? "").toLowerCase());

/* -------------------------------------------- */

/**
 * As 14 condições do jogo viram efeitos de status do Foundry (ícones no token e na ficha).
 * Morto marca o combatente como derrotado; Cego liga a visão cega do token.
 */
function _configureConditions() {
  CONFIG.statusEffects = statusEffectDefs();
  CONFIG.specialStatusEffects = Object.assign(CONFIG.specialStatusEffects ?? {}, { DEFEATED: "killed", BLIND: "blinded" });
}

/** Fontes do sistema (disponíveis também nos editores de texto). */
function _configureFonts() {
  const base = `systems/${SYSTEM_ID}/fonts`;
  Object.assign(CONFIG.fontDefinitions, {
    Roboto: {
      editor: true,
      fonts: [
        { urls: [`${base}/roboto/Roboto-Regular.woff2`] },
        { urls: [`${base}/roboto/Roboto-Bold.woff2`], weight: "bold" },
        { urls: [`${base}/roboto/Roboto-Italic.woff2`], style: "italic" },
        { urls: [`${base}/roboto/Roboto-BoldItalic.woff2`], weight: "bold", style: "italic" },
      ],
    },
    "Roboto Condensed": {
      editor: true,
      fonts: [
        { urls: [`${base}/roboto-condensed/RobotoCondensed-Regular.woff2`] },
        { urls: [`${base}/roboto-condensed/RobotoCondensed-Bold.woff2`], weight: "bold" },
        { urls: [`${base}/roboto-condensed/RobotoCondensed-Italic.woff2`], style: "italic" },
        { urls: [`${base}/roboto-condensed/RobotoCondensed-BoldItalic.woff2`], weight: "bold", style: "italic" },
      ],
    },
    "Roboto Slab": {
      editor: true,
      fonts: [
        { urls: [`${base}/roboto-slab/RobotoSlab-Regular.ttf`] },
        { urls: [`${base}/roboto-slab/RobotoSlab-Bold.ttf`], weight: "bold" },
      ],
    },
  });
}

/* -------------------------------------------- */
/*  Hooks                                       */
/* -------------------------------------------- */

Hooks.once("ready", () => {
  Hooks.on("hotbarDrop", (bar, data, slot) => createItemMacro(data, slot));
  registerTeamManeuverSocket();
});

/** Só o Narrador ativo mexe nos efeitos da manobra de equipe, para não repetir. */
const isActiveGM = () => (game.users?.activeGM ? game.users.activeGM.isSelf : game.user?.isGM);

// Personagem novo: o Construtor de Personagem abre sozinho para quem o criou (a pessoa pode desligar nas opções do sistema).
Hooks.on("createActor", (actor, options, userId) => autoOpenBuilder(actor, userId, openLevelUp));

// Os efeitos das manobras de equipe duram a rodada ou a batalha: quando a rodada muda, os da anterior saem; quando o combate acaba, todos saem.
Hooks.on("updateCombat", async (combat, changes) => {
  if (!("round" in (changes ?? {})) || !isActiveGM()) return;
  try {
    await cleanupManeuverEffects(combat);
  } catch (err) {
    console.warn(`${SYSTEM_ID} | efeitos da manobra de equipe`, err);
  }
  try {
    await cleanupPlotEffects(combat);
  } catch (err) {
    console.warn(`${SYSTEM_ID} | efeitos da Trama Sinistra`, err);
  }
  try {
    // Rank X: o dano somado na rodada (Limited Omnipotence cai com 308) volta a zero na rodada nova.
    await resetRankXRound(combat, changes);
  } catch (err) {
    console.warn(`${SYSTEM_ID} | dano da rodada do Rank X`, err);
  }
});
Hooks.on("deleteCombat", async (combat) => {
  if (!isActiveGM()) return;
  try {
    await cleanupManeuverEffects(combat, { ended: true });
  } catch (err) {
    console.warn(`${SYSTEM_ID} | efeitos da manobra de equipe`, err);
  }
  try {
    await cleanupPlotEffects(combat, { ended: true });
  } catch (err) {
    console.warn(`${SYSTEM_ID} | efeitos da Trama Sinistra`, err);
  }
});

// Fim do turno: Em Chamas, Sangrando e Corroendo tiram Saúde; começo do turno: avisa o teste do Envenenado
// (só o Narrador ativo age, para não repetir).
Hooks.on("combatTurnChange", async (combat, prior, current) => {
  const active = game.users?.activeGM ? game.users.activeGM.isSelf : game.user?.isGM;
  if (!active) return;
  if (turnEndDamageEnabled() && prior?.combatantId) {
    const actor = combat.combatants.get(prior.combatantId)?.actor;
    try {
      if (actor) await applyTurnEndDamage(actor);
    } catch (err) {
      console.warn(`${SYSTEM_ID} | dano de fim de turno`, err);
    }
  }
  const next = combat.combatants.get(current?.combatantId)?.actor;
  try {
    if (next) await announceTurnStart(next);
  } catch (err) {
    console.warn(`${SYSTEM_ID} | aviso de início de turno`, err);
  }
});

// Exausto desligado por fora da ficha (ícone do token): o nível gravado volta a 0.
Hooks.on("deleteActiveEffect", async (effect, options, userId) => {
  if (userId !== game.user?.id || ![...(effect.statuses ?? [])].includes("exhausted")) return;
  try {
    if (effect.parent?.documentName === "Actor") await clearStaleExhaustion(effect.parent);
  } catch (err) {
    console.warn(`${SYSTEM_ID} | nível de Exausto`, err);
  }
});

// A Primeira Família (Karma da equipe) vale só durante a batalha: ao encerrar o último combate a opção desliga sozinha.
Hooks.on("deleteCombat", async (combat) => {
  const others = [...(game.combats ?? [])].filter((c) => c.id !== combat?.id);
  if (!sharedKarmaEnabled() || others.length) return;
  const active = game.users?.activeGM ? game.users.activeGM.isSelf : game.user?.isGM;
  if (!active) return;
  try {
    await game.settings.set(SYSTEM_ID, "sharedKarma", false);
    ui.notifications?.info(game.i18n.localize("MARVEL_MULTIVERSE.Karma.sharedOff"));
  } catch (err) {
    console.warn(`${SYSTEM_ID} | não foi possível desligar A Primeira Família`, err);
  }
});

// Botões de Edge, Trouble e Dano nos cartões de rolagem.
Hooks.on("renderChatMessageHTML", (message, html) => {
  ChatMessageMarvel.onRenderChatMessageHTML(message, html);
});

// Botão "Ferramentas do Narrador" na aba Personagens (só o Narrador vê): Trama Sinistra, Capangas e Grande Luta.
Hooks.on("renderActorDirectory", (app, html) => {
  addNarratorToolsButton(app, html, rootOf);
  // Fichas prontas também se importam pela aba Personagens (o mesmo arquivo de conteúdo).
  addImportButton(app, html);
});

// Grupo da Grande Luta: quando integrantes caem, o Foco do grupo não passa do que os que ficaram têm.
Hooks.on("updateActor", async (actor, changes) => {
  if (!changes?.system?.health || !actor?.flags?.mmrpg?.group || !isActiveGM()) return;
  try {
    await capGroupFocus(actor);
  } catch (err) {
    console.warn(`${SYSTEM_ID} | Foco do grupo da Grande Luta`, err);
  }
});

// Botões "Importar conteúdo" e "Aplicar ícones padrão" na aba Itens (só o Narrador vê).
Hooks.on("renderItemDirectory", (app, html) => {
  addImportButton(app, html);
  addIconsButton(app, html);
});

// Links do projeto na aba de configurações.
Hooks.on("renderSettings", (app, html) => {
  const root = rootOf(html);
  const info = root?.querySelector?.("section.info");
  if (!info) return;
  const heading = document.createElement("div");
  heading.classList.add("mmrpg", "sidebar-heading");
  heading.innerHTML = `
    <h2 class="mmrpg-game-title">${game.system.title}
      <ul class="links mmrpg-ul">
        <li><a href="${REPO_URL}/releases/latest" target="_blank" rel="noopener">${game.system.version}</a></li>
        <li><a href="${REPO_URL}/issues" target="_blank" rel="noopener">${game.i18n.localize("MARVEL_MULTIVERSE.Issues")}</a></li>
      </ul>
    </h2>
  `;
  info.insertAdjacentElement("beforeend", heading);
});

// Dice So Nice: o dado Marvel e o d6 do sistema.
Hooks.once("diceSoNiceReady", (dice3d) => {
  dice3d.addDicePreset({
    type: "dm",
    labels: ["m", "2", "3", "4", "5", "6"],
    colorset: "red",
    system: "standard",
  });
  dice3d.addDicePreset({
    type: "d6",
    labels: ["1", "2", "3", "4", "5", "6"],
    colorset: "white",
    system: "standard",
  });
});

/* -------------------------------------------- */
/*  Macros da barra                             */
/* -------------------------------------------- */

/**
 * Cria (ou reaproveita) uma macro ao soltar um item da ficha na barra de macros.
 * @param {object} data     Dados soltos
 * @param {number} slot     Posição na barra
 */
async function createItemMacro(data, slot) {
  if (data.type !== "Item") return;
  if (!data.uuid.includes("Actor.") && !data.uuid.includes("Token.")) {
    ui.notifications.warn(game.i18n.localize("MARVEL_MULTIVERSE.Warn.macroOwnedOnly"));
    return;
  }
  const item = await Item.fromDropData(data);

  const command = `game.MarvelMultiverse.rollItemMacro("${data.uuid}");`;
  let macro = game.macros.find((m) => m.name === item.name && m.command === command);
  if (!macro) {
    macro = await Macro.create({
      name: item.name,
      type: "script",
      img: item.img,
      command,
      flags: { [`${SYSTEM_ID}.itemMacro`]: true },
    });
  }
  game.user.assignHotbarMacro(macro, slot);
  return false;
}

/**
 * Usa um item a partir de uma macro.
 * @param {string} itemUuid
 */
function rollItemMacro(itemUuid) {
  Item.fromDropData({ type: "Item", uuid: itemUuid }).then((item) => {
    if (!item || !item.parent) {
      ui.notifications.warn(game.i18n.format("MARVEL_MULTIVERSE.Warn.macroItemMissing", { name: item?.name ?? itemUuid }));
      return;
    }
    item.roll();
  });
}

export {
  MarvelMultiverseActor,
  MarvelMultiverseItem,
  rollItemMacro,
  MARVEL_MULTIVERSE,
  models,
  dice,
  MarvelMultiverseCharacterSheet,
  MarvelMultiverseNPCSheet,
  MarvelMultiverseItemSheet,
  ChatMessageMarvel,
};
