import MarvelMultiverseItemBase from "./item-base.mjs";

export default class MarvelMultiversePower extends MarvelMultiverseItemBase {
  static defineSchema() {
    const fields = foundry.data.fields;
    // biome-ignore lint/complexity/noThisInStatic: <explanation>
    const schema = super.defineSchema();
    const requiredInteger = { required: true, nullable: false, integer: true };

    schema.powerSet = new fields.StringField({
      required: true,
      initial: "Basic",
    });
    schema.prerequisites = new fields.StringField({ blank: true });
    schema.action = new fields.StringField({ blank: true });
    schema.trigger = new fields.StringField({ blank: true });
    schema.duration = new fields.StringField({ blank: true });
    schema.range = new fields.StringField({ blank: true });
    schema.cost = new fields.StringField({ blank: true });
    schema.effect = new fields.StringField({ blank: true });
    schema.modifiers = new fields.ArrayField(new fields.ObjectField());
    schema.numbered = new fields.NumberField({
      ...requiredInteger,
      initial: 0,
      min: 0,
    });
    schema.attackTarget = new fields.StringField({ blank: true });
    schema.attackRange = new fields.NumberField({
      ...requiredInteger,
      initial: 0,
      min: 0,
    });
    schema.attackKind = new fields.StringField({ blank: true });
    schema.damageType = new fields.StringField({ blank: true });
    schema.attackEdgeMode = new fields.StringField({ blank: true });
    schema.attackMultiplier = new fields.NumberField({
      ...requiredInteger,
      initial: 0,
      min: 0,
    });
    // Dados para a ficha conferir sozinha (vêm do arquivo de conteúdo; o texto do livro fica em prerequisites).
    schema.subSet = new fields.StringField({ blank: true });
    schema.minRank = new fields.NumberField({ ...requiredInteger, initial: 0, min: 0, max: 6 });
    schema.prereqPowers = new fields.ArrayField(new fields.StringField());
    schema.prereqAny = new fields.ArrayField(new fields.ArrayField(new fields.StringField()));
    schema.prereqTags = new fields.ArrayField(new fields.StringField());
    schema.prereqTraits = new fields.ArrayField(new fields.StringField());
    schema.prereqOrigins = new fields.ArrayField(new fields.StringField());
    schema.prereqOther = new fields.ArrayField(new fields.StringField());
    schema.focusCost = new fields.NumberField({ ...requiredInteger, initial: 0, min: 0 });
    schema.focusVariable = new fields.BooleanField({ required: true, initial: false });
    schema.specialTraining = new fields.BooleanField({ required: true, initial: false });
    schema.narrative = new fields.BooleanField({ required: true, initial: false });
    schema.limitation = new fields.BooleanField({ required: true, initial: false });
    schema.examples = new fields.StringField({ blank: true });
    schema.source = new fields.StringField({ blank: true });
    (schema.isElemental = new fields.BooleanField({
      required: true,
      initial: false,
    })),
      (schema.element = new fields.StringField({ blank: true }));

    return schema;
  }

  static migrateData(source) {
    // Migrate attackAbility to ability.
    if (source.attackAbility) {
      source.ability = source.attackAbility;
      source.attackAbility = undefined;
    }
    return super.migrateData(source);
  }
}
