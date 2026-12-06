/**
 * Texto simples a partir de HTML (as descrições do compêndio): marcas fora, entidades lidas, tamanho limitado.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { plainText } from "../module/helpers/text.mjs";
import * as effects from "../module/helpers/effects.mjs";

test("plainText tira as marcas e junta os espaços; parágrafos e itens de lista viram espaço", () => {
  assert.equal(plainText("<p>Primeiro.</p><p>Segundo.</p>"), "Primeiro. Segundo.");
  assert.equal(plainText("<ul><li>um</li><li>dois</li></ul>"), "um dois");
  assert.equal(plainText("linha<br>outra<br/>mais"), "linha outra mais");
  assert.equal(plainText("<b>Skrull</b>, <i>Kree</i>"), "Skrull, Kree", "marcas de texto não deixam espaço no meio da palavra");
  assert.equal(plainText("  muito \n\t espaço  "), "muito espaço");
  assert.equal(plainText("<h3>Título</h3>texto"), "Título texto");
});

test("plainText lê as entidades comuns e deixa em paz as que não conhece", () => {
  assert.equal(plainText("Edge &amp; mais"), "Edge & mais");
  assert.equal(plainText("a&nbsp;b &quot;c&quot; d&apos;e"), "a b \"c\" d'e");
  assert.equal(plainText("&lt;tag&gt;"), "<tag>", "o resultado é texto: quem mostra escapa");
  assert.equal(plainText("It&#39;s &#x41;&#66;"), "It's AB", "numéricas, decimais e hexadecimais");
  assert.equal(plainText("S.H.I.E.L.D.&rsquo;s &ndash; &hellip;"), "S.H.I.E.L.D.’s – …");
  assert.equal(plainText("&inexistente; fica"), "&inexistente; fica");
  assert.equal(plainText("&#0; &#99999999; &#xZZ;"), "&#0; &#99999999; &#xZZ;", "ponto de código impossível não vira nada estranho");
  assert.equal(plainText("&AMP;"), "&", "maiúsculas também");
});

test("plainText nunca devolve markup: script e imagem viram texto inofensivo", () => {
  assert.equal(plainText("<script>alert(1)</script>ok"), "alert(1)ok");
  assert.equal(plainText("&lt;img src=x onerror=alert(1)&gt;"), "<img src=x onerror=alert(1)>");
  assert.ok(!plainText('<a href="x" onclick="y()">link</a>').includes("<"));
});

test("plainText limita o tamanho com reticências; Infinity não corta; vazio vira texto vazio", () => {
  const long = "palavra ".repeat(100);
  const cut = plainText(long, 20);
  assert.ok(cut.length <= 20 && cut.endsWith("…"), cut);
  assert.equal(plainText(long, Infinity), long.trim());
  assert.equal(plainText(long).length <= 280, true, "o limite padrão é 280");
  assert.equal(plainText("curto", 20), "curto", "texto que cabe não é cortado");
  assert.equal(plainText("x".repeat(20), 20), "x".repeat(20), "exatamente no limite cabe");
  for (const empty of [undefined, null, "", "   ", "<p></p>"]) assert.equal(plainText(empty), "");
  assert.equal(plainText(42), "42");
});

test("a lista de efeitos da ficha usa o mesmo plainText", () => {
  assert.equal(effects.plainText, plainText);
});
