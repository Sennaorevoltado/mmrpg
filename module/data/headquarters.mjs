import { FUNDING_KINDS } from "../helpers/headquarters-catalog.mjs";

/**
 * Sede (Headquarters) da Expansão Avengers: o lugar da equipe, com traços (espaços e serviços), tags, dano e o intervalo.
 * Não é um personagem: não tem atributos nem reservas. As regras estão em `helpers/headquarters.mjs`.
 */
export default class MarvelMultiverseHeadquarters extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    const fields = foundry.data.fields;
    const text = (initial = "") => new fields.StringField({ required: true, blank: true, initial });
    const schema = {};

    /** Texto livre: onde fica, como é, o que se sabe dela. */
    schema.description = new fields.HTMLField({ required: true, blank: true, initial: "" });
    schema.location = text();

    /** Os membros da equipe (UUID de cada ator). O Rank da equipe sai deles, salvo se for anotado à mão. */
    schema.members = new fields.ArrayField(new fields.StringField({ required: true, blank: false }));
    /** Rank anotado à mão (1 a 6); 0 deixa o sistema calcular pela média dos membros. */
    schema.rank = new fields.NumberField({ required: true, nullable: false, integer: true, initial: 0, min: 0, max: 6 });
    /** Ocupação irregular: nenhum membro sustenta a sede (o Narrador a monta; os donos podem voltar). */
    schema.squatting = new fields.BooleanField({ required: true, initial: false });
    /** Há prisioneiros nas celas (alguém precisa vigiá-los no intervalo). */
    schema.prisoners = new fields.BooleanField({ required: true, initial: false });

    /** Traços escolhidos: `id` do catálogo, quantas vezes (Medidas de Segurança até 3) e uma anotação. */
    schema.traits = new fields.ArrayField(
      new fields.SchemaField({
        id: new fields.StringField({ required: true, blank: false }),
        count: new fields.NumberField({ required: true, nullable: false, integer: true, initial: 1, min: 1, max: 3 }),
        note: text(),
      })
    );
    /** Tags: `id` do catálogo e uma anotação (quem é a equipe de apoio, o nome da IA...). */
    schema.tags = new fields.ArrayField(
      new fields.SchemaField({
        id: new fields.StringField({ required: true, blank: false }),
        note: text(),
      })
    );
    /** Quem pagou pela sede (Outside Funding): corporativo, governamental ou privado. */
    schema.funding = new fields.SchemaField({
      kind: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", ...FUNDING_KINDS] }),
      source: text(),
    });

    /** Dano sofrido, em rodadas de batalha com super-poderes (uma rodada = uma semana de reparo). */
    schema.damage = new fields.NumberField({ required: true, nullable: false, integer: true, initial: 0, min: 0 });

    /** O intervalo atual: o `id` marca os Efeitos Ativos dos membros que fazem parte dele. */
    schema.downtime = new fields.SchemaField({
      id: text(),
      startedAt: new fields.NumberField({ required: true, nullable: false, integer: true, initial: 0, min: 0 }),
    });

    return schema;
  }
}
