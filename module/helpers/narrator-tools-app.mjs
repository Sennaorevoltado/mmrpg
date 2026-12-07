/**
 * Janela "Ferramentas do Narrador" (ApplicationV2, que a v13 e a v14 trazem): Trama Sinistra, Capangas e Grande Luta.
 * A classe é criada na primeira vez que se abre, para o sistema carregar mesmo sem essa API. Só o Narrador abre.
 */
import { advanceBigFight, applyAreaDamage, beginBigFight, createGroup, endBigFight, groupAttack, swapBigFightFirst } from "./big-fight-run.mjs";
import { changeDraftRank, createHenchman, henchmanDraft, henchmanSummaryHtml, henchmanView, readHenchmanForm } from "./henchmen-run.mjs";
import { buildNarratorView, normalizeTab, villainIdFor } from "./narrator-tools-view.mjs";
import { addVillainTag, fillPlotPoints, setPlotPoints, setPlotTeam, spendPlot, villainOf } from "./sinister-plot-run.mjs";
import { toInt } from "./rules.mjs";
import { createRankX } from "./rank-x.mjs";

const TEMPLATE = "systems/mmrpg/templates/apps/narrator-tools.hbs";
const NS = "MARVEL_MULTIVERSE.NarratorTools";

let AppClass = null;
let OPEN = null;

/** Lista de ids marcados num grupo de caixas da janela. */
function checkedIds(root, name) {
  return [...(root?.querySelectorAll?.(`input[name="${name}"]`) ?? [])].filter((el) => el.checked).map((el) => el.value);
}

function defineApp() {
  const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

  class NarratorToolsApp extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
      id: "mmrpg-narrator-tools",
      classes: ["marvel-multiverse", "mm-narrator-tools"],
      tag: "div",
      window: { icon: "fa-solid fa-mask", resizable: true },
      position: { width: 620, height: 720 },
      actions: {
        switchTab: NarratorToolsApp.onTab,
        openSheet: NarratorToolsApp.onOpenSheet,
        plotStep: NarratorToolsApp.onPlotStep,
        plotFill: NarratorToolsApp.onPlotFill,
        plotSpend: NarratorToolsApp.onPlotSpend,
        plotTag: NarratorToolsApp.onPlotTag,
        henchDefaults: NarratorToolsApp.onHenchDefaults,
        henchCreate: NarratorToolsApp.onHenchCreate,
        fightStart: NarratorToolsApp.onFightStart,
        fightNext: NarratorToolsApp.onFightNext,
        fightSwap: NarratorToolsApp.onFightSwap,
        fightEnd: NarratorToolsApp.onFightEnd,
        groupCreate: NarratorToolsApp.onGroupCreate,
        groupArea: NarratorToolsApp.onGroupArea,
        groupAttack: NarratorToolsApp.onGroupAttack,
        rankxCreate: NarratorToolsApp.onRankXCreate,
      },
    };

    static PARTS = { body: { template: TEMPLATE, scrollable: [".mm-nt-scroll"] } };

    constructor({ tab = "plot", villainId = "" } = {}, options = {}) {
      super(options);
      this.choices = {
        tab: normalizeTab(tab),
        plot: { villainId, pooled: true, pool: "health", condition: "", target: "" },
        henchman: henchmanDraft(),
        fight: { heroes: null, foes: null, source: "" },
        rankx: { name: "", originId: "" },
      };
      this.busy = false;
      this._hooks = [];
    }

    get title() {
      return game.i18n.localize(`${NS}.title`);
    }

    async _prepareContext() {
      return buildNarratorView(this.choices);
    }

    /** Escolhas que não pedem ação: guardam o estado (e redesenham quando muda o que a janela mostra). */
    _onRender() {
      const root = this.element;
      const on = (selector, type, fn) => root.querySelector(selector)?.addEventListener(type, fn);
      const plot = this.choices.plot;

      on('select[name="plot.villain"]', "change", (event) => {
        plot.villainId = event.target.value;
        plot.condition = "";
        this.render();
      });
      on('input[name="plot.pooled"]', "change", (event) => {
        plot.pooled = !!event.target.checked;
        this.render();
      });
      on('select[name="plot.pool"]', "change", (event) => (plot.pool = event.target.value));
      on('select[name="plot.condition"]', "change", (event) => (plot.condition = event.target.value));
      on('select[name="plot.target"]', "change", (event) => (plot.target = event.target.value));
      on('input[name="plot.team"]', "change", async (event) => {
        const actor = this._villain();
        if (actor) await setPlotTeam(actor, event.target.value);
      });

      // Capanga: o resumo acompanha o que se digita; trocar o Rank traz os atributos padrão do Rank novo.
      const hench = root.querySelector(".mm-nt-hench");
      if (hench) {
        hench.addEventListener("input", (event) => {
          if (event.target.name === "hench.rank") return;
          this.choices.henchman = readHenchmanForm(hench);
          const box = hench.querySelector(".mm-nt-summary");
          if (box) box.innerHTML = henchmanSummaryHtml(henchmanView(this.choices.henchman));
        });
        on('select[name="hench.rank"]', "change", (event) => {
          this.choices.henchman = changeDraftRank(readHenchmanForm(hench), event.target.value);
          this.render();
        });
      }

      // Grande Luta: quem está marcado para a próxima luta e o NPC que vira grupo.
      const fight = root.querySelector(".mm-nt-fight");
      if (fight) {
        fight.addEventListener("change", (event) => {
          const name = event.target.name;
          if (name === "fight.hero") this.choices.fight.heroes = checkedIds(fight, "fight.hero");
          else if (name === "fight.foe") this.choices.fight.foes = checkedIds(fight, "fight.foe");
          else if (name === "fight.source") this.choices.fight.source = event.target.value;
        });
      }

      if (this._hooks.length) return;
      const refresh = foundry.utils?.debounce ? foundry.utils.debounce(() => this.render(), 150) : () => this.render();
      this._hooks.push(
        ["updateActor", refresh],
        ["createActor", refresh],
        ["deleteActor", refresh],
        ["createItem", refresh],
        ["deleteItem", refresh],
        ["createActiveEffect", refresh],
        ["deleteActiveEffect", refresh],
        ["mmrpgBigFight", refresh]
      );
      for (const [name, fn] of this._hooks) Hooks.on(name, fn);
    }

    async _onClose(options) {
      for (const [name, fn] of this._hooks) Hooks.off(name, fn);
      this._hooks = [];
      if (OPEN === this) OPEN = null;
      return super._onClose?.(options);
    }

    /** O vilão escolhido na aba da Trama Sinistra. */
    _villain() {
      const view = buildNarratorView({ ...this.choices, tab: "plot" });
      return game.actors?.get(view.plot?.selected?.id) ?? null;
    }

    /** Roda uma ação uma vez só (cliques repetidos esperam a primeira acabar). */
    async _run(fn) {
      if (this.busy) return null;
      this.busy = true;
      try {
        return await fn();
      } catch (error) {
        console.error("mmrpg | ferramentas do Narrador", error);
        ui.notifications.error(game.i18n.format("MARVEL_MULTIVERSE.Warn.chatActionFailed", { error: error?.message ?? String(error) }));
        return null;
      } finally {
        this.busy = false;
        this.render();
      }
    }

    /* ---------------- ações ---------------- */

    static onTab(event, target) {
      if (this.choices.tab === "henchmen") {
        const hench = this.element.querySelector(".mm-nt-hench");
        if (hench) this.choices.henchman = readHenchmanForm(hench);
      }
      if (this.choices.tab === "rankx") {
        const box = this.element.querySelector(".mm-nt-rankx");
        this.choices.rankx.name = box?.querySelector('input[name="rankx.name"]')?.value ?? this.choices.rankx.name;
        this.choices.rankx.originId = box?.querySelector('select[name="rankx.origin"]')?.value ?? this.choices.rankx.originId;
      }
      this.choices.tab = normalizeTab(target.dataset.ntTab);
      this.render();
    }

    static onOpenSheet(event, target) {
      game.actors?.get(target.dataset.actorId)?.sheet?.render(true);
    }

    static onPlotStep(event, target) {
      const actor = this._villain();
      if (!actor) return null;
      return this._run(() => setPlotPoints(actor, villainOf(actor).points + toInt(target.dataset.step)));
    }

    static onPlotFill() {
      const actor = this._villain();
      if (!actor) return null;
      return this._run(() => fillPlotPoints(actor));
    }

    static onPlotSpend(event, target) {
      const actor = this._villain();
      if (!actor) return null;
      const { pooled, pool, condition, target: heroId } = this.choices.plot;
      const hero = heroId ? game.actors?.get(heroId) : null;
      return this._run(() => spendPlot(actor, target.dataset.effect, { pooled, pool, condition, target: hero }));
    }

    static onPlotTag() {
      const id = this.element.querySelector('select[name="plot.mark"]')?.value;
      const actor = id ? game.actors?.get(id) : null;
      if (!actor) return null;
      this.choices.plot.villainId = actor.id;
      return this._run(() => addVillainTag(actor));
    }

    static onHenchDefaults() {
      const hench = this.element.querySelector(".mm-nt-hench");
      const draft = hench ? readHenchmanForm(hench) : this.choices.henchman;
      this.choices.henchman = { ...draft, abilities: henchmanDraft(draft.rank).abilities };
      this.render();
    }

    static onHenchCreate() {
      const hench = this.element.querySelector(".mm-nt-hench");
      const draft = hench ? readHenchmanForm(hench) : this.choices.henchman;
      this.choices.henchman = draft;
      return this._run(async () => {
        const created = await createHenchman(draft);
        if (created) this.choices.henchman = henchmanDraft(draft.rank);
        return created;
      });
    }

    /** Cria a ficha de Rank X do formulário, abre a ficha e limpa o nome. */
    static onRankXCreate() {
      const box = this.element.querySelector(".mm-nt-rankx");
      const draft = this.choices.rankx;
      draft.name = box?.querySelector('input[name="rankx.name"]')?.value ?? draft.name;
      draft.originId = box?.querySelector('select[name="rankx.origin"]')?.value ?? draft.originId;
      return this._run(async () => {
        const actor = await createRankX(draft);
        ui.notifications.info(game.i18n.format("MARVEL_MULTIVERSE.RankX.toolCreated", { name: actor.name }));
        draft.name = "";
        actor.sheet?.render(true);
        return actor;
      });
    }

    static onFightStart() {
      const fight = this.element.querySelector(".mm-nt-fight");
      const heroes = checkedIds(fight, "fight.hero").map((id) => game.actors?.get(id)).filter(Boolean);
      const foes = checkedIds(fight, "fight.foe").map((id) => game.actors?.get(id)).filter(Boolean);
      return this._run(() => beginBigFight({ heroes, foes }));
    }

    static onFightNext() {
      return this._run(() => advanceBigFight());
    }

    static onFightSwap() {
      return this._run(() => swapBigFightFirst());
    }

    static onFightEnd() {
      return this._run(() => endBigFight());
    }

    static onGroupCreate() {
      const root = this.element;
      const source = game.actors?.get(root.querySelector('select[name="fight.source"]')?.value);
      const count = root.querySelector('input[name="fight.count"]')?.value;
      const name = root.querySelector('input[name="fight.groupName"]')?.value ?? "";
      return this._run(() => createGroup(source, { count, name }));
    }

    static onGroupArea(event, target) {
      const box = target.closest("[data-group-id]");
      const group = game.actors?.get(box?.dataset.groupId);
      const damage = box?.querySelector('input[name="area.damage"]')?.value;
      const targets = box?.querySelector('input[name="area.targets"]')?.value;
      return this._run(() => applyAreaDamage(group, { damage, targets }));
    }

    static onGroupAttack(event, target) {
      const box = target.closest("[data-group-id]");
      const group = game.actors?.get(box?.dataset.groupId);
      const ability = box?.querySelector('select[name="attack.ability"]')?.value;
      const costEach = box?.querySelector('input[name="attack.cost"]')?.value;
      const attackers = box?.querySelector('input[name="attack.attackers"]')?.value;
      return this._run(() => groupAttack(group, { ability, costEach, attackers: attackers === "" ? undefined : attackers }));
    }
  }

  return NarratorToolsApp;
}

/**
 * Abre as Ferramentas do Narrador (só o Narrador).
 * @param {object} [input]
 * @param {"plot"|"henchmen"|"fight"} [input.tab]
 * @param {Actor} [input.actor]   Vilão que a aba da Trama Sinistra já mostra escolhido
 * @returns {Promise<object|null>}
 */
export async function openNarratorTools({ tab = "plot", actor = null } = {}) {
  if (!game.user?.isGM) {
    ui.notifications.warn(game.i18n.localize(`${NS}.gmOnly`));
    return null;
  }
  if (!foundry.applications?.api?.ApplicationV2 || !foundry.applications?.api?.HandlebarsApplicationMixin) {
    ui.notifications.warn(game.i18n.localize("MARVEL_MULTIVERSE.LevelUp.noApi"));
    return null;
  }
  const villainId = actor ? villainIdFor(actor) : "";
  if (OPEN) {
    OPEN.choices.tab = normalizeTab(tab);
    if (villainId) OPEN.choices.plot.villainId = villainId;
    OPEN.render({ force: true });
    OPEN.bringToFront?.();
    return OPEN;
  }
  try {
    AppClass ??= defineApp();
    OPEN = new AppClass({ tab, villainId });
    await OPEN.render({ force: true });
    return OPEN;
  } catch (error) {
    // Sem isso, um erro aqui some calado (o clique no botão não mostra nada).
    console.error("mmrpg | ferramentas do Narrador não abriram", error);
    ui.notifications.error(game.i18n.format("MARVEL_MULTIVERSE.Warn.windowFailed", { error: error?.message ?? String(error) }));
    OPEN = null;
    return null;
  }
}

/** Botão "Ferramentas do Narrador" no topo da aba Personagens (só o Narrador vê). */
export function addNarratorToolsButton(app, html, rootOf) {
  if (!game.user?.isGM) return;
  const root = rootOf(html);
  if (!root?.querySelector || root.querySelector(".mmrpg-narrator-tools")) return;
  const button = document.createElement("button");
  button.type = "button";
  button.classList.add("mmrpg-narrator-tools");
  button.innerHTML = `<i class="fa-solid fa-mask"></i> ${Handlebars.escapeExpression(game.i18n.localize(`${NS}.button`))}`;
  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    openNarratorTools();
  });
  const target = root.querySelector(".header-actions") ?? root.querySelector(".directory-header .action-buttons") ?? root.querySelector("header");
  if (target) target.append(button);
  else root.prepend(button);
}
