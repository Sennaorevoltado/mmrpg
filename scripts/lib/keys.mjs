/**
 * Extração das chaves de idioma usadas no código e nos templates.
 */

import fs from "node:fs";
import path from "node:path";

export function walk(dir, filter, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, filter, out);
    else if (filter(full)) out.push(full);
  }
  return out;
}

/** Strings "MARVEL_MULTIVERSE.*" dentro de um objeto (qualquer profundidade). */
export function collectConfigKeys(value, out = new Set()) {
  if (typeof value === "string") {
    if (/^MARVEL_MULTIVERSE\.[A-Za-z0-9_.]+$/.test(value)) out.add(value);
  } else if (Array.isArray(value)) {
    for (const v of value) collectConfigKeys(v, out);
  } else if (value && typeof value === "object") {
    for (const v of Object.values(value)) collectConfigKeys(v, out);
  }
  return out;
}

/** Chaves literais usadas em templates (.hbs) e código (.mjs). */
export function collectLiteralKeys(root) {
  const keys = new Map(); // chave -> arquivos
  const add = (key, file) => {
    if (!keys.has(key)) keys.set(key, new Set());
    keys.get(key).add(path.relative(root, file));
  };

  for (const file of walk(path.join(root, "templates"), (f) => f.endsWith(".hbs"))) {
    const text = fs.readFileSync(file, "utf8");
    for (const m of text.matchAll(/localize\s+["']([^"']+)["']/g)) add(m[1], file);
  }

  const code = [path.join(root, "mmrpg.mjs"), ...walk(path.join(root, "module"), (f) => f.endsWith(".mjs"))];
  for (const file of code) {
    const text = fs.readFileSync(file, "utf8");
    for (const m of text.matchAll(/(?:localize|format)\(\s*["']([^"'$]+)["']/g)) add(m[1], file);
    for (const m of text.matchAll(/["'](MARVEL_MULTIVERSE\.[A-Za-z0-9_.]+)["']/g)) add(m[1], file);
    for (const m of text.matchAll(/["'](TYPES\.[A-Za-z0-9_.]+)["']/g)) add(m[1], file);
  }
  return keys;
}

/** Achata um objeto aninhado em chaves com ponto. */
export function flatten(obj, prefix = "", out = {}) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) flatten(v, key, out);
    else out[key] = v;
  }
  return out;
}

/**
 * Chaves montadas a partir de uma constante de prefixo, como `const NS = "MARVEL_MULTIVERSE.BigFight"` e depois
 * `${NS}.Chat.start` (chave inteira) ou `${NS}.Warn.${key}` (prefixo: vale para tudo o que está embaixo de "Warn").
 * @returns {{namespaces: Set<string>, used: Set<string>, prefixes: Set<string>}}
 */
export function collectNamespaceKeys(root) {
  const namespaces = new Set();
  const used = new Set();
  const prefixes = new Set();
  const code = [path.join(root, "mmrpg.mjs"), ...walk(path.join(root, "module"), (f) => f.endsWith(".mjs"))];
  for (const file of code) {
    const text = fs.readFileSync(file, "utf8");
    const names = new Map();
    for (const m of text.matchAll(/const\s+(\w+)\s*=\s*["'](MARVEL_MULTIVERSE(?:\.[A-Za-z0-9_]+)*)["']/g)) {
      names.set(m[1], m[2]);
      namespaces.add(m[2]);
    }
    if (!names.size) continue;
    for (const m of text.matchAll(/\$\{(\w+)\}((?:\.[A-Za-z0-9_]+)+)(\.\$\{|`)/g)) {
      const base = names.get(m[1]);
      if (!base) continue;
      if (m[3] === "`") used.add(`${base}${m[2]}`);
      else prefixes.add(`${base}${m[2]}.`);
    }
  }
  return { namespaces, used, prefixes };
}
