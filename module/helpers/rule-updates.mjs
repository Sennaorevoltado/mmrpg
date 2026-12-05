/**
 * Atualizações de regra que as expansões fizeram em poderes do Livro Básico.
 *
 * O texto desses poderes vem do arquivo de conteúdo (privado) e diz a regra antiga. Em vez de reescrever o
 * conteúdo de ninguém, a ficha do poder e o cartão de uso mostram uma nota "Regra atualizada" ao lado dele.
 * Só poderes (type "power") e só pelo nome em inglês, como o jogo os chama.
 */

/** Tira acento, caixa e pontuação: "Rico-Shield" e "rico shield" viram "ricoshield". */
function key(name) {
  return String(name ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/**
 * Cada atualização: `id` (chave de texto em MARVEL_MULTIVERSE.RuleUpdate) e os poderes que ela afeta.
 *  - webbing: Spider-Verse, cap. 10 ("Novas regras de teia"): NA 16, reforço, duração, lâmina;
 *  - thrownShield: Secret Wars (cap. 9) e Avengers (cap. 8): o escudo volta no início do próximo turno.
 */
export const RULE_UPDATES = Object.freeze([
  { id: "webbing", powers: ["Webcasting", "Webgrabbing", "Webtrapping"] },
  { id: "thrownShield", powers: ["Hurled Shield Bash", "Hurled Shield Block", "Hurled Shield Deflection", "Rico-Shield"] },
]);

const BY_POWER = new Map(RULE_UPDATES.flatMap((update) => update.powers.map((name) => [key(name), update.id])));

/** Ids das atualizações que valem para um poder (lista vazia se nenhuma). */
export function ruleUpdateIds(item) {
  if (item?.type !== "power") return [];
  const id = BY_POWER.get(key(item.name));
  return id ? [id] : [];
}

/**
 * As notas de um poder, já traduzidas.
 * @param {{type?: string, name?: string}} item
 * @returns {{id: string, title: string, text: string, book: string}[]}
 */
export function ruleUpdatesFor(item) {
  const i18n = game.i18n;
  return ruleUpdateIds(item).map((id) => ({
    id,
    title: i18n.localize("MARVEL_MULTIVERSE.RuleUpdate.title"),
    text: i18n.localize(`MARVEL_MULTIVERSE.RuleUpdate.${id}.text`),
    book: i18n.localize(`MARVEL_MULTIVERSE.RuleUpdate.${id}.book`),
  }));
}
