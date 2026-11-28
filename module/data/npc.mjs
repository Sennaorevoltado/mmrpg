import MarvelMultiverseActorBase from "./actor-base.mjs";

/**
 * NPC: mesmos dados e mesma preparação do personagem (o cálculo de Defesa, multiplicador de
 * dano, movimento e iniciativa vive em MarvelMultiverseActorBase). Saúde e Foco ficam à mão por padrão,
 * porque o Narrador ajusta os adversários caso a caso.
 */
export default class MarvelMultiverseNPC extends MarvelMultiverseActorBase {
  static defineSchema() {
    const schema = super.defineSchema();
    schema.autoResources = new foundry.data.fields.BooleanField({ required: true, initial: false });
    return schema;
  }
}
