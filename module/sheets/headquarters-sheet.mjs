import { activateByKeyboard, linkLabels } from "../helpers/a11y.mjs";
import { confirmDialog, legacySheets, rootOf } from "../helpers/compat.mjs";
import { profileById, tagById, traitById } from "../helpers/headquarters-catalog.mjs";
import { actorFromUuid, applyProfile, endDowntime, participate, startDowntime } from "../helpers/headquarters-run.mjs";
import { buildHeadquartersView } from "../helpers/headquarters-view.mjs";
import { countTraits, effectiveRank, normalizeTraits, traitCapacity } from "../helpers/headquarters.mjs";
import { toInt } from "../helpers/rules.mjs";

const { ActorSheet } = legacySheets();

/** A lista de atividade de cada membro e o botão de escolher (os únicos controles que quem só vê a sede usa). */
export const CHOOSE_CONTROLS = '[data-hq-choose], button[data-hq-action="choose"]';

const localize = (key) => game.i18n.localize(key);
const format = (key, data) => game.i18n.format(key, data);

/**
 * Ficha de sede (Headquarters): traços e tags da Expansão Avengers, equipe, intervalo e dano.
 * Usa a API antiga de janelas (ApplicationV1), como as outras fichas do sistema.
 *
 * @extends {ActorSheet}
 */
export class MarvelMultiverseHeadquartersSheet extends ActorSheet {
  /** @override */
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["marvel-multiverse", "sheet", "actor", "mm-hq-sheet"],
      width: 760,
      height: 820,
      tabs: [{ navSelector: ".sheet-tabs", contentSelector: ".sheet-body", initial: "traits" }],
    });
  }

  /** @override */
  get template() {
    return `systems/mmrpg/templates/actor/actor-${this.actor.type}-sheet.hbs`;
  }

  /** @override */
  getData() {
    const context = super.getData();
    context.system = context.data.system;
    context.hq = buildHeadquartersView(this.actor);
    return context;
  }

  /* -------------------------------------------- */

  /** @override */
  activateListeners(html) {
    super.activateListeners(html);
    const root = rootOf(html);
    linkLabels(root, `mm-${this.appId}`);
    activateByKeyboard(root);

    root.addEventListener("click", (event) => {
      const el = event.target.closest?.("button");
      const action = el?.dataset?.hqAction;
      if (!action || el.disabled) return;
      event.preventDefault();
      this._onAction(action, el.dataset.id ?? "", root).catch((error) => console.error("mmrpg | sede", error));
    });

    // Anotações de traços e tags não são campos do formulário (cada uma muda um item da lista).
    for (const input of root.querySelectorAll("[data-hq-trait-note], [data-hq-tag-note]")) {
      input.addEventListener("change", (event) => {
        event.stopPropagation();
        const el = event.currentTarget;
        if (el.dataset.hqTraitNote) this.setNote("traits", el.dataset.hqTraitNote, el.value);
        else this.setNote("tags", el.dataset.hqTagNote, el.value);
      });
    }
    // Escolher a atividade (a lista de cada membro) não grava nada na ficha.
    for (const select of root.querySelectorAll("[data-hq-select], [data-hq-choose]")) {
      select.addEventListener("change", (event) => event.stopPropagation());
    }
    // Jogador que só vê a sede (Observador): o Foundry desliga todos os campos da ficha, mas escolher a atividade do intervalo é
    // do dono de cada membro e não muda a sede. A lista e o botão só aparecem para quem pode escolher; aqui eles voltam a valer.
    if (!this.isEditable) {
      for (const el of root.querySelectorAll(CHOOSE_CONTROLS)) el.disabled = false;
    }
  }

  /** Despacha o botão clicado. */
  async _onAction(action, id, root) {
    const selected = (name) => root?.querySelector?.(`[data-hq-select="${name}"]`)?.value ?? "";
    switch (action) {
      case "trait-add":
        return this.addTrait(selected("trait"));
      case "trait-more":
        return this.addTrait(id);
      case "trait-less":
        return this.removeTrait(id, { all: false });
      case "trait-remove":
        return this.removeTrait(id, { all: true });
      case "tag-add":
        return this.addTag(selected("tag"));
      case "tag-remove":
        return this.removeTag(id);
      case "member-add":
        return this.addMember(selected("member"));
      case "member-remove":
        return this.removeMember(id);
      case "profile-apply":
        return this.chooseProfile(selected("profile"));
      case "downtime-start":
        await startDowntime(this.actor);
        return this.render(false);
      case "downtime-end":
        await endDowntime(this.actor);
        return this.render(false);
      case "choose": {
        // A lista de escolha do membro é a que leva o mesmo UUID (comparado aqui, sem montar um seletor com ele).
        const lists = [...(root?.querySelectorAll?.("[data-hq-choose]") ?? [])];
        const activity = lists.find((el) => el.dataset?.hqChoose === id)?.value ?? "";
        return this.chooseActivity(id, activity);
      }
      case "damage-more":
        return this.changeDamage(1);
      case "damage-less":
        return this.changeDamage(-1);
      default:
        return undefined;
    }
  }

  /* -------------------------------------------- */
  /*  Edição (só quem pode editar a sede)         */
  /* -------------------------------------------- */

  /** Esta janela pode mudar a sede? */
  _canEdit() {
    if (this.isEditable) return true;
    ui.notifications.warn(localize("MARVEL_MULTIVERSE.Headquarters.Warn.notAllowed"));
    return false;
  }

  /** O Rank da equipe que vale agora (para a capacidade de traços). */
  _rank() {
    const ranks = (this.actor.system.members ?? []).map((uuid) => toInt(actorFromUuid(uuid)?.system?.attributes?.rank?.value));
    return effectiveRank({ override: this.actor.system.rank, ranks });
  }

  /** Escolhe um traço (ou mais uma vez um traço que pode repetir, como as Medidas de Segurança). */
  async addTrait(id) {
    if (!this._canEdit()) return false;
    const info = traitById(id);
    if (!info) return false;
    const list = normalizeTraits(this.actor.system.traits).map((t) => ({ ...t }));
    const found = list.find((t) => t.id === id);
    if (found && found.count >= info.max) return false;
    if (countTraits(list) >= traitCapacity(this._rank())) {
      ui.notifications.warn(localize("MARVEL_MULTIVERSE.Headquarters.Warn.capacityFull"));
      return false;
    }
    if (found) found.count += 1;
    else list.push({ id, count: 1, note: "" });
    await this.actor.update({ "system.traits": list });
    return true;
  }

  /** Tira um traço (ou só uma das repetições, como nas Medidas de Segurança). */
  async removeTrait(id, { all = true } = {}) {
    if (!this._canEdit()) return false;
    const list = normalizeTraits(this.actor.system.traits).map((t) => ({ ...t }));
    const found = list.find((t) => t.id === id);
    if (!found) return false;
    if (all || found.count <= 1) list.splice(list.indexOf(found), 1);
    else found.count -= 1;
    await this.actor.update({ "system.traits": list });
    return true;
  }

  /** Escolhe uma tag (sem repetir e sem as que o livro não deixa juntas). */
  async addTag(id) {
    if (!this._canEdit()) return false;
    const info = tagById(id);
    if (!info) return false;
    const tags = (this.actor.system.tags ?? []).map((t) => ({ id: t.id, note: t.note ?? "" }));
    if (tags.some((t) => t.id === id)) return false;
    const clash = (info.excludes ?? []).find((other) => tags.some((t) => t.id === other));
    if (clash) {
      ui.notifications.warn(format("MARVEL_MULTIVERSE.Headquarters.Warn.tagClash", { tag: localize(`MARVEL_MULTIVERSE.Headquarters.Tag.${clash}.name`) }));
      return false;
    }
    tags.push({ id, note: "" });
    await this.actor.update({ "system.tags": tags });
    return true;
  }

  async removeTag(id) {
    if (!this._canEdit()) return false;
    const tags = (this.actor.system.tags ?? []).filter((t) => t.id !== id).map((t) => ({ id: t.id, note: t.note ?? "" }));
    await this.actor.update({ "system.tags": tags });
    return true;
  }

  /** Grava a anotação de um traço ou de uma tag. */
  async setNote(kind, id, note) {
    if (!this._canEdit()) return false;
    const list = (this.actor.system[kind] ?? []).map((entry) => ({ ...entry, note: entry.id === id ? String(note ?? "") : (entry.note ?? "") }));
    await this.actor.update({ [`system.${kind}`]: list });
    return true;
  }

  /** Põe um personagem do mundo na equipe. */
  async addMember(uuid) {
    if (!this._canEdit()) return false;
    const actor = actorFromUuid(uuid);
    const members = [...(this.actor.system.members ?? [])];
    if (!actor || members.includes(actor.uuid)) return false;
    members.push(actor.uuid);
    await this.actor.update({ "system.members": members });
    return true;
  }

  async removeMember(uuid) {
    if (!this._canEdit()) return false;
    const members = (this.actor.system.members ?? []).filter((m) => m !== uuid);
    await this.actor.update({ "system.members": members });
    return true;
  }

  /** Arrastar um personagem para a ficha o põe na equipe. */
  async _onDropActor(event, data) {
    const actor = actorFromUuid(data?.uuid);
    if (actor?.type !== "character") return false;
    return this.addMember(actor.uuid);
  }

  /** Aplica uma das seis sedes do livro (depois de confirmar, porque troca os traços e as tags de agora). */
  async chooseProfile(id) {
    if (!this._canEdit()) return false;
    const profile = profileById(id);
    if (!profile) return false;
    const sure = await confirmDialog({
      title: localize("MARVEL_MULTIVERSE.Headquarters.Sheet.profileConfirmTitle"),
      content: format("MARVEL_MULTIVERSE.Headquarters.Sheet.profileConfirm", { name: profile.name, rank: profile.rank }),
    });
    if (!sure) return false;
    return applyProfile(this.actor, id);
  }

  /** Um membro escolhe a atividade do intervalo (paga 1 de Karma). */
  async chooseActivity(uuid, activityId) {
    const member = actorFromUuid(uuid);
    if (!member || !activityId) return false;
    const done = await participate(this.actor, member, activityId);
    if (done) this.render(false);
    return done;
  }

  /** Mais ou menos uma rodada de dano. */
  async changeDamage(delta) {
    if (!this._canEdit()) return false;
    const next = Math.max(0, toInt(this.actor.system.damage) + toInt(delta));
    await this.actor.update({ "system.damage": next });
    return true;
  }
}
