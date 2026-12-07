import { askRollOptions } from "../helpers/roll-dialog.mjs";
import { healPool, payPowerFocus } from "../helpers/vitals.mjs";
import { applyAngerEffect, boostResult, boostSummary, focusBoost } from "../helpers/focus-boost.mjs";
import { toInt } from "../helpers/rules.mjs";
import { ruleUpdatesFor } from "../helpers/rule-updates.mjs";
import { analyzeIconic, parseIconicDescription, referencedItem, relianceFromText, stripIconicLabels } from "../helpers/iconic.mjs";
import { defaultIconFor, defaultIconForItem, folderNamesOf, isSystemIcon, isUnsetImage } from "../helpers/item-icons.mjs";

/**
 * Item do sistema (poder, arma, trait, tag, origem, ocupação, equipamento).
 * @extends {Item}
 */
export class MarvelMultiverseItem extends Item {
  /**
   * Dados usados nas fórmulas de rolagem: os do item e, se estiver numa ficha, os do ator.
   * @override
   */
  getRollData() {
    const rollData = { ...super.getRollData() };
    if (!this.actor) return rollData;
    rollData.actor = this.actor.getRollData();
    return rollData;
  }

  /**
   * Uma forma nunca nasce ligada: copiá-la ou arrastá-la para outra ficha a deixa desligada.
   * Um item sem imagem própria nasce com o ícone padrão do sistema (do tipo, do conjunto ou da categoria).
   * @override
   */
  async _preCreate(data, options, user) {
    const allowed = await super._preCreate(data, options, user);
    if (allowed === false) return false;
    if (this.type === "form") this.updateSource({ "system.active": false, "system.activatedAt": 0 });
    if (isUnsetImage(this.img)) this.updateSource({ img: defaultIconForItem(this) });
  }

  /**
   * Um item com ícone automático (sem imagem, ou com um ícone do sistema) troca de ícone quando muda o que
   * decide o ícone: o nome, o conjunto de poderes, o tipo de forma ou a pasta. Renomear "Poder novo" para
   * "Flight" põe o ícone de voo. A imagem que a pessoa escolheu nunca é trocada, e uma imagem enviada no
   * mesmo update vale mais que a automática.
   * @override
   */
  async _preUpdate(changes, options, user) {
    const allowed = await super._preUpdate(changes, options, user);
    if (allowed === false) return false;
    const utils = foundry.utils;
    if (utils.hasProperty(changes, "img")) return;
    if (!isUnsetImage(this.img) && !isSystemIcon(this.img)) return;
    const watched = ["name", "folder", "system.kind", "system.powerSet"];
    if (!watched.some((path) => utils.hasProperty(changes, path))) return;

    const next = (path, current) => (utils.hasProperty(changes, path) ? utils.getProperty(changes, path) : current);
    const icon = defaultIconFor({
      type: this.type,
      name: next("name", this.name),
      kind: next("system.kind", this.system?.kind),
      powerSet: next("system.powerSet", this.system?.powerSet),
      folderNames: folderNamesOf(utils.hasProperty(changes, "folder") ? changes.folder : this.folder),
    });
    if (icon !== this.img) changes.img = icon;
  }

  /**
   * Apagar uma forma ligada desliga antes (tira o efeito, as concessões e devolve as imagens).
   * @override
   */
  async _preDelete(options, user) {
    const allowed = await super._preDelete(options, user);
    if (allowed === false) return false;
    if (this.type === "form" && this.system.active && this.actor) {
      try {
        await this.actor.setFormActive(this, false, { announce: false });
      } catch (err) {
        console.warn("mmrpg | não foi possível desligar a forma antes de apagá-la", err);
      }
    }
  }

  /**
   * Transforma um equipamento escrito como item icônico (origem, poderes, restrições, Valor de Poder) em item icônico.
   * Quando o equipamento só remete a outro ("Veja Mjolnir: funcionalmente idêntico"), usa os poderes do citado.
   * Na ficha, o equipamento é substituído pelo item icônico; fora dela, nada é apagado: o item novo nasce ao lado.
   * @returns {Promise<Item|null>}  o item icônico criado, ou null se o equipamento não está nesse formato
   */
  async toIconic() {
    if (this.type !== "item") return null;
    const own = String(this.system.description ?? "");
    let parsed = parseIconicDescription(own);
    if (!parsed) {
      const target = referencedItem(own);
      const found = target
        ? [...(this.actor?.items ?? []), ...(game.items ?? [])].find((i) => i.type === "item" && i.name.toLowerCase() === target.toLowerCase() && parseIconicDescription(i.system.description))
        : null;
      if (target && !found) {
        ui.notifications.warn(game.i18n.format("MARVEL_MULTIVERSE.Iconic.ConvertMissing", { name: this.name, target }));
        return null;
      }
      if (found) parsed = parseIconicDescription(found.system.description);
    }
    if (!parsed) {
      ui.notifications.warn(game.i18n.format("MARVEL_MULTIVERSE.Iconic.ConvertFail", { name: this.name }));
      return null;
    }
    const data = {
      name: this.name,
      type: "iconic",
      img: isSystemIcon(this.img) || isUnsetImage(this.img) ? undefined : this.img,
      folder: this.actor ? undefined : this.folder?.id,
      system: {
        description: stripIconicLabels(own),
        origin: parsed.origin,
        powers: parsed.powers,
        restrictions: parsed.restrictions,
        reliance: relianceFromText(own),
        ownership: "owner",
      },
    };
    const created = await Item.create(data, this.actor ? { parent: this.actor } : {});
    if (created && this.actor) await this.actor.deleteEmbeddedDocuments("Item", [this.id]);
    if (created) ui.notifications.info(game.i18n.format("MARVEL_MULTIVERSE.Iconic.Converted", { name: this.name }));
    return created ?? null;
  }

  /**
   * Usa o item: mostra a descrição no chat e, se o item tem um atributo de ataque, rola d616.
   * @param {object} [options]
   * @param {boolean} [options.ask]   Pergunta antes o bônus situacional e a NA (Shift + clique)
   * @returns {Promise<MarvelMultiverseRoll|void>}
   */
  async roll({ ask = false, focus } = {}) {
    const actor = this.actor;
    if (!actor) return;

    // Usar uma forma (pela barra de macros, por exemplo) liga ou desliga.
    if (this.type === "form") return actor.setFormActive(this, !this.system.active);

    const config = CONFIG.MARVEL_MULTIVERSE;

    // A janela vem antes de gastar Foco: quem cancela não paga nada.
    let rollOptions = {};
    if (ask && this.system.ability in config.abilities) {
      const chosen = await askRollOptions({ abilityName: this.name });
      if (chosen === null) return;
      if (chosen) rollOptions = chosen;
    }

    // Poder com custo de Foco: gasta o Foco antes (confere o limite de 5 x Rank por vez). No poder em que mais
    // Foco melhora o resultado, o valor vem da aba Ataques (ou é perguntado).
    let spent = 0;
    if (this.type === "power") {
      spent = await payPowerFocus(actor, this, { amount: focus });
      if (spent === false) return;
    }
    const boost = this.type === "power" ? focusBoost(this) : null;
    const boosted = boost && spent ? boostResult(boost, spent) : null;

    const esc = (text) => Handlebars.escapeExpression(String(text ?? ""));
    const speaker = ChatMessage.getSpeaker({ actor });
    const rollMode = game.settings.get("core", "rollMode");

    // Cartão com a descrição (e o efeito, nos poderes).
    const info = [];
    for (const field of ["action", "trigger", "duration", "range", "cost"]) {
      const value = this.system[field];
      if (value) info.push(`<li><b>${esc(game.i18n.localize(`MARVEL_MULTIVERSE.Item.Field.${field}`))}:</b> ${esc(value)}</li>`);
    }
    if (boosted) {
      info.push(
        `<li class="mm-focus-boost"><b>${esc(game.i18n.localize("MARVEL_MULTIVERSE.FocusBoost.spent"))}:</b> ${spent} &middot; ${esc(boostSummary(boost, spent))}</li>`
      );
    }
    // Regra que uma expansão mudou neste poder (o texto do poder, vindo do conteúdo, ainda diz a regra antiga).
    const updates = ruleUpdatesFor(this)
      .map((u) => `<div class="mm-rule-update" role="note"><b>${esc(u.title)}</b> <small>(${esc(u.book)})</small><p>${esc(u.text)}</p></div>`)
      .join("");
    if (this.type === "iconic") {
      const havePowers = actor.items.filter((i) => i.type === "power").map((i) => i.name);
      const iconic = analyzeIconic(this.system, havePowers);
      const line = (key, value) => (value ? info.push(`<li><b>${esc(game.i18n.localize(`MARVEL_MULTIVERSE.Iconic.${key}`))}:</b> ${esc(value)}</li>`) : null);
      line("CardOrigin", iconic.origin);
      line("CardPowers", this.system.powers);
      line("CardRestrictions", this.system.restrictions);
      line("CardValue", String(iconic.value));
    }
    const body = [
      info.length ? `<ul class="mm-card-info">${info.join("")}</ul>` : "",
      this.system.description ? `<div class="mm-card-text">${this.system.description}</div>` : "",
      this.system.effect ? `<div class="mm-card-text">${this.system.effect}</div>` : "",
      updates,
    ].join("");

    await ChatMessage.create({
      speaker,
      rollMode,
      flavor: `${esc(game.i18n.localize(`TYPES.Item.${this.type}`))}: ${esc(this.name)}`,
      content: body || `<p>${esc(this.name)}</p>`,
    });

    // O que o Foco extra faz fora do dano: cura a si mesmo (Do This All Day) ou fica como efeito (Anger).
    if (boosted?.heal && boost.kind === "selfHeal") await healPool(actor, boosted.pool, boosted.heal, { reason: this.name });
    if (boosted && boost.kind === "anger") await applyAngerEffect(actor, this, spent, boosted);

    // Rolagem de ataque.
    const abilityKey = this.system.ability;
    if (!abilityKey || !(abilityKey in config.abilities)) return;

    const damageType = this.system.damageType in config.damageTypes ? this.system.damageType : "";
    // Um poder pode mandar o ataque contra a Defesa de outro atributo (Ego contra Agilidade, por exemplo).
    // A arma segue a regra de sempre: Defesa do mesmo atributo do ataque.
    const defense = this.type === "power" && this.system.attackTarget in config.abilities ? this.system.attackTarget : "";
    // Foco extra num ataque: +1 no bônus de dano a cada 2 de Foco (o cartão de dano soma).
    const damageBonus = boost?.kind === "damage" ? toInt(boosted?.damageBonus) : 0;
    const roll = await actor.rollAbility(abilityKey, {
      item: this,
      damageType,
      formula: this.system.formula,
      defense,
      flavorExtra: damageBonus ? game.i18n.format("MARVEL_MULTIVERSE.FocusBoost.flavor", { focus: spent, bonus: damageBonus }) : "",
      extraFlags: damageBonus ? { focusSpent: spent, damageBonus } : {},
      ...rollOptions,
    });

    if (roll && this.system.attack) {
      Hooks.callAll("mmrpg.rollAttack", this, roll);
      Hooks.callAll("mmrpg.calcDamage", this, roll);
    }
    return roll;
  }
}
