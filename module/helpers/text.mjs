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

/** Desfaz as entidades de HTML comuns e as numéricas. */
function decodeEntities(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code) => {
    if (code[0] !== "#") return NAMED_ENTITIES[code.toLowerCase()] ?? whole;
    const point = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
    return Number.isFinite(point) && point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : whole;
  });
}

/** Marcas que um texto de várias linhas pode ter e mesmo assim ser editado como texto simples (parágrafo e quebra de linha). */
const SIMPLE_TAGS = new Set(["p", "br"]);

/**
 * O texto de um campo rico (Personalidade, História) é só parágrafos e quebras de linha? Então dá para editá-lo como texto
 * simples sem perder nada. Com qualquer outra marca (negrito, lista, link...), não.
 * @param {string} html
 */
export function isSimpleRichText(html) {
  for (const match of String(html ?? "").matchAll(/<\s*\/?\s*([a-z0-9-]+)([^>]*)>/gi)) {
    if (!SIMPLE_TAGS.has(match[1].toLowerCase()) || match[2].replace(/\//g, "").trim()) return false;
  }
  return true;
}

/**
 * Um campo rico como texto simples de várias linhas: cada parágrafo separado por uma linha em branco, cada quebra numa linha.
 * @param {string} html
 * @returns {string}
 */
export function richToText(html) {
  const text = String(html ?? "")
    .replace(/<\s*br\b[^>]*>/gi, "\n")
    .replace(/<\s*\/p\s*>/gi, "\n\n")
    .replace(/<[^>]*>/g, "");
  return decodeEntities(text)
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * O contrário de `richToText`: texto simples de várias linhas como parágrafos de HTML (escapado; uma linha em branco separa
 * parágrafos, as outras quebras viram `<br>`). Texto vazio dá vazio.
 * @param {string} text
 * @returns {string}
 */
export function textToRich(text) {
  const escape = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  return String(text ?? "")
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => `<p>${part.split("\n").map((line) => escape(line.trim())).join("<br>")}</p>`)
    .join("");
}
