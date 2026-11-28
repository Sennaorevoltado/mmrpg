import { MarvelDie } from "../dice/dietype/marvel-die.mjs";
import { rootOf } from "../helpers/compat.mjs";
import { damageOf, toInt, weaponMultiplier } from "../helpers/rules.mjs";
import {
  MARVEL_INDEX,
  RETRO_MODIFIER,
  activeResult,
  applyRetro,
  retroKind,
  retroUsed,
  rewriteFormula,
  summarizeD616,
} from "../helpers/d616.mjs";

/** O grupo de dados {d6, dM, d6} de uma rolagem d616, ou null se não for uma. */
export function d616Pool(roll) {
  const { PoolTerm, ParentheticalTerm } = foundry.dice.terms;
  const first = roll?.terms?.[0];
  let pool = null;
  if (first instanceof ParentheticalTerm && first.roll?.terms?.[0] instanceof PoolTerm) pool = first.roll.terms[0];
  else if (first instanceof PoolTerm) pool = first;
  if (!pool || pool.rolls?.length !== 3) return null;
  return pool.rolls[1]?.terms?.[0] instanceof MarvelDie ? pool : null;
}

/** Os três dados do grupo, na ordem {d6, dM, d6} (null onde faltar). */
export function poolDice(pool) {
  return [0, 1, 2].map((i) => pool?.rolls?.[i]?.dice?.[0] ?? pool?.rolls?.[i]?.terms?.[0] ?? null);
}

/** O dado Marvel do grupo mostra o resultado Fantástico (o "M")? */
export function isFantasticPool(pool) {
  return summarizeD616(poolDice(pool)).fantastic;
}

/** Fantástico Supremo: 6, M, 6 (total 18). */
export function isSupremePool(pool) {
  return summarizeD616(poolDice(pool)).supreme;
}

/**
 * Dano de um ataque: dado Marvel x (multiplicador - Redução de Dano do alvo) + valor do atributo,
 * dobrado num Sucesso Fantástico. Se a Redução de Dano deixa o multiplicador abaixo de 1, não há dano
 * (nem o do atributo).
 *
 * @param {object} input
 * @param {number} input.marvelValue    Resultado do dado Marvel (o "M" vale 6)
 * @param {number} input.multiplier     Multiplicador de dano do atributo
 * @param {number} [input.reduction=0]  Redução de Dano do alvo
 * @param {number} input.abilityScore   Valor do atributo
 * @param {boolean} [input.fantastic=false]
 * @returns {{net: number, dmg: number}}
 */
export function computeDamage(input) {
  return damageOf(input);
}

/* -------------------------------------------- */
/*  Edge e Trouble numa rolagem                 */
/* -------------------------------------------- */

/**
 * Aplica Edge ou Trouble a um dos dados de uma rolagem d616 já feita, na própria rolagem
 * (resultados, fórmula e total). Não mexe em mensagem nenhuma.
 *
 * @param {Roll} roll          A rolagem (use uma cópia: ela é alterada)
 * @param {PoolTerm} pool      O grupo de dados da rolagem
 * @param {number} dieIndex    0 = primeiro d6, 1 = dado Marvel, 2 = segundo d6
 * @param {"edge"|"trouble"} action
 * @param {number} rolledFace  Face que saiu na nova rolagem do dado
 * @returns {{kept: "current"|"rolled", before: number, after: number, delta: number}}
 */
export function applyRetroToRoll(roll, pool, dieIndex, action, rolledFace) {
  const die = poolDice(pool)[dieIndex];
  if (!die) throw new Error("Dado não encontrado na rolagem.");
  const marvel = dieIndex === MARVEL_INDEX;
  const out = applyRetro(die.results, action, rolledFace, { marvel });
  const modifier = RETRO_MODIFIER[action];

  // O dado passa a mostrar "2d6kh" (ou "kl") com os dois resultados, um deles descartado.
  die.results.splice(0, die.results.length, ...out.results);
  die.number = 2;
  die.modifiers = [modifier];
  const expression = `2d${marvel ? "m" : "6"}${modifier}`;
  if (Array.isArray(pool.terms)) pool.terms[dieIndex] = expression;
  const subRoll = pool.rolls[dieIndex];
  subRoll._formula = expression;
  if (subRoll._total !== undefined) subRoll._total = out.after;

  // O total da rolagem muda só pela diferença entre o resultado que ficou e o que estava.
  const total = Number.isFinite(Number(roll._total)) ? Number(roll._total) : Number(roll.total);
  roll._total = total + out.delta;
  roll._formula = rewriteFormula(roll._formula ?? roll.formula, dieIndex, action);
  return { kept: out.kept, before: out.before, after: out.after, delta: out.delta };
}

/* -------------------------------------------- */
/*  Cartão de dano                              */
/* -------------------------------------------- */

/**
 * Monta o HTML do cartão de dano (um bloco por alvo, ou um só se não há alvo).
 *
 * @param {object} input
 * @param {string} input.attackerName
 * @param {string} input.abilityName
 * @param {number} input.abilityScore
 * @param {string} input.typeName         "Saúde" ou "Foco"
 * @param {string} input.damageType       "health" ou "focus"
 * @param {number} input.marvelValue
 * @param {boolean} input.fantastic
 * @param {number} input.multiplier
 * @param {Array<{uuid?:string, name:string, reduction:number}>} [input.targets]
 * @returns {string}
 */
export function buildDamageCard({ attackerName, abilityName, abilityScore, typeName, damageType, marvelValue, fantastic, multiplier, targets = [] }) {
  const i18n = game.i18n;
  const esc = (text) => Handlebars.escapeExpression(String(text ?? ""));
  const rowsFor = targets.length ? targets : [{ uuid: "", name: "", reduction: 0 }];

  const rows = rowsFor.map(({ uuid, name, reduction }) => {
    const { net, dmg } = computeDamage({ marvelValue, multiplier, reduction, abilityScore, fantastic });
    const base = fantastic ? dmg / 2 : dmg;

    const calc = [];
    if (net < 1) {
      calc.push(i18n.format("MARVEL_MULTIVERSE.Damage.calcBlocked", { reduction, net }));
    } else {
      const key = reduction > 0 ? "calcReduced" : "calc";
      calc.push(
        i18n.format(`MARVEL_MULTIVERSE.Damage.${key}`, { die: marvelValue, net, multiplier, reduction, ability: abilityName, score: abilityScore, base })
      );
      if (fantastic) calc.push(i18n.format("MARVEL_MULTIVERSE.Damage.calcFantastic", { base, total: dmg }));
    }

    const apply =
      dmg > 0
        ? `<button type="button" class="mm-apply-damage" data-uuid="${esc(uuid)}" data-amount="${dmg}" data-type="${esc(damageType)}" data-source="${esc(attackerName)}"><i class="fas fa-burst"></i> ${esc(i18n.localize("MARVEL_MULTIVERSE.Damage.apply"))}</button>`
        : "";
    const badge = fantastic && dmg > 0 ? `<span class="mm-damage-badge">${esc(i18n.localize("MARVEL_MULTIVERSE.Damage.badgeFantastic"))}</span>` : "";

    // Com alvo, o nome e o botão ficam na primeira linha; sem alvo, o botão vai na linha do dano.
    const head = name ? `<div class="mm-damage-head"><span class="mm-damage-target">${esc(name)}</span>${apply}</div>` : "";
    return (
      `<div class="mm-damage-row${dmg > 0 ? "" : " -none"}">${head}` +
      `<div class="mm-damage-main"><span class="mm-damage-amount">${dmg}</span>` +
      `<span class="mm-damage-type">${esc(i18n.format("MARVEL_MULTIVERSE.Damage.to", { type: typeName }))}</span>${badge}${name ? "" : apply}</div>` +
      `<p class="mm-damage-calc">${calc.map(esc).join("<br/>")}</p>` +
      `</div>`
    );
  });
  return `<div class="mm-damage-card">${rows.join("")}</div>`;
}

/* -------------------------------------------- */
/*  Mensagem                                    */
/* -------------------------------------------- */

/**
 * Mensagem de chat do sistema: liga os botões do cartão de rolagem (Edge, Trouble e Dano).
 * @extends {ChatMessage}
 */
export class ChatMessageMarvel extends ChatMessage {
  /**
   * Chamado depois que o Foundry desenha cada mensagem (hook renderChatMessageHTML).
   * @param {ChatMessage} message
   * @param {HTMLElement|jQuery} html
   */
  static onRenderChatMessageHTML(message, html) {
    if (!(message instanceof ChatMessageMarvel)) return;
    message._enrichChatCard(rootOf(html));
  }

  /** O ator que falou (pelo token, se houver). */
  get speakerActor() {
    return ChatMessage.getSpeakerActor(this.speaker);
  }

  /** O usuário atual pode usar o botão de Dano desta rolagem? */
  get canUseRollButtons() {
    return game.user.isGM || this.isAuthor || !!this.speakerActor?.isOwner;
  }

  /** O usuário atual pode mudar esta rolagem (Edge e Trouble)? Só quem fez a rolagem e o Narrador podem editar a mensagem. */
  get canEditRoll() {
    return game.user.isGM || !!this.isAuthor;
  }

  /* -------------------------------------------- */

  /**
   * Liga ou esconde os botões do cartão e completa o que o modelo não sabe (Fantástico, soma, Edge/Trouble já usados).
   * @param {HTMLElement} html
   * @protected
   */
  _enrichChatCard(html) {
    if (!html?.querySelectorAll) return;

    this._enrichApplyButtons(html);

    const buttons = [...html.querySelectorAll("button.retroEdgeMode, button.damage")];
    const pool = d616Pool(this.rolls?.[0]);
    const isD616 = !!pool;
    if (isD616) this._decorateRollCard(html, pool);

    // Os botões só fazem sentido numa rolagem d616 e para quem pode usá-los.
    if (!isD616 || !this.canUseRollButtons) {
      for (const el of buttons) el.remove();
      html.querySelectorAll(".reroll-buttons").forEach((el) => el.remove());
      return;
    }
    if (!this.canEditRoll) html.querySelectorAll(".reroll-buttons").forEach((el) => el.remove());

    const isInitiative = !!this.getFlag("core", "initiativeRoll");

    // O botão de Dano só vale para ataques com um dos quatro atributos de dano.
    const info = this.getFlag("mmrpg", "roll");
    const canDamage = !isInitiative && info?.kind !== "noncom" && CONFIG.MARVEL_MULTIVERSE.damageAbilities.includes(info?.ability);
    if (!canDamage) html.querySelector("button.damage")?.remove();

    for (const el of html.querySelectorAll("button.retroEdgeMode")) {
      if (isInitiative) el.dataset.initiative = "true";
      el.addEventListener("click", (event) => this._onClickRetroButton(event));
    }
    html.querySelector("button.damage")?.addEventListener("click", (event) => this._onClickDamageButton(event));
  }

  /**
   * Completa o cartão de uma rolagem d616: aviso de Fantástico, a conta da soma e o que cada dado já recebeu de Edge ou Trouble.
   * Todos veem isto, mesmo sem poder mexer nos botões.
   * @param {HTMLElement} html
   * @param {PoolTerm} pool
   * @protected
   */
  _decorateRollCard(html, pool) {
    const root = html.querySelector(".marvel-roll");
    const dice = poolDice(pool);
    const summary = summarizeD616(dice);
    const i18n = game.i18n;

    root?.classList.toggle("is-fantastic", summary.fantastic);
    root?.classList.toggle("is-supreme", summary.supreme);

    // Aviso de Sucesso Fantástico, antes do total.
    if (summary.fantastic && !html.querySelector(".mm-fantastic")) {
      const anchor = html.querySelector(".mm-roll-foot") ?? html.querySelector(".dice-total");
      if (anchor) {
        const badge = document.createElement("div");
        badge.className = "mm-fantastic";
        badge.textContent = i18n.localize(summary.supreme ? "MARVEL_MULTIVERSE.FantasticSupreme" : "MARVEL_MULTIVERSE.Fantastic");
        if (summary.supreme) badge.classList.add("-supreme");
        anchor.before(badge);
      }
    }

    // A conta: o que cada dado soma e o bônus do atributo.
    const total = Number(this.rolls?.[0]?.total);
    const totalEl = html.querySelector(".dice-total");
    if (totalEl && Number.isFinite(total) && !totalEl.querySelector(".mm-total-sum")) {
      const bonus = total - summary.sum;
      const sum = document.createElement("span");
      sum.className = "mm-total-sum";
      sum.textContent = `${summary.values.join(" + ")}${bonus ? ` ${bonus > 0 ? "+" : "−"} ${Math.abs(bonus)}` : ""}`;
      totalEl.append(sum);
    }

    // Dado que já recebeu Edge ou Trouble: some o par de botões e fica uma etiqueta.
    html.querySelectorAll(".mm-die").forEach((section, index) => {
      const die = dice[Number(section.dataset.dieIndex ?? index)];
      if (!retroUsed(die?.results)) return;
      section.classList.add("has-retro");
      section.querySelector(".reroll-buttons")?.remove();
      const kind = retroKind(die.modifiers);
      if (kind && !section.querySelector(".mm-retro-tag")) {
        const tag = document.createElement("span");
        tag.className = `mm-retro-tag -${kind}`;
        tag.textContent = i18n.localize(kind === "edge" ? "MARVEL_MULTIVERSE.Roll.edgeApplied" : "MARVEL_MULTIVERSE.Roll.troubleApplied");
        section.append(tag);
      }
    });
  }

  /**
   * Botões "Aplicar" do cartão de dano: só aparecem para quem pode mexer no alvo (o Narrador sempre pode).
   * Sem alvo marcado, o dano vai para os tokens selecionados.
   * @param {HTMLElement} html
   * @protected
   */
  _enrichApplyButtons(html) {
    for (const button of html.querySelectorAll("button.mm-apply-damage")) {
      const uuid = button.dataset.uuid;
      const target = uuid ? fromUuidSync(uuid) : null;
      const targetActor = target?.actor ?? target;
      const allowed = game.user.isGM || (uuid ? !!targetActor?.isOwner : true);
      if (!allowed) {
        button.remove();
        continue;
      }
      button.addEventListener("click", (event) => this._onClickApplyDamage(event));
    }
  }

  /**
   * Aplica o dano do cartão na Saúde ou no Foco do alvo (ou dos tokens selecionados).
   * @param {PointerEvent} event
   * @protected
   */
  async _onClickApplyDamage(event) {
    event.stopPropagation();
    const button = event.currentTarget;
    const { uuid, amount, type, source } = button.dataset;
    let actors = [];
    if (uuid) {
      const doc = await fromUuid(uuid);
      const found = doc?.actor ?? doc;
      if (found) actors = [found];
    } else {
      actors = (globalThis.canvas?.tokens?.controlled ?? []).map((t) => t.actor).filter(Boolean);
    }
    if (!actors.length) {
      ui.notifications.warn(game.i18n.localize("MARVEL_MULTIVERSE.Damage.noTarget"));
      return;
    }
    button.disabled = true;
    for (const target of actors) {
      if (!target.isOwner) continue;
      await target.applyDamage(Number(amount), type, { source, announce: true });
    }
  }

  /** Mostra na tela o que deu errado num botão do cartão (antes o erro sumia sem aviso). */
  _reportChatError(error) {
    console.error("mmrpg | erro no botão do cartão de rolagem", error);
    ui.notifications?.error(game.i18n.format("MARVEL_MULTIVERSE.Warn.chatActionFailed", { error: error?.message ?? String(error) }));
  }

  /* -------------------------------------------- */
  /*  Dano                                        */
  /* -------------------------------------------- */

  /**
   * Clique no botão de dano.
   * @param {PointerEvent} event
   * @protected
   */
  async _onClickDamageButton(event) {
    event.stopPropagation();
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await this._handleDamageChatButton();
    } catch (error) {
      this._reportChatError(error);
    } finally {
      button.disabled = false;
    }
  }

  /**
   * O personagem que fez a rolagem: pelo que a mensagem diz (token ou ator) e, se isso falhar, pelo token selecionado.
   * @param {object} info   Dados da rolagem guardados na mensagem
   * @returns {Promise<Actor|null>}
   * @protected
   */
  async _resolveRollActor(info = {}) {
    let actor = this.speakerActor;
    if (!actor && info.actorUuid) {
      const doc = await fromUuid(info.actorUuid);
      actor = doc?.actor ?? doc ?? null;
    }
    if (!actor) actor = globalThis.canvas?.tokens?.controlled?.[0]?.actor ?? null;
    return actor;
  }

  /**
   * Calcula o dano da rolagem e o mostra no chat. Se há alvos marcados, mostra um por alvo.
   * O dado Marvel que vale é o que está ativo na rolagem agora, depois de Edge ou Trouble.
   * @protected
   */
  async _handleDamageChatButton() {
    const config = CONFIG.MARVEL_MULTIVERSE;
    const info = this.getFlag("mmrpg", "roll") ?? {};
    const abilityKey = info.ability;
    const notify = (key) => ui.notifications.warn(game.i18n.localize(`MARVEL_MULTIVERSE.Warn.${key}`));

    if (!config.damageAbilities.includes(abilityKey)) return notify("noDamageAbility");
    const actor = await this._resolveRollActor(info);
    if (!actor) return notify("noRollActor");

    const pool = d616Pool(this.rolls?.[0]);
    const marvelDie = poolDice(pool)[MARVEL_INDEX];
    if (!pool || !activeResult(marvelDie?.results)) return notify("noMarvelDie");
    const { marvelValue, fantastic } = summarizeD616(poolDice(pool));

    const damageType = info.damageType in config.damageTypes ? info.damageType : "health";
    const ability = actor.system.abilities[abilityKey];
    if (!ability) return notify("noDamageAbility");
    // Arma: o bônus dela entra no multiplicador (granada usa o próprio multiplicador).
    const weapon = info.itemId ? actor.items.get(info.itemId) : null;
    const multiplier = weapon?.type === "weapon" ? weaponMultiplier(ability.damageMultiplier, weapon.system.damageMultiplierBonus) : toInt(ability.damageMultiplier);

    const targets = [...game.user.targets]
      .map((t) => t.actor)
      .filter(Boolean)
      .map((target) => ({
        uuid: target.uuid,
        name: target.name,
        reduction: toInt(damageType === "focus" ? target.system?.focusDamageReduction : target.system?.healthDamageReduction),
      }));

    const abilityName = game.i18n.localize(config.abilities[abilityKey]);
    const content = buildDamageCard({
      attackerName: actor.name,
      abilityName,
      abilityScore: toInt(ability.value),
      typeName: game.i18n.localize(config.damageTypes[damageType]),
      damageType,
      marvelValue,
      fantastic,
      multiplier,
      targets,
    });

    return ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      rollMode: game.settings.get("core", "rollMode"),
      flavor: `${Handlebars.escapeExpression(abilityName)} &middot; ${Handlebars.escapeExpression(game.i18n.localize("MARVEL_MULTIVERSE.Damage.title"))}`,
      content,
    });
  }

  /* -------------------------------------------- */
  /*  Edge e Trouble depois da rolagem            */
  /* -------------------------------------------- */

  /**
   * Clique num botão de Edge ou Trouble de um dos dados.
   * @param {PointerEvent} event
   * @protected
   */
  async _onClickRetroButton(event) {
    event.stopPropagation();
    const target = event.currentTarget;
    const action = target.dataset.retroAction;
    const isInit = !!target.dataset.initiative;
    const dieIndex = Math.round(Number(target.dataset.index));

    const group = target.closest(".reroll-buttons");
    const buttons = [...(group?.querySelectorAll("button") ?? [target])];
    for (const button of buttons) button.disabled = true;
    try {
      await this._handleChatButton(action, dieIndex, isInit);
    } catch (error) {
      this._reportChatError(error);
    } finally {
      for (const button of buttons) button.disabled = false;
    }
  }

  /**
   * Rola de novo um dos dados e fica com o melhor (Edge) ou o pior (Trouble).
   * A rolagem da mensagem é copiada, alterada e gravada de volta; o resto da mensagem
   * (quem falou, autor, flags) não é tocado.
   * @param {"edge"|"trouble"} action
   * @param {number} dieIndex   0 = primeiro d6, 1 = dado Marvel, 2 = segundo d6
   * @param {boolean} isInit    A rolagem é de iniciativa?
   * @protected
   */
  async _handleChatButton(action, dieIndex, isInit) {
    if (!Object.hasOwn(RETRO_MODIFIER, action) || ![0, 1, 2].includes(dieIndex)) throw new Error("Missing Information");
    if (!this.canEditRoll) return ui.notifications.warn(game.i18n.localize("MARVEL_MULTIVERSE.Warn.retroNotYours"));

    const source = this.rolls?.[0];
    if (!source) return;
    const roll = source.constructor.fromData(source.toJSON());
    const pool = d616Pool(roll);
    if (!pool) return;

    const die = poolDice(pool)[dieIndex];
    if (retroUsed(die?.results)) return ui.notifications.warn(game.i18n.localize("MARVEL_MULTIVERSE.Warn.retroUsed"));

    // Um dado novo só (o d6 ou o dado Marvel), em vez de rolar dois e descartar um.
    const extra = await new Roll(dieIndex === MARVEL_INDEX ? "1dm" : "1d6").evaluate();
    const rolledFace = extra.dice[0].results[0].result;
    applyRetroToRoll(roll, pool, dieIndex, action, rolledFace);

    if (isInit) {
      const actorId = this.speakerActor?.id;
      const combatant = game.combat?.combatants.find((c) => c.actorId === actorId);
      if (combatant) await combatant.update({ initiative: roll.total });
    }

    // Só a rolagem e o texto do total mudam.
    return this.update({ rolls: [JSON.stringify(roll.toJSON())], content: String(roll.total) });
  }
}
