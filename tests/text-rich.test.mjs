/**
 * Texto rico (os editores da aba Biografia) e texto simples (o Construtor).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { isSimpleRichText, richToText, textToRich } from "../module/helpers/text.mjs";

test("richToText e textToRich vão e voltam sem perder parágrafos, quebras e entidades", () => {
  const html = "<p>Olá &amp; tchau</p><p>linha 1<br>linha 2</p>";
  assert.equal(richToText(html), "Olá & tchau\n\nlinha 1\nlinha 2");
  assert.equal(textToRich(richToText(html)), html);
  assert.equal(richToText(""), "");
  assert.equal(textToRich("   \n\n  "), "");
  assert.equal(textToRich("<script>x</script>"), "<p>&lt;script&gt;x&lt;/script&gt;</p>", "texto vira texto, nunca marca");
  assert.equal(richToText("<p>  muito   </p>\n\n\n<p>espaço</p>"), "muito\n\nespaço");
});

test("isSimpleRichText: só parágrafo e quebra de linha, sem atributos, deixam editar como texto", () => {
  assert.equal(isSimpleRichText(""), true);
  assert.equal(isSimpleRichText("texto puro"), true);
  assert.equal(isSimpleRichText("<p>a</p><p>b<br/>c</p>"), true);
  assert.equal(isSimpleRichText("<p><strong>a</strong></p>"), false, "negrito");
  assert.equal(isSimpleRichText('<p class="x">a</p>'), false, "atributos");
  assert.equal(isSimpleRichText("<ul><li>a</li></ul>"), false, "lista");
  assert.equal(isSimpleRichText('<p>ver <a href="x">link</a></p>'), false, "link");
});
