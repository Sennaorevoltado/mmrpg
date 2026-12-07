import { battleMultiplier } from "../helpers/settings.mjs";
import {
  conditionEffects,
  defenseOf,
  focusMax,
  healthMax,
  karmaMax,
  numberedName,
  applyDefensePowers,
  powerAbilityBonus,
  runSpeed,
  toInt,
  traitFocusBonus,
} from "../helpers/rules.mjs";
import { computeMovement, flightSizeAdjust, runWithoutSize } from "../helpers/movement.mjs";
import { applyRankXNumbers } from "../helpers/rank-x.mjs";

export default class MarvelMultiverseActorBase extends foundry.abstract
  .TypeDataModel {
  static defineSchema() {
    const fields = foundry.data.fields;
    const requiredInteger = { required: true, nullable: false, integer: true };
    const schema = {};

    schema.attributes = new fields.SchemaField({
      init: new fields.SchemaField({
        value: new fields.NumberField({
          ...requiredInteger,
          initial: 0,
          min: 0,
        }),
        edge: new fields.BooleanField({ required: true, initial: false }),
        trouble: new fields.BooleanField({ required: true, initial: false }),
      }),

      rank: new fields.SchemaField({
        value: new fields.NumberField({
          ...requiredInteger,
          initial: 1,
          min: 1,
          max: 6,
        }),
      }),
    });

    // Iterate over ability names and create a new SchemaField for each.
    schema.abilities = new fields.SchemaField(
      Object.keys(CONFIG.MARVEL_MULTIVERSE.abilities).reduce((obj, ability) => {
        obj[ability] = new fields.SchemaField({
          value: new fields.NumberField({
            required: true,
            nullable: false,
            initial: 0,
            min: -3,
          }),
          defense: new fields.NumberField({
            required: true,
            nullable: false,
            initial: 0,
          }),
          noncom: new fields.NumberField({
            required: true,
            nullable: false,
            initial: 0,
            min: 0,
          }),
          edge: new fields.BooleanField({ required: true, initial: false }),
          damageMultiplier: new fields.NumberField({
            ...requiredInteger,
            initial: 0,
            min: 0,
          }),
          // Bônus no dano dos ataques deste atributo, vindo de efeitos (Anger: +15 em Corpo a Corpo a cada 10 de Foco).
          damageBonus: new fields.NumberField({
            ...requiredInteger,
            initial: 0,
          }),
          label: new fields.StringField({ required: true, blank: true }),
        });
        return obj;
      }, {})
    );

    schema.health = new fields.SchemaField({
      value: new fields.NumberField({
        required: true,
        nullable: false,
        initial: 0,
        min: -300,
      }),
      max: new fields.NumberField({
        required: true,
        nullable: false,
        initial: 0,
      }),
    });

    schema.healthDamageReduction = new fields.NumberField({
      ...requiredInteger,
      initial: 0,
    });
    schema.focus = new fields.SchemaField({
      value: new fields.NumberField({
        required: true,
        nullable: false,
        initial: 0,
        min: -300,
      }),
      max: new fields.NumberField({
        required: true,
        nullable: false,
        initial: 0,
      }),
    });

    schema.focusDamageReduction = new fields.NumberField({
      ...requiredInteger,
      initial: 0,
    });

    schema.karma = new fields.SchemaField({
      value: new fields.NumberField({ ...requiredInteger, initial: 0, min: 0 }),
      max: new fields.NumberField({ ...requiredInteger, initial: 0 }),
      /** Bad Karma (Spider-Verse): dívida de sorte de quem gastou Karma além do limite ou que não tinha. */
      bad: new fields.NumberField({ ...requiredInteger, initial: 0, min: 0 }),
      /** Pontos de Karma que o personagem (Weird) não tinha e gastou hoje; zera depois de uma boa noite de sono. */
      borrowed: new fields.NumberField({ ...requiredInteger, initial: 0, min: 0 }),
    });

    schema.codename = new fields.StringField({ required: true, blank: true }); // equivalent to passing ({initial: ""}) for StringFields
    /** Conceito em uma frase (Livro Básico, "O conceito do personagem"). */
    schema.highConcept = new fields.StringField({ required: true, blank: true });
    schema.realname = new fields.StringField({ required: true, blank: true }); // equivalent to passing ({initial: ""}) for StringFields
    schema.height = new fields.StringField({ required: true, blank: true }); // equivalent to passing ({initial: ""}) for StringFields
    schema.weight = new fields.StringField({ required: true, blank: true }); // equivalent to passing ({initial: ""}) for StringFields
    schema.gender = new fields.StringField({ required: true, blank: true }); // equivalent to passing ({initial: ""}) for StringFields
    schema.eyes = new fields.StringField({ required: true, blank: true }); // equivalent to passing ({initial: ""}) for StringFields
    schema.hair = new fields.StringField({ required: true, blank: true }); // equivalent to passing ({initial: ""}) for StringFields
    schema.size = new fields.StringField({
      required: true,
      initial: "average",
    });
    schema.distinguishingFeatures = new fields.StringField({
      required: true,
      blank: true,
    }); // equivalent to passing ({initial: ""}) for StringFields
    schema.teams = new fields.StringField({ required: true, blank: true }); // equivalent to passing ({initial: ""}) for StringFields
    schema.history = new fields.StringField({ required: true, blank: true }); // equivalent to passing ({initial: ""}) for StringFields
    schema.personality = new fields.StringField({
      required: true,
      blank: true,
    }); // equivalent to passing ({initial: ""}) for StringFields

    schema.actorSizes = new fields.SchemaField(
      Object.keys(CONFIG.MARVEL_MULTIVERSE.sizes).reduce((obj, size) => {
        obj[size] = new fields.SchemaField({
          label: new fields.StringField({
            required: true,
            initial: CONFIG.MARVEL_MULTIVERSE.sizes[size].label,
          }),
        });
        return obj;
      }, {})
    );

    schema.movement = new fields.SchemaField(
      Object.keys(CONFIG.MARVEL_MULTIVERSE.movementTypes).reduce(
        (obj, movement) => {
          obj[movement] = new fields.SchemaField({
            label: new fields.StringField({
              required: true,
              initial: CONFIG.MARVEL_MULTIVERSE.movementTypes[movement].label,
            }),
            value: new fields.NumberField({
              ...requiredInteger,
              initial: 5,
              min: 0,
            }),
            noncom: new fields.NumberField({
              ...requiredInteger,
              initial: 5,
              min: 0,
            }),
            active: new fields.BooleanField({
              required: true,
              initial: CONFIG.MARVEL_MULTIVERSE.movementTypes[movement].active,
            }),
            rankMode: new fields.StringField({ required: true, blank: true }),
            calc: new fields.StringField({ blank: true }),
            /** Ajuste manual (soma ou subtrai do valor calculado). É o que a ficha grava quando se digita a velocidade. */
            bonus: new fields.NumberField({ ...requiredInteger, initial: 0 }),
          });
          return obj;
        },
        {}
      )
    );

    schema.base = new fields.StringField({ required: true, blank: true });
    schema.occupations = new fields.ArrayField(new fields.ObjectField());
    schema.weapons = new fields.ArrayField(new fields.ObjectField());
    schema.origins = new fields.ArrayField(new fields.ObjectField());
    schema.gear = new fields.ArrayField(new fields.ObjectField());
    schema.tags = new fields.ArrayField(new fields.ObjectField());
    schema.traits = new fields.ArrayField(new fields.ObjectField());
    schema.powers = new fields.SchemaField(
      Object.keys(CONFIG.MARVEL_MULTIVERSE.powersets).reduce(
        (obj, powerset) => {
          obj[powerset] = new fields.ArrayField(new fields.ObjectField());
          return obj;
        },
        {}
      )
    );
    schema.reach = new fields.NumberField({
      ...requiredInteger,
      initial: 1,
      min: 0,
    });
    schema.defaultElement = new fields.StringField({
      required: true,
      blank: true,
    });

    /** Saúde máxima, Foco máximo, Karma máximo e Corrida calculados pelas regras (desligue para digitar à mão). */
    schema.autoResources = new fields.BooleanField({ required: true, initial: true });
    /** Herói (tag Heroic): só heróis têm Karma, igual ao Rank. */
    schema.heroic = new fields.BooleanField({ required: true, initial: true });
    /** Escolhas de poder trocadas por traços extras (o livro permite). */
    schema.powerTraitSwaps = new fields.NumberField({ ...requiredInteger, initial: 0 });
    /** Escolhas de poder trocadas por pontos de atributo, uma por uma (o livro permite, Cap. 7 "Extra Power Picks"). */
    schema.powerPointSwaps = new fields.NumberField({ ...requiredInteger, initial: 0, min: 0 });
    /** Pontos de atributo extras (origem que sobe de Rank, por exemplo). */
    schema.extraPoints = new fields.NumberField({ ...requiredInteger, initial: 0 });
    /** Teto de Rank do personagem (o "rank cap" do livro, Cap. 5): o Construtor não sobe além dele. O padrão é o máximo do jogo, 6. */
    schema.rankCap = new fields.NumberField({ ...requiredInteger, initial: 6, min: 1, max: 6 });
    /**
     * Edição livre da construção. Desligada (padrão), Rank, atributos, poderes, traços e tags só mudam pelo
     * Construtor de Personagem; ligada, a ficha edita tudo direto. Só vale para personagens.
     */
    schema.freeEdit = new fields.BooleanField({ required: true, initial: false });
    /** Nível de Exausto (cada nível: 24 horas a mais acordado). Só vale com a condição Exausto ligada. */
    schema.exhaustion = new fields.NumberField({ ...requiredInteger, initial: 0, min: 0, max: 20 });
    /** Registro de rolagens, dano, mudanças de Saúde/Foco/Karma e condições (não confundir com `history`, o texto da biografia). */
    schema.activityLog = new fields.ArrayField(new fields.ObjectField());
    /** Trama Sinistra (Spider-Verse e Vingadores): os pontos que um vilão tem para virar o jogo e a equipe de vilões com que os junta. */
    schema.sinisterPlot = new fields.SchemaField({
      points: new fields.NumberField({ ...requiredInteger, initial: 0, min: 0 }),
      team: new fields.StringField({ required: true, blank: true }),
    });
    /**
     * Rank X (Secret Wars): ficha sem números, só do Narrador. `infinite` desliga os números do modo falível;
     * `roundDamage` soma o dano da rodada (Limited Omnipotence cai com 308); `behavior` é o comportamento padrão.
     */
    schema.rankX = new fields.SchemaField({
      enabled: new fields.BooleanField({ required: true, initial: false }),
      infinite: new fields.BooleanField({ required: true, initial: false }),
      roundDamage: new fields.NumberField({ ...requiredInteger, initial: 0, min: 0 }),
      behavior: new fields.StringField({ required: true, blank: true }),
    });

    return schema;
  }

  /** Antes dos efeitos: os máximos saem dos valores gravados dos atributos. */
  prepareBaseData() {
    if (!this.autoResources) return;
    const mult = battleMultiplier();
    this._auto = {
      mult,
      res: toInt(this.abilities.res.value),
      vig: toInt(this.abilities.vig.value),
      agl: toInt(this.abilities.agl.value),
      rank: toInt(this.attributes.rank.value),
    };
    this.health.max = healthMax(this._auto.res, mult);
    // Battle Ready: +30 de Foco (Livro Básico, cap. 6).
    const traits = [];
    for (const item of this.parent?.items ?? []) if (item.type === "trait") traits.push(item.name);
    this.focus.max = focusMax(this._auto.vig, mult) + traitFocusBonus(traits);
    this.karma.max = karmaMax(this._auto.rank, this.heroic);
    this.movement.run.value = runSpeed(this._auto.agl);
  }

  prepareDerivedData() {
    // Valores finais (depois dos efeitos): o que mudou nos atributos e no Rank muda os máximos junto.
    if (this.autoResources && this._auto) {
      const a = this._auto;
      this.health.max += healthMax(this.abilities.res.value, a.mult) - healthMax(a.res, a.mult);
      this.focus.max += focusMax(this.abilities.vig.value, a.mult) - focusMax(a.vig, a.mult);
      this.karma.max += karmaMax(this.attributes.rank.value, this.heroic) - karmaMax(a.rank, this.heroic);
      this.movement.run.value += runSpeed(this.abilities.agl.value) - runSpeed(a.agl);
    }

    // Sturdy N: Redução de Dano de Saúde N (bônus de poderes diferentes não somam: vale o maior).
    const owner = this.parent;
    const powerNames = [];
    for (const item of owner?.items ?? []) if (item.type === "power") powerNames.push(item.name);
    if (this.autoResources) {
      let sturdy = 0;
      for (const name of powerNames) {
        const { base, level } = numberedName(name);
        if (base.toLowerCase() === "sturdy") sturdy = Math.max(sturdy, level);
      }
      this.healthDamageReduction = Math.max(toInt(this.healthDamageReduction), sturdy);
    }

    // Mighty, Accuracy, Discipline e Brilliance N: +N no multiplicador de dano e nos testes fora de combate do
    // atributo (Corpo a Corpo, Agilidade, Ego e Lógica). Vale o maior nível de cada um.
    const powerBonus = powerAbilityBonus(powerNames);

    // Loop through ability scores, and add their modifiers to our sheet output.
    for (const key in this.abilities) {
      // Caclulate the defense score using mmrpg rules.
      this.abilities[key].defense += defenseOf(this.abilities[key].value);
      // Damage Multiplier rank to apply effect changes.
      this.abilities[key].damageMultiplier += this.attributes.rank.value + (powerBonus[key] ?? 0);
      // Non-combat checks base to apply effect changes.
      this.abilities[key].noncom += this.abilities[key].value + (powerBonus[key] ?? 0);
      // Handle ability label localization.
      this.abilities[key].label =
        game.i18n.localize(CONFIG.MARVEL_MULTIVERSE.abilities[key]) ?? key;
    }

    // Velocidades: da Corrida normal e dos poderes (Speed Run, Flight, Jump...); veja helpers/movement.mjs.
    // Os modos que nenhum poder dá seguem o valor gravado (e `calc`), como antes.
    const computed = computeMovement({
      run: this.movement.run.value,
      flightRun: runWithoutSize(this.movement.run.value, owner?.effects) + flightSizeAdjust(this.size),
      rank: this.attributes.rank.value,
      powers: powerNames,
    });

    this.attributes.init.value += this.abilities.vig.value;

    // Poderes que mudam a Defesa impressa na ficha do livro (depois do tamanho, antes do Rank X e das condições):
    // Spider-Sense dá +2 na Defesa de Agilidade; Brawling, Evasion, Integrity e Wisdom deixam usar outra Defesa
    // contra um tipo de ataque, e a ficha mostra a maior das duas.
    applyDefensePowers(this.abilities, powerNames);

    // Rank X falível: atributos 20, defesas 30, multiplicador x10 (por cima dos efeitos; as condições ainda valem).
    applyRankXNumbers(this);

    // Condições ativas: Inconsciente derruba todas as defesas para 10.
    const effects = conditionEffects(owner?.statuses ?? []);
    if (effects.defenseTo10) {
      for (const key in this.abilities) this.abilities[key].defense = 10;
    }

    for (const key in this.movement) {
      const m = this.movement[key];
      const auto = computed[key];
      m.label = game.i18n.localize(CONFIG.MARVEL_MULTIVERSE.movementTypes[key].label) ?? key;

      let value;
      let factor = 1;
      if (auto && (auto.source || auto.active)) {
        // Corrida, Escalada, Salto, Natação (sempre) e os modos que algum poder dá.
        value = auto.value;
        factor = auto.factor;
        m.source = auto.source;
        if (auto.source) m.active = true;
      } else {
        // Modo sem poder (Voo, Planar...): vale o número gravado, como nas fichas antigas.
        value = m.value;
        m.source = "";
        switch (m.calc) {
          case "half":
            value = Math.ceil(value * 0.5);
            break;
          case "double":
            value *= 2;
            break;
          case "triple":
            value *= 3;
            break;
          case "runspeed":
            value = this.movement.run.value;
            break;
          case "rank":
            value = (value === 0 ? 1 : value) * this.attributes.rank.value;
            break;
        }
      }

      // `auto`: o que as regras dão; `bonus`: o ajuste digitado na ficha (soma ao valor, mesmo se negativo).
      m.auto = value;
      m.factor = factor;
      value = Math.max(0, value + toInt(m.bonus));

      // Cego: velocidade pela metade; Paralisado, Imobilizado, Atordoado, Inconsciente: sem movimento.
      if (effects.speed === "half") value = Math.ceil(value * 0.5);
      else if (effects.speed === "zero") value = 0;

      m.value = value;
      // Fora de combate: Speed Run, Flight etc. multiplicam a velocidade (3x ou 50x).
      m.noncom = value * factor;
    }
  }
}
