/**
 * Diálogos do gasto de Karma: qual dado re-rolar, quem é o alvo que dá Trouble, quem paga a recuperação
 * e o prêmio de Karma do Narrador. Cada um devolve a escolha, `null` se a pessoa cancelou e
 * `undefined` se o Foundry não tem diálogo (quem chamou decide o que fazer).
 */

const localize = (key) => game.i18n.localize(key);
const format = (key, data) => game.i18n.format(key, data);

export const esc = (text) =>
  String(text ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** Motivos prontos para o Narrador dar Karma (Livro Básico). */
export const KARMA_REASONS = Object.freeze(["roleplay", "saved", "speech", "catchphrase", "trait"]);

/**
 * Abre um diálogo com um formulário e devolve o que `read` tirar dele.
 * @param {object} options
 * @param {string} options.title
 * @param {string} options.content   HTML do formulário
 * @param {string} options.okLabel
 * @param {(elements: HTMLFormControlsCollection) => any} options.read
 */
export async function promptForm({ title, content, okLabel, read }) {
  const DialogV2 = foundry.applications?.api?.DialogV2;
  if (typeof DialogV2?.prompt !== "function") return undefined;
  try {
    const result = await DialogV2.prompt({
      window: { title },
      content,
      ok: { label: okLabel, callback: (event, button) => read(button.form.elements) },
      rejectClose: false,
      modal: true,
    });
    return result ?? null;
  } catch (err) {
    return null;
  }
}

/** Linha de aviso (Bad Karma, Karma emprestado...) dentro de um diálogo. */
const noteHtml = (note) => (note ? `<p class="notes">${esc(note)}</p>` : "");

/**
 * Qual dado o Edge de Karma re-rola.
 * @param {object} input
 * @param {Array<{index: number, name: string, value: string}>} input.dice   Os três dados com o resultado de agora
 * @param {number} input.defaultIndex   Dado sugerido (o pior)
 * @param {string} [input.note]
 * @returns {Promise<number|null|undefined>}
 */
export function askKarmaDie({ dice, defaultIndex, note = "" }) {
  const rows = dice
    .map(
      (d) => `<label class="mm-karma-pick"><input type="radio" name="die" value="${d.index}"${d.index === defaultIndex ? " checked" : ""}>
        <span>${esc(d.name)}</span> <b>${esc(d.value)}</b></label>`
    )
    .join("");
  return promptForm({
    title: localize("MARVEL_MULTIVERSE.Karma.pickDieTitle"),
    content: `<p>${esc(localize("MARVEL_MULTIVERSE.Karma.pickDie"))}</p><div class="mm-karma-picks">${rows}</div>${noteHtml(note)}`,
    okLabel: localize("MARVEL_MULTIVERSE.Karma.confirm"),
    read: (els) => {
      const value = Number(els.die?.value);
      return Number.isInteger(value) ? value : defaultIndex;
    },
  });
}

/**
 * Qual personagem gasta o Karma que dá Trouble ao atacante.
 * @param {object} input
 * @param {Array<{id: string, name: string, karma: number}>} input.candidates
 * @param {string} [input.dieName]   Dado que vai ser re-rolado (o melhor)
 * @returns {Promise<string|null|undefined>}  O id do personagem
 */
export function askKarmaTarget({ candidates, dieName = "" }) {
  const options = candidates.map((c) => `<option value="${esc(c.id)}">${esc(c.name)} (${esc(format("MARVEL_MULTIVERSE.Karma.hasKarma", { karma: c.karma }))})</option>`).join("");
  return promptForm({
    title: localize("MARVEL_MULTIVERSE.Karma.targetTitle"),
    content: `<div class="form-group"><label>${esc(localize("MARVEL_MULTIVERSE.Karma.targetWho"))}</label><select name="who" autofocus>${options}</select></div>
      ${noteHtml(dieName ? format("MARVEL_MULTIVERSE.Karma.targetDie", { die: dieName }) : "")}`,
    okLabel: localize("MARVEL_MULTIVERSE.Karma.confirm"),
    read: (els) => String(els.who?.value ?? ""),
  });
}

/**
 * Quem paga o Karma da recuperação de um personagem que não consegue agir.
 * @returns {Promise<string|null|undefined>}  "" para o próprio personagem, o id do aliado, `null` se cancelou
 */
export function askRecoveryPayer({ name, selfKarma, helpers }) {
  const options = [
    `<option value="">${esc(format("MARVEL_MULTIVERSE.Karma.payerSelf", { name, karma: selfKarma }))}</option>`,
    ...helpers.map((h) => `<option value="${esc(h.id)}" selected>${esc(format("MARVEL_MULTIVERSE.Karma.payerHelper", { name: h.name, karma: h.karma }))}</option>`),
  ].join("");
  return promptForm({
    title: localize("MARVEL_MULTIVERSE.Karma.payerTitle"),
    content: `<p>${esc(format("MARVEL_MULTIVERSE.Karma.payerHint", { name }))}</p>
      <div class="form-group"><label>${esc(localize("MARVEL_MULTIVERSE.Karma.payerWho"))}</label><select name="who" autofocus>${options}</select></div>`,
    okLabel: localize("MARVEL_MULTIVERSE.Karma.confirm"),
    read: (els) => String(els.who?.value ?? ""),
  });
}

/**
 * O Narrador dá Karma: quanto, por quê e a quem.
 * @param {object} input
 * @param {string} input.name         Personagem da ficha
 * @param {boolean} [input.allowAll]  Oferece "todos os personagens dos jogadores"
 * @returns {Promise<{amount: number, reason: string, scope: "one"|"all"}|null|undefined>}
 */
export function askKarmaAward({ name, allowAll = true }) {
  const reasons = KARMA_REASONS.map((r) => `<option value="${r}">${esc(localize(`MARVEL_MULTIVERSE.Karma.Reason.${r}`))}</option>`).join("");
  const scope = allowAll
    ? `<div class="form-group"><label>${esc(localize("MARVEL_MULTIVERSE.Karma.awardWho"))}</label>
        <select name="scope"><option value="one">${esc(name)}</option><option value="all">${esc(localize("MARVEL_MULTIVERSE.Karma.awardAll"))}</option></select></div>`
    : "";
  return promptForm({
    title: localize("MARVEL_MULTIVERSE.Karma.awardTitle"),
    content: `${scope}
      <div class="form-group"><label>${esc(localize("MARVEL_MULTIVERSE.Karma.awardAmount"))}</label><input type="number" name="amount" value="1" min="1" step="1" autofocus></div>
      <div class="form-group"><label>${esc(localize("MARVEL_MULTIVERSE.Karma.awardReason"))}</label>
        <select name="reason">${reasons}<option value="other">${esc(localize("MARVEL_MULTIVERSE.Karma.Reason.other"))}</option></select></div>
      <div class="form-group"><label>${esc(localize("MARVEL_MULTIVERSE.Karma.awardNote"))}</label><input type="text" name="note" value=""></div>`,
    okLabel: localize("MARVEL_MULTIVERSE.Karma.awardOk"),
    read: (els) => {
      const key = String(els.reason?.value ?? "other");
      const preset = KARMA_REASONS.includes(key) ? localize(`MARVEL_MULTIVERSE.Karma.Reason.${key}`) : "";
      const note = String(els.note?.value ?? "").trim();
      return {
        amount: Math.max(1, Math.round(Number(els.amount?.value)) || 1),
        reason: [preset, note].filter(Boolean).join(": "),
        scope: els.scope?.value === "all" ? "all" : "one",
      };
    },
  });
}
