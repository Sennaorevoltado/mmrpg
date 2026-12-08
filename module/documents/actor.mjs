import { bonusFormula, defenseKeyFor, formatSigned, parseDifficulty, parseModifier, snapshotTargets } from "../helpers/check.mjs";
import { changeData } from "../helpers/compat.mjs";
import { carryPoolValue, formChanges, toInt } from "../helpers/forms.mjs";
import { GRANT_FIELDS, grantItemData } from "../helpers/grants.mjs";
import { conditionEffects, focusMax, healthMax, karmaMax, traitFocusBonus } from "../helpers/rules.mjs";
import * as vitals from "../helpers/vitals.mjs";
import { exportCharacter, importCharacter } from "../helpers/character-io.mjs";
import { battleMultiplier } from "../helpers/settings.mjs";
import { askRollOptions } from "../helpers/roll-dialog.mjs";
import { specialById } from "../helpers/team-maneuvers-catalog.mjs";
import { consumeDowntimeEdge, edgeNote } from "../helpers/headquarters-effects.mjs";
import { consumePlotMarvel, plotRollState } from "../helpers/sinister-plot-effects.mjs";
import { forceMarvelM } from "./chat-message.mjs";
import { isInfinite } from "../helpers/rank-x.mjs";
import { syncTokenSize } from "../helpers/token-size.mjs";

const SCOPE = "mmrpg";
const localize = (key) => game.i18n.localize(key);
const esc = (text) => Handlebars.escapeExpression(String(text ?? ""));

/**
 * Ator do sistema: dados de rolagem, iniciativa, a rolagem d616 de atributo e as formas.
 * @extends {Actor}
 */
export class MarvelMultiverseActor extends Actor {
  /** Uma troca de forma por vez por personagem (as trocas esperam na fila). */
  #formQueue = Promise.resolve();

  /** Espera curta antes de ajustar o token ao tamanho (vários efeitos e itens mudam de uma vez). */
  #tokenSizeTimer = null;

  /**
   * Ajusta o token ao tamanho logo depois da mudança, já com os dados preparados (o tamanho sai dos efeitos:
   * o de tamanho da ficha, o de uma forma, o de um item).
   */
  scheduleTokenSize() {
    if (this.#tokenSizeTimer) clearTimeout(this.#tokenSizeTimer);
    this.#tokenSizeTimer = setTimeout(() => {
      this.#tokenSizeTimer = null;
      syncTokenSize(this).catch((err) => console.warn("mmrpg | tamanho do token", err));
    }, 50);
  }

  /** Último carimbo de ativação de forma (cresce sempre, mesmo se duas formas ligarem no mesmo milissegundo). */
  #lastStamp = 0;

  #nextStamp() {
    this.#lastStamp = Math.max(Date.now(), this.#lastStamp + 1);
    return this.#lastStamp;
  }

  /**
   * Dados usados nas fórmulas de rolagem.
   *
   * Os atributos ficam também na raiz, para fórmulas como `@mle.value + 4`.
   * @override
   */
  getRollData() {
    const data = {};

    if (this.system.abilities) {
      for (const [k, v] of Object.entries(this.system.abilities)) {
        data[k] = foundry.utils.deepClone(v);
      }
    }

    data.rank = this.system.attributes?.rank?.value;

    return { ...super.getRollData(), ...data };
  }

  /* -------------------------------------------- */

  /** @inheritdoc */
  async rollInitiative(options = {}) {
    return super.rollInitiative(options);
  }

  /**
   * Rolagem de iniciativa, ainda sem resultado.
   * @param {object} [options]  Opções da rolagem
   * @returns {MarvelMultiverseRoll}
   */
  getInitiativeRoll(options = {}) {
    if (this._cachedInitiativeRoll) return this._cachedInitiativeRoll.clone();
    return new CONFIG.Dice.MarvelMultiverseRoll("{1d6,1dm,1d6}", this.getRollData(), options);
  }

  /* -------------------------------------------- */

  /**
   * Rola d616 + o valor de um atributo e manda para o chat.
   *
   * @param {string} abilityKey                 mle, agl, res, vig, ego ou log
   * @param {object} [options]
   * @param {"ability"|"noncom"} [options.kind]  Teste de atributo (padrão) ou fora de combate
   * @param {Item} [options.item]               Poder, arma ou item que originou a rolagem
   * @param {string} [options.damageType]       health ou focus, para o botão de dano
   * @param {string} [options.formula]          Dados da rolagem (padrão: {1d6,1dm,1d6})
   * @param {boolean} [options.noKarma]         Teste que não aceita Karma para re-rolar (recuperação com Karma)
   * @param {number} [options.bonus]            Bônus (ou penalidade) situacional somado ao total
   * @param {number|null} [options.difficulty]  NA: o cartão diz se o total passou
   * @param {string} [options.defense]          Atributo da Defesa que o ataque confere (vazio: o do próprio ataque)
   * @param {boolean} [options.ask]             Abre antes a janela "Rolar com opções" (bônus e NA)
   * @param {object} [options.extraFlags]       Dados a mais para o cartão do chat (o Desarmar marca `disarm`); não trocam os do sistema
   * @param {Array<{actor: Actor}>} [options.targets]  Alvos do ataque (padrão: os tokens marcados pelo usuário); o ataque do grupo passa os heróis
   * @returns {Promise<MarvelMultiverseRoll|null>}
   */
  async rollAbility(
    abilityKey,
    { kind = "ability", item = null, damageType = "", formula = "{1d6,1dm,1d6}", flavorExtra = "", noKarma = false, bonus = 0, difficulty = null, defense = "", ask = false, extraFlags = {}, targets: chosenTargets = null } = {}
  ) {
    const config = CONFIG.MARVEL_MULTIVERSE;
    if (!(abilityKey in config.abilities)) {
      ui.notifications.warn(game.i18n.localize("MARVEL_MULTIVERSE.Warn.noAbility"));
      return null;
    }

    // Rank X infinito: não há número para rolar; o Narrador decide o resultado.
    if (isInfinite(this)) {
      await ChatMessage.create({
        speaker: ChatMessage.getSpeaker({ actor: this }),
        content: `<p>${game.i18n.format("MARVEL_MULTIVERSE.RankX.noRoll", { name: `<b>${Handlebars.escapeExpression(this.name)}</b>`, ability: Handlebars.escapeExpression(game.i18n.localize(config.abilities[abilityKey])) })}</p>`,
      });
      return null;
    }

    if (ask) {
      const chosen = await askRollOptions({ abilityName: game.i18n.localize(config.abilities[abilityKey]) });
      if (chosen === null) return null;
      if (chosen) ({ bonus, difficulty } = chosen);
    }
    bonus = parseModifier(bonus);
    difficulty = parseDifficulty(difficulty);

    // Edge grátis do intervalo na sede (Cozinha, Biblioteca...): o contador do efeito cai e o cartão lembra do botão de Edge.
    // A recuperação com Karma (noKarma) não conta; o Edge do Centro de Treinamento só vale em ataques (com poder, arma ou tipo de dano).
    const attackRoll = kind !== "noncom" && (!!item || damageType in config.damageTypes);
    const freeEdge = noKarma ? null : await consumeDowntimeEdge(this, { ability: abilityKey, attack: attackRoll });

    const field = kind === "noncom" ? "noncom" : "value";
    const roll = new CONFIG.Dice.MarvelMultiverseRoll(
      `${formula || "{1d6,1dm,1d6}"}+@abilities.${abilityKey}.${field}${bonusFormula(bonus)}`,
      this.getRollData()
    );

    // Trama Sinistra: Edge e Trouble de uma rodada ficam de lembrete no cartão; o dado Marvel que vira "M" já sai da rolagem como M.
    const plot = plotRollState(this);
    let plotMarvel = null;
    if (plot.marvel) {
      await roll.evaluate({});
      plotMarvel = forceMarvelM(roll);
      if (plotMarvel) await consumePlotMarvel(this);
    }

    const esc = (text) => Handlebars.escapeExpression(String(text ?? ""));
    const parts = [esc(game.i18n.localize(config.abilities[abilityKey]))];
    if (kind === "noncom") parts.push(esc(game.i18n.localize("MARVEL_MULTIVERSE.NonCombat")));
    if (item) parts.push(`${esc(game.i18n.localize(`TYPES.Item.${item.type}`))}: ${esc(item.name)}`);
    if (damageType in config.damageTypes) {
      parts.push(`${esc(game.i18n.localize("MARVEL_MULTIVERSE.DamageType"))}: ${esc(game.i18n.localize(config.damageTypes[damageType]))}`);
    }

    if (bonus) parts.push(`${esc(game.i18n.localize("MARVEL_MULTIVERSE.RollOptions.bonusShort"))} ${esc(formatSigned(bonus))}`);
    if (flavorExtra) parts.push(esc(flavorExtra));
    if (freeEdge) parts.push(esc(edgeNote(freeEdge)));
    if (plot.edge) parts.push(esc(localize("MARVEL_MULTIVERSE.SinisterPlot.Roll.edge")));
    if (plot.trouble) parts.push(`<b>${esc(localize("MARVEL_MULTIVERSE.trouble"))}</b>: ${esc(localize("MARVEL_MULTIVERSE.SinisterPlot.Roll.trouble"))}`);
    if (plotMarvel) parts.push(esc(localize("MARVEL_MULTIVERSE.SinisterPlot.Roll.marvel")));

    // Condições que mexem no teste: lembra no cartão (Edge e Trouble continuam nos botões do cartão).
    const effects = conditionEffects(this.statuses ?? []);
    if (effects.disadvantage) {
      const names = effects.disadvantageFrom.map((id) => game.i18n.localize(`MARVEL_MULTIVERSE.Condition.${id}.name`)).join(", ");
      parts.push(`<b>${esc(game.i18n.localize("MARVEL_MULTIVERSE.trouble"))}</b>: ${esc(names)}`);
    }
    if (effects.noActions) parts.push(esc(game.i18n.localize("MARVEL_MULTIVERSE.Vitals.noActions")));

    // Um ataque (atributo de dano, fora a recuperação) guarda quem estava marcado: o cartão confere o total contra a Defesa deles.
    const isAttack = kind !== "noncom" && !noKarma && config.damageAbilities.includes(abilityKey);
    const targets = isAttack ? snapshotTargets(chosenTargets ?? game.user?.targets) : [];

    const rollMode = game.settings.get("core", "rollMode");
    await roll.toMessage(
      {
        speaker: ChatMessage.getSpeaker({ actor: this }),
        flavor: parts.join(" &middot; "),
      },
      {
        rollMode,
        flags: {
          ...extraFlags,
          ability: abilityKey,
          kind,
          damageType,
          itemId: item?.id ?? null,
          actorUuid: this.uuid,
          noKarma: !!noKarma,
          bonus,
          difficulty,
          defense: defenseKeyFor(defense, abilityKey, Object.keys(config.abilities)),
          targets,
        },
      }
    );

    const { marvelValue, fantastic, dice } = vitals.d616Summary(roll);
    await vitals.logHistory(this, {
      type: "roll",
      text: game.i18n.format("MARVEL_MULTIVERSE.History.roll", {
        ability: game.i18n.localize(config.abilities[abilityKey]),
        total: roll.total,
        dice: dice.join(" · "),
        marvel: fantastic ? "M" : marvelValue,
        item: item ? ` (${item.name})` : "",
        fantastic: fantastic ? ` ${game.i18n.localize("MARVEL_MULTIVERSE.Fantastic")}` : "",
      }),
    });
    return roll;
  }

  /* -------------------------------------------- */
  /*  Saúde, Foco, Karma, condições e histórico   */
  /* -------------------------------------------- */

  /** Tira Saúde ou Foco (dano já calculado). */
  applyDamage(amount, type = "health", options = {}) {
    return vitals.applyDamage(this, amount, type, options);
  }

  /** Devolve Saúde, Foco ou Karma. */
  heal(type, amount, options = {}) {
    return vitals.healPool(this, type, amount, options);
  }

  /** Gasta Foco (confere o limite de 5 x Rank por vez). */
  spendFocus(amount, options = {}) {
    return vitals.spendFocus(this, amount, options);
  }

  /** Gasta Karma. */
  spendKarma(amount = 1, options = {}) {
    return vitals.spendKarma(this, amount, options);
  }

  /** O Narrador dá Karma (pode passar do padrão; paga Bad Karma antes). */
  awardKarma(amount, options = {}) {
    return vitals.awardKarma(this, amount, options);
  }

  /** Uma consequência do Bad Karma aconteceu: perde 1 ponto dele. */
  chargeBadKarma(amount = 1) {
    return vitals.chargeBadKarma(this, amount);
  }

  /** Recuperação com Karma (teste de Resiliência para Saúde, Vigilância para Foco). Um aliado pode pagar o Karma. */
  recover(type, options = {}) {
    return vitals.recoveryCheck(this, type, options);
  }

  /** Descanso: horas de descanso e de sono. */
  rest(options) {
    return vitals.rest(this, options);
  }

  /** Enche Saúde, Foco e Karma. */
  restoreAll() {
    return vitals.restoreAll(this);
  }

  /** Liga, desliga ou alterna uma condição. */
  setCondition(id, active) {
    return vitals.setCondition(this, id, active);
  }

  /** Põe o nível de Exausto (0 desliga a condição). */
  setExhaustion(level) {
    return vitals.setExhaustion(this, level);
  }

  /** Rola o teste que a condição pede (Assustado, Infectado, Envenenado). */
  rollConditionCheck(id) {
    return vitals.rollConditionCheck(this, id);
  }

  /** Acrescenta uma linha ao histórico. */
  logHistory(entry) {
    return vitals.logHistory(this, entry);
  }

  /** Limpa o histórico. */
  clearHistory() {
    return this.update({ "system.activityLog": [] }, { mmrpgHistory: true });
  }

  /** Personagem em dados JSON (para backup, para levar a outro mundo). */
  exportData() {
    return exportCharacter(this);
  }

  /** Substitui esta ficha pelos dados de um arquivo exportado. */
  importData(data, options) {
    return importCharacter(this, data, options);
  }

  /* -------------------------------------------- */

  /**
   * Fichas guardadas antes de um campo existir: as com Saúde e Foco máximos digitados continuam manuais, e as que já
   * tinham atributos continuam com a edição livre (só personagem novo nasce travado no Construtor).
   * Só vale para a ficha inteira (do mundo ou de um arquivo, que sempre trazem `items`): o Foundry também passa aqui
   * as mudanças de cada `update`, e numa mudança faltar um campo não quer dizer nada. Era isso que ligava a edição
   * livre sozinha a cada campo editado na ficha.
   * @override
   */
  static migrateData(source) {
    const system = source?.system;
    if (system && typeof system === "object" && Array.isArray(source.items)) {
      if (system.autoResources === undefined && (Number(system.health?.max) > 0 || Number(system.focus?.max) > 0)) system.autoResources = false;
      if (system.freeEdit === undefined && system.abilities) system.freeEdit = true;
    }
    return super.migrateData(source);
  }

  /* -------------------------------------------- */

  /**
   * Personagem novo já começa com Saúde, Foco e Karma cheios.
   * @override
   */
  async _preCreate(data, options, user) {
    const allowed = await super._preCreate(data, options, user);
    if (allowed === false) return false;
    if (this.type !== "character" || this.system.autoResources === false) return;
    const abilities = this.system.abilities;
    const rank = toInt(this.system.attributes?.rank?.value);
    const mult = battleMultiplier();
    const update = {};
    if (!toInt(this.system.health.value)) update["system.health.value"] = healthMax(abilities.res.value, mult);
    const traits = (this.items ?? []).filter((i) => i.type === "trait").map((i) => i.name);
    if (!toInt(this.system.focus.value)) update["system.focus.value"] = focusMax(abilities.vig.value, mult) + traitFocusBonus(traits);
    if (!toInt(this.system.karma.value)) update["system.karma.value"] = karmaMax(rank, this.system.heroic);
    if (Object.keys(update).length) this.updateSource(update);
  }

  /**
   * Com o cálculo automático, uma reserva cheia continua cheia quando o máximo muda
   * (subir Resiliência, Vigilância ou Rank na criação do personagem).
   * @override
   */
  async _preUpdate(changed, options, user) {
    const allowed = await super._preUpdate(changed, options, user);
    if (allowed === false) return false;

    // Escolher uma manobra de equipe por equipe fixa o tipo e o nível nos dela.
    const special = foundry.utils.getProperty(changed, "system.teamManeuver.special");
    if (special !== undefined) {
      const entry = specialById(special);
      foundry.utils.setProperty(changed, "system.teamManeuver.special", entry?.id ?? "");
      if (entry) {
        foundry.utils.setProperty(changed, "system.teamManeuver.maneuverType", entry.type);
        foundry.utils.setProperty(changed, "system.teamManeuver.level", entry.level);
      }
    }

    if (!this.system.autoResources || options.mmrpgHistory) return;

    const get = (path) => foundry.utils.getProperty(changed, path);
    const src = this._source.system;
    const sys = this.system;
    const mult = sys._auto?.mult ?? 30;

    const follow = (pool, newMax) => {
      if (get(`system.${pool}.value`) !== undefined) return;
      if (toInt(sys[pool].value) === toInt(sys[pool].max)) foundry.utils.setProperty(changed, `system.${pool}.value`, newMax);
    };

    const res = get("system.abilities.res.value");
    if (res !== undefined) follow("health", toInt(sys.health.max) + healthMax(res, mult) - healthMax(src.abilities.res.value, mult));
    const vig = get("system.abilities.vig.value");
    if (vig !== undefined) follow("focus", toInt(sys.focus.max) + focusMax(vig, mult) - focusMax(src.abilities.vig.value, mult));
    const rank = get("system.attributes.rank.value");
    if (rank !== undefined) follow("karma", toInt(sys.karma.max) + karmaMax(rank, sys.heroic) - karmaMax(src.attributes.rank.value, sys.heroic));
  }

  /**
   * Saúde e Foco no zero ligam e desligam sozinhos as condições (inconsciente, desmoralizado...).
   * @override
   */
  _onUpdate(changed, options, userId) {
    super._onUpdate(changed, options, userId);
    if (userId !== game.user?.id || options?.mmrpgHistory) return;
    if (foundry.utils.hasProperty(changed, "system.size")) this.scheduleTokenSize();
    if (foundry.utils.hasProperty(changed, "system.health") || foundry.utils.hasProperty(changed, "system.focus")) {
      vitals.syncVitalConditions(this).catch((err) => console.warn("mmrpg | condições automáticas", err));
    }
  }

  /**
   * Efeitos e itens que entram, mudam ou saem podem mudar o tamanho (o efeito de tamanho, uma forma, Grow):
   * o token acompanha.
   * @override
   */
  _onCreateDescendantDocuments(parent, collection, documents, data, options, userId) {
    super._onCreateDescendantDocuments(parent, collection, documents, data, options, userId);
    if (userId === game.user?.id) this.scheduleTokenSize();
  }

  /** @override */
  _onUpdateDescendantDocuments(parent, collection, documents, changes, options, userId) {
    super._onUpdateDescendantDocuments(parent, collection, documents, changes, options, userId);
    if (userId === game.user?.id) this.scheduleTokenSize();
  }

  /** @override */
  _onDeleteDescendantDocuments(parent, collection, documents, ids, options, userId) {
    super._onDeleteDescendantDocuments(parent, collection, documents, ids, options, userId);
    if (userId === game.user?.id) this.scheduleTokenSize();
  }

  /* -------------------------------------------- */
  /*  Formas                                      */
  /* -------------------------------------------- */

  /** Todas as formas do personagem (armaduras, formas alternativas e transformações). */
  get forms() {
    return this.items.filter((i) => i.type === "form");
  }

  /** As formas ligadas agora, da mais antiga para a mais recente. */
  get activeForms() {
    return this.forms.filter((f) => f.system.active).sort((a, b) => a.system.activatedAt - b.system.activatedAt);
  }

  /**
   * Liga ou desliga uma forma. Só uma forma de cada categoria fica ativa por vez: ligar uma desliga
   * a outra da mesma categoria. Ao ligar, cria o efeito com as alterações da forma e os itens que
   * ela concede; ao desligar, tira tudo isso.
   *
   * @param {Item|string} form                    A forma, o id ou o nome
   * @param {boolean} active
   * @param {object} [options]
   * @param {boolean} [options.announce=true]     Avisar no chat (se a configuração permitir)
   * @returns {Promise<boolean>}                  Verdadeiro se algo mudou
   */
  setFormActive(form, active, options = {}) {
    const run = this.#formQueue.then(() => this.#applyForm(form, !!active, options));
    this.#formQueue = run.catch(() => {});
    return run;
  }

  /** Desliga e liga de novo uma forma ativa (para refletir o que mudou na ficha dela). */
  refreshForm(form) {
    const run = this.#formQueue.then(async () => {
      const item = this.#findForm(form);
      if (!item?.system.active) return false;
      const stamp = item.system.activatedAt;
      await this.#applyForm(item, false, { announce: false });
      await this.#applyForm(item, true, { announce: false, activatedAt: stamp });
      return true;
    });
    this.#formQueue = run.catch(() => {});
    return run;
  }

  #findForm(form) {
    const item = typeof form === "string" ? (this.items.get(form) ?? this.forms.find((f) => f.name === form)) : form;
    return item && item.type === "form" && item.parent === this ? item : null;
  }

  async #applyForm(form, active, { announce = true, activatedAt = null } = {}) {
    const item = this.#findForm(form);
    if (!item || item.system.active === active) return false;

    // Só uma forma de cada categoria por vez.
    if (active) {
      for (const other of this.forms) {
        if (other.id !== item.id && other.system.active && other.system.kind === item.system.kind) {
          await this.#applyForm(other, false, { announce: false });
        }
      }
    }

    const before = { health: this.#poolOf("health"), focus: this.#poolOf("focus") };
    const rankBefore = toInt(this.system.attributes?.rank?.value);

    await this.#removeFormEffect(item);
    const removed = await this.#removeFormGrants(item);
    await item.update({ "system.active": active, "system.activatedAt": active ? (activatedAt ?? this.#nextStamp()) : 0 }, { mmrpgSkipRefresh: true });

    let granted = [];
    if (active) {
      await this.#createFormEffect(item);
      granted = await this.#createFormGrants(item);
    } else {
      // Uma forma que continua ativa pode depender de algo que acabou de sair.
      for (const other of this.activeForms) await this.#createFormGrants(other);
    }

    await this.#carryPools(item, before);
    await this.#syncFormImages();

    if (announce) await this.#announceForm(item, active, { rankBefore, granted: active ? granted : removed });
    return true;
  }

  #poolOf(key) {
    return { value: toInt(this.system[key]?.value), max: toInt(this.system[key]?.max) };
  }

  /** Ajusta Saúde e Foco atuais depois que os máximos mudaram. */
  async #carryPools(form, before) {
    const update = {};
    for (const key of ["health", "focus"]) {
      const after = this.#poolOf(key);
      const value = carryPoolValue(before[key].value, before[key].max, after.max, form.system.carryDamage);
      if (value !== after.value) update[`system.${key}.value`] = value;
    }
    if (Object.keys(update).length) await this.update(update);
  }

  /** O efeito do ator com as alterações da forma (um só, ligado à forma por flag). */
  async #createFormEffect(form) {
    const changes = formChanges(form.system).map(changeData);
    if (!changes.length) return null;
    const [effect] = await this.createEmbeddedDocuments("ActiveEffect", [
      { name: form.name, img: form.img, origin: form.uuid, changes, flags: { [SCOPE]: { formId: form.id } } },
    ]);
    return effect ?? null;
  }

  async #removeFormEffect(form) {
    const ids = this.effects.filter((e) => e.getFlag(SCOPE, "formId") === form.id).map((e) => e.id);
    if (ids.length) await this.deleteEmbeddedDocuments("ActiveEffect", ids);
  }

  /** Dados dos itens que a forma ainda precisa criar (o que o personagem já tem fica como está). */
  #newGrantData(form) {
    const have = new Set(this.items.map((i) => `${i.type}:${i.name.toLowerCase()}`));
    const out = [];
    for (const [type, field] of Object.entries(GRANT_FIELDS)) {
      for (const entry of form.system[field] ?? []) {
        const data = grantItemData(entry, type, { defaultElement: this.system.defaultElement });
        if (!data) continue;
        const key = `${type}:${data.name.toLowerCase()}`;
        if (have.has(key) && !data.system.multiple) continue;
        have.add(key);
        foundry.utils.setProperty(data, `flags.${SCOPE}.grantedBy`, form.id);
        out.push(data);
      }
    }
    return out;
  }

  /** Cria os itens concedidos pela forma. Devolve os nomes. */
  async #createFormGrants(form) {
    const toCreate = this.#newGrantData(form);
    if (!toCreate.length) return [];
    const created = await this.createEmbeddedDocuments("Item", toCreate);
    return created.map((i) => i.name);
  }

  /** Remove os itens concedidos pela forma. Devolve os nomes. */
  async #removeFormGrants(form) {
    const items = this.items.filter((i) => i.getFlag(SCOPE, "grantedBy") === form.id);
    if (items.length) await this.deleteEmbeddedDocuments("Item", items.map((i) => i.id));
    return items.map((i) => i.name);
  }

  /**
   * Aparência da ficha e do token: a imagem do retrato, a imagem do token e o nome do token valem
   * pela forma ativa mais recente que tiver cada um; sem nenhuma, voltam ao original (guardado na
   * primeira troca). O nome do personagem na ficha não muda; só o nome do token (mapa, iniciativa e chat).
   */
  async #syncFormImages() {
    const active = this.activeForms;
    const latest = (field) => active.filter((f) => f.system[field]).at(-1)?.system[field] ?? "";
    const portrait = latest("portrait");
    const token = latest("token");
    const alias = latest("tokenName");
    let base = this.getFlag(SCOPE, "formBase");
    if (!portrait && !token && !alias && !base) return;

    try {
      if (!base) {
        base = { img: this.img ?? "", token: this.prototypeToken?.texture?.src ?? "", tokenName: this.prototypeToken?.name ?? this.name ?? "", appliedName: "", appliedToken: "" };
        await this.setFlag(SCOPE, "formBase", base);
      }
      const wantImg = portrait || base.img;
      const wantToken = token || base.token;
      const wantName = alias || base.tokenName;
      const update = {};
      if (wantImg && wantImg !== this.img) update.img = wantImg;
      if (wantToken && wantToken !== this.prototypeToken?.texture?.src) update["prototypeToken.texture.src"] = wantToken;
      if (wantName && wantName !== this.prototypeToken?.name) update["prototypeToken.name"] = wantName;
      if (Object.keys(update).length) await this.update(update);

      // Só mexe num token que ainda tem a imagem e o nome originais (ou os que esta forma pôs): o que foi trocado à mão fica.
      // Um registro antigo (sem `appliedToken`) não sabe qual imagem pôs: nesse caso troca como antes.
      const legacy = base.appliedToken === undefined;
      for (const tokenDoc of this.getActiveTokens(false, true)) {
        const tokenUpdate = {};
        const oursImage = legacy || tokenDoc.texture?.src === base.token || (base.appliedToken && tokenDoc.texture?.src === base.appliedToken);
        if (wantToken && oursImage && tokenDoc.texture?.src !== wantToken) tokenUpdate["texture.src"] = wantToken;
        const oursName = tokenDoc.name === base.tokenName || (base.appliedName && tokenDoc.name === base.appliedName);
        if (wantName && oursName && tokenDoc.name !== wantName) tokenUpdate.name = wantName;
        if (Object.keys(tokenUpdate).length) await tokenDoc.update(tokenUpdate);
      }

      if (!portrait && !token && !alias) await this.unsetFlag(SCOPE, "formBase");
      else if ((base.appliedName ?? "") !== alias || (base.appliedToken ?? "") !== token) {
        await this.setFlag(SCOPE, "formBase", { ...base, appliedName: alias, appliedToken: token });
      }
    } catch (err) {
      console.warn(`${SCOPE} | não foi possível trocar as imagens da forma`, err);
    }
  }

  /** Mensagem no chat com a troca de forma. */
  async #announceForm(form, active, { rankBefore, granted }) {
    let enabled = true;
    try {
      enabled = game.settings.get(SCOPE, "announceForms") !== false;
    } catch (err) {
      // Configuração ainda não registrada: avisa como padrão.
    }
    if (!enabled) return;

    const kind = localize(`MARVEL_MULTIVERSE.Form.Kind.${form.system.kind}`);
    const key = active ? "MARVEL_MULTIVERSE.Form.AnnounceOn" : "MARVEL_MULTIVERSE.Form.AnnounceOff";
    const lines = [
      `<p>${game.i18n.format(key, { actor: `<strong>${esc(this.name)}</strong>`, form: `<em>${esc(form.name)}</em>`, kind: esc(kind) })}</p>`,
    ];
    const rankAfter = toInt(this.system.attributes?.rank?.value);
    if (rankAfter !== rankBefore) {
      lines.push(`<p>${game.i18n.format("MARVEL_MULTIVERSE.Form.AnnounceRank", { from: rankBefore, to: rankAfter })}</p>`);
    }
    if (granted.length) {
      const label = localize(active ? "MARVEL_MULTIVERSE.Form.AnnounceGrants" : "MARVEL_MULTIVERSE.Form.AnnounceRemoved");
      lines.push(`<p>${esc(label)} ${granted.map(esc).join(", ")}</p>`);
    }
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this }),
      content: `<div class="mm-form-card">${lines.join("")}</div>`,
      flags: { [SCOPE]: { form: form.id } },
    });
  }
}
