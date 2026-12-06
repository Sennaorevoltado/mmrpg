/**
 * Janela da manobra de equipe (ApplicationV2, que a v13 e a v14 trazem).
 * A classe é criada na primeira vez que se abre, para o sistema carregar mesmo sem essa API.
 *
 * A janela tem dois modos: rascunho (quem vai chamar a equipe escolhe tipo e nível e aperta "Reunir a equipe")
 * e reunião (ligada a uma mensagem do chat; todos os jogadores veem a mesma lista e o Narrador aplica as mudanças).
 */
import { buildManeuverView } from "./team-maneuver-view.mjs";
import { findOpenGathering, postGathering, requestOp, stateOf } from "./team-maneuver-run.mjs";
import { normalizeLevel, normalizeType } from "./team-maneuver.mjs";
import { normalizeSpecial, specialById } from "./team-maneuvers-catalog.mjs";

const TEMPLATE = "systems/mmrpg/templates/apps/team-maneuver.hbs";

let AppClass = null;

/** Janelas abertas: uma por mensagem de reunião, ou uma por personagem enquanto é rascunho. */
const OPEN = new Map();

const keyFor = ({ messageId, actor }) => (messageId ? `m:${messageId}` : `a:${actor?.id}`);

function defineApp() {
  const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

  class TeamManeuverApp extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
      classes: ["marvel-multiverse", "mm-team-maneuver"],
      tag: "div",
      window: { icon: "fa-solid fa-people-group", resizable: true },
      position: { width: 560, height: "auto" },
      actions: {
        gather: TeamManeuverApp.onGather,
        join: TeamManeuverApp.onJoin,
        remove: TeamManeuverApp.onRemove,
        activate: TeamManeuverApp.onActivate,
        cancel: TeamManeuverApp.onCancel,
        dismiss: TeamManeuverApp.onDismiss,
      },
    };

    static PARTS = { body: { template: TEMPLATE, scrollable: [".mm-tm-scroll"] } };

    constructor({ actor, messageId = null, draft = null }, options = {}) {
      super({ id: `mmrpg-team-${messageId ?? actor?.id}`, ...options });
      this.actor = actor;
      this.messageId = messageId;
      const saved = actor?.system?.teamManeuver ?? {};
      const entry = specialById(normalizeSpecial(saved.special));
      this.draft = draft ?? { type: entry?.type ?? normalizeType(saved.maneuverType), level: entry?.level ?? normalizeLevel(saved.level), special: entry?.id ?? "" };
      this.busy = false;
      this._hooks = [];
    }

    get title() {
      return game.i18n.localize("MARVEL_MULTIVERSE.TeamManeuver.title");
    }

    async _prepareContext() {
      return buildManeuverView({ messageId: this.messageId, actor: this.actor, draft: this.draft });
    }

    /** Escolhas de tipo, nível e manobra por equipe: mudam o rascunho ou pedem a mudança na reunião. */
    _onRender() {
      const root = this.element;
      const choose = () => {
        const type = root.querySelector("select[name=type]")?.value;
        const level = root.querySelector("select[name=level]")?.value;
        const special = normalizeSpecial(root.querySelector("select[name=special]")?.value);
        if (this.messageId) requestOp({ op: "choose", messageId: this.messageId, type, level: Number(level), special });
        else {
          const entry = specialById(special);
          this.draft = { type: entry?.type ?? normalizeType(type), level: entry?.level ?? normalizeLevel(level), special };
          this.render();
        }
      };
      root.querySelector("select[name=type]")?.addEventListener("change", choose);
      root.querySelector("select[name=level]")?.addEventListener("change", choose);
      root.querySelector("select[name=special]")?.addEventListener("change", choose);

      // Liga uma vez só: a janela se redesenha quando a mensagem da reunião ou a ficha de um membro mudam.
      if (this._hooks.length) return;
      const refresh = () => this.render();
      this._hooks.push(
        ["updateChatMessage", (message) => message.id === this.messageId && refresh()],
        ["deleteChatMessage", (message) => message.id === this.messageId && this.close()],
        ["updateActor", (actor) => this._isMember(actor.id) && refresh()],
        ["updateCombat", refresh],
        ["deleteCombat", refresh]
      );
      for (const [name, fn] of this._hooks) Hooks.on(name, fn);
    }

    _isMember(actorId) {
      const state = stateOf(game.messages?.get?.(this.messageId));
      return actorId === this.actor?.id || !!state?.members.some((m) => m.actorId === actorId);
    }

    async _onClose(options) {
      for (const [name, fn] of this._hooks) Hooks.off(name, fn);
      this._hooks = [];
      OPEN.delete(keyFor({ messageId: this.messageId, actor: this.actor }));
      return super._onClose?.(options);
    }

    /** Tira a janela do rascunho do mapa e põe no lugar a da reunião que acabou de nascer. */
    _bindTo(messageId) {
      OPEN.delete(keyFor({ messageId: null, actor: this.actor }));
      this.messageId = messageId;
      OPEN.set(keyFor({ messageId, actor: this.actor }), this);
    }

    /* ---------------- ações ---------------- */

    static async onGather() {
      if (this.busy) return;
      this.busy = true;
      try {
        const message = await postGathering({ actor: this.actor, type: this.draft.type, level: this.draft.level, special: this.draft.special });
        if (message?.id) this._bindTo(message.id);
        this.render();
      } catch (error) {
        reportFailure(error);
      } finally {
        this.busy = false;
      }
    }

    static async onJoin() {
      const actorId = this.element.querySelector("select[name=join]")?.value;
      if (actorId) await requestOp({ op: "join", messageId: this.messageId, actorId });
    }

    static async onRemove(event, target) {
      await requestOp({ op: "leave", messageId: this.messageId, actorId: target.dataset.actorId });
    }

    static async onActivate() {
      if (this.busy) return;
      this.busy = true;
      try {
        await requestOp({ op: "activate", messageId: this.messageId });
      } catch (error) {
        reportFailure(error);
      } finally {
        this.busy = false;
      }
    }

    static async onCancel() {
      await requestOp({ op: "cancel", messageId: this.messageId });
    }

    static onDismiss() {
      this.close();
    }
  }

  return TeamManeuverApp;
}

function reportFailure(error) {
  console.error("mmrpg | manobra de equipe", error);
  ui.notifications.error(game.i18n.format("MARVEL_MULTIVERSE.Warn.chatActionFailed", { error: error?.message ?? String(error) }));
}

/**
 * Abre a janela da manobra de equipe.
 * Com `messageId`, abre a reunião daquela mensagem. Sem ele, abre a reunião aberta do personagem ou um rascunho novo.
 *
 * @param {object} input
 * @param {Actor} [input.actor]       Personagem de quem abre (a ficha, ou o que o usuário vai usar para entrar)
 * @param {string} [input.messageId]
 * @returns {Promise<object|null>}
 */
export async function openTeamManeuver({ actor = null, messageId = null } = {}) {
  if (!foundry.applications?.api?.ApplicationV2 || !foundry.applications?.api?.HandlebarsApplicationMixin) {
    ui.notifications.warn(game.i18n.localize("MARVEL_MULTIVERSE.LevelUp.noApi"));
    return null;
  }
  let id = messageId;
  let who = actor;
  if (id) {
    const state = stateOf(game.messages?.get?.(id));
    if (!state) return null;
    // Quem abre pelo cartão do chat usa o personagem dele que já está na reunião, senão o que chamou a equipe
    // (se nem esse é visível para o usuário, a janela abre sem personagem: só para ver e entrar).
    who ??= game.actors?.get(state.members.find((m) => game.actors?.get(m.actorId)?.isOwner)?.actorId) ?? game.actors?.get(state.initiator) ?? null;
  } else if (who) {
    id = findOpenGathering(who)?.id ?? null;
  }
  if (!who && !id) return null;
  if (!id && !who?.isOwner) {
    ui.notifications.warn(game.i18n.localize("MARVEL_MULTIVERSE.LevelUp.notOwner"));
    return null;
  }

  const key = keyFor({ messageId: id, actor: who });
  const existing = OPEN.get(key);
  if (existing) {
    existing.bringToFront?.();
    return existing;
  }
  try {
    AppClass ??= defineApp();
    const app = new AppClass({ actor: who, messageId: id });
    OPEN.set(key, app);
    await app.render({ force: true });
    return app;
  } catch (error) {
    // Sem isso, um erro aqui some calado (o botão não mostra nada).
    console.error("mmrpg | a janela da manobra de equipe não abriu", error);
    ui.notifications.error(game.i18n.format("MARVEL_MULTIVERSE.Warn.windowFailed", { error: error?.message ?? String(error) }));
    OPEN.delete(key);
    return null;
  }
}
