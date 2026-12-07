/**
 * Janela do Construtor de Personagem (ApplicationV2, que a v13 e a v14 trazem).
 * A classe é criada na primeira vez que se abre, para o sistema carregar mesmo sem essa API.
 */
import {
  addBackgroundSlot,
  adjustAbility,
  hasUserChanges,
  sanitizeDraft,
  setAbility,
  setConcept,
  setExtraPoints,
  setImage,
  setPersonal,
  setRankCap,
  setTargetRank,
  settleSwaps,
  toggleBackground,
  togglePick,
  WIZARD_STEPS,
} from "./levelup.mjs";
import { applyDraft, notifyApplied } from "./levelup-apply.mjs";
import { buildWizardView, captureState, loadWorld } from "./levelup-view.mjs";
import { clearSavedDraft, loadSavedDraft, saveDraft } from "./builder-session.mjs";

const TEMPLATE = "systems/mmrpg/templates/actor/levelup.hbs";

let WizardClass = null;

/** Janelas abertas, uma por personagem. */
const OPEN = new Map();

/** Dados que identificam um controle da janela (botão, campo ou lista), na ordem em que entram no seletor. */
const FOCUS_KEYS = ["action", "kind", "id", "ability", "delta", "step", "rank", "concept", "personal", "view"];

/**
 * Seletor do controle que tem o foco, para devolver o foco a ele depois de redesenhar a janela (sem isso, quem usa o
 * teclado volta ao início da janela a cada escolha). Devolve null quando o controle não se identifica.
 * @param {Element|null} element
 * @returns {string|null}
 */
export function focusSelectorOf(element) {
  const data = element?.dataset;
  if (!data) return null;
  const parts = FOCUS_KEYS.filter((key) => data[key] !== undefined).map((key) => `[data-${key}="${String(data[key]).replace(/["\\]/g, "\\$&")}"]`);
  if (parts.length) return `${String(element.tagName ?? "").toLowerCase()}${parts.join("")}`;
  return element.classList?.contains?.("mm-lu-cap") ? "select.mm-lu-cap" : null;
}

/** Pergunta se pode descartar o rascunho (as escolhas que ainda não foram para a ficha). Sem o DialogV2, deixa descartar. */
async function confirmDiscard(actor) {
  const DialogV2 = foundry.applications?.api?.DialogV2;
  if (typeof DialogV2?.confirm !== "function") return true;
  const answer = await DialogV2.confirm({
    window: { title: game.i18n.localize("MARVEL_MULTIVERSE.LevelUp.discardTitle") },
    content: `<p>${game.i18n.format("MARVEL_MULTIVERSE.LevelUp.discardBody", { name: Handlebars.escapeExpression(actor.name) })}</p>`,
    yes: { label: game.i18n.localize("MARVEL_MULTIVERSE.LevelUp.discardYes"), default: false },
    no: { label: game.i18n.localize("MARVEL_MULTIVERSE.LevelUp.discardNo"), default: true },
    rejectClose: false,
    modal: true,
  });
  return answer === true;
}

function defineWizard() {
  const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

  class LevelUpWizard extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
      classes: ["marvel-multiverse", "mm-levelup"],
      tag: "div",
      window: { icon: "fa-solid fa-user-plus", resizable: true },
      position: { width: 1320, height: 860 },
      actions: {
        goto: LevelUpWizard.onGoto,
        next: LevelUpWizard.onNext,
        back: LevelUpWizard.onBack,
        rank: LevelUpWizard.onRank,
        adjust: LevelUpWizard.onAdjust,
        toggle: LevelUpWizard.onToggle,
        background: LevelUpWizard.onBackground,
        another: LevelUpWizard.onAnother,
        traitsView: LevelUpWizard.onTraitsView,
        extra: LevelUpWizard.onExtra,
        image: LevelUpWizard.onImage,
        finish: LevelUpWizard.onFinish,
        cancel: LevelUpWizard.onCancel,
      },
    };

    static PARTS = { body: { template: TEMPLATE, scrollable: [".mm-lu-scroll", ".mm-lu-sum-scroll"] } };

    constructor(actor, { step, ...options } = {}) {
      super({ id: `mmrpg-levelup-${actor.id}`, ...options });
      this.actor = actor;
      this.snapshot = captureState(actor);
      this.world = loadWorld();
      // O rascunho que ficou guardado da última vez (se ainda tem escolhas) volta, no passo em que a pessoa parou.
      const saved = loadSavedDraft(actor.id);
      const back = sanitizeDraft(this.snapshot, this.world, saved?.draft);
      const resumed = back.restored && hasUserChanges(this.snapshot, this.world, back.draft);
      this.draft = back.draft;
      // Aberto pela Conferência (passo Revisão) e sem rascunho guardado: confere o Rank de agora, sem subir de Rank sozinho.
      if (!resumed && step === "review") this.draft = setTargetRank(this.snapshot, this.draft, this.snapshot.rank);
      this.session = { restored: resumed, dropped: resumed ? back.dropped : 0 };
      if (saved && !resumed) clearSavedDraft(actor.id);
      // Um passo pedido de fora (por exemplo, o botão "completar" da ficha) vale mais do que o passo em que a pessoa parou.
      this.step = WIZARD_STEPS.includes(step) ? step : resumed && WIZARD_STEPS.includes(saved?.step) ? saved.step : "concept";
      this.busy = false;
      this.discarded = false;
      /** Filtros das listas (busca, conjunto, "só disponíveis"), por lista: sobrevivem a cada redesenho da janela. */
      this.filters = {};
      /** Qual lista o passo "Traços e tags" mostra: "traits" ou "tags". */
      this.traitsView = "traits";
    }

    get title() {
      return game.i18n.format("MARVEL_MULTIVERSE.LevelUp.title", { name: this.actor.name });
    }

    async _prepareContext() {
      // O que passou do orçamento sai das escolhas de poder que sobram (fica no rascunho, para gravar igual ao que se vê).
      this.draft = settleSwaps(this.snapshot, this.world, this.draft);
      const view = buildWizardView({ state: this.snapshot, world: this.world, draft: this.draft, step: this.step, session: this.session, ui: { traitsView: this.traitsView } });
      // O aviso "rascunho retomado" aparece uma vez só: na primeira vez que a janela se desenha.
      this.session = { restored: false, dropped: 0 };
      return view;
    }

    /**
     * Guarda o rascunho neste navegador (ou apaga o guardado, se ele voltou a ser igual à ficha). É o que faz o Construtor
     * retomar de onde parou depois de fechar a janela, recarregar o Foundry ou cair a conexão.
     */
    async _persist() {
      if (this.discarded) return;
      if (this.hasUnsavedChanges) await saveDraft(this.actor.id, { draft: this.draft, step: this.step });
      else await clearSavedDraft(this.actor.id);
    }

    /** O rascunho tem escolhas que ainda não foram para a ficha? */
    get hasUnsavedChanges() {
      return hasUserChanges(this.snapshot, this.world, this.draft);
    }

    /**
     * Fechar pelo X ou pela tecla Esc guarda o rascunho (nada se perde: a próxima abertura continua de onde parou).
     * Quem quer jogar o rascunho fora usa o Cancelar, que pergunta antes. Concluir e Cancelar fecham com `force`.
     * @override
     */
    async close(options = {}) {
      if (!options.force && !this.busy) {
        const keep = this.hasUnsavedChanges;
        await this._persist();
        if (keep) ui.notifications.info(game.i18n.localize("MARVEL_MULTIVERSE.LevelUp.draftSaved"));
      }
      return super.close(options);
    }

    /** Antes de redesenhar, anota qual controle tem o foco. */
    async _preRender(context, options) {
      await super._preRender?.(context, options);
      this._focusSelector = focusSelectorOf(this.element?.querySelector?.(":focus"));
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
      // Texto livre (nome, conceito, dados pessoais): vai para o rascunho a cada tecla e ao sair do campo, sem redesenhar a
      // janela (redesenhar tiraria o foco do campo). Assim um clique em outro botão nunca perde o que foi digitado.
      for (const input of root.querySelectorAll("[data-concept]")) {
        const save = () => {
          this.draft = setConcept(this.draft, input.dataset.concept, input.value);
          const label = root.querySelector(".mm-lu-sum-name");
          if (label && input.dataset.concept === "name") label.textContent = this.draft.name;
        };
        input.addEventListener("input", save);
        input.addEventListener("change", save);
        // Ao sair do campo o rascunho vai para o navegador (recarregar o Foundry não fecha a janela, então não passa por `close`).
        input.addEventListener("change", () => this._persist());
      }
      for (const input of root.querySelectorAll("[data-personal]")) {
        const isList = input.tagName === "SELECT";
        const save = () => {
          this.draft = setPersonal(this.draft, input.dataset.personal, input.value);
          const label = root.querySelector(".mm-lu-sum-real");
          if (label && input.dataset.personal === "realname") label.textContent = this.draft.personal.realname;
        };
        if (!isList) input.addEventListener("input", save);
        input.addEventListener("change", () => {
          save();
          if (isList) this.render();
          else this._persist();
        });
      }
      for (const select of root.querySelectorAll("select.mm-lu-cap")) {
        select.addEventListener("change", () => {
          this.draft = setRankCap(this.snapshot, this.draft, select.value);
          this.render();
        });
      }
      this._bindFilters(root);
      this._restoreFocus(root);
      this._persist();
    }

    /** Devolve o foco ao controle que o tinha antes do redesenho (sem rolar a lista). */
    _restoreFocus(root) {
      const selector = this._focusSelector;
      this._focusSelector = null;
      if (!selector) return;
      const target = root.querySelector?.(selector);
      if (target && !target.disabled) target.focus?.({ preventScroll: true });
    }

    /**
     * Busca, conjunto e "só disponíveis" filtram cada lista sem redesenhar a janela (e voltam como estavam depois
     * de cada clique). Cada lista é um `.mm-lu-list-block` com o próprio `data-scope`.
     */
    _bindFilters(root) {
      for (const block of root.querySelectorAll(".mm-lu-list-block")) {
        const search = block.querySelector(".mm-lu-search");
        if (!search) continue;
        const scope = block.dataset.scope ?? "list";
        const saved = (this.filters[scope] ??= { text: "", set: "", only: false });
        const set = block.querySelector(".mm-lu-set-filter");
        const only = block.querySelector(".mm-lu-only-ok");
        search.value = saved.text;
        if (set) set.value = saved.set;
        if (only) only.checked = saved.only;

        const apply = () => {
          const filter = { text: search.value.trim().toLowerCase(), set: set?.value ?? "", only: !!only?.checked };
          this.filters[scope] = filter;
          const groups = block.querySelectorAll(".mm-lu-group");
          const scopes = groups.length ? [...groups] : [block];
          for (const group of scopes) {
            let shown = 0;
            for (const row of group.querySelectorAll(".mm-lu-card")) {
              const hide =
                (filter.set && group.dataset.set && group.dataset.set !== filter.set) ||
                (filter.text && !row.dataset.search.includes(filter.text)) ||
                (filter.only && row.dataset.status !== "ok" && row.dataset.status !== "picked");
              row.hidden = !!hide;
              if (!hide) shown += 1;
            }
            if (group !== block) group.hidden = shown === 0;
          }
        };
        search.addEventListener("input", apply);
        set?.addEventListener("change", apply);
        only?.addEventListener("change", apply);
        apply();
      }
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
      this.draft = setTargetRank(this.snapshot, this.draft, Number(target.dataset.rank));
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

    static onBackground(event, target) {
      this.draft = toggleBackground(this.snapshot, this.world, this.draft, target.dataset.kind, target.dataset.id);
      this.render();
    }

    /** "Outra origem" / "Outra ocupação": escolhe o traço que abre mais um lugar. */
    static onAnother(event, target) {
      this.draft = addBackgroundSlot(this.world, this.draft, target.dataset.kind);
      this.render();
    }

    /** Passo "Traços e tags": mostra a lista de traços ou a de tags. */
    static onTraitsView(event, target) {
      this.traitsView = target.dataset.view === "tags" ? "tags" : "traits";
      this.render();
    }

    static onExtra(event, target) {
      this.draft = setExtraPoints(this.draft, Number(this.draft.extraPoints ?? 0) + Number(target.dataset.delta));
      this.render();
    }

    /** Escolher outra imagem do personagem (o seletor de arquivos do próprio Foundry). */
    static onImage() {
      const Picker = foundry.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
      if (!Picker) {
        ui.notifications.warn(game.i18n.localize("MARVEL_MULTIVERSE.LevelUp.noPicker"));
        return;
      }
      new Picker({
        type: "image",
        current: this.draft.img || this.snapshot.img,
        callback: (path) => {
          this.draft = setImage(this.draft, path);
          this.render();
        },
      }).render(true);
    }

    /** Cancelar: descarta o rascunho (com confirmação, se há escolhas) e fecha. */
    static async onCancel() {
      if (this.hasUnsavedChanges && !(await confirmDiscard(this.actor))) return;
      this.discarded = true;
      await clearSavedDraft(this.actor.id);
      await this.close({ force: true });
    }

    static async onFinish() {
      if (this.busy) return;
      this.busy = true;
      try {
        const result = await applyDraft(this.actor, this.snapshot, this.world, this.draft);
        notifyApplied(result);
        this.discarded = true;
        await clearSavedDraft(this.actor.id);
        await this.close({ force: true });
      } catch (error) {
        console.error("mmrpg | falha ao concluir o construtor", error);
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
 * Abre o Construtor para um personagem (ou traz a janela que já está aberta para a frente).
 * @param {Actor} actor
 * @param {object} [options]
 * @param {string} [options.step]   Passo em que abrir (padrão: o primeiro); numa janela já aberta, vai para esse passo
 * @returns {Promise<object|null>}
 */
export async function openLevelUp(actor, { step } = {}) {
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
    if (step && WIZARD_STEPS.includes(step)) {
      existing.step = step;
      existing.render();
    }
    existing.bringToFront?.();
    return existing;
  }
  try {
    WizardClass ??= defineWizard();
    const app = new WizardClass(actor, { step });
    OPEN.set(actor.id, app);
    await app.render({ force: true });
    return app;
  } catch (error) {
    // Sem isso, um erro aqui some calado (o botão "Criar personagem" não faz nada).
    console.error("mmrpg | o Construtor não abriu", error);
    ui.notifications.error(game.i18n.format("MARVEL_MULTIVERSE.Warn.windowFailed", { error: error?.message ?? String(error) }));
    OPEN.delete(actor.id);
    return null;
  }
}
