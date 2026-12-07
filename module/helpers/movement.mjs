/**
 * Velocidades da ficha: de onde cada modo de movimento vem, em funções puras (sem Foundry).
 *
 * Regras do Livro Básico (Movimento, Super-Speed, Spider-Powers, Telekinesis e o poder Flight):
 *  - Corrida = 5 + 1 a cada 5 de Agilidade. Escalada, Salto e Natação = metade da Corrida (arredondada para cima).
 *  - Speed Run 1: Corrida normal x Patamar; fora de combate x3. Speed Run 2: fora de combate x50.
 *  - Speed Swim: Natação normal x Patamar; fora de combate x3.
 *  - Flight 1: Voo = Patamar x Corrida; fora de combate x3. Flight 2: fora de combate x50.
 *    A Velocidade de Voo não segue o tamanho (Resize): usa a Corrida sem o ajuste de tamanho, com o ajuste do traço
 *    Unusual Size (quem é normalmente menor que o Médio voa como Pequeno, -1; maior, como Grande, +1).
 *  - Escalada, Natação e Salto básicos = metade da Corrida, a de Speed Run se o personagem tiver.
 *  - Jump 1: Salto = Corrida. Jump 2: Salto = Patamar x Corrida, fora de combate x3. Jump 3: fora de combate x50.
 *  - Wallcrawling: Escalada = Corrida. Webgliding: Planar = 2 x Corrida. Webslinging: Balanço = 3 x Corrida.
 *  - Levitation: Levitação = Corrida.
 *  - "Poderes que afetam velocidade não se acumulam: vale o de maior benefício". Por isso todos os modos
 *    partem da Corrida NORMAL (a da Agilidade, com os efeitos de forma e tamanho), nunca da Corrida já
 *    multiplicada por Speed Run. Quem tem Speed Run e Flight não multiplica um pelo outro.
 *
 * Não entram aqui (são temporários, o jogador soma na mão): Stilt Steps (dobra Corrida e Escalada por concentração),
 * Possess Vehicle, Body Sheet e outros que só valem enquanto o poder está ligado.
 */

import { numberedName, toInt } from "./rules.mjs";

/** Fora de combate: fator por nível do poder (Speed Run, Flight, Jump...). */
export const OUT_OF_COMBAT = Object.freeze({ one: 3, two: 50 });

/** Nomes dos poderes que dão ou mudam velocidade (em inglês, como no Livro). */
export const MOVEMENT_POWERS = Object.freeze({
  speedRun: "speed run",
  speedSwim: "speed swim",
  flight: "flight",
  jump: "jump",
  wallcrawling: "wallcrawling",
  webgliding: "webgliding",
  webslinging: "webslinging",
  levitation: "levitation",
  glider: "glider",
  swingline: "swingline",
});

/** Nível de cada poder de movimento que o personagem tem (o maior, se houver vários). 0 = não tem. */
export function movementPowerLevels(names) {
  const known = new Set(Object.values(MOVEMENT_POWERS));
  const levels = {};
  for (const name of names ?? []) {
    // "Flight 1 (Asas)" vale como "Flight 1".
    const { base, level } = numberedName(String(name ?? "").replace(/\s*\([^)]*\)\s*$/, ""));
    const key = base.toLowerCase();
    if (!known.has(key)) continue;
    // Poder sem número (Speed Swim, Wallcrawling...) vale como nível 1.
    levels[key] = Math.max(levels[key] ?? 0, level || 1);
  }
  return levels;
}

/**
 * Calcula todos os modos de movimento.
 *
 * @param {object} input
 * @param {number} input.run          Corrida normal (Agilidade + efeitos de forma e tamanho), antes de poderes
 * @param {number} [input.flightRun]  Corrida sem o efeito do tamanho (Resize): a Velocidade de Voo não segue o tamanho
 * @param {number} input.rank         Patamar
 * @param {string[]} [input.powers]   Nomes dos poderes do personagem
 * @returns {Record<string, {value:number, factor:number, active:boolean, source:string}>}
 *   `value` é a velocidade em combate, `factor` quantas vezes mais rápido fora de combate (1 = igual),
 *   `active` diz se o modo existe e `source` o poder que o dá ("" se é o básico).
 *   Velocidade fora de combate = valor final x factor.
 */
export function computeMovement({ run, flightRun, rank, powers = [] }) {
  const base = Math.max(0, toInt(run));
  const baseFlight = flightRun === undefined ? base : Math.max(0, toInt(flightRun));
  const patamar = Math.max(1, toInt(rank, 1));
  const lv = movementPowerLevels(powers);
  const half = (n) => Math.ceil(n * 0.5);

  // Escalada, Natação e Salto básicos: metade da Corrida do personagem, a de Speed Run se ele tiver (é assim que as
  // fichas do livro fazem a conta: Gamora, Corrida 30 com Speed Run, tem Escalada 15).
  const runNow = lv["speed run"] ? base * patamar : base;
  const out = {
    run: { value: base, factor: 1, active: true, source: "" },
    climb: { value: half(runNow), factor: 1, active: true, source: "" },
    swim: { value: half(runNow), factor: 1, active: true, source: "" },
    jump: { value: half(runNow), factor: 1, active: true, source: "" },
    flight: { value: 0, factor: 1, active: false, source: "" },
    glide: { value: 0, factor: 1, active: false, source: "" },
    swingline: { value: 0, factor: 1, active: false, source: "" },
    levitation: { value: 0, factor: 1, active: false, source: "" },
  };

  const set = (key, value, factor, source) => {
    out[key] = { value, factor, active: true, source };
  };
  /** Fator de fora de combate: nível 1 = x3, nível 2 (ou mais) = x50. */
  const oocTwoLevels = (level) => (level >= 2 ? OUT_OF_COMBAT.two : OUT_OF_COMBAT.one);

  if (lv["speed run"]) {
    set("run", base * patamar, oocTwoLevels(lv["speed run"]), "Speed Run");
  }
  if (lv["speed swim"]) {
    set("swim", half(base) * patamar, OUT_OF_COMBAT.one, "Speed Swim");
  }
  if (lv.flight) {
    set("flight", baseFlight * patamar, oocTwoLevels(lv.flight), "Flight");
  }
  if (lv.jump) {
    if (lv.jump >= 2) set("jump", base * patamar, lv.jump >= 3 ? OUT_OF_COMBAT.two : OUT_OF_COMBAT.one, "Jump");
    else set("jump", base, 1, "Jump");
  }
  if (lv.wallcrawling) set("climb", base, 1, "Wallcrawling");
  if (lv.levitation) set("levitation", base, 1, "Levitation");
  if (lv.webgliding || lv.glider) set("glide", base * 2, 1, lv.webgliding ? "Webgliding" : "Glider");
  if (lv.webslinging || lv.swingline) set("swingline", base * 3, 1, lv.webslinging ? "Webslinging" : "Swingline");

  return out;
}

/** Ordem dos tamanhos, do menor ao maior. */
export const SIZE_ORDER = Object.freeze(["microscopic", "miniature", "tiny", "little", "small", "average", "big", "huge", "gigantic", "titanic", "gargantuan"]);

/**
 * Ajuste do tamanho na Corrida usada para o Voo (traço Unusual Size): quem é normalmente menor que o Médio voa como
 * Pequeno (-1), quem é maior voa como Grande (+1), seja qual for o tamanho.
 * @param {string} size
 */
export function flightSizeAdjust(size) {
  const i = SIZE_ORDER.indexOf(String(size ?? "average"));
  const mid = SIZE_ORDER.indexOf("average");
  if (i < 0 || i === mid) return 0;
  return i < mid ? -1 : 1;
}

/**
 * A Corrida sem o efeito de tamanho (Resize). Os efeitos de tamanho multiplicam (Huge e maiores) ou somam
 * (Small e Big) a Corrida; aqui o efeito é desfeito, porque a Velocidade de Voo não muda com o tamanho.
 * @param {number} run
 * @param {Iterable<{disabled?:boolean, isSuppressed?:boolean, changes?:Array<{key:string, mode:number, value:any}>}>} effects
 */
export function runWithoutSize(run, effects) {
  let value = toInt(run);
  for (const effect of effects ?? []) {
    if (effect.disabled || effect.isSuppressed) continue;
    const changes = effect.changes ?? effect.system?.changes ?? [];
    // Só os efeitos de tamanho (os que também mudam `system.size`).
    if (!changes.some((c) => c.key === "system.size")) continue;
    for (const c of changes) {
      if (c.key !== "system.movement.run.value") continue;
      const mode = Number(c.mode);
      const amount = Number(c.value);
      if (!Number.isFinite(amount)) continue;
      // Desfaz primeiro as somas e depois as multiplicações (o contrário da ordem em que o Foundry aplica).
      if (mode === 2) value -= amount;
    }
    for (const c of changes) {
      if (c.key !== "system.movement.run.value") continue;
      const amount = Number(c.value);
      if (Number(c.mode) === 1 && Number.isFinite(amount) && amount !== 0) value = Math.round(value / amount);
    }
  }
  return Math.max(0, value);
}
