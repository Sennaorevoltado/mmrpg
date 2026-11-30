/**
 * Janela do assistente de construção (ApplicationV2, que a v13 e a v14 trazem).
 * A classe é criada na primeira vez que se abre, para o sistema carregar mesmo sem essa API.
 */
import { adjustAbility, newDraft, setAbility, setBackground, setTargetRank, togglePick, WIZARD_STEPS } from "./levelup.mjs";
import { applyDraft, notifyApplied } from "./levelup-apply.mjs";
import { buildWizardView, captureState, loadWorld } from "./levelup-view.mjs";

const TEMPLATE = "systems/mmrpg/templates/actor/levelup.hbs";

let WizardClass = null;

/** Janelas abertas, uma por personagem. */
const OPEN = new Map();

function defineWizard() {
  const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

  class LevelUpWizard extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
      classes: ["marvel-multiverse", "mm-levelup"],
      tag: "div",
      window: { icon: "fa-solid fa-arrow-up", resizable: true },
      position: { width: 640, height: 760 },
      actions: {
        goto: LevelUpWizard.onGoto,
        next: LevelUpWizard.onNext,
        back: LevelUpWizard.onBack,
        rank: LevelUpWizard.onRank,
        adjust: LevelUpWizard.onAdjust,
        toggle: LevelUpWizard.onToggle,
        finish: LevelUpWizard.onFinish,
        cancel: LevelUpWizard.onCancel,
      },
    };

    static PARTS = { body: { template: TEMPLATE, scrollable: [".mm-lu-scroll"] } };

    constructor(actor, options = {}) {
      super({ id: `mmrpg-levelup-${actor.id}`, ...options });
      this.actor = actor;
      this.state = captureState(actor);
      this.world = loadWorld();
      this.draft = newDraft(this.state);
      this.step = "rank";
      this.busy = false;
      /** Filtros da lista de poderes: sobrevivem a cada redesenho da janela. */
      this.filter = { text: "", set: "", only: false };
    }

    get title() {
      return game.i18n.format("MARVEL_MULTIVERSE.LevelUp.title", { name: this.actor.name });
    }

    async _prepareContext() {
      return buildWizardView({ state: this.state, world: this.world, draft: this.draft, step: this.step });
    }

    /** Campos de digitar e filtros: não podem recriar a janela a cada tecla. */
    _onRender() {
      const root = this.element;
      for (const input of root.querySelectorAll("input.mm-lu-ability")) {
        input.addEventListener("change", () => {
          this.draft = setAbility(this.draft, input.dataset.ability, input.value);
          this.render();
        });
      }
      for (const select of root.querySelectorAll("select.mm-lu-bg")) {
        select.addEventListener("change", () => {
          this.draft = setBackground(this.draft, select.dataset.kind, select.value);
          this.render();
        });
      }
      this._bindFilters(root);
    }

    /** Busca, conjunto e "só disponíveis" filtram a lista sem redesenhar a janela (e voltam como estavam depois de cada clique). */
    _bindFilters(root) {
      const search = root.querySelector(".mm-lu-search");
      if (!search) return;
      const set = root.querySelector(".mm-lu-set-filter");
      const only = root.querySelector(".mm-lu-only-ok");
      search.value = this.filter.text;
      if (set) set.value = this.filter.set;
      if (only) only.checked = this.filter.only;

      const apply = () => {
        this.filter = { text: search.value.trim().toLowerCase(), set: set?.value ?? "", only: !!only?.checked };
        const { text, set: label, only: available } = this.filter;
        for (const group of root.querySelectorAll(".mm-lu-group")) {
          let shown = 0;
          for (const row of group.querySelectorAll(".mm-lu-row")) {
            const hide = (label && group.dataset.set !== label) || (text && !row.dataset.search.includes(text)) || (available && row.dataset.status !== "ok" && row.dataset.status !== "picked");
            row.hidden = !!hide;
            if (!hide) shown += 1;
          }
          group.hidden = shown === 0;
        }
      };
      search.addEventListener("input", apply);
      set?.addEventListener("change", apply);
      only?.addEventListener("change", apply);
      apply();
    }

    /* ---------------- ações ---------------- */

    static onGoto(event, target) {
      if (WIZARD_STEPS.includes(target.dataset.step)) {
        this.step = target.dataset.step;
        this.render();
      }
    }

    static onNext() {
      const index = WIZARD_STEPS.indexOf(this.step);
      this.step = WIZARD_STEPS[Math.min(WIZARD_STEPS.length - 1, index + 1)];
      this.render();
    }

    static onBack() {
      const index = WIZARD_STEPS.indexOf(this.step);
      this.step = WIZARD_STEPS[Math.max(0, index - 1)];
      this.render();
    }

    static onRank(event, target) {
      this.draft = setTargetRank(this.state, this.draft, Number(target.dataset.rank));
      this.render();
    }

    static onAdjust(event, target) {
      this.draft = adjustAbility(this.draft, target.dataset.ability, Number(target.dataset.delta));
      this.render();
    }

    static onToggle(event, target) {
      this.draft = togglePick(this.draft, target.dataset.kind, target.dataset.id);
      this.render();
    }

    static onCancel() {
      this.close();
    }

    static async onFinish() {
      if (this.busy) return;
      this.busy = true;
      try {
        const result = await applyDraft(this.actor, this.state, this.world, this.draft);
        notifyApplied(result);
        await this.close();
      } catch (error) {
        console.error("mmrpg | falha ao confirmar o assistente", error);
        ui.notifications.error(game.i18n.format("MARVEL_MULTIVERSE.Warn.chatActionFailed", { error: error?.message ?? String(error) }));
        this.busy = false;
      }
    }

    async _onClose(options) {
      OPEN.delete(this.actor.id);
      return super._onClose?.(options);
    }
  }

  return LevelUpWizard;
}

/**
 * Abre o assistente para um personagem (ou traz a janela que já está aberta para a frente).
 * @param {Actor} actor
 * @returns {Promise<object|null>}
 */
export async function openLevelUp(actor) {
  if (!actor?.isOwner) {
    ui.notifications.warn(game.i18n.localize("MARVEL_MULTIVERSE.LevelUp.notOwner"));
    return null;
  }
  if (!foundry.applications?.api?.ApplicationV2 || !foundry.applications?.api?.HandlebarsApplicationMixin) {
    ui.notifications.warn(game.i18n.localize("MARVEL_MULTIVERSE.LevelUp.noApi"));
    return null;
  }
  const existing = OPEN.get(actor.id);
  if (existing) {
    existing.bringToFront?.();
    return existing;
  }
  WizardClass ??= defineWizard();
  const app = new WizardClass(actor);
  OPEN.set(actor.id, app);
  await app.render({ force: true });
  return app;
}
