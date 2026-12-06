/**
 * Texto simples a partir de um trecho de HTML (descrições de efeitos, itens e manobras vêm em HTML do compêndio).
 * Sem Foundry: só texto, por isso roda em qualquer janela e nos testes.
 */

const NAMED_ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", middot: "·", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", ndash: "–", mdash: "—", hellip: "…" };

/**
 * Texto simples de um trecho de HTML: sem marcas, com as entidades comuns desfeitas, os espaços juntos e (se `max` couber) um
 * limite de tamanho. O resultado nunca é markup: quem o mostra tem de escapá-lo (o Handlebars já faz).
 * @param {string} html
 * @param {number} [max=280]   Passe `Infinity` para não cortar
 * @returns {string}
 */
export function plainText(html, max = 280) {
  const text = String(html ?? "")
    .replace(/<\s*(?:br|\/p|\/div|\/li|\/h\d)\b[^>]*>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code) => {
      if (code[0] !== "#") return NAMED_ENTITIES[code.toLowerCase()] ?? whole;
      const point = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(point) && point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : whole;
    })
    .replace(/\s+/g, " ")
    .trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}
