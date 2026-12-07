import { MarvelDie } from "../dice/dietype/marvel-die.mjs";
import { checkOutcome, defenseKeyFor, evaluateTargets, parseDifficulty } from "../helpers/check.mjs";
import { disarmOutcome, disarmOutcomeKey } from "../helpers/disarm.mjs";
import { confirmDialog, rootOf } from "../helpers/compat.mjs";
import { damageOf, toInt, weaponMultiplier } from "../helpers/rules.mjs";
import {
  MARVEL_INDEX,
  RETRO_MODIFIER,
  activeResult,
  applyRetro,
  baseAction,
  bestDieIndex,
  initiativeBonus,
  retroActions,
  retroBlockedReason,
  retroExpression,
  rewriteFormula,
  summarizeD616,
  worstDieIndex,
} from "../helpers/d616.mjs";
import { karmaSpentOn, withKarmaSpent } from "../helpers/karma.mjs";
import { askKarmaDie, askKarmaTarget } from "../helpers/karma-dialogs.mjs";
import { karmaPlanOk, payKarma, planKarma } from "../helpers/vitals.mjs";
import { openTeamManeuver } from "../helpers/team-maneuver-app.mjs";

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
 * (resultados, fórmula e total). Não mexe em mensagem nenhuma. Edges e troubles se empilham: o mesmo
 * dado pode ser re-rolado de novo (o resultado que vale disputa com o novo; os antigos ficam descartados).
 *
 * @param {Roll} roll          A rolagem (use uma cópia: ela é alterada)
 * @param {PoolTerm} pool      O grupo de dados da rolagem
 * @param {number} dieIndex    0 = primeiro d6, 1 = dado Marvel, 2 = segundo d6
 * @param {"edge"|"trouble"} action
 * @param {number} rolledFace  Face que saiu na nova rolagem do dado
 * @param {object} [options]
 * @param {boolean} [options.karma=false]  O re-roll foi pago com Karma (aparece com uma estrela no cartão)
 * @returns {{kept: "current"|"rolled", before: number, after: number, delta: number, beforeFace: number, afterFace: number}}
 *   `before` e `after` são o que o dado somava (o "M" vale 6); `beforeFace` e `afterFace` são as faces (o "M" é 1).
 */
export function applyRetroToRoll(roll, pool, dieIndex, action, rolledFace, { karma = false } = {}) {
  const die = poolDice(pool)[dieIndex];
  if (!die) throw new Error("Dado não encontrado na rolagem.");
  const marvel = dieIndex === MARVEL_INDEX;
  const beforeFace = toInt(activeResult(die.results)?.result);
  const out = applyRetro(die.results, action, rolledFace, { marvel });
  const afterFace = toInt(activeResult(out.results)?.result);

  // O que o dado já recebeu e o que recebe agora, em ordem. Fica guardado no dado para o cartão mostrar.
  const actions = [...retroActions(die), karma ? `karma-${action}` : action];
  const expression = retroExpression(marvel ? "m" : "6", actions);
  const modifiers = [];
  for (const a of actions) if (modifiers.at(-1) !== RETRO_MODIFIER[baseAction(a)]) modifiers.push(RETRO_MODIFIER[baseAction(a)]);

  // O dado passa a mostrar "2d6kh" (ou "kl") com os resultados, os que não valem descartados.
  die.results.splice(0, die.results.length, ...out.results);
  die.number = actions.length + 1;
  die.modifiers = modifiers;
  die.options = { ...(die.options ?? {}), retro: actions };
  if (Array.isArray(pool.terms)) pool.terms[dieIndex] = expression;
  const subRoll = pool.rolls[dieIndex];
  subRoll._formula = expression;
  if (subRoll._total !== undefined) subRoll._total = out.after;

  // O total da rolagem muda só pela diferença entre o resultado que ficou e o que estava.
  const total = Number.isFinite(Number(roll._total)) ? Number(roll._total) : Number(roll.total);
  roll._total = total + out.delta;
  roll._formula = rewriteFormula(roll._formula ?? roll.formula, dieIndex, actions);
  return { kept: out.kept, before: out.before, after: out.after, delta: out.delta, beforeFace, afterFace };
}

/**
 * Vira em "M" o dado Marvel de uma rolagem d616 já feita (o efeito da Trama Sinistra "mude o dado Marvel para M").
 * É um Edge garantido: o dado é re-rolado com a face M, que sempre vale mais, então o M fica.
 *
 * @param {Roll} roll   A rolagem (já avaliada; ela é alterada)
 * @returns {{changed: boolean, total: number}|null}   `null` se não é um d616; `changed` é falso se o dado já era M
 */
export function forceMarvelM(roll) {
  const pool = d616Pool(roll);
  const marvel = pool ? poolDice(pool)[MARVEL_INDEX] : null;
  const current = activeResult(marvel?.results);
  if (!current) return null;
  if (toInt(current.result) === 1) return { changed: false, total: Number(roll.total) };
  applyRetroToRoll(roll, pool, MARVEL_INDEX, "edge", 1);
  return { changed: true, total: Number(roll.total) };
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
export function buildDamageCard({ attackerName, abilityName, abilityScore, typeName, damageType, marvelValue, fantastic, multiplier, targets = [], bonuses = [] }) {
  const i18n = game.i18n;
  const esc = (text) => Handlebars.escapeExpression(String(text ?? ""));
  const rowsFor = targets.length ? targets : [{ uuid: "", name: "", reduction: 0 }];
  // Bônus de dano (Foco gasto no ataque, efeito do Anger): somam ao atributo.
  const extras = bonuses.filter((b) => toInt(b?.value) !== 0);
  const bonus = extras.reduce((sum, b) => sum + toInt(b.value), 0);

  const rows = rowsFor.map(({ uuid, name, reduction }) => {
    const { net, dmg } = computeDamage({ marvelValue, multiplier, reduction, abilityScore: toInt(abilityScore) + bonus, fantastic });
    const base = fantastic ? dmg / 2 : dmg;

    const calc = [];
    if (net < 1) {
      calc.push(i18n.format("MARVEL_MULTIVERSE.Damage.calcBlocked", { reduction, net }));
    } else {
      const keys = bonus
        ? ["MARVEL_MULTIVERSE.Damage.calcBonus", "MARVEL_MULTIVERSE.Damage.calcReducedBonus"]
        : ["MARVEL_MULTIVERSE.Damage.calc", "MARVEL_MULTIVERSE.Damage.calcReduced"];
      calc.push(
        i18n.format(keys[reduction > 0 ? 1 : 0], { die: marvelValue, net, multiplier, reduction, ability: abilityName, score: abilityScore, bonus, base })
      );
      if (bonus) {
        const list = extras.map((b) => `${toInt(b.value) > 0 ? "+" : ""}${toInt(b.value)} (${b.label})`).join(", ");
        calc.push(i18n.format("MARVEL_MULTIVERSE.Damage.calcBonusFrom", { list }));
      }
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

/**
 * Monta o bloco "NA e Defesa" do cartão de rolagem: se o total passou da NA pedida e, num ataque,
 * se acertou a Defesa de cada alvo que estava marcado na hora. É chamado a cada desenho do cartão,
 * então acompanha Edge e Trouble (o total muda).
 *
 * @param {object} input
 * @param {number} input.total                Total da rolagem agora
 * @param {boolean} [input.supreme]           Fantástico Supremo (6, M, 6): sucesso automático
 * @param {number|null} [input.difficulty]    NA pedida (ou nada)
 * @param {string} [input.abilityKey]         Atributo do ataque (a Defesa lida é a do mesmo atributo, salvo se `defenseKey` mandar outra)
 * @param {string} [input.defenseKey]         Atributo da Defesa que o poder manda conferir (vazio: o do ataque)
 * @param {Array<{uuid: string, name: string}>} [input.targets]
 * @param {(uuid: string) => Actor|null} [input.resolve]
 * @param {(actor: Actor|null) => boolean} [input.canSeeDefense]  Quem vê o número da Defesa (o Narrador e o dono do alvo)
 * @returns {string}   HTML, ou "" se não há nada para mostrar
 */
export function buildCheckBlock({ total, supreme = false, difficulty = null, abilityKey = "", defenseKey = "", targets = [], resolve = () => null, canSeeDefense = () => false }) {
  const i18n = game.i18n;
  const esc = (text) => Handlebars.escapeExpression(String(text ?? ""));
  const parts = [];

  const na = parseDifficulty(difficulty);
  if (na) {
    const { success, auto } = checkOutcome({ total, supreme, target: na });
    const result = i18n.localize(success ? "MARVEL_MULTIVERSE.Check.success" : "MARVEL_MULTIVERSE.Check.fail");
    const note = auto ? ` <small>(${esc(i18n.localize("MARVEL_MULTIVERSE.Check.auto"))})</small>` : "";
    parts.push(`<p class="mm-check-line ${success ? "-success" : "-fail"}"><span>${esc(i18n.format("MARVEL_MULTIVERSE.Check.difficulty", { na }))}</span> <b>${esc(result)}</b>${note}</p>`);
  }

  const evaluated = abilityKey && targets?.length ? evaluateTargets({ total, supreme, abilityKey: defenseKeyFor(defenseKey, abilityKey, Object.keys(CONFIG.MARVEL_MULTIVERSE.abilities)), targets, resolve }) : [];
  if (evaluated.length) {
    const rows = evaluated.map((t) => {
      const state = t.hit === null ? "unknown" : t.hit ? "hit" : "miss";
      const label = t.hit === null ? "\u2014" : i18n.localize(t.hit ? "MARVEL_MULTIVERSE.Check.hit" : "MARVEL_MULTIVERSE.Check.miss");
      const defense = t.defense !== null && canSeeDefense(t.actor) ? `<span class="mm-check-defense">${esc(i18n.format("MARVEL_MULTIVERSE.Check.defense", { defense: t.defense }))}</span>` : "";
      const note = t.auto ? ` <small>(${esc(i18n.localize("MARVEL_MULTIVERSE.Check.auto"))})</small>` : "";
      return `<li class="mm-check-target -${state}"><span class="mm-check-name">${esc(t.name)}</span>${defense}<b class="mm-check-result">${esc(label)}</b>${note}</li>`;
    });
    parts.push(`<ul class="mm-check-targets">${rows.join("")}</ul>`);
  }

  return parts.length ? `<div class="mm-check">${parts.join("")}</div>` : "";
}

/**
 * Monta o bloco "Desarmar" do cartão de rolagem: o que acontece com o objeto de cada alvo (ou, sem alvo marcado, o que acontece
 * se o ataque acertar). É chamado a cada desenho do cartão, então acompanha Edge e Trouble (o Fantástico muda).
 *
 * @param {object} input
 * @param {boolean} [input.fantastic]   O dado Marvel é M agora
 * @param {string} [input.ability]      Atributo do ataque
 * @param {boolean} [input.iconic]      O item é icônico
 * @param {number} [input.troubles]     Quantos Troubles a ação pede (para o lembrete)
 * @param {Array<{name: string, hit: boolean|null}>} [input.rows]  Um por alvo marcado (`hit` nulo: a Defesa não é conhecida)
 * @returns {string}
 */
export function buildDisarmBlock({ fantastic = false, ability = "mle", iconic = false, troubles = 1, rows = [] }) {
  const i18n = game.i18n;
  const esc = (text) => Handlebars.escapeExpression(String(text ?? ""));
  const text = (hit) => {
    const outcome = disarmOutcome({ hit, fantastic, ability, iconic });
    return i18n.localize(`MARVEL_MULTIVERSE.Disarm.Card.${disarmOutcomeKey(outcome, fantastic)}`);
  };
  const head = `<p class="mm-disarm-head"><b>${esc(i18n.localize("MARVEL_MULTIVERSE.Disarm.title"))}</b> <small>${esc(troubles ? i18n.format("MARVEL_MULTIVERSE.Disarm.Card.troubles", { troubles }) : i18n.localize("MARVEL_MULTIVERSE.Disarm.Card.noTrouble"))}</small></p>`;
  const how = troubles ? `<p class="mm-note">${esc(i18n.localize("MARVEL_MULTIVERSE.Disarm.Card.troubleHow"))}</p>` : "";
  const known = rows.filter((row) => row.hit !== null);
  const body = known.length
    ? `<ul class="mm-disarm-rows">${known
        .map((row) => `<li class="mm-disarm-row -${row.hit ? "hit" : "miss"}"><span class="mm-check-name">${esc(row.name)}</span><span class="mm-disarm-text">${esc(text(row.hit))}</span></li>`)
        .join("")}</ul>`
    : `<p class="mm-disarm-line">${esc(i18n.localize("MARVEL_MULTIVERSE.Disarm.Card.ifHit"))} ${esc(text(null))}</p>`;
  return `<div class="mm-disarm">${head}${how}${body}<p class="mm-note">${esc(i18n.localize("MARVEL_MULTIVERSE.Disarm.Card.pickUp"))}</p></div>`;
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

    // Cartão da reunião de manobra de equipe: só tem o botão que abre a janela.
    if (this.getFlag("mmrpg", "teamManeuver")) {
      this._enrichTeamCard(html);
      return;
    }

    this._enrichApplyButtons(html);

    const buttons = [...html.querySelectorAll("button.retroEdgeMode, button.damage, button.mm-karma-btn")];
    const pool = d616Pool(this.rolls?.[0]);
    const isD616 = !!pool;
    if (isD616) {
      this._decorateRollCard(html, pool);
      this._decorateCheck(html, pool);
      this._decorateDisarm(html, pool);
    }

    // Os botões só fazem sentido numa rolagem d616 e para quem pode usá-los.
    if (!isD616 || !this.canUseRollButtons) {
      for (const el of buttons) el.remove();
      html.querySelectorAll(".reroll-buttons, .mm-karma-row").forEach((el) => el.remove());
      return;
    }
    if (!this.canEditRoll) html.querySelectorAll(".reroll-buttons").forEach((el) => el.remove());

    const isInitiative = !!this.getFlag("core", "initiativeRoll");

    // O botão de Dano só vale para ataques com um dos quatro atributos de dano.
    const info = this.getFlag("mmrpg", "roll");
    const canDamage = !isInitiative && !info?.disarm && info?.kind !== "noncom" && CONFIG.MARVEL_MULTIVERSE.damageAbilities.includes(info?.ability);
    if (!canDamage) html.querySelector("button.damage")?.remove();

    // Karma: quem fez a rolagem gasta 1 Karma para um Edge; o Narrador gasta o do alvo para dar Trouble. Recuperação com Karma não aceita.
    const karmaRow = html.querySelector(".mm-karma-row");
    if (karmaRow) {
      if (info?.noKarma || !this.canEditRoll) karmaRow.querySelector("button.mm-karma-btn.-edge")?.remove();
      if (info?.noKarma || !game.user.isGM) karmaRow.querySelector("button.mm-karma-btn.-trouble")?.remove();
      if (!karmaRow.querySelector("button")) karmaRow.remove();
    }

    for (const el of html.querySelectorAll("button.retroEdgeMode")) {
      if (isInitiative) el.dataset.initiative = "true";
      el.addEventListener("click", (event) => this._onClickRetroButton(event));
    }
    for (const el of html.querySelectorAll("button.mm-karma-btn")) el.addEventListener("click", (event) => this._onClickKarmaButton(event));
    html.querySelector("button.damage")?.addEventListener("click", (event) => this._onClickDamageButton(event));
  }

  /**
   * Liga o botão "Abrir" do cartão da manobra de equipe.
   * @param {HTMLElement} html
   * @protected
   */
  _enrichTeamCard(html) {
    for (const el of html.querySelectorAll("button.mm-team-open")) {
      el.addEventListener("click", (event) => {
        event.preventDefault();
        openTeamManeuver({ messageId: this.id });
      });
    }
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

    // Iniciativa Fantástica: lembra da rodada bônus; no 6M6, do dado Marvel que vira M (regra da Iniciativa Fantástica Suprema).
    const bonus = this.getFlag("core", "initiativeRoll") ? initiativeBonus(summary) : null;
    if (bonus && !html.querySelector(".mm-initiative-note")) {
      const anchor = html.querySelector(".mm-roll-foot") ?? html.querySelector(".dice-total");
      if (anchor) {
        const note = document.createElement("div");
        note.className = "mm-initiative-note";
        note.textContent = i18n.localize(bonus === "supreme" ? "MARVEL_MULTIVERSE.Roll.initiativeSupreme" : "MARVEL_MULTIVERSE.Roll.initiativeFantastic");
        anchor.before(note);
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

    // O que cada dado já recebeu de Edge e Trouble (um dado pode receber vários), com estrela se foi pago com Karma.
    html.querySelectorAll(".mm-die").forEach((section, index) => {
      const die = dice[Number(section.dataset.dieIndex ?? index)];
      const actions = retroActions(die);
      if (!actions.length) return;
      section.classList.add("has-retro");
      section.querySelectorAll(".dice-rolls .roll.discarded").forEach((chip, slot) => chip.style.setProperty("--slot", String(slot)));
      if (section.querySelector(".mm-retro-tags")) return;
      const tags = document.createElement("div");
      tags.className = "mm-retro-tags";
      for (const action of actions) {
        const kind = baseAction(action);
        if (!Object.hasOwn(RETRO_MODIFIER, kind)) continue;
        const tag = document.createElement("span");
        tag.className = `mm-retro-tag -${kind}${action.startsWith("karma-") ? " is-karma" : ""}`;
        tag.textContent = i18n.localize(kind === "edge" ? "MARVEL_MULTIVERSE.Roll.edgeApplied" : "MARVEL_MULTIVERSE.Roll.troubleApplied");
        tags.append(tag);
      }
      section.append(tags);
    });

    // Quem gastou Karma neste teste (todos veem).
    const spent = this.getFlag("mmrpg", "roll")?.karma ?? {};
    const names = Object.entries(spent)
      .filter(([, n]) => toInt(n) > 0)
      .map(([id, n]) => `${game.actors?.get(id)?.name ?? "?"}${toInt(n) > 1 ? ` ×${toInt(n)}` : ""}`);
    const spentEl = html.querySelector(".mm-karma-spent");
    if (spentEl) {
      if (names.length) {
        spentEl.textContent = i18n.format("MARVEL_MULTIVERSE.Karma.spentOnRoll", { names: names.join(", ") });
        spentEl.hidden = false;
      } else spentEl.remove();
    }
  }

  /**
   * Mostra a NA pedida (Sucesso ou Falha) e, num ataque, o Acerto ou Erro contra cada alvo marcado.
   * O número da Defesa só aparece para o Narrador e para o dono do alvo.
   * @param {HTMLElement} html
   * @param {PoolTerm} pool
   * @protected
   */
  _decorateCheck(html, pool) {
    if (html.querySelector(".mm-check")) return;
    const total = Number(this.rolls?.[0]?.total);
    if (!Number.isFinite(total)) return;
    const info = this.getFlag("mmrpg", "roll") ?? {};
    const isAttack = info.kind !== "noncom" && CONFIG.MARVEL_MULTIVERSE.damageAbilities.includes(info.ability);
    const block = buildCheckBlock({
      total,
      supreme: summarizeD616(poolDice(pool)).supreme,
      difficulty: info.difficulty,
      abilityKey: isAttack ? info.ability : "",
      defenseKey: isAttack ? info.defense : "",
      targets: isAttack && Array.isArray(info.targets) ? info.targets : [],
      resolve: (uuid) => {
        try {
          return fromUuidSync(uuid);
        } catch (error) {
          return null;
        }
      },
      canSeeDefense: (actor) => game.user.isGM || !!actor?.isOwner,
    });
    if (!block) return;
    const anchor = html.querySelector(".mm-roll-foot") ?? html.querySelector(".dice-total");
    anchor?.insertAdjacentHTML("afterend", block);
  }

  /**
   * Cartão de um Desarmar: mostra o que acontece com o objeto de cada alvo marcado (ou, sem alvo, o que acontece se acertar).
   * @param {HTMLElement} html
   * @param {PoolTerm} pool
   * @protected
   */
  _decorateDisarm(html, pool) {
    const info = this.getFlag("mmrpg", "roll") ?? {};
    if (!info.disarm || html.querySelector(".mm-disarm")) return;
    const total = Number(this.rolls?.[0]?.total);
    if (!Number.isFinite(total)) return;
    const summary = summarizeD616(poolDice(pool));
    const targets = Array.isArray(info.targets) ? info.targets : [];
    const evaluated = targets.length
      ? evaluateTargets({
          total,
          supreme: summary.supreme,
          abilityKey: defenseKeyFor(info.defense, info.ability, Object.keys(CONFIG.MARVEL_MULTIVERSE.abilities)),
          targets,
          resolve: (uuid) => {
            try {
              return fromUuidSync(uuid);
            } catch (error) {
              return null;
            }
          },
        })
      : [];
    const block = buildDisarmBlock({
      fantastic: summary.fantastic,
      ability: info.ability,
      iconic: !!info.disarm.iconic,
      troubles: toInt(info.disarm.troubles),
      rows: evaluated.map((t) => ({ name: t.name, hit: t.hit })),
    });
    const anchor = html.querySelector(".mm-check") ?? html.querySelector(".mm-roll-foot") ?? html.querySelector(".dice-total");
    anchor?.insertAdjacentHTML("afterend", block);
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

    // Ataque de um grupo da Grande Luta: sem alvo marcado, o dano vai para os heróis que a rolagem acertou.
    let chosen = [...game.user.targets].map((t) => t.actor).filter(Boolean);
    if (!chosen.length && info.groupAttack) chosen = this._groupAttackHits(info, pool);
    const targets = chosen
      .map((target) => ({
        uuid: target.uuid,
        name: target.name,
        reduction: toInt(damageType === "focus" ? target.system?.focusDamageReduction : target.system?.healthDamageReduction),
      }));

    const abilityName = game.i18n.localize(config.abilities[abilityKey]);
    // Bônus de dano: o Foco gasto a mais neste ataque e os efeitos da ficha (Anger, em Corpo a Corpo).
    const bonuses = [];
    if (toInt(info.damageBonus)) {
      bonuses.push({ value: toInt(info.damageBonus), label: game.i18n.format("MARVEL_MULTIVERSE.FocusBoost.bonusLabel", { focus: toInt(info.focusSpent) }) });
    }
    if (toInt(ability.damageBonus)) bonuses.push({ value: toInt(ability.damageBonus), label: game.i18n.localize("MARVEL_MULTIVERSE.FocusBoost.effectLabel") });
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
      bonuses,
    });

    return ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      rollMode: game.settings.get("core", "rollMode"),
      flavor: `${Handlebars.escapeExpression(abilityName)} &middot; ${Handlebars.escapeExpression(game.i18n.localize("MARVEL_MULTIVERSE.Damage.title"))}`,
      content,
    });
  }

  /**
   * Os heróis que o ataque de um grupo acertou (pelos alvos guardados na rolagem e o total de agora).
   * @param {object} info   `flags.mmrpg.roll`
   * @param {PoolTerm} pool
   * @returns {Actor[]}
   * @protected
   */
  _groupAttackHits(info, pool) {
    const total = Number(this.rolls?.[0]?.total);
    if (!Number.isFinite(total) || !Array.isArray(info.targets)) return [];
    return evaluateTargets({
      total,
      supreme: summarizeD616(poolDice(pool)).supreme,
      abilityKey: defenseKeyFor(info.defense, info.ability, Object.keys(CONFIG.MARVEL_MULTIVERSE.abilities)),
      targets: info.targets,
      resolve: (uuid) => {
        try {
          return fromUuidSync(uuid);
        } catch (error) {
          return null;
        }
      },
    })
      .filter((row) => row.hit && row.actor)
      .map((row) => row.actor);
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
   * Edge ou Trouble de graça (de um poder, do Narrador...) num dos dados.
   * @param {"edge"|"trouble"} action
   * @param {number} dieIndex   0 = primeiro d6, 1 = dado Marvel, 2 = segundo d6
   * @param {boolean} isInit    A rolagem é de iniciativa?
   * @protected
   */
  async _handleChatButton(action, dieIndex, isInit) {
    if (!Object.hasOwn(RETRO_MODIFIER, action) || ![0, 1, 2].includes(dieIndex)) throw new Error("Missing Information");
    if (!this.canEditRoll) return ui.notifications.warn(game.i18n.localize("MARVEL_MULTIVERSE.Warn.retroNotYours"));
    return this._retroDie({ action, dieIndex, isInit });
  }

  /**
   * Rola de novo um dos dados e fica com o melhor (Edge) ou o pior (Trouble).
   * A rolagem da mensagem é copiada, alterada e gravada de volta; o resto da mensagem
   * (quem falou, autor, flags) não é tocado. Edge e Trouble se empilham no mesmo dado; só o
   * Trouble num Fantástico Supremo (6, M, 6) não vale, porque ele ignora Trouble.
   *
   * @param {object} input
   * @param {"edge"|"trouble"} input.action
   * @param {number} input.dieIndex
   * @param {boolean} [input.isInit]
   * @param {{actorId: string}|null} [input.karma]   Quem pagou com Karma (o gasto fica na mensagem)
   * @returns {Promise<{kept: string, before: number, after: number, beforeFace: number, afterFace: number, total: number}|null>}
   *   O que mudou, ou `null` se nada mudou.
   * @protected
   */
  async _retroDie({ action, dieIndex, isInit = false, karma = null }) {
    const source = this.rolls?.[0];
    if (!source) return null;
    const roll = source.constructor.fromData(source.toJSON());
    const pool = d616Pool(roll);
    if (!pool) return null;

    if (retroBlockedReason(action, summarizeD616(poolDice(pool))) === "supreme") {
      ui.notifications.warn(game.i18n.localize("MARVEL_MULTIVERSE.Warn.supremeNoTrouble"));
      return null;
    }

    // Um dado novo só (o d6 ou o dado Marvel), em vez de rolar dois e descartar um.
    const extra = await new Roll(dieIndex === MARVEL_INDEX ? "1dm" : "1d6").evaluate();
    const rolledFace = extra.dice[0].results[0].result;
    const out = applyRetroToRoll(roll, pool, dieIndex, action, rolledFace, { karma: !!karma });

    if (isInit) {
      const actorId = this.speakerActor?.id;
      const combatant = game.combat?.combatants.find((c) => c.actorId === actorId);
      if (combatant) await combatant.update({ initiative: roll.total });
    }

    // Só a rolagem, o texto do total e (se foi Karma) quem já gastou neste teste mudam.
    const data = { rolls: [JSON.stringify(roll.toJSON())], content: String(roll.total) };
    if (karma) data.flags = { mmrpg: { roll: { karma: withKarmaSpent(this.getFlag("mmrpg", "roll"), karma.actorId) } } };
    await this.update(data);
    return { ...out, total: roll.total };
  }

  /* -------------------------------------------- */
  /*  Karma                                       */
  /* -------------------------------------------- */

  /**
   * Clique num botão de Karma do cartão.
   * @param {PointerEvent} event
   * @protected
   */
  async _onClickKarmaButton(event) {
    event.stopPropagation();
    const button = event.currentTarget;
    const row = button.closest(".mm-karma-row");
    const buttons = [...(row?.querySelectorAll("button") ?? [button])];
    for (const el of buttons) el.disabled = true;
    try {
      await this._handleKarmaButton(button.dataset.karma === "trouble" ? "trouble" : "edge");
    } catch (error) {
      this._reportChatError(error);
    } finally {
      for (const el of buttons) el.disabled = false;
    }
  }

  /**
   * Gasta 1 Karma neste teste. Edge: quem fez a rolagem re-rola um dado à escolha e fica com o melhor.
   * Trouble: o Narrador gasta o Karma do alvo, e o atacante re-rola o MELHOR dos dados e fica com o pior.
   * Cada personagem gasta no máximo 1 Karma por teste (Weird pode mais, e cria Bad Karma).
   * @param {"edge"|"trouble"} kind
   * @protected
   */
  async _handleKarmaButton(kind) {
    const i18n = game.i18n;
    const warn = (key, data) => ui.notifications.warn(i18n.format(`MARVEL_MULTIVERSE.${key}`, data ?? {}));
    const info = this.getFlag("mmrpg", "roll") ?? {};
    if (info.noKarma) return warn("Karma.no.recovery");

    const pool = d616Pool(this.rolls?.[0]);
    if (!pool) return null;
    const dice = poolDice(pool);
    const summary = summarizeD616(dice);
    const isInit = !!this.getFlag("core", "initiativeRoll");
    const dieName = (index) => i18n.localize(`MARVEL_MULTIVERSE.Karma.die.${index}`);
    const faceOf = (index) => {
      const face = toInt(activeResult(dice[index]?.results)?.result);
      return index === MARVEL_INDEX && face === 1 ? "M" : String(face);
    };

    if (kind === "trouble") {
      if (!game.user.isGM) return warn("Karma.no.gmOnly");
      if (retroBlockedReason("trouble", summary) === "supreme") return warn("Warn.supremeNoTrouble");
    } else if (!this.canEditRoll) {
      return warn("Warn.retroNotYours");
    }

    let spender;
    let dieIndex;
    let planInfo;
    if (kind === "edge") {
      spender = await this._resolveRollActor(info);
      if (!spender) return warn("Warn.noRollActor");
      if (!spender.isOwner) return warn("Karma.no.notOwner", { name: spender.name });
      planInfo = planKarma(spender, karmaSpentOn(info, spender.id));
      if (!karmaPlanOk(planInfo, spender.name)) return null;

      const worst = worstDieIndex(dice);
      const picked = await askKarmaDie({
        dice: [0, 1, 2].map((index) => ({ index, name: dieName(index), value: faceOf(index) })),
        defaultIndex: worst,
        note: this._karmaPlanNote(planInfo),
      });
      if (picked === null) return null;
      dieIndex = picked ?? worst;
    } else {
      const roller = await this._resolveRollActor(info);
      const targeted = [...game.user.targets].map((t) => t.actor).filter(Boolean);
      const pickFrom = targeted.length ? targeted : [...game.actors].filter((a) => a.type === "character" && a.hasPlayerOwner);
      const candidates = [...new Map(pickFrom.filter((a) => a.id !== roller?.id).map((a) => [a.id, a])).values()];
      if (!candidates.length) return warn("Karma.no.noTargets");

      dieIndex = bestDieIndex(dice);
      if (dieIndex < 0) return warn("Warn.noMarvelDie");
      const chosen = await askKarmaTarget({
        candidates: candidates.map((a) => ({ id: a.id, name: a.name, karma: toInt(a.system?.karma?.value) })),
        dieName: `${dieName(dieIndex)} (${faceOf(dieIndex)})`,
      });
      if (chosen === null) return null;
      spender = candidates.find((a) => a.id === chosen) ?? candidates[0];
      planInfo = planKarma(spender, karmaSpentOn(info, spender.id));
      if (!karmaPlanOk(planInfo, spender.name)) return null;
      const note = this._karmaPlanNote(planInfo);
      if (note && !(await confirmDialog({ title: i18n.localize("MARVEL_MULTIVERSE.Karma.targetTitle"), content: `<p>${Handlebars.escapeExpression(note)}</p>` }))) return null;
    }

    // Primeiro a rolagem muda; só depois o Karma é gasto (se a mensagem não atualizar, ninguém perde Karma).
    const out = await this._retroDie({ action: kind, dieIndex, isInit, karma: { actorId: spender.id } });
    if (!out) return null;
    const paid = await payKarma(spender, planInfo, { reason: i18n.localize(kind === "edge" ? "MARVEL_MULTIVERSE.Karma.edgeReason" : "MARVEL_MULTIVERSE.Karma.troubleReason") });

    const face = (value, index) => (index === MARVEL_INDEX && value === 1 ? "M" : String(value));
    const text = i18n.format(`MARVEL_MULTIVERSE.Karma.${kind === "edge" ? "noteEdge" : "noteTrouble"}`, {
      name: `<b>${Handlebars.escapeExpression(spender.name)}</b>`,
      die: Handlebars.escapeExpression(dieName(dieIndex)),
      from: face(out.beforeFace, dieIndex),
      to: face(out.afterFace, dieIndex),
      total: out.total,
      left: paid.remaining,
    });
    const extra = [];
    if (paid.source === "team" && paid.donor) extra.push(i18n.format("MARVEL_MULTIVERSE.Karma.fromTeam", { name: paid.donor.name }));
    if (paid.source === "borrowed") extra.push(i18n.localize("MARVEL_MULTIVERSE.Karma.borrowed"));
    if (paid.badGained) extra.push(i18n.format("MARVEL_MULTIVERSE.Karma.badGained", { bad: paid.bad }));
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: spender }),
      whisper: this.whisper?.length ? this.whisper : undefined,
      content: `<p>${text}${extra.length ? ` <i>${Handlebars.escapeExpression(extra.join("; "))}</i>` : ""}</p>`,
    });
    return out;
  }

  /** O aviso que vai no diálogo quando o ponto não é do Karma comum (de um colega, emprestado ou além de 1 no teste). */
  _karmaPlanNote({ plan, donor }) {
    const i18n = game.i18n;
    if (plan.source === "team" && donor) return i18n.format("MARVEL_MULTIVERSE.Karma.noteTeam", { name: donor.name });
    if (plan.source === "borrowed") return i18n.localize("MARVEL_MULTIVERSE.Karma.noteBorrowed");
    if (plan.bad) return i18n.localize("MARVEL_MULTIVERSE.Karma.noteExtra");
    return "";
  }
}
