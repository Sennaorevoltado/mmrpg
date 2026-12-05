import MarvelMultiverseItemBase from "./item-base.mjs";

/**
 * Item icônico (Expansão Avengers): uma arma, um item mágico ou outra ferramenta que dá poderes ao dono.
 *
 * Os poderes e as restrições ficam escritos como o livro os escreve (uma linha, separada por ponto e vírgula):
 * "Mighty 4; Healing Factor; Weapon (Range: Reach/5)". As contas (Valor de Poder, custo em escolhas de poder,
 * origem, traço de dependência) ficam em `helpers/iconic.mjs`.
 */
export default class MarvelMultiverseIconic extends MarvelMultiverseItemBase {
  static defineSchema() {
    const fields = foundry.data.fields;
    const schema = super.defineSchema();

    /** Origem do item ("Magic", "High-Tech: Battle Suit", "Mythic: Asgardian"...). */
    schema.origin = new fields.StringField({ required: true, blank: true, initial: "" });
    /** owner: o personagem é dono e gasta escolhas de poder; borrowed: só empresta, não gasta nada. */
    schema.ownership = new fields.StringField({ required: true, blank: false, initial: "owner" });
    /** Dependência do item: "" (nenhuma), "tech" (Tech Reliance) ou "magic" (Magic Item Reliance); o traço vem de graça. */
    schema.reliance = new fields.StringField({ required: true, blank: true, initial: "" });
    /** Poderes que o item dá, separados por ponto e vírgula. */
    schema.powers = new fields.StringField({ required: true, blank: true, initial: "" });
    /** Restrições do item, separadas por ponto e vírgula. */
    schema.restrictions = new fields.StringField({ required: true, blank: true, initial: "" });

    return schema;
  }
}
