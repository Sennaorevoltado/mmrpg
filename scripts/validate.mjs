/**
 * Validação estática do sistema (sem Foundry).
 *
 * Confere: system.json, grafo de importações, templates (sintaxe Handlebars e parciais),
 * chaves de idioma (paridade pt-BR/en, uso e as montadas em código), o CSS e as convenções
 * do projeto (sem emoji, sem arquivos de conteúdo privado, sem endereços externos na interface).
 *
 * Uso: node scripts/validate.mjs
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Handlebars from "handlebars";
import { MARVEL_MULTIVERSE } from "../module/config.mjs";
import { TEMPLATE_PATHS } from "../module/helpers/templates.mjs";
import { ITEM_TYPES } from "../module/helpers/importer.mjs";
import { FORM_CHANGE_TYPES, FORM_KINDS, FORM_RANK_MODES } from "../module/helpers/forms.mjs";
import { PROBLEM_CODES } from "../module/helpers/team-maneuver.mjs";
import { SPECIAL_MANEUVERS, specialEffectKey } from "../module/helpers/team-maneuvers-catalog.mjs";
import {
  STATUS_APPLIED,
  STATUS_KINDS,
  STATUS_LASTS,
  STATUS_WHO,
  allStatusChoices,
  statusAppliedKey,
  statusKindKey,
  statusLastsKey,
  statusTextKey,
  statusWhoKey,
} from "../module/helpers/team-maneuver-status.mjs";
import { GUIDE_CODES, WIZARD_STEPS } from "../module/helpers/levelup.mjs";
import { ACTIVITY_KINDS, FUNDING_KINDS, HQ_TAGS, HQ_TRAITS } from "../module/helpers/headquarters-catalog.mjs";
import { DAMAGE_STATES, PROBLEM_CODES as HQ_PROBLEM_CODES } from "../module/helpers/headquarters.mjs";
import { activityNameKey, activityTextKey } from "../module/helpers/headquarters-run.mjs";
import { BUILD_PROBLEM_CODES, CONDITIONS, PREREQ_KINDS } from "../module/helpers/rules.mjs";
import { RULE_UPDATES } from "../module/helpers/rule-updates.mjs";
import { DISARM_OUTCOME_KEYS } from "../module/helpers/disarm.mjs";
import { walk, collectLiteralKeys, collectConfigKeys, collectNamespaceKeys, flatten } from "./lib/keys.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SYSTEM_ID = "mmrpg";
const errors = [];
const warnings = [];
const rel = (f) => path.relative(root, f).split(path.sep).join("/");
const read = (f) => fs.readFileSync(f, "utf8");
const exists = (p) => fs.existsSync(path.join(root, p));

function section(title) {
  console.log(`\n== ${title}`);
}

/* -------------------------------------------- */
section("system.json");

const system = JSON.parse(read(path.join(root, "system.json")));
for (const field of ["id", "title", "version", "compatibility", "esmodules", "languages", "documentTypes", "license", "readme"]) {
  if (!system[field]) errors.push(`system.json: campo "${field}" ausente`);
}
if (system.id !== SYSTEM_ID) errors.push(`system.json: id "${system.id}" deveria ser "${SYSTEM_ID}" (os caminhos dos templates usam esse id)`);
if (!/^\d+\.\d+\.\d+$/.test(system.version ?? "")) errors.push(`system.json: versão "${system.version}" não é x.y.z`);
const pkg = JSON.parse(read(path.join(root, "package.json")));
if (pkg.version !== system.version) errors.push(`package.json (${pkg.version}) e system.json (${system.version}) têm versões diferentes`);
for (const f of [...(system.esmodules ?? []), ...(system.styles ?? []), system.license, system.readme]) {
  if (f && !exists(f)) errors.push(`system.json: arquivo não encontrado: ${f}`);
}
for (const l of system.languages ?? []) {
  if (!exists(l.path)) errors.push(`system.json: idioma não encontrado: ${l.path}`);
}

const entry = read(path.join(root, "mmrpg.mjs"));
const registered = (documentName) => {
  const m = entry.match(new RegExp(`CONFIG\\.${documentName}\\.dataModels\\s*=\\s*\\{([\\s\\S]*?)\\};`));
  return m ? [...m[1].matchAll(/^\s*(\w+):/gm)].map((x) => x[1]).sort() : [];
};
const declared = (documentName) => Object.keys(system.documentTypes?.[documentName] ?? {}).sort();
for (const documentName of ["Actor", "Item"]) {
  if (JSON.stringify(declared(documentName)) !== JSON.stringify(registered(documentName))) {
    errors.push(`${documentName}: system.json declara [${declared(documentName)}] mas o código registra [${registered(documentName)}]`);
  }
}
if (JSON.stringify(declared("Item")) !== JSON.stringify([...ITEM_TYPES].sort())) {
  errors.push(`Item: system.json [${declared("Item")}] difere dos tipos que o importador aceita [${[...ITEM_TYPES].sort()}]`);
}
console.log(`  v${system.version}, atores: ${declared("Actor").join(", ")}; itens: ${declared("Item").join(", ")}`);

/* -------------------------------------------- */
section("Importações");

const modules = [path.join(root, "mmrpg.mjs"), ...walk(path.join(root, "module"), (f) => f.endsWith(".mjs"))];
for (const file of modules) {
  const text = read(file);
  for (const m of text.matchAll(/(?:import|export)\s[^"']*?from\s+["'](\.[^"']+)["']|import\(\s*["'](\.[^"']+)["']\s*\)/g)) {
    const target = path.resolve(path.dirname(file), m[1] ?? m[2]);
    if (!fs.existsSync(target)) errors.push(`${rel(file)}: importa "${m[1] ?? m[2]}", que não existe`);
  }
}
console.log(`  ${modules.length} módulos`);

/* -------------------------------------------- */
section("Templates");

const templates = walk(path.join(root, "templates"), (f) => f.endsWith(".hbs"));
const prefix = `systems/${SYSTEM_ID}/`;
for (const file of templates) {
  const text = read(file);
  try {
    Handlebars.precompile(text);
  } catch (err) {
    errors.push(`${rel(file)}: Handlebars inválido (${err.message.split("\n")[0]})`);
  }
  for (const m of text.matchAll(/\{\{>\s*["']([^"']+)["']/g)) {
    const p = m[1].replace(prefix, "");
    if (!exists(p)) errors.push(`${rel(file)}: parcial "${m[1]}" não existe`);
  }
}

const listed = new Set(TEMPLATE_PATHS.map((p) => p.replace(prefix, "")));
for (const p of listed) if (!exists(p)) errors.push(`TEMPLATE_PATHS aponta para "${p}", que não existe`);
for (const file of templates) {
  const p = rel(file);
  if (p.includes("/parts/") && !listed.has(p)) errors.push(`${p}: parcial fora de TEMPLATE_PATHS (não seria pré-carregado)`);
}

// Cada tipo de documento tem a sua ficha.
for (const type of declared("Actor")) {
  if (!exists(`templates/actor/actor-${type}-sheet.hbs`)) errors.push(`falta templates/actor/actor-${type}-sheet.hbs`);
}
for (const type of declared("Item")) {
  if (!exists(`templates/item/item-${type}-sheet.hbs`)) errors.push(`falta templates/item/item-${type}-sheet.hbs`);
}
// Templates citados no código existem.
for (const file of modules) {
  for (const m of read(file).matchAll(/systems\/mmrpg\/(templates\/[^`"'$]+?\.hbs)/g)) {
    if (!exists(m[1])) errors.push(`${rel(file)}: template "${m[1]}" não existe`);
  }
}
console.log(`  ${templates.length} templates, ${listed.size} parciais pré-carregados`);

/* -------------------------------------------- */
section("Idiomas");

const langs = {};
for (const l of system.languages ?? []) langs[l.lang] = flatten(JSON.parse(read(path.join(root, l.path))));
const base = langs["pt-BR"] ?? {};
for (const [lang, strings] of Object.entries(langs)) {
  if (lang === "pt-BR") continue;
  for (const k of Object.keys(base)) if (!(k in strings)) errors.push(`${lang}: falta a chave ${k}`);
  for (const k of Object.keys(strings)) if (!(k in base)) errors.push(`${lang}: chave ${k} não existe em pt-BR`);
}
const placeholders = (text) => [...String(text).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
for (const [lang, strings] of Object.entries(langs)) {
  for (const [k, v] of Object.entries(strings)) {
    if (typeof v !== "string" || !v.trim()) errors.push(`${lang}: ${k} vazio`);
    else if (k in base && placeholders(v) !== placeholders(base[k])) {
      errors.push(`${lang}: ${k} usa {${placeholders(v)}} e pt-BR usa {${placeholders(base[k])}}`);
    }
  }
}

// Chaves montadas em código: precisam existir para todo valor possível.
const dynamic = collectConfigKeys(MARVEL_MULTIVERSE);
for (const key of Object.keys(MARVEL_MULTIVERSE.abilities)) dynamic.add(MARVEL_MULTIVERSE.abilities[key].replace(/\.long$/, ".abbr"));
for (const field of ["action", "trigger", "duration", "range", "cost"]) dynamic.add(`MARVEL_MULTIVERSE.Item.Field.${field}`);
for (const key of ["traits", "tags", "powers"]) dynamic.add(`MARVEL_MULTIVERSE.Item.Grants.${key}`);
for (const type of ITEM_TYPES) dynamic.add(`MARVEL_MULTIVERSE.Import.Folder.${type}`);
for (const type of declared("Actor")) dynamic.add(`TYPES.Actor.${type}`);
for (const type of declared("Item")) dynamic.add(`TYPES.Item.${type}`);
for (const size of Object.keys(MARVEL_MULTIVERSE.sizes)) dynamic.add(`MARVEL_MULTIVERSE.SizeEffect.${size}`);
for (const kind of FORM_KINDS) {
  dynamic.add(`MARVEL_MULTIVERSE.Form.Kind.${kind}`);
  dynamic.add(`MARVEL_MULTIVERSE.Form.KindPlural.${kind}`);
}
for (const mode of FORM_RANK_MODES) dynamic.add(`MARVEL_MULTIVERSE.Form.RankMode.${mode}`);
for (const code of PROBLEM_CODES) dynamic.add(`MARVEL_MULTIVERSE.TeamManeuver.Problem.${code}`);
for (const entry of SPECIAL_MANEUVERS) dynamic.add(specialEffectKey(entry.id));
for (const kind of STATUS_KINDS) dynamic.add(statusKindKey(kind));
for (const who of STATUS_WHO) dynamic.add(statusWhoKey(who));
for (const lasts of STATUS_LASTS) dynamic.add(statusLastsKey(lasts));
for (const applied of STATUS_APPLIED) dynamic.add(statusAppliedKey(applied));
for (const choice of allStatusChoices()) dynamic.add(statusTextKey(choice));
for (const type of FORM_CHANGE_TYPES) dynamic.add(`MARVEL_MULTIVERSE.Form.ChangeType.${type}`);
for (const step of WIZARD_STEPS) for (const group of ["step", "stepTitle", "stepHint"]) dynamic.add(`MARVEL_MULTIVERSE.LevelUp.${group}.${step}`);
for (const code of GUIDE_CODES) dynamic.add(`MARVEL_MULTIVERSE.LevelUp.Guide.${code}`);
for (const kind of ["origin", "occupation"]) dynamic.add(`MARVEL_MULTIVERSE.LevelUp.another.${kind}`);
for (const code of BUILD_PROBLEM_CODES) dynamic.add(`MARVEL_MULTIVERSE.Build.Problem.${code}`);
for (const kind of PREREQ_KINDS) dynamic.add(`MARVEL_MULTIVERSE.Build.Kind.${kind}`);
for (const id of Object.keys(CONDITIONS)) for (const field of ["name", "text"]) dynamic.add(`MARVEL_MULTIVERSE.Condition.${id}.${field}`);
for (const update of RULE_UPDATES) for (const field of ["text", "book"]) dynamic.add(`MARVEL_MULTIVERSE.RuleUpdate.${update.id}.${field}`);
for (const trait of HQ_TRAITS) {
  for (const field of ["name", "text"]) dynamic.add(`MARVEL_MULTIVERSE.Headquarters.Trait.${trait.id}.${field}`);
  for (const activity of trait.activities) {
    dynamic.add(activityNameKey(activity.id));
    dynamic.add(activityTextKey(activity.id));
  }
}
for (const tag of HQ_TAGS) for (const field of ["name", "text"]) dynamic.add(`MARVEL_MULTIVERSE.Headquarters.Tag.${tag.id}.${field}`);
for (const code of [...HQ_PROBLEM_CODES.errors, ...HQ_PROBLEM_CODES.warnings]) dynamic.add(`MARVEL_MULTIVERSE.Headquarters.Problem.${code}`);
for (const kind of Object.values(ACTIVITY_KINDS)) dynamic.add(`MARVEL_MULTIVERSE.Headquarters.ActivityKind.${kind}`);
for (const kind of FUNDING_KINDS) dynamic.add(`MARVEL_MULTIVERSE.Headquarters.Funding.${kind}`);
dynamic.add("MARVEL_MULTIVERSE.Headquarters.Funding.none");
for (const key of DISARM_OUTCOME_KEYS) dynamic.add(`MARVEL_MULTIVERSE.Disarm.Card.${key}`);
for (const state of DAMAGE_STATES) for (const suffix of ["", "Text"]) dynamic.add(`MARVEL_MULTIVERSE.Headquarters.Damage.${state}${suffix}`);

const literal = collectLiteralKeys(root);
// Constantes de prefixo (const NS = "MARVEL_MULTIVERSE.BigFight") e as chaves montadas com elas.
const spaced = collectNamespaceKeys(root);
const isNamespace = (key) => spaced.namespaces.has(key) && Object.keys(base).some((k) => k.startsWith(`${key}.`));
for (const [key, files] of literal) {
  // Textos do próprio Foundry (DOCUMENT.New etc.) não são nossos.
  if (!key.startsWith("MARVEL_MULTIVERSE.") && !key.startsWith("TYPES.")) continue;
  if (!(key in base) && !isNamespace(key)) errors.push(`chave de idioma usada e inexistente: ${key} (${[...files].join(", ")})`);
}
for (const key of dynamic) if (!(key in base)) errors.push(`chave de idioma montada em código e inexistente: ${key}`);
for (const key of spaced.used) if (!(key in base)) errors.push(`chave de idioma montada com prefixo e inexistente: ${key}`);
for (const prefix of spaced.prefixes) {
  if (!Object.keys(base).some((k) => k.startsWith(prefix))) errors.push(`prefixo de chave de idioma sem nenhuma chave: ${prefix}`);
}
const known = new Set([...literal.keys(), ...dynamic, ...spaced.used]);
const underPrefix = (k) => [...spaced.prefixes].some((prefix) => k.startsWith(prefix));
for (const k of Object.keys(base)) if (!known.has(k) && !underPrefix(k)) warnings.push(`chave de idioma sem uso: ${k}`);
console.log(`  ${Object.keys(base).length} chaves em pt-BR, ${literal.size} usadas literalmente, ${dynamic.size} montadas em código`);

/* -------------------------------------------- */
section("CSS");

for (const f of system.styles ?? []) {
  const css = read(path.join(root, f));
  for (const m of css.matchAll(/\/\*([\s\S]*?)\*\//g)) {
    if (/\/\*/.test(m[1])) warnings.push(`${f}: comentário contém "/*" aninhado`);
  }
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, "");
  if (/\/\*|\*\//.test(stripped)) errors.push(`${f}: comentário mal fechado ou "*/" solto`);
  const open = (stripped.match(/\{/g) ?? []).length;
  const close = (stripped.match(/\}/g) ?? []).length;
  if (open !== close) errors.push(`${f}: chaves desbalanceadas ({ ${open} / } ${close})`);

  for (const m of stripped.matchAll(/url\(["']?([^"')]+)["']?\)/g)) {
    if (/^data:/.test(m[1])) continue;
    if (/^(https?:)?\/\//.test(m[1])) {
      errors.push(`${f}: url(${m[1]}) aponta para fora do sistema`);
      continue;
    }
    const target = m[1].startsWith("systems/") ? path.join(root, m[1].replace(prefix, "")) : path.resolve(path.dirname(path.join(root, f)), m[1]);
    if (!fs.existsSync(target)) errors.push(`${f}: url(${m[1]}) não existe`);
  }
  if (/@import/.test(stripped)) errors.push(`${f}: @import (o sistema não carrega nada de fora)`);
}

/* -------------------------------------------- */
section("Convenções");

const emoji = /\p{Extended_Pictographic}/u;
const uiFiles = [...templates, ...walk(path.join(root, "lang"), (f) => f.endsWith(".json")), ...walk(path.join(root, "css"), (f) => f.endsWith(".css"))];
for (const file of uiFiles) {
  if (emoji.test(read(file))) errors.push(`${rel(file)}: contém emoji`);
}

// Nada da interface busca coisas na internet.
for (const file of [...templates, ...walk(path.join(root, "css"), (f) => f.endsWith(".css"))]) {
  for (const m of read(file).matchAll(/(?:src|href)\s*=\s*["'](https?:\/\/[^"']+)["']/g)) {
    errors.push(`${rel(file)}: endereço externo na interface (${m[1]})`);
  }
}

// Conteúdo de livro nunca entra no repositório nem no pacote.
const privados = walk(root, (f) => /\.privado\.json$/.test(f) || /conteudo-privado/.test(f));
for (const file of privados) errors.push(`${rel(file)}: conteúdo privado dentro do projeto`);

for (const required of ["LICENSE", "NOTICE", "README.md", "system.json", ".github/workflows/release.yml"]) {
  if (!exists(required)) errors.push(`${required} ausente`);
}
if (exists("LICENSE.txt")) warnings.push("LICENSE.txt sobrando: o sistema aponta para LICENSE");

/* -------------------------------------------- */

for (const w of warnings) console.log(`  aviso: ${w}`);
if (errors.length) {
  console.log(`\n${errors.length} erro(s):`);
  for (const e of errors) console.log(`  - ${e}`);
  process.exit(1);
}
console.log("\nTudo certo.");
