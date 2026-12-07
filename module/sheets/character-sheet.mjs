import { activateByKeyboard, linkLabels } from "../helpers/a11y.mjs";
import { itemImage } from "../helpers/item-icons.mjs";
import { effectNotes, onManageActiveEffect, prepareActiveEffectCategories } from "../helpers/effects.mjs";
import { confirmDialog, legacySheets, rootOf } from "../helpers/compat.mjs";
import { FORM_KINDS, toInt } from "../helpers/forms.mjs";
import { grantItemData } from "../helpers/grants.mjs";
import { askNewForm } from "../helpers/form-dialog.mjs";
import { analyzeIconic, parseIconicDescription, referencedItem } from "../helpers/iconic.mjs";
import { askKarmaAward } from "../helpers/karma-dialogs.mjs";
import { downloadCharacter, importCharacterFromFile } from "../helpers/character-io.mjs";
import { battleMultiplier } from "../helpers/settings.mjs";
import { conditionEffects, exhaustionLevel, focusSpendLimit } from "../helpers/rules.mjs";
import { askNumber } from "../helpers/vitals.mjs";
import { boostSummary, focusBoost } from "../helpers/focus-boost.mjs";
import { sizeEffectData } from "../helpers/size-effect.mjs";
import { isBuildLocked, LOCKED_ITEM_TYPES } from "../helpers/levelup.mjs";
import { captureState, levelUpLabelKey } from "../helpers/levelup-view.mjs";
import { openLevelUp } from "../helpers/levelup-app.mjs";
import { openTeamManeuver } from "../helpers/team-maneuver-app.mjs";
import { isRankX, rankXView, setRankX, setRankXInfinite } from "../helpers/rank-x.mjs";
import { rollDisarm } from "../helpers/disarm-run.mjs";
import { openNarratorTools } from "../helpers/narrator-tools-app.mjs";
import { addVillainTag, fillPlotPoints, plotPanel, setPlotPoints, villainOf } from "../helpers/sinister-plot-run.mjs";
import { specialGroups as teamManeuverSpecialGroups } from "../helpers/team-maneuver-view.mjs";
import { specialById } from "../helpers/team-maneuvers-catalog.mjs";
import {
  attackRows,
  attackTab,
  buildSummary,
  conditionRows,
  conditionSummary,
  exhaustionNote,
  defenseRows,
  historyRows,
  poolRows,
  problemText,
} from "../helpers/sheet-data.mjs";

const { ActorSheet } = legacySheets();

const config = () => CONFIG.MARVEL_MULTIVERSE;
const localize = (key) => game.i18n.localize(key);

/** Conjunto de poderes gravado em um poder ("Magic" ou "Magic, Telepathy") -> nome canônico. */
function powerSetOf(item) {
  const raw = String(item.system?.powerSet ?? "").split(",")[0].trim();
  return raw || "Basic";
}

/**
 * Ficha de personagem. Usa a API antiga de janelas (ApplicationV1), que a v13 e a v14 ainda aceitam.
 * Base: sistema de mjording / Rollbones Projects (MIT).
 *
 * @extends {ActorSheet}
 */
export class MarvelMultiverseCharacterSheet extends ActorSheet {
  /** @override */
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["marvel-multiverse", "sheet", "actor"],
      width: 820,
      height: 980,
      tabs: [{ navSelector: ".sheet-tabs", contentSelector: ".sheet-body", initial: "abilities" }],
    });
  }

  /** @override */
  get template() {
    return `systems/mmrpg/templates/actor/actor-${this.actor.type}-sheet.hbs`;
  }

  /* -------------------------------------------- */

  /** @override */
  getData() {
    const context = super.getData();
    const cfg = config();

    // Cópia dos dados já preparados (com Defesa, movimento etc. calculados).
    const actorData = context.data;
    context.system = actorData.system;
    context.flags = actorData.flags;

    this._prepareItems(context);

    // Atributos, para a tabela da ficha.
    context.abilityRows = Object.keys(cfg.abilities).map((key) => {
      const ability = context.system.abilities[key];
      return {
        key,
        label: localize(cfg.abilities[key]),
        letter: localize(cfg.abilities[key]).trim().charAt(0).toUpperCase(),
        value: ability.value,
        defense: ability.defense,
        noncom: ability.noncom,
      };
    });

    // Dano: multiplicador e atributo dos quatro atributos de ataque.
    context.damageRows = cfg.damageAbilities.map((key) => ({
      key,
      label: localize(cfg.abilities[key].replace(/\.long$/, ".abbr")).toUpperCase(),
      name: localize(cfg.abilities[key]),
      multiplier: context.system.abilities[key].damageMultiplier,
      value: context.system.abilities[key].value,
    }));

    // Velocidade: só os tipos de movimento ativos (os básicos e os que algum poder dá).
    const speedLocked = ["half", "zero"].includes(conditionEffects(this.actor.statuses ?? []).speed);
    context.movementRows = Object.entries(context.system.movement ?? {})
      .filter(([, m]) => m.active)
      .map(([key, m]) => {
        const bonus = toInt(m.bonus);
        const auto = toInt(m.auto ?? m.value);
        const tips = [game.i18n.format("MARVEL_MULTIVERSE.Sheet.SpeedAuto", { auto })];
        if (m.source) tips.push(game.i18n.format("MARVEL_MULTIVERSE.Sheet.SpeedSource", { source: m.source }));
        if (bonus) tips.push(game.i18n.format("MARVEL_MULTIVERSE.Sheet.SpeedBonus", { bonus: bonus > 0 ? `+${bonus}` : String(bonus) }));
        tips.push(game.i18n.localize(speedLocked ? "MARVEL_MULTIVERSE.Sheet.SpeedLocked" : "MARVEL_MULTIVERSE.Sheet.SpeedEditHint"));
        return {
          key,
          label: m.label,
          value: m.value,
          noncom: m.noncom,
          showNoncom: m.noncom !== m.value,
          noncomTip: game.i18n.format("MARVEL_MULTIVERSE.Sheet.SpeedNonCombat", { value: m.noncom }),
          auto,
          bonus,
          hasBonus: bonus !== 0,
          source: m.source ?? "",
          locked: speedLocked,
          tip: tips.join("\n"),
        };
      });
    context.movementMany = context.movementRows.length > 4;

    // Listas de escolha.
    context.sizeSelection = Object.fromEntries(Object.entries(cfg.sizes).map(([key, size]) => [key, localize(size.label)]));
    context.teamManeuverTypes = Object.fromEntries(cfg.teamManeuvers.map((m) => [m.type, localize(m.name)]));
    context.teamManeuverLevels = { 1: "1", 2: "2", 3: "3" };
    context.teamManeuverSpecials = teamManeuverSpecialGroups(this.actor.system.teamManeuver?.special);
    context.teamManeuverLocked = !!specialById(this.actor.system.teamManeuver?.special);
    context.elements = Object.fromEntries(Object.entries(cfg.elements).map(([key, el]) => [key, localize(el.name)]));

    context.rollData = context.actor.getRollData();
    context.effects = prepareActiveEffectCategories(this.actor.allApplicableEffects());
    context.effectNotes = effectNotes(context.effects);

    // As barras de Saúde, Foco e Karma aparecem na ficha de personagem e na de NPC.
    context.pools = poolRows(this.actor);
    context.isGM = !!game.user?.isGM;
    context.plotPanel = plotPanel(this.actor);

    // Rank X (Secret Wars): X no lugar do Rank, ∞ na Saúde e no Foco e o quadro dos atributos narrativos.
    context.rankX = rankXView(this.actor);
    context.rankXLists = context.rankX.enabled
      ? [
          { label: localize("MARVEL_MULTIVERSE.RankX.powers"), rows: context.rankX.powers, empty: localize("MARVEL_MULTIVERSE.RankX.emptyPowers") },
          { label: localize("MARVEL_MULTIVERSE.RankX.limitations"), rows: context.rankX.limitations, empty: localize("MARVEL_MULTIVERSE.RankX.emptyLimitations") },
          { label: localize("MARVEL_MULTIVERSE.RankX.items"), rows: context.rankX.items, empty: localize("MARVEL_MULTIVERSE.RankX.emptyItems") },
        ]
      : [];

    context.buildLocked = false;
    // Aba Ataques (e o quadro de ataques do NPC): ataques, dano, custo e o Foco extra.
    context.attackTab = attackTab(this.actor);
    if (this.actor.type === "character") this._prepareAutomation(context);

    return context;
  }

  /**
   * Dados das abas Combate, Condições e Histórico e da barra do Construtor.
   * @param {object} context
   * @protected
   */
  _prepareAutomation(context) {
    const actor = this.actor;
    context.autoHint = game.i18n.format("MARVEL_MULTIVERSE.Sheet.AutoResourcesHint", { mult: battleMultiplier() });
    context.isGM = !!game.user?.isGM;
    context.defenses = defenseRows(actor);
    context.attacks = attackRows(actor);
    context.focusLimitText = game.i18n.format("MARVEL_MULTIVERSE.Combat.FocusLimit", { limit: focusSpendLimit(actor.system.attributes.rank.value) });
    context.exhaustionNote = exhaustionNote(actor);
    context.conditions = conditionRows(actor);
    context.conditionSummary = conditionSummary(actor);
    context.history = historyRows(actor.system.activityLog);

    // Construção travada: Rank, atributos, poderes, traços e tags mudam pelo Construtor (ou pela edição livre).
    const locked = isBuildLocked(actor);
    context.buildLocked = locked;
    const check = buildSummary(actor);
    const notices = check.problems.filter((p) => p.code !== "pointsLeft" && p.level !== "info").length;
    context.levelUp = {
      label: localize(levelUpLabelKey(captureState(actor))),
      checkOk: notices === 0,
      checkText: notices === 0 ? localize("MARVEL_MULTIVERSE.LevelUp.checkOk") : game.i18n.format("MARVEL_MULTIVERSE.LevelUp.checkWarn", { n: notices }),
      checkTip: [localize("MARVEL_MULTIVERSE.LevelUp.checkHint"), ...check.problems.filter((p) => p.level !== "info").map((p) => problemText(p))].join("\n"),
      note: localize(locked ? "MARVEL_MULTIVERSE.LevelUp.lockedNote" : "MARVEL_MULTIVERSE.LevelUp.freeEditOnNote"),
      freeLabel: localize(locked ? "MARVEL_MULTIVERSE.LevelUp.freeEdit" : "MARVEL_MULTIVERSE.LevelUp.freeEditOff"),
      freeHint: localize(locked ? "MARVEL_MULTIVERSE.LevelUp.freeEditHint" : "MARVEL_MULTIVERSE.LevelUp.freeEditOffHint"),
      freeIcon: locked ? "fa-lock-open" : "fa-lock",
    };
  }

  /**
   * A trava da construção barra este item? (Só personagens; o NPC e quem ligou a edição livre passam.)
   * Avisa a pessoa quando barra.
   * @param {string} type
   * @returns {boolean}
   * @protected
   */
  _buildBlocks(type) {
    if (!isBuildLocked(this.actor) || !LOCKED_ITEM_TYPES.includes(type)) return false;
    ui.notifications.warn(localize("MARVEL_MULTIVERSE.Warn.buildLocked"));
    return true;
  }

  /**
   * Barra da janela como a do vídeo de referência: só o menu ⋮ e o fechar. O menu traz o que o Foundry põe na
   * barra (Configurar ficha, Token protótipo...) e, no personagem, o Construtor de Personagem, exportar e importar.
   */
  _getHeaderButtons() {
    const buttons = super._getHeaderButtons?.() ?? [];
    const close = buttons.filter((b) => String(b.class ?? "").split(/\s+/).includes("close"));
    const entries = this.sheetMenuEntries(buttons.filter((b) => !close.includes(b)));
    if (!entries.length) return buttons;
    return [
      {
        label: "",
        class: "mm-sheet-menu",
        icon: "fas fa-ellipsis-vertical",
        onclick: (event) => this._toggleSheetMenu(event, entries),
      },
      ...close,
    ];
  }

  /**
   * As entradas do menu ⋮: as do Foundry primeiro e, no personagem, o Construtor, exportar e importar.
   * @param {Array<{label: string, class?: string, icon?: string, onclick: Function}>} foundryButtons
   */
  sheetMenuEntries(foundryButtons = []) {
    const entries = foundryButtons.map((b) => ({ ...b }));
    // Rank X é só do Narrador: ele liga e desliga pelo menu (personagem ou NPC).
    if (game.user?.isGM && ["character", "npc"].includes(this.actor.type)) {
      const on = isRankX(this.actor);
      entries.push({
        label: localize(on ? "MARVEL_MULTIVERSE.RankX.menuOff" : "MARVEL_MULTIVERSE.RankX.menuOn"),
        class: "mm-rank-x-toggle",
        icon: on ? "fas fa-1" : "fas fa-infinity",
        onclick: () => setRankX(this.actor, !on),
      });
    }
    if (!this.actor.isOwner || this.actor.type !== "character") return entries;
    return [
      ...entries,
      {
        label: localize("MARVEL_MULTIVERSE.LevelUp.menuEntry"),
        class: "mm-open-builder",
        icon: "fas fa-user-plus",
        onclick: () => openLevelUp(this.actor),
      },
      {
        label: localize("MARVEL_MULTIVERSE.Sheet.Export"),
        class: "mm-export-json",
        icon: "fas fa-file-export",
        onclick: () => downloadCharacter(this.actor),
      },
      {
        label: localize("MARVEL_MULTIVERSE.Sheet.Import"),
        class: "mm-import-json",
        icon: "fas fa-file-import",
        onclick: () => importCharacterFromFile(this.actor),
      },
    ];
  }

  /** Abre (ou fecha) a lista do menu ⋮ logo abaixo do botão; um clique fora ou numa entrada fecha. */
  _toggleSheetMenu(event, entries) {
    event?.preventDefault?.();
    const button = event?.currentTarget ?? event?.target?.closest?.(".mm-sheet-menu");
    const app = button?.closest?.(".app, .application, .window-app");
    if (!app || typeof document === "undefined") return;
    const open = app.querySelector(".mm-sheet-menu-list");
    if (open) {
      open.remove();
      return;
    }
    const list = document.createElement("menu");
    list.className = "mm-sheet-menu-list";
    for (const entry of entries) {
      const li = document.createElement("li");
      const item = document.createElement("button");
      item.type = "button";
      item.className = `mm-sheet-menu-item ${entry.class ?? ""}`.trim();
      const icon = document.createElement("i");
      icon.className = entry.icon ?? "fas fa-circle";
      icon.setAttribute("aria-hidden", "true");
      const label = document.createElement("span");
      label.textContent = localize(entry.label ?? "");
      item.append(icon, label);
      item.addEventListener("click", (ev) => {
        ev.preventDefault();
        list.remove();
        entry.onclick?.(ev);
      });
      li.append(item);
      list.append(li);
    }
    const header = app.querySelector(".window-header") ?? app;
    const top = button.offsetTop + button.offsetHeight + 4;
    list.style.top = `${top}px`;
    list.style.right = `${Math.max(4, header.offsetWidth - button.offsetLeft - button.offsetWidth)}px`;
    app.append(list);
    const outside = (ev) => {
      if (list.contains(ev.target) || button.contains(ev.target)) return;
      list.remove();
      document.removeEventListener("pointerdown", outside, true);
    };
    document.addEventListener("pointerdown", outside, true);
  }

  /**
   * Separa os itens do ator por tipo e os poderes por conjunto, na ordem do livro.
   * @param {object} context
   */
  _prepareItems(context) {
    const cfg = config();
    const gear = [];
    const origins = [];
    const occupations = [];
    const weapons = [];
    const traits = [];
    const tags = [];
    const iconic = [];
    const havePowers = context.items.filter((i) => i.type === "power").map((i) => i.name);
    const forms = new Map(FORM_KINDS.map((kind) => [kind, []]));
    const groups = new Map(Object.values(cfg.powersets).map((set) => [set.label, { label: set.label, name: localize(set.name), items: [] }]));

    for (const i of context.items) {
      i.img = itemImage(i);
      switch (i.type) {
        case "origin":
          origins.push(i);
          break;
        case "occupation":
          occupations.push(i);
          break;
        case "item":
          // Um equipamento escrito como item icônico (origem, poderes, restrições) pode virar item icônico.
          i.iconicConvertible = !!(parseIconicDescription(i.system.description) || referencedItem(i.system.description));
          gear.push(i);
          break;
        case "iconic": {
          const info = analyzeIconic(i.system, havePowers);
          i.owner = info.owner;
          i.summary = game.i18n.format(info.owner ? "MARVEL_MULTIVERSE.Iconic.SummaryCost" : "MARVEL_MULTIVERSE.Iconic.Summary", { value: info.value, cost: info.cost });
          iconic.push(i);
          break;
        }
        case "weapon":
          weapons.push(i);
          break;
        case "trait":
          traits.push(i);
          break;
        case "tag":
          tags.push(i);
          break;
        case "form": {
          const kind = forms.has(i.system.kind) ? i.system.kind : "suit";
          i.summary = this._formSummary(i.system);
          forms.get(kind).push(i);
          break;
        }
        case "power": {
          const label = powerSetOf(i);
          if (!groups.has(label)) groups.set(label, { label, name: label, items: [] });
          groups.get(label).items.push(i);
          break;
        }
      }
    }

    context.gear = gear;
    context.iconic = iconic;
    context.origins = origins;
    context.occupations = occupations;
    context.weapons = weapons;
    context.traits = traits;
    context.tags = tags;
    context.powerGroups = [...groups.values()].filter((g) => g.items.length);
    context.formGroups = FORM_KINDS.map((kind) => ({
      kind,
      label: localize(`MARVEL_MULTIVERSE.Form.KindPlural.${kind}`),
      items: forms.get(kind),
    }));
    context.hasForms = context.formGroups.some((g) => g.items.length);
    // Formas ligadas agora (aparecem no cabeçalho): o nome da forma e o do token, se ela trocar.
    context.activeForms = (this.actor?.activeForms ?? []).map((f) => ({ name: f.name, tokenName: f.system.tokenName || "" }));
  }

  /**
   * Resumo de uma linha da forma: o que ela faz com o Rank e se é emprestada.
   * @param {object} system
   * @returns {string}
   * @protected
   */
  _formSummary(system) {
    const parts = [];
    const value = toInt(system.rank?.value);
    if (system.rank?.mode === "set" && value > 0) {
      parts.push(game.i18n.format("MARVEL_MULTIVERSE.Form.RankSet", { value }));
    } else if (system.rank?.mode === "add" && value !== 0) {
      parts.push(game.i18n.format("MARVEL_MULTIVERSE.Form.RankAdd", { value: value > 0 ? `+${value}` : String(value) }));
    }
    if (system.borrowed) parts.push(localize("MARVEL_MULTIVERSE.Form.Borrowed"));
    return parts.join(", ");
  }

  /* -------------------------------------------- */
  /*  Eventos                                     */
  /* -------------------------------------------- */

  /** @override */
  activateListeners(html) {
    super.activateListeners(html);
    const root = rootOf(html);
    linkLabels(root, `mm-${this.appId}`);
    activateByKeyboard(root);

    root.addEventListener("click", (event) => this._onSheetClick(event));
    root.addEventListener("change", (event) => {
      if (event.target.matches?.('select[name="system.size"]')) this._onSizeChange(event);
    });

    // Velocidades: o que se digita vira a diferença para o valor calculado (system.movement.<modo>.bonus).
    for (const el of root.querySelectorAll(".mm-speed-input")) {
      el.addEventListener("change", (event) => {
        event.stopPropagation();
        this._onSpeedChange(event);
      });
    }

    // Campos que só servem à tela (a quantidade, o Foco de um ataque) não gravam nada na ficha.
    for (const el of root.querySelectorAll(".mm-amount, .mm-attack-focus")) {
      el.addEventListener("change", (event) => event.stopPropagation());
    }
    // Foco de um ataque: a linha mostra na hora o dano e o que o Foco faz.
    for (const el of root.querySelectorAll(".mm-attack-focus")) {
      el.addEventListener("input", () => this._onAttackFocusInput(el));
    }

    // Itens podem ser arrastados (para a barra de macros ou para outra ficha).
    if (this.actor.isOwner) {
      for (const li of root.querySelectorAll("li.item")) {
        if (li.classList.contains("mm-item-header")) continue;
        li.setAttribute("draggable", true);
        li.addEventListener("dragstart", (event) => this._onDragStart(event), false);
      }
    }
  }

  /**
   * Quantidade digitada ao lado do botão (ou pergunta, se estiver vazia).
   * @param {HTMLElement} button
   * @param {string} label
   * @returns {Promise<number|null>}
   * @protected
   */
  async _amountFor(button, label) {
    const input = button.closest(".mm-pool")?.querySelector(".mm-amount");
    const typed = Number(input?.value);
    if (Number.isFinite(typed) && typed > 0) {
      input.value = "";
      return Math.trunc(typed);
    }
    const asked = await askNumber({ title: this.actor.name, label, value: 0 });
    return asked && asked > 0 ? Math.trunc(asked) : null;
  }

  /**
   * Botões de Saúde, Foco e Karma da aba Combate.
   * @param {HTMLElement} button
   * @protected
   */
  async _onVitalClick(button) {
    const { action, pool } = button.dataset;
    const actor = this.actor;
    const label = localize("MARVEL_MULTIVERSE.Combat.Amount");
    switch (action) {
      case "damage": {
        const amount = await this._amountFor(button, label);
        if (amount) await actor.applyDamage(amount, "health");
        break;
      }
      case "heal": {
        // Karma ganho: pode passar do padrão (o Narrador deu) e paga Bad Karma antes.
        if (pool === "karma") return actor.awardKarma(1);
        const amount = await this._amountFor(button, label);
        if (amount) await actor.heal(pool, amount);
        break;
      }
      case "spend": {
        if (pool === "karma") return actor.spendKarma(1);
        const amount = await this._amountFor(button, label);
        if (amount) await actor.spendFocus(amount);
        break;
      }
      case "give": {
        // Só o Narrador dá Karma: para este personagem ou para todos os personagens dos jogadores.
        if (!game.user.isGM) return;
        const asked = await askKarmaAward({ name: actor.name });
        if (!asked) return;
        const who = asked.scope === "all" ? [...game.actors].filter((a) => a.type === "character" && a.hasPlayerOwner) : [actor];
        for (const target of who) await target.awardKarma(asked.amount, { reason: asked.reason, announce: true });
        break;
      }
      case "charge":
        return actor.chargeBadKarma(1);
      case "recover":
        return actor.recover(pool);
      case "rest":
        return actor.rest({ restHours: toInt(button.dataset.hours, 1) });
      case "sleep":
        return actor.rest({ sleepHours: toInt(button.dataset.hours, 8) });
      case "restore":
        return actor.restoreAll();
    }
  }

  /**
   * Adiciona à ficha um item do mundo (origem, ocupação, traço, tag ou poder), com o que ele concede.
   * @param {string} id
   * @param {Event} event
   * @param {object} [options]
   * @param {boolean} [options.force]  Passa pela trava da construção (só o Construtor usa)
   * @protected
   */
  async _addWorldItem(id, event, { force = false } = {}) {
    const item = id ? game.items.get(id) : null;
    if (!item) return [];
    return this._onDropItemCreate(item.toObject(), event, { force });
  }

  /**
   * Um só ouvinte de clique para a ficha inteira.
   * @param {MouseEvent} event
   * @protected
   */
  _onSheetClick(event) {
    const target = event.target;
    const pick = (selector) => target.closest?.(selector);

    let el;
    if ((el = pick(".mm-vital"))) {
      event.preventDefault();
      this._onVitalClick(el);
    } else if ((el = pick(".mm-condition-toggle"))) {
      event.preventDefault();
      this.actor.setCondition(el.dataset.condition);
    } else if ((el = pick(".mm-condition-check"))) {
      event.preventDefault();
      this.actor.rollConditionCheck(el.dataset.condition);
    } else if ((el = pick(".mm-condition-level"))) {
      event.preventDefault();
      this.actor.setExhaustion(exhaustionLevel(this.actor.statuses ?? [], this.actor.system.exhaustion) + Number(el.dataset.step || 0));
    } else if ((el = pick(".mm-levelup-check"))) {
      event.preventDefault();
      if (this.actor.isOwner) openLevelUp(this.actor, { step: "review" });
    } else if ((el = pick(".mm-levelup-open"))) {
      event.preventDefault();
      if (this.actor.isOwner) openLevelUp(this.actor);
    } else if ((el = pick(".mm-team-open-sheet"))) {
      event.preventDefault();
      openTeamManeuver({ actor: this.actor });
    } else if ((el = pick(".mm-disarm"))) {
      event.preventDefault();
      if (this.actor.isOwner) rollDisarm(this.actor);
    } else if ((el = pick(".mm-plot-step"))) {
      event.preventDefault();
      setPlotPoints(this.actor, villainOf(this.actor).points + toInt(el.dataset.step));
    } else if ((el = pick(".mm-plot-fill"))) {
      event.preventDefault();
      fillPlotPoints(this.actor);
    } else if ((el = pick(".mm-plot-tag"))) {
      event.preventDefault();
      addVillainTag(this.actor);
    } else if ((el = pick(".mm-plot-open"))) {
      event.preventDefault();
      openNarratorTools({ tab: "plot", actor: this.actor });
    } else if ((el = pick(".mm-rankx-set"))) {
      event.preventDefault();
      if (this.actor.isOwner) setRankXInfinite(this.actor, el.dataset.infinite === "1");
    } else if ((el = pick(".mm-rankx-zero"))) {
      event.preventDefault();
      if (this.actor.isOwner) this.actor.update({ "system.rankX.roundDamage": 0 });
    } else if ((el = pick(".mm-free-edit"))) {
      event.preventDefault();
      if (this.actor.isOwner) this.actor.update({ "system.freeEdit": isBuildLocked(this.actor) });
    } else if ((el = pick(".mm-history-clear"))) {
      event.preventDefault();
      confirmDialog({ title: localize("MARVEL_MULTIVERSE.History.Title"), content: localize("MARVEL_MULTIVERSE.History.ClearConfirm") }).then((ok) => ok && this.actor.clearHistory());
    } else if ((el = pick(".mm-export"))) {
      event.preventDefault();
      downloadCharacter(this.actor);
    } else if ((el = pick(".mm-import"))) {
      event.preventDefault();
      importCharacterFromFile(this.actor);
    } else if ((el = pick(".form-toggle"))) {
      event.preventDefault();
      const id = el.closest(".item")?.dataset.itemId;
      const form = id ? this.actor.items.get(id) : null;
      if (form) this.actor.setFormActive(form, !form.system.active);
    } else if ((el = pick(".iconic-convert"))) {
      event.preventDefault();
      const id = el.closest(".item")?.dataset.itemId;
      this.actor.items.get(id)?.toIconic();
    } else if ((el = pick(".form-duplicate"))) {
      event.preventDefault();
      this._duplicateForm(el.closest(".item")?.dataset.itemId);
    } else if ((el = pick(".item-edit"))) {
      event.preventDefault();
      const id = el.closest(".item")?.dataset.itemId;
      this.actor.items.get(id)?.sheet.render(true);
    } else if ((el = pick(".item-create"))) {
      this._onItemCreate(event, el);
    } else if ((el = pick(".item-delete"))) {
      event.preventDefault();
      const id = el.closest(".item")?.dataset.itemId;
      if (id && !this._buildBlocks(this.actor.items.get(id)?.type)) this.actor.deleteEmbeddedDocuments("Item", [id]);
    } else if ((el = pick(".effect-control"))) {
      const row = el.closest("li");
      const owner = row?.dataset.parentId === this.actor.id ? this.actor : this.actor.items.get(row?.dataset.parentId);
      if (owner) onManageActiveEffect(event, owner, el);
    } else if ((el = pick(".roll-initiative"))) {
      event.preventDefault();
      this.actor.rollInitiative({ createCombatants: true });
    } else if ((el = pick(".mm-attack-use"))) {
      this._onAttackUse(event, el);
    } else if ((el = pick(".rollable"))) {
      this._onRoll(event, el);
    }
  }

  /**
   * Foco digitado num ataque (ou noutro poder de Foco variável): atualiza o dano previsto e a frase do efeito.
   * @param {HTMLInputElement} input
   * @protected
   */
  _onAttackFocusInput(input) {
    const row = input.closest(".mm-attack-row");
    const item = this.actor.items.get(row?.dataset.itemId);
    const boost = item ? focusBoost(item) : null;
    if (!row || !boost) return;
    const min = toInt(input.min);
    const amount = Math.max(min, toInt(input.value));
    const note = row.querySelector(".mm-attack-boost");
    if (note) note.textContent = boostSummary(boost, amount);
    const damage = row.querySelector(".mm-attack-damage");
    if (damage && boost.kind === "damage") {
      const base = toInt(damage.dataset.base) + Math.floor(amount / Math.max(1, toInt(boost.per)));
      damage.textContent = `M × ${toInt(damage.dataset.mult)} + ${base}`;
    }
    row.classList.toggle("-over", toInt(input.value) > toInt(input.max));
  }

  /**
   * Botão Atacar / Usar da aba Ataques: ataque básico (rola o atributo como ataque) ou o item, com o Foco escolhido.
   * Shift + clique pergunta antes o bônus situacional e a NA, como nos outros lugares da ficha.
   * @param {MouseEvent} event
   * @param {HTMLElement} button
   * @protected
   */
  async _onAttackUse(event, button) {
    event.preventDefault();
    const row = button.closest(".mm-attack-row");
    if (!row) return;
    const ask = !!event.shiftKey;
    if (row.dataset.basic) return this.actor.rollAbility(row.dataset.basic, { damageType: "health", ask });
    const item = this.actor.items.get(row.dataset.itemId);
    if (!item) return;
    const input = row.querySelector(".mm-attack-focus");
    const focus = input ? Math.max(toInt(input.min), toInt(input.value)) : undefined;
    button.disabled = true;
    try {
      await item.roll({ ask, focus });
    } finally {
      button.disabled = false;
    }
  }

  /**
   * Troca o tamanho: tira os efeitos de tamanho antigos e cria o do tamanho escolhido.
   * @param {Event} event
   * @protected
   */
  async _onSizeChange(event) {
    event.preventDefault();
    await this._changeSizeEffect(event.target.value);
  }

  /**
   * Velocidade digitada na ficha. A ficha guarda só a diferença para o valor calculado pelas regras, então
   * continua valendo quando a Agilidade, o Patamar ou os poderes mudam. Digitar o valor calculado (ou apagar
   * o campo) volta ao automático.
   * @param {Event} event
   * @protected
   */
  async _onSpeedChange(event) {
    const input = event.currentTarget ?? event.target;
    const key = input?.dataset?.move;
    if (!key || !(key in (this.actor.system.movement ?? {}))) return;
    const auto = toInt(input.dataset.auto);
    const raw = String(input.value ?? "").trim();
    const typed = raw === "" ? auto : Math.max(0, toInt(raw, auto));
    await this.actor.update({ [`system.movement.${key}.bonus`]: typed - auto });
  }

  async _changeSizeEffect(sizeKey) {
    const effects = config().sizeEffects;
    const names = Object.values(effects).map((e) => e.name);
    const old = this.actor.effects.filter(
      (effect) => effect.getFlag("mmrpg", "sizeEffect") || names.includes(effect.name)
    );
    if (old.length) await this.actor.deleteEmbeddedDocuments("ActiveEffect", old.map((e) => e.id));

    const data = sizeEffectData(sizeKey);
    if (!data) return;
    await ActiveEffect.create(data, { parent: this.actor });
  }

  /**
   * Cria um item novo na ficha com os dados do botão (data-type, data-power-set...).
   * @param {Event} event
   * @param {HTMLElement} control
   * @protected
   */
  async _onItemCreate(event, control) {
    event.preventDefault();
    const { type, ...data } = control.dataset;
    if (this._buildBlocks(type)) return null;
    let name = game.i18n.format("MARVEL_MULTIVERSE.NewItem", { type: localize(`TYPES.Item.${type}`) });

    // Forma nova: pergunta o nome, a categoria e o nome do token, e já abre a ficha dela para preencher os valores.
    let asked = null;
    if (type === "form") {
      asked = await askNewForm({ kind: data.kind });
      if (asked === null) return null;
      if (asked) {
        name = asked.name || name;
        data.kind = asked.kind;
        if (asked.tokenName) data.tokenName = asked.tokenName;
      }
    }

    const item = await Item.create({ name, type, system: { ...data } }, { parent: this.actor });
    if (asked && item) item.sheet?.render?.(true);
    return item;
  }

  /**
   * Cópia de uma forma (desligada), para fazer formas parecidas, como as elementais, sem recomeçar.
   * @param {string} id
   * @protected
   */
  async _duplicateForm(id) {
    const source = id ? this.actor.items.get(id) : null;
    if (!source || source.type !== "form") return null;
    const data = source.toObject();
    delete data._id;
    data.name = game.i18n.format("MARVEL_MULTIVERSE.Form.CopyName", { name: source.name });
    data.system.active = false;
    data.system.activatedAt = 0;
    return Item.create(data, { parent: this.actor });
  }

  /* -------------------------------------------- */
  /*  Soltar itens na ficha                       */
  /* -------------------------------------------- */

  /**
   * Cria os itens que uma Origem ou Ocupação concede (traits, tags, poderes).
   *
   * Cada entrada pode trazer os dados completos do item ou só o nome. Só com o nome, o sistema
   * procura um item de mesmo nome e tipo no mundo; se não achar, cria um item vazio com o nome.
   *
   * @param {Array<object|string>} entries
   * @param {"trait"|"tag"|"power"} type
   * @protected
   */
  async _grantItems(entries = [], type, { granted = "" } = {}) {
    const have = new Set(this.actor.items.map((i) => `${i.type}:${i.name.toLowerCase()}`));
    const toCreate = [];

    for (const entry of entries) {
      const data = grantItemData(entry, type, { defaultElement: this.actor.system.defaultElement });
      if (!data) continue;
      const key = `${type}:${data.name.toLowerCase()}`;
      if (have.has(key) && !data.system.multiple) continue;
      have.add(key);
      // O que a origem ou a ocupação dá não gasta escolha de poder nem de traço na construção.
      if (granted) foundry.utils.setProperty(data, "flags.mmrpg.granted", granted);
      toCreate.push(data);
    }

    if (toCreate.length) await this.actor.createEmbeddedDocuments("Item", toCreate);
  }

  /**
   * Item solto na ficha. Origem e Ocupação também criam o que concedem; Big e Small ajustam o tamanho.
   * @override
   */
  async _onDropItemCreate(itemData, event, { force = false } = {}) {
    if (Array.isArray(itemData)) {
      const created = [];
      for (const data of itemData) created.push(await this._onDropItemCreate(data, event, { force }));
      return created.flat();
    }

    if (!force && this._buildBlocks(itemData.type)) return [];

    if (this.actor.items.some((i) => i.type === itemData.type && i.name === itemData.name) && !itemData.system?.multiple) {
      return [];
    }

    if (itemData.type === "power" && itemData.system?.powerSet === "Elemental Control" && !itemData.system.element) {
      itemData.system.element = this.actor.system.defaultElement;
    }

    if (itemData.type === "occupation" || itemData.type === "origin") {
      const granted = itemData.type;
      await this._grantItems(itemData.system?.tags, "tag", { granted });
      await this._grantItems(itemData.system?.traits, "trait", { granted });
      if (itemData.type === "origin") await this._grantItems(itemData.system?.powers, "power", { granted });
    }

    if (itemData.type === "trait") {
      const name = String(itemData.name).toLowerCase();
      const sizes = { big: "big", small: "small" };
      for (const [key, value] of Object.entries(sizes)) {
        const names = [key, localize(config().sizes[key].label).toLowerCase()];
        if (names.includes(name)) await this._changeSizeEffect(value);
      }
    }

    return super._onDropItemCreate(itemData, event);
  }

  /* -------------------------------------------- */
  /*  Rolagens                                    */
  /* -------------------------------------------- */

  /**
   * Clique num elemento rolável: um atributo, um teste fora de combate ou um item.
   * @param {MouseEvent} event
   * @param {HTMLElement} element
   * @protected
   */
  _onRoll(event, element) {
    event.preventDefault();
    const dataset = element.dataset;
    const itemId = element.closest(".item")?.dataset?.itemId ?? dataset.itemId;
    const item = itemId ? this.actor.items.get(itemId) : null;

    // Item sem atributo próprio: mostra o cartão (e rola, se o item pedir).
    if (dataset.rollType === "item") {
      return item?.roll({ ask: !!event.shiftKey });
    }

    // Atributo (teste) ou teste fora de combate.
    if (dataset.ability) {
      return this.actor.rollAbility(dataset.ability, {
        kind: dataset.kind === "noncom" ? "noncom" : "ability",
        ask: !!event.shiftKey,
      });
    }
  }
}
