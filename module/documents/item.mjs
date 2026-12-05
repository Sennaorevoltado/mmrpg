import { askRollOptions } from "../helpers/roll-dialog.mjs";
import { payPowerCost } from "../helpers/vitals.mjs";
import { defaultIconForItem, isUnsetImage } from "../helpers/item-icons.mjs";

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
   * Usa o item: mostra a descrição no chat e, se o item tem um atributo de ataque, rola d616.
   * @param {object} [options]
   * @param {boolean} [options.ask]   Pergunta antes o bônus situacional e a NA (Shift + clique)
   * @returns {Promise<MarvelMultiverseRoll|void>}
   */
  async roll({ ask = false } = {}) {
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

    // Poder com custo de Foco: gasta o Foco antes (confere o limite de 5 x Rank por vez).
    if (this.type === "power" && !(await payPowerCost(actor, this))) return;

    const esc = (text) => Handlebars.escapeExpression(String(text ?? ""));
    const speaker = ChatMessage.getSpeaker({ actor });
    const rollMode = game.settings.get("core", "rollMode");

    // Cartão com a descrição (e o efeito, nos poderes).
    const info = [];
    for (const field of ["action", "trigger", "duration", "range", "cost"]) {
      const value = this.system[field];
      if (value) info.push(`<li><b>${esc(game.i18n.localize(`MARVEL_MULTIVERSE.Item.Field.${field}`))}:</b> ${esc(value)}</li>`);
    }
    const body = [
      info.length ? `<ul class="mm-card-info">${info.join("")}</ul>` : "",
      this.system.description ? `<div class="mm-card-text">${this.system.description}</div>` : "",
      this.system.effect ? `<div class="mm-card-text">${this.system.effect}</div>` : "",
    ].join("");

    await ChatMessage.create({
      speaker,
      rollMode,
      flavor: `${esc(game.i18n.localize(`TYPES.Item.${this.type}`))}: ${esc(this.name)}`,
      content: body || `<p>${esc(this.name)}</p>`,
    });

    // Rolagem de ataque.
    const abilityKey = this.system.ability;
    if (!abilityKey || !(abilityKey in config.abilities)) return;

    const damageType = this.system.damageType in config.damageTypes ? this.system.damageType : "";
    // Um poder pode mandar o ataque contra a Defesa de outro atributo (Ego contra Agilidade, por exemplo).
    // A arma segue a regra de sempre: Defesa do mesmo atributo do ataque.
    const defense = this.type === "power" && this.system.attackTarget in config.abilities ? this.system.attackTarget : "";
    const roll = await actor.rollAbility(abilityKey, {
      item: this,
      damageType,
      formula: this.system.formula,
      defense,
      ...rollOptions,
    });

    if (roll && this.system.attack) {
      Hooks.callAll("mmrpg.rollAttack", this, roll);
      Hooks.callAll("mmrpg.calcDamage", this, roll);
    }
    return roll;
  }
}
