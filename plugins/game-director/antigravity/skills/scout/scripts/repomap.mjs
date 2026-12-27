#!/usr/bin/env node
// Ephemeral, zero-dependency repository map and blast-radius helper for zstack (Node.js 20+).
// Computes file/symbol skeletons, local import graphs, and git co-change neighbors on demand
// with no persistent database, daemon, or repository writes.
import fs from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_FILES_SCANNED = 5000;
const MAX_FILE_BYTES = 512 * 1024;
const DEFAULT_MAX_FILES = 40;
const DEFAULT_MAX_SYMBOLS = 8;
const DEFAULT_DEPTH = 4;
const DEFAULT_COCHANGE = 8;
const DEFAULT_COMMITS = 200;

const IGNORE_DIRS = new Set([
  '.git', 'node_modules', 'dist', 'build', 'coverage', '.next', '.nuxt', '.svelte-kit',
  'target', 'vendor', '__pycache__', '.venv', 'venv', '.tox', '.cache', 'out',
  '.turbo', '.parcel-cache', '.gradle', '.idea', '.vscode',
  '.godot', '.import', '.mono',
]);

// Engine build/editor caches ignored when present at repository root so non-game repos keep src/library/ etc.
const ENGINE_ROOT_IGNORE_DIRS = new Set([
  'Library', 'Temp', 'Obj', 'UserSettings', 'MemoryCaptures',
  'Intermediate', 'Binaries', 'DerivedDataCache', 'Saved',
]);

const IGNORE_FILES = new Set([
  'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lock', 'bun.lockb',
  'cargo.lock', 'poetry.lock', 'go.sum', 'composer.lock', 'gemfile.lock',
]);

const JS_EXTS = new Set(['.js', '.mjs', '.cjs', '.ts', '.mts', '.cts', '.jsx', '.tsx']);
const CPP_EXTS = new Set(['.c', '.h', '.hh', '.hpp', '.hxx', '.cc', '.cpp', '.cxx']);
const SHADER_EXTS = new Set(['.wgsl', '.glsl', '.vert', '.frag', '.hlsl', '.shader']);
const CODE_EXTS = new Set([
  ...JS_EXTS,
  ...CPP_EXTS,
  ...SHADER_EXTS,
  '.py', '.go', '.rs', '.java', '.kt', '.swift', '.rb', '.php', '.cs', '.gd', '.sh',
]);

const JS_RESOLVE_EXTS = ['.ts', '.tsx', '.mts', '.cts', '.js', '.mjs', '.cjs', '.jsx', '.json'];

const fail = message => { throw new Error(message); };
const toPosix = p => p.split(path.sep).join('/');

function isIgnoredPath(relPosix) {
  const parts = relPosix.split('/');
  if (parts.length >= 2 && ENGINE_ROOT_IGNORE_DIRS.has(parts[0])) return true;
  for (let i = 0; i < parts.length - 1; i++) {
    if (IGNORE_DIRS.has(parts[i])) return true;
  }
  const base = parts[parts.length - 1].toLowerCase();
  if (IGNORE_FILES.has(base)) return true;
  if (base.endsWith('.min.js') || base.endsWith('.min.css') || base.endsWith('.map') || base.endsWith('.meta')) return true;
  return false;
}

function isTestPath(relPosix) {
  return /(?:^|\/)(?:tests?|__tests__|spec|specs|editmode|playmode)\//i.test(relPosix)
    || /\.(?:test|spec)\.[^./]+$/i.test(relPosix)
    || /(?:^|\/)(?:test_[^/]+\.(?:py|gd)|[^/]+(?:_test\.(?:go|py|rs)|tests?\.cs|spec\.cpp))$/i.test(relPosix);
}

function isInside(root, target) {
  const rel = path.relative(root, target);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function runGit(root, args) {
  const res = spawnSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (res.error || res.status !== 0) return null;
  return res.stdout;
}

async function walkDir(root, dir, out) {
  let entries;
  try { entries = await fs.readdir(dir, { withFileTypes: true }); }
  catch { return; }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  const atRoot = dir === root;
  for (const entry of entries) {
    if (out.length >= MAX_FILES_SCANNED) return;
    if (entry.isSymbolicLink()) continue;
    const full = path.join(dir, entry.name);
    const rel = toPosix(path.relative(root, full));
    if (entry.isDirectory()) {
      if (IGNORE_DIRS.has(entry.name) || (atRoot && ENGINE_ROOT_IGNORE_DIRS.has(entry.name))) continue;
      if (entry.name.startsWith('.') && entry.name !== '.github' && entry.name !== '.agents') continue;
      await walkDir(root, full, out);
    } else if (entry.isFile()) {
      if (!isIgnoredPath(rel)) out.push(rel);
    }
  }
}

async function listRepoFiles(root) {
  const gitOut = runGit(root, ['ls-files', '--cached', '--others', '--exclude-standard', '-z']);
  if (gitOut !== null) {
    const raw = gitOut.split('\0').filter(Boolean).map(p => p.replace(/\\/g, '/'));
    const filtered = [];
    for (const rel of raw) {
      if (filtered.length >= MAX_FILES_SCANNED) break;
      if (isIgnoredPath(rel)) continue;
      const full = path.join(root, rel);
      try {
        const stat = await fs.lstat(full);
        if (!stat.isFile() || stat.isSymbolicLink()) continue;
      } catch {
        continue;
      }
      filtered.push(rel);
    }
    return { files: filtered.sort(), truncated: raw.length > MAX_FILES_SCANNED, isGit: true };
  }
  const files = [];
  await walkDir(root, root, files);
  return { files: files.sort(), truncated: files.length >= MAX_FILES_SCANNED, isGit: false };
}

// Strip comments and optionally blank out string/template contents while preserving newlines.
// mode = 'keep-quotes': strips comments & template/backtick bodies (keeps '...' and "..." for imports).
// mode = 'strip-strings': strips comments and all string/template bodies (prevents embedded code strings leaking as symbols).
function sanitizeCStyle(text, mode = 'keep-quotes', allowRegex = true) {
  let out = '';
  let i = 0;
  const n = text.length;
  let lastSig = '\n';

  while (i < n) {
    const ch = text[i];
    const next = text[i + 1];

    if (ch === '/' && next === '/') {
      i += 2;
      while (i < n && text[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < n && !(text[i] === '*' && text[i + 1] === '/')) {
        if (text[i] === '\n') out += '\n';
        i++;
      }
      i += 2;
      continue;
    }
    // Skip single-line JS/TS regex literals so quotes/backticks inside /.../ never start strings.
    if (allowRegex && ch === '/' && next && next !== '/' && next !== '*' && '=(,[{:;!&|?}\n+-*%^~'.includes(lastSig)) {
      let j = i + 1;
      let inClass = false;
      let closed = false;
      while (j < n && text[j] !== '\n') {
        const c = text[j];
        if (c === '\\') { j += 2; continue; }
        if (c === '[') inClass = true;
        else if (c === ']') inClass = false;
        else if (c === '/' && !inClass) { closed = true; j++; break; }
        j++;
      }
      if (closed) {
        while (j < n && /[a-z]/i.test(text[j])) j++;
        out += mode === 'strip-strings' ? '/_/' : text.slice(i, j);
        i = j;
        lastSig = ')';
        continue;
      }
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      const blank = mode === 'strip-strings' || quote === '`';
      out += quote;
      i++;
      while (i < n) {
        const c = text[i];
        if (c === '\n' && quote !== '`') {
          out += '\n';
          i++;
          break;
        }
        if (c === '\\' && i + 1 < n) {
          if (!blank) out += c + text[i + 1];
          else if (text[i + 1] === '\n') out += '\n';
          i += 2;
          continue;
        }
        i++;
        if (c === quote) {
          out += quote;
          break;
        }
        if (!blank) out += c;
        else if (c === '\n') out += '\n';
      }
      lastSig = ')';
      continue;
    }
    out += ch;
    if (!/[ \t\r]/.test(ch)) lastSig = ch;
    i++;
  }
  return out;
}

function stripPythonTripleStrings(text) {
  return text.replace(/("""[\s\S]*?"""|'''[\s\S]*?''')/g, m => m.replace(/[^\n]/g, ''));
}

function addUnique(list, name) {
  if (name && !list.includes(name)) list.push(name);
}

function extractJsTs(text) {
  const noStrings = sanitizeCStyle(text, 'strip-strings');
  const forImports = sanitizeCStyle(text, 'keep-quotes');
  const symbols = [];
  const imports = [];

  for (const m of noStrings.matchAll(/^\s*export\s+(?:default\s+)?(?:declare\s+)?(?:abstract\s+)?(?:async\s+)?(?:function\s*\*?|class|interface|type|enum|const|let|var)\s+([A-Za-z_$][\w$]*)/gm)) {
    addUnique(symbols, m[1]);
  }
  for (const m of noStrings.matchAll(/^\s*export\s*\{([^}]+)\}(?!\s*from\b)/gm)) {
    for (const part of m[1].split(',')) {
      const cleaned = part.trim().replace(/^type\s+/, '');
      const alias = cleaned.split(/\s+as\s+/i).pop()?.trim();
      if (alias && /^[A-Za-z_$][\w$]*$/.test(alias) && alias !== 'default') addUnique(symbols, alias);
    }
  }
  for (const m of noStrings.matchAll(/^\s*(?:module\.)?exports\.([A-Za-z_$][\w$]*)\s*=/gm)) {
    addUnique(symbols, m[1]);
  }
  if (symbols.length === 0) {
    for (const m of noStrings.matchAll(/^\s*(?:async\s+)?(?:function\s*\*?|class)\s+([A-Za-z_$][\w$]*)/gm)) {
      addUnique(symbols, m[1]);
    }
  }

  for (const m of forImports.matchAll(/(?:^|[\s;])(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/gm)) {
    addUnique(imports, m[1]);
  }
  for (const m of forImports.matchAll(/\b(?:import|require)\s*\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    addUnique(imports, m[1]);
  }
  for (const m of forImports.matchAll(/\bnew\s+URL\s*\(\s*['"]([^'"]+)['"]\s*,\s*import\.meta\.url\s*\)/g)) {
    addUnique(imports, m[1]);
  }

  return { symbols, imports };
}

function extractPython(text) {
  const clean = stripPythonTripleStrings(text);
  const symbols = [];
  const privates = [];
  const imports = [];
  for (const line of clean.split(/\r?\n/)) {
    const sym = line.match(/^(?:async\s+)?(?:def|class)\s+([A-Za-z_]\w*)/);
    if (sym) {
      if (sym[1].startsWith('_')) addUnique(privates, sym[1]);
      else addUnique(symbols, sym[1]);
      continue;
    }
    const fromImp = line.match(/^\s*from\s+(\.+[A-Za-z0-9_.]*|[A-Za-z_][A-Za-z0-9_.]*)\s+import\s+(.+)/);
    if (fromImp) {
      const base = fromImp[1];
      if (base.endsWith('.')) {
        for (const item of fromImp[2].split(',')) {
          const mod = item.trim().split(/\s+as\s+/)[0].replace(/[()]/g, '').trim();
          if (/^[A-Za-z_]\w*$/.test(mod)) addUnique(imports, `${base}${mod}`);
        }
      } else {
        addUnique(imports, base);
      }
      continue;
    }
    const plainImp = line.match(/^\s*import\s+(.+)/);
    if (plainImp) {
      for (const item of plainImp[1].split(',')) {
        const mod = item.trim().split(/\s+as\s+/)[0].trim();
        if (/^[A-Za-z_][A-Za-z0-9_.]*$/.test(mod)) addUnique(imports, mod);
      }
    }
  }
  return { symbols: symbols.length ? symbols : privates, imports };
}

function extractGo(text) {
  const noStrings = sanitizeCStyle(text, 'strip-strings', false);
  const forImports = sanitizeCStyle(text, 'keep-quotes', false);
  const symbols = [];
  const imports = [];
  for (const m of noStrings.matchAll(/^\s*func\s+(?:\([^)]*\)\s*)?([A-Z]\w*)\s*\(/gm)) addUnique(symbols, m[1]);
  for (const m of noStrings.matchAll(/^\s*type\s+([A-Z]\w*)\b/gm)) addUnique(symbols, m[1]);
  for (const m of forImports.matchAll(/^\s*import\s+(?:[A-Za-z_.]\w*\s+)?"([^"]+)"/gm)) addUnique(imports, m[1]);
  for (const block of forImports.matchAll(/^\s*import\s*\(([\s\S]*?)\)/gm)) {
    for (const m of block[1].matchAll(/"([^"]+)"/g)) addUnique(imports, m[1]);
  }
  return { symbols, imports };
}

function extractRust(text) {
  const clean = sanitizeCStyle(text, 'strip-strings', false);
  const symbols = [];
  const imports = [];
  for (const m of clean.matchAll(/^\s*pub(?:\([^)]*\))?\s+(?:async\s+)?(?:unsafe\s+)?(?:fn|struct|enum|trait|type|const|mod)\s+([A-Za-z_]\w*)/gm)) {
    addUnique(symbols, m[1]);
  }
  for (const m of clean.matchAll(/^\s*(?:pub(?:\([^)]*\))?\s+)?mod\s+([A-Za-z_]\w*)\s*;/gm)) {
    addUnique(imports, `mod:${m[1]}`);
  }
  for (const m of clean.matchAll(/^\s*(?:pub(?:\([^)]*\))?\s+)?use\s+((?:crate|super|self)(?:::[A-Za-z_]\w*)+)/gm)) {
    addUnique(imports, m[1]);
  }
  return { symbols, imports };
}

function extractCSharp(text) {
  const clean = sanitizeCStyle(text, 'strip-strings', false);
  const symbols = [];
  const imports = [];
  const namespaces = [];
  const types = [];

  for (const m of clean.matchAll(/^\s*namespace\s+([A-Za-z_][\w.]*)/gm)) addUnique(namespaces, m[1]);
  for (const m of clean.matchAll(/^\s*(?:(?:public|internal|protected|private|sealed|abstract|static|partial|readonly|ref)\s+)*(?:class|struct|interface|enum|record)\s+([A-Za-z_]\w*)/gm)) {
    addUnique(types, m[1]);
    addUnique(symbols, m[1]);
  }
  for (const m of clean.matchAll(/^\s*(?:public|protected)\s+(?:(?:static|virtual|override|abstract|async|new|sealed|extern|unsafe)\s+)*[A-Za-z_][\w<>,.?[\]]*\s+([A-Za-z_]\w*)\s*(?:<[^>]+>)?\s*\(/gm)) {
    if (!['if', 'for', 'while', 'switch', 'catch', 'using'].includes(m[1])) addUnique(symbols, m[1]);
  }
  for (const m of clean.matchAll(/^\s*(?:global\s+)?using\s+(?:static\s+)?([A-Za-z_][\w.]*)\s*;/gm)) {
    addUnique(imports, `using:${m[1]}`);
  }
  // Inheritance & Unity component/serialized-type dependencies.
  for (const m of clean.matchAll(/\b(?:class|struct|interface|record)\s+[A-Za-z_]\w*(?:<[^>]+>)?\s*:\s*([^{]+)/g)) {
    for (const part of m[1].split(',')) {
      const base = part.trim().split('<')[0].split('.').pop()?.trim();
      if (base && /^[A-Z]\w*$/.test(base)) addUnique(imports, `type:${base}`);
    }
  }
  for (const m of clean.matchAll(/\b(?:GetComponent|TryGetComponent|AddComponent|GetComponentsInChildren|GetComponentInParent|FindFirstObjectByType|FindObjectOfType|CreateInstance)\s*<\s*([A-Za-z_][\w.]*)\s*>/g)) {
    const base = m[1].split('.').pop();
    if (base) addUnique(imports, `type:${base}`);
  }
  for (const m of clean.matchAll(/\btypeof\s*\(\s*([A-Za-z_][\w.]*)\s*\)/g)) {
    const base = m[1].split('.').pop();
    if (base) addUnique(imports, `type:${base}`);
  }
  for (const m of clean.matchAll(/\[SerializeField\]\s*(?:private|protected|internal)?\s*(?:readonly\s+)?([A-Z]\w*)(?:<[^>]+>|\[\])?\s+[A-Za-z_]\w*/g)) {
    addUnique(imports, `type:${m[1]}`);
  }
  return { symbols, imports, meta: { namespaces, types } };
}

function extractCpp(text) {
  const noStrings = sanitizeCStyle(text, 'strip-strings', false);
  const forIncludes = sanitizeCStyle(text, 'keep-quotes', false);
  const symbols = [];
  const imports = [];

  for (const m of noStrings.matchAll(/^\s*(?:class|struct|enum(?:\s+class)?)\s+(?:[A-Z0-9_]+_API\s+)?([A-Za-z_]\w*)\s*(?:final\s*)?(?::|\{)/gm)) {
    addUnique(symbols, m[1]);
  }
  for (const m of noStrings.matchAll(/^\s*(?:virtual\s+|static\s+|inline\s+|FORCEINLINE\s+)?(?:const\s+)?[A-Za-z_][\w:*&<>\s]*?\b([A-Za-z_]\w*(?:::[A-Za-z_]\w*)?)\s*\([^;{}]*\)\s*(?:const\s*)?(?:override\s*)?\{/gm)) {
    const name = m[1];
    if (!['if', 'for', 'while', 'switch', 'catch', 'return'].includes(name)) addUnique(symbols, name);
  }
  for (const m of forIncludes.matchAll(/^\s*#\s*include\s*"([^"]+)"/gm)) {
    addUnique(imports, m[1]);
  }
  return { symbols, imports };
}

function extractGdScript(text) {
  const clean = stripPythonTripleStrings(text);
  const symbols = [];
  const imports = [];
  let className = null;

  for (const rawLine of clean.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '');
    const cn = line.match(/^\s*class_name\s+([A-Za-z_]\w*)/);
    if (cn) { className = cn[1]; addUnique(symbols, cn[1]); continue; }
    const inner = line.match(/^\s*class\s+([A-Za-z_]\w*)/);
    if (inner) { addUnique(symbols, inner[1]); continue; }
    const fn = line.match(/^\s*(?:static\s+)?func\s+([A-Za-z_]\w*)/);
    if (fn) { addUnique(symbols, fn[1]); continue; }
    const sig = line.match(/^\s*signal\s+([A-Za-z_]\w*)/);
    if (sig) { addUnique(symbols, sig[1]); continue; }
    const extPath = line.match(/^\s*extends\s+['"]res:\/\/([^'"]+)['"]/);
    if (extPath) { addUnique(imports, `res:${extPath[1]}`); continue; }
    const extClass = line.match(/^\s*extends\s+([A-Za-z_]\w*)/);
    if (extClass) addUnique(imports, `gdclass:${extClass[1]}`);
    for (const m of line.matchAll(/\b(?:preload|load)\s*\(\s*['"]res:\/\/([^'"]+)['"]\s*\)/g)) {
      addUnique(imports, `res:${m[1]}`);
    }
  }
  return { symbols, imports, meta: { className } };
}

function extractShader(text) {
  const noStrings = sanitizeCStyle(text, 'strip-strings', false);
  const forIncludes = sanitizeCStyle(text, 'keep-quotes', false);
  const symbols = [];
  const imports = [];
  for (const m of noStrings.matchAll(/^\s*(?:fn|(?:void|float|int|uint|bool|half|vec[234]|mat[234]|float[234](?:x[234])?))\s+([A-Za-z_]\w*)\s*\(/gm)) {
    addUnique(symbols, m[1]);
  }
  for (const m of forIncludes.matchAll(/^\s*#\s*include\s*"([^"]+)"/gm)) {
    addUnique(imports, m[1]);
  }
  return { symbols, imports };
}

function extractGeneric(text, ext) {
  const symbols = [];
  const imports = [];
  if (ext === '.md') {
    for (const m of text.matchAll(/^#{1,2}\s+(.+?)\s*$/gm)) addUnique(symbols, m[1].trim());
    return { symbols, imports };
  }
  const clean = ext === '.sh' ? text : sanitizeCStyle(text, 'strip-strings', false);
  for (const m of clean.matchAll(/^\s*(?:export\s+)?(?:public\s+|protected\s+)?(?:static\s+)?(?:async\s+)?(?:class|interface|struct|enum|record|trait|module|def|func|function)\s+([A-Za-z_]\w*)/gm)) {
    addUnique(symbols, m[1]);
  }
  return { symbols, imports };
}

function resolveJsTarget(rawPosix, fileSet) {
  const raw = path.posix.normalize(rawPosix).replace(/^\.\//, '');
  if (!raw || raw.startsWith('..')) return null;
  if (fileSet.has(raw)) return raw;

  // Handle TypeScript ESM imports referencing .js/.mjs/.cjs for .ts/.mts/.cts sources.
  const extMap = [
    [/\.js$/, ['.ts', '.tsx', '.jsx']],
    [/\.mjs$/, ['.mts']],
    [/\.cjs$/, ['.cts']],
    [/\.jsx$/, ['.tsx']],
  ];
  for (const [re, replacements] of extMap) {
    if (re.test(raw)) {
      for (const repl of replacements) {
        const candidate = raw.replace(re, repl);
        if (fileSet.has(candidate)) return candidate;
      }
    }
  }
  for (const ext of JS_RESOLVE_EXTS) {
    if (fileSet.has(raw + ext)) return raw + ext;
  }
  for (const ext of JS_RESOLVE_EXTS) {
    const idx = path.posix.join(raw, `index${ext}`);
    if (fileSet.has(idx)) return idx;
  }
  return null;
}

function parseJsonc(text) {
  const clean = sanitizeCStyle(text, 'keep-quotes', false).replace(/,\s*([}\]])/g, '$1');
  return JSON.parse(clean);
}

function collectImportTargets(value, localOnly, out = []) {
  if (typeof value === 'string') {
    if (!localOnly || value.startsWith('.')) out.push(value);
    return out;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectImportTargets(item, localOnly, out);
    return out;
  }
  if (value && typeof value === 'object') {
    for (const key of ['types', 'import', 'node', 'default', 'require']) {
      if (Object.hasOwn(value, key)) collectImportTargets(value[key], localOnly, out);
    }
    for (const [key, nested] of Object.entries(value)) {
      if (!['types', 'import', 'node', 'default', 'require'].includes(key)) collectImportTargets(nested, localOnly, out);
    }
  }
  return out;
}

function compileAliasRules(record, baseDir, { localOnly = false } = {}) {
  const rules = [];
  if (!record || typeof record !== 'object') return rules;
  for (const [pattern, rawTargets] of Object.entries(record)) {
    const targets = collectImportTargets(rawTargets, localOnly);
    if (!targets.length) continue;
    const star = pattern.indexOf('*');
    rules.push({
      pattern,
      hasStar: star !== -1,
      prefix: star === -1 ? pattern : pattern.slice(0, star),
      suffix: star === -1 ? '' : pattern.slice(star + 1),
      baseDir,
      targets,
    });
  }
  // Exact matches first, then longest prefix match.
  rules.sort((a, b) => Number(a.hasStar) - Number(b.hasStar) || b.prefix.length - a.prefix.length || b.suffix.length - a.suffix.length);
  return rules;
}

function matchAliasRules(rules, spec, fileSet) {
  for (const rule of rules) {
    let matched = null;
    if (!rule.hasStar) {
      if (spec === rule.pattern) matched = '';
    } else if (spec.startsWith(rule.prefix) && spec.endsWith(rule.suffix) && spec.length >= rule.prefix.length + rule.suffix.length) {
      matched = spec.slice(rule.prefix.length, spec.length - rule.suffix.length);
    }
    if (matched === null) continue;
    for (const target of rule.targets) {
      const substituted = rule.hasStar ? target.replace('*', matched) : target;
      const joined = rule.baseDir === '.' ? substituted : path.posix.join(rule.baseDir, substituted);
      const resolved = resolveJsTarget(joined, fileSet);
      if (resolved) return resolved;
    }
  }
  return null;
}

async function loadTsConfigRecursive(root, configRel, fileSet, seen = new Set()) {
  if (seen.has(configRel) || seen.size >= 5) return { baseUrl: null, rules: [] };
  seen.add(configRel);
  let parsed;
  try {
    parsed = parseJsonc(await fs.readFile(path.join(root, configRel), 'utf8'));
  } catch {
    return { baseUrl: null, rules: [] };
  }
  const configDir = path.posix.dirname(configRel);
  let inherited = { baseUrl: null, rules: [] };
  if (typeof parsed.extends === 'string' && parsed.extends.startsWith('.')) {
    const extBase = path.posix.normalize(path.posix.join(configDir, parsed.extends));
    const extRel = fileSet.has(extBase) ? extBase : (fileSet.has(`${extBase}.json`) ? `${extBase}.json` : null);
    if (extRel) inherited = await loadTsConfigRecursive(root, extRel, fileSet, seen);
  }
  const opts = parsed.compilerOptions && typeof parsed.compilerOptions === 'object' ? parsed.compilerOptions : {};
  const ownBaseUrl = typeof opts.baseUrl === 'string'
    ? path.posix.normalize(path.posix.join(configDir, opts.baseUrl))
    : null;
  const ownRules = opts.paths && typeof opts.paths === 'object'
    ? compileAliasRules(opts.paths, ownBaseUrl ?? configDir)
    : [];
  const overridden = new Set(ownRules.map(r => r.pattern));
  const mergedRules = [...ownRules, ...inherited.rules.filter(r => !overridden.has(r.pattern))]
    .sort((a, b) => Number(a.hasStar) - Number(b.hasStar) || b.prefix.length - a.prefix.length || b.suffix.length - a.suffix.length);
  return {
    baseUrl: ownBaseUrl ?? inherited.baseUrl,
    rules: mergedRules,
  };
}

async function detectJsConfigs(root, fileSet) {
  const byDir = new Map();
  const ensure = dir => {
    if (!byDir.has(dir)) byDir.set(dir, { tsPaths: [], tsBaseUrl: null, pkgImports: [] });
    return byDir.get(dir);
  };

  for (const rel of fileSet) {
    const base = path.posix.basename(rel);
    const dir = path.posix.dirname(rel);
    if (base === 'tsconfig.json' || base === 'jsconfig.json') {
      if (base === 'jsconfig.json' && fileSet.has(dir === '.' ? 'tsconfig.json' : `${dir}/tsconfig.json`)) continue;
      const loaded = await loadTsConfigRecursive(root, rel, fileSet);
      const entry = ensure(dir);
      if (loaded.rules.length) entry.tsPaths = loaded.rules;
      if (loaded.baseUrl) entry.tsBaseUrl = loaded.baseUrl;
    } else if (base === 'package.json') {
      try {
        const pkg = JSON.parse(await fs.readFile(path.join(root, rel), 'utf8'));
        if (pkg.imports && typeof pkg.imports === 'object') {
          ensure(dir).pkgImports = compileAliasRules(pkg.imports, dir, { localOnly: true });
        }
      } catch {
        // Ignore malformed package.json fixtures.
      }
    }
  }
  return byDir;
}

function ancestorDirs(fileRel) {
  const dirs = [];
  let dir = path.posix.dirname(fileRel);
  while (true) {
    dirs.push(dir);
    if (dir === '.' || dir === '/') break;
    const parent = path.posix.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return dirs;
}

function resolveJsImport(fromFile, spec, fileSet, jsConfigs) {
  if (spec.startsWith('.')) {
    const dir = path.posix.dirname(fromFile);
    return resolveJsTarget(path.posix.join(dir, spec), fileSet);
  }
  if (!jsConfigs || jsConfigs.size === 0) return null;

  for (const dir of ancestorDirs(fromFile)) {
    const cfg = jsConfigs.get(dir);
    if (!cfg) continue;
    if (spec.startsWith('#') && cfg.pkgImports.length) {
      const hit = matchAliasRules(cfg.pkgImports, spec, fileSet);
      if (hit) return hit;
    }
    if (!spec.startsWith('#') && cfg.tsPaths.length) {
      const hit = matchAliasRules(cfg.tsPaths, spec, fileSet);
      if (hit) return hit;
    }
    if (!spec.startsWith('#') && cfg.tsBaseUrl) {
      const joined = cfg.tsBaseUrl === '.' ? spec : path.posix.join(cfg.tsBaseUrl, spec);
      const hit = resolveJsTarget(joined, fileSet);
      if (hit) return hit;
    }
  }
  return null;
}

function resolvePythonImport(fromFile, spec, fileSet) {
  const candidates = [];
  if (spec.startsWith('.')) {
    const dots = spec.match(/^\.+/)[0].length;
    const rest = spec.slice(dots).replace(/\./g, '/');
    let dir = path.posix.dirname(fromFile);
    for (let i = 1; i < dots; i++) dir = path.posix.dirname(dir);
    const base = rest ? path.posix.normalize(path.posix.join(dir, rest)) : dir;
    candidates.push(`${base}.py`, path.posix.join(base, '__init__.py'));
  } else {
    const rel = spec.replace(/\./g, '/');
    candidates.push(`${rel}.py`, path.posix.join(rel, '__init__.py'), `src/${rel}.py`, `src/${rel}/__init__.py`);
  }
  for (const candidate of candidates) {
    const normalized = path.posix.normalize(candidate).replace(/^\.\//, '');
    if (fileSet.has(normalized)) return normalized;
  }
  return null;
}

function resolveRustImport(fromFile, spec, fileSet) {
  const dir = path.posix.dirname(fromFile);
  if (spec.startsWith('mod:')) {
    const name = spec.slice(4);
    for (const cand of [path.posix.join(dir, `${name}.rs`), path.posix.join(dir, name, 'mod.rs')]) {
      const norm = path.posix.normalize(cand);
      if (fileSet.has(norm)) return norm;
    }
    return null;
  }
  const parts = spec.split('::');
  let baseDir = dir;
  let rest = parts.slice(1);
  if (parts[0] === 'crate') baseDir = 'src';
  else if (parts[0] === 'super') baseDir = path.posix.dirname(dir);
  for (let len = rest.length; len >= 1; len--) {
    const seg = rest.slice(0, len).join('/');
    for (const cand of [path.posix.join(baseDir, `${seg}.rs`), path.posix.join(baseDir, seg, 'mod.rs')]) {
      const norm = path.posix.normalize(cand);
      if (fileSet.has(norm)) return norm;
    }
  }
  return null;
}

function resolveGoImport(spec, goModule, filesByDir) {
  if (!goModule || !spec.startsWith(goModule)) return [];
  const sub = spec.slice(goModule.length).replace(/^\//, '');
  const key = sub || '.';
  return (filesByDir.get(key) ?? []).filter(f => f.endsWith('.go') && !f.endsWith('_test.go'));
}

async function detectGoModule(root, fileSet) {
  if (!fileSet.has('go.mod')) return null;
  try {
    const text = await fs.readFile(path.join(root, 'go.mod'), 'utf8');
    return text.match(/^\s*module\s+(\S+)/m)?.[1] ?? null;
  } catch {
    return null;
  }
}

function resolveCppInclude(fromFile, spec, fileSet, filesBySuffix) {
  const clean = spec.replace(/\\/g, '/').replace(/^\.\//, '');
  const dir = path.posix.dirname(fromFile);
  const direct = path.posix.normalize(path.posix.join(dir, clean));
  if (fileSet.has(direct)) return direct;
  if (fileSet.has(clean)) return clean;
  // Check Unreal/C++ Source/, Public/, Private/, include/, src/ layout via suffix match.
  const suffix = `/${clean}`;
  const matches = filesBySuffix.get(path.posix.basename(clean)) ?? [];
  const exactSuffix = matches.filter(f => f === clean || f.endsWith(suffix));
  if (exactSuffix.length === 1) return exactSuffix[0];
  if (exactSuffix.length > 1) {
    // Prefer closest ancestor module match (e.g. same Source/<Module>/).
    const parts = fromFile.split('/');
    for (let len = parts.length - 1; len >= 1; len--) {
      const prefix = parts.slice(0, len).join('/') + '/';
      const scoped = exactSuffix.filter(f => f.startsWith(prefix));
      if (scoped.length === 1) return scoped[0];
    }
    return exactSuffix.sort()[0];
  }
  return null;
}

function resolveShaderInclude(fromFile, spec, fileSet) {
  const clean = spec.replace(/\\/g, '/');
  const dir = path.posix.dirname(fromFile);
  const direct = path.posix.normalize(path.posix.join(dir, clean));
  if (fileSet.has(direct)) return direct;
  const normalized = path.posix.normalize(clean).replace(/^\.\//, '');
  if (fileSet.has(normalized)) return normalized;
  return null;
}

export async function analyzeRepo(rootDir) {
  const root = await fs.realpath(path.resolve(rootDir));
  const { files, truncated, isGit } = await listRepoFiles(root);
  const fileSet = new Set(files);
  const filesByDir = new Map();
  const filesByBase = new Map();
  for (const f of files) {
    const d = path.posix.dirname(f);
    if (!filesByDir.has(d)) filesByDir.set(d, []);
    filesByDir.get(d).push(f);
    const b = path.posix.basename(f);
    if (!filesByBase.has(b)) filesByBase.set(b, []);
    filesByBase.get(b).push(f);
  }

  const goModule = await detectGoModule(root, fileSet);
  const jsConfigs = await detectJsConfigs(root, fileSet);
  const csByNamespace = new Map();
  const csByType = new Map();
  const gdByClass = new Map();
  const nodes = new Map();

  for (const rel of files) {
    const ext = path.posix.extname(rel).toLowerCase();
    if (!CODE_EXTS.has(ext) && ext !== '.md') continue;
    const full = path.join(root, rel);
    let buf;
    try {
      const stat = await fs.stat(full);
      if (stat.size > MAX_FILE_BYTES) continue;
      buf = await fs.readFile(full);
    } catch {
      continue;
    }
    if (buf.subarray(0, 4096).includes(0)) continue;
    const text = buf.toString('utf8');

    let extracted;
    if (JS_EXTS.has(ext)) extracted = extractJsTs(text);
    else if (ext === '.py') extracted = extractPython(text);
    else if (ext === '.go') extracted = extractGo(text);
    else if (ext === '.rs') extracted = extractRust(text);
    else if (ext === '.cs') {
      extracted = extractCSharp(text);
      for (const ns of extracted.meta.namespaces) {
        if (!csByNamespace.has(ns)) csByNamespace.set(ns, []);
        csByNamespace.get(ns).push(rel);
      }
      for (const t of extracted.meta.types) {
        if (!csByType.has(t)) csByType.set(t, []);
        csByType.get(t).push(rel);
      }
    } else if (CPP_EXTS.has(ext)) extracted = extractCpp(text);
    else if (ext === '.gd') {
      extracted = extractGdScript(text);
      if (extracted.meta.className) gdByClass.set(extracted.meta.className, rel);
    } else if (SHADER_EXTS.has(ext)) extracted = extractShader(text);
    else extracted = extractGeneric(text, ext);

    nodes.set(rel, {
      file: rel,
      ext,
      isCode: CODE_EXTS.has(ext),
      isTest: isTestPath(rel),
      symbols: extracted.symbols,
      rawImports: extracted.imports,
      imports: [],
      importedBy: [],
    });
  }

  for (const node of nodes.values()) {
    const resolved = new Set();
    for (const spec of node.rawImports) {
      if (JS_EXTS.has(node.ext)) {
        const target = resolveJsImport(node.file, spec, fileSet, jsConfigs);
        if (target && target !== node.file) resolved.add(target);
      } else if (node.ext === '.py') {
        const target = resolvePythonImport(node.file, spec, fileSet);
        if (target && target !== node.file) resolved.add(target);
      } else if (node.ext === '.rs') {
        const target = resolveRustImport(node.file, spec, fileSet);
        if (target && target !== node.file) resolved.add(target);
      } else if (node.ext === '.go') {
        for (const target of resolveGoImport(spec, goModule, filesByDir)) {
          if (target !== node.file) resolved.add(target);
        }
      } else if (node.ext === '.cs') {
        if (spec.startsWith('using:')) {
          for (const target of csByNamespace.get(spec.slice(6)) ?? []) {
            if (target !== node.file) resolved.add(target);
          }
        } else if (spec.startsWith('type:')) {
          for (const target of csByType.get(spec.slice(5)) ?? []) {
            if (target !== node.file) resolved.add(target);
          }
        }
      } else if (CPP_EXTS.has(node.ext)) {
        const target = resolveCppInclude(node.file, spec, fileSet, filesByBase);
        if (target && target !== node.file) resolved.add(target);
      } else if (node.ext === '.gd') {
        if (spec.startsWith('res:')) {
          const cand = path.posix.normalize(spec.slice(4)).replace(/^\.\//, '');
          if (fileSet.has(cand) && cand !== node.file) resolved.add(cand);
        } else if (spec.startsWith('gdclass:')) {
          const target = gdByClass.get(spec.slice(8));
          if (target && target !== node.file) resolved.add(target);
        }
      } else if (SHADER_EXTS.has(node.ext)) {
        const target = resolveShaderInclude(node.file, spec, fileSet);
        if (target && target !== node.file) resolved.add(target);
      }
    }
    node.imports = [...resolved].sort();
    for (const target of node.imports) {
      if (!nodes.has(target)) {
        nodes.set(target, {
          file: target,
          ext: path.posix.extname(target).toLowerCase(),
          isCode: CODE_EXTS.has(path.posix.extname(target).toLowerCase()),
          isTest: isTestPath(target),
          symbols: [],
          rawImports: [],
          imports: [],
          importedBy: [],
        });
      }
      nodes.get(target).importedBy.push(node.file);
    }
  }

  for (const node of nodes.values()) node.importedBy.sort();
  return { root, isGit, truncated, totalFiles: files.length, fileSet, nodes };
}

export function buildMap(analysis, { subdir = '', maxFiles = DEFAULT_MAX_FILES, maxSymbols = DEFAULT_MAX_SYMBOLS } = {}) {
  const prefix = subdir ? `${subdir.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '')}/` : '';
  const all = [...analysis.nodes.values()].filter(n => !prefix || n.file.startsWith(prefix) || n.file === prefix.slice(0, -1));
  const codeNodes = all.filter(n => n.isCode);
  const selectedPool = codeNodes.length > 0 ? codeNodes : all;
  const scopedToTests = prefix ? isTestPath(prefix) : false;

  const ranked = [...selectedPool].sort((a, b) => {
    if (!scopedToTests && a.isTest !== b.isTest) return a.isTest ? 1 : -1;
    const scoreA = a.importedBy.length * 3 + a.imports.length + (a.symbols.length > 0 ? 1 : 0);
    const scoreB = b.importedBy.length * 3 + b.imports.length + (b.symbols.length > 0 ? 1 : 0);
    if (scoreB !== scoreA) return scoreB - scoreA;
    return a.file.localeCompare(b.file);
  });

  const edges = selectedPool.reduce((sum, n) => sum + n.imports.length, 0);
  const entries = ranked.slice(0, maxFiles).map(n => ({
    file: n.file,
    inDegree: n.importedBy.length,
    outDegree: n.imports.length,
    isTest: n.isTest,
    symbols: n.symbols.slice(0, maxSymbols),
    moreSymbols: Math.max(0, n.symbols.length - maxSymbols),
  }));

  return {
    root: analysis.root,
    subdir: prefix ? prefix.slice(0, -1) : '.',
    totalMatched: selectedPool.length,
    edgeCount: edges,
    truncatedScan: analysis.truncated,
    entries,
  };
}

export function formatMap(result) {
  const lines = [
    `Repo map: ${result.subdir} (${result.totalMatched} files, ${result.edgeCount} local import edges; showing ${result.entries.length}${result.truncatedScan ? '; scan capped' : ''})`,
  ];
  for (const e of result.entries) {
    const tag = e.isTest ? ' [test]' : '';
    const syms = e.symbols.length
      ? ` [${e.symbols.join(', ')}${e.moreSymbols ? `, +${e.moreSymbols}` : ''}]`
      : '';
    lines.push(`${e.file}${tag} (in:${e.inDegree} out:${e.outDegree})${syms}`);
  }
  if (result.totalMatched > result.entries.length) {
    lines.push(`... ${result.totalMatched - result.entries.length} more files; narrow with \`map <subdir>\` or \`--max-files <n>\`.`);
  }
  return lines.join('\n') + '\n';
}

const MAX_COCHANGE_COMMIT_FILES = 60;

export function gitCoChanges(root, relFile, { commits = DEFAULT_COMMITS, limit = DEFAULT_COCHANGE, fileSet = null } = {}) {
  const shaOut = runGit(root, ['log', '--no-merges', '-n', String(commits), '--format=%H', '--', relFile]);
  if (shaOut === null) return { available: false, neighbors: [] };
  const shas = shaOut.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  if (shas.length === 0 || limit === 0) return { available: true, neighbors: [] };

  const counts = new Map();
  for (let i = 0; i < shas.length; i += 80) {
    const chunk = shas.slice(i, i + 80);
    const out = runGit(root, ['-c', 'core.quotepath=false', 'show', '--name-only', '--pretty=format:---COMMIT---', ...chunk]);
    if (out === null) continue;
    for (const block of out.split('---COMMIT---')) {
      const files = block.split(/\r?\n/).map(f => f.trim().replace(/\\/g, '/')).filter(Boolean);
      if (files.length === 0 || files.length > MAX_COCHANGE_COMMIT_FILES) continue;
      for (const file of files) {
        if (file === relFile || isIgnoredPath(file)) continue;
        if (fileSet && !fileSet.has(file)) continue;
        counts.set(file, (counts.get(file) ?? 0) + 1);
      }
    }
  }

  const neighbors = [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([file, count]) => ({ file, count, isTest: isTestPath(file) }));
  return { available: true, neighbors };
}

export function computeBlast(analysis, targetRel, { depth = DEFAULT_DEPTH, cochange = DEFAULT_COCHANGE, commits = DEFAULT_COMMITS } = {}) {
  const normalized = targetRel.replace(/\\/g, '/').replace(/^\.\//, '');
  if (!analysis.fileSet.has(normalized)) fail(`Target file not found in repository: ${normalized}`);
  const node = analysis.nodes.get(normalized) ?? {
    file: normalized, symbols: [], imports: [], importedBy: [], isTest: isTestPath(normalized),
  };

  const direct = node.importedBy.map(file => ({ file, isTest: isTestPath(file) }));
  const visited = new Set([normalized, ...node.importedBy]);
  const queue = node.importedBy.map(file => ({ file, d: 1 }));
  const transitive = [];

  while (queue.length > 0) {
    const { file, d } = queue.shift();
    if (d >= depth) continue;
    const current = analysis.nodes.get(file);
    if (!current) continue;
    for (const parent of current.importedBy) {
      if (visited.has(parent)) continue;
      visited.add(parent);
      transitive.push({ file: parent, via: file, depth: d + 1, isTest: isTestPath(parent) });
      queue.push({ file: parent, d: d + 1 });
    }
  }
  transitive.sort((a, b) => a.depth - b.depth || a.file.localeCompare(b.file));

  const co = analysis.isGit
    ? gitCoChanges(analysis.root, normalized, { commits, limit: cochange, fileSet: analysis.fileSet })
    : { available: false, neighbors: [] };

  return {
    file: normalized,
    symbols: node.symbols,
    directImporters: direct,
    transitiveImporters: transitive,
    maxDepth: depth,
    imports: node.imports,
    coChanges: co,
  };
}

export function formatBlast(result) {
  const lines = [`Blast radius: ${result.file}`];
  if (result.symbols.length) lines.push(`Symbols: ${result.symbols.join(', ')}`);
  lines.push(`Direct importers (${result.directImporters.length}):`);
  if (result.directImporters.length) {
    for (const item of result.directImporters) lines.push(`  - ${item.file}${item.isTest ? ' [test]' : ''}`);
  } else {
    lines.push('  (none)');
  }
  lines.push(`Transitive importers (depth <= ${result.maxDepth}, ${result.transitiveImporters.length}):`);
  if (result.transitiveImporters.length) {
    for (const item of result.transitiveImporters) {
      lines.push(`  - ${item.file}${item.isTest ? ' [test]' : ''} (via ${item.via})`);
    }
  } else {
    lines.push('  (none)');
  }
  lines.push(`Local imports (${result.imports.length}): ${result.imports.length ? result.imports.join(', ') : '(none)'}`);
  if (result.coChanges.available) {
    lines.push(`Git co-change neighbors (${result.coChanges.neighbors.length}):`);
    if (result.coChanges.neighbors.length) {
      for (const item of result.coChanges.neighbors) {
        lines.push(`  - ${item.count}x ${item.file}${item.isTest ? ' [test]' : ''}`);
      }
    } else {
      lines.push('  (none)');
    }
  } else {
    lines.push('Git co-change neighbors: unavailable (not a Git repo or git unavailable)');
  }
  lines.push('Note: static import graph covers local imports only; verify dynamic/DI/string callers directly.');
  return lines.join('\n') + '\n';
}

function parseIntOpt(value, name, min, max) {
  const num = Number(value);
  if (!Number.isInteger(num) || num < min || num > max) fail(`${name} must be an integer between ${min} and ${max}.`);
  return num;
}

export async function runCli(args, { cwd = process.cwd(), write = text => process.stdout.write(text) } = {}) {
  if (args.length === 0 || (args.length === 1 && ['--help', '-h'].includes(args[0]))) {
    write(
      'Usage:\n'
      + '  repomap.mjs map [subdir] [--root <dir>] [--max-files <n>] [--max-symbols <n>] [--json]\n'
      + '  repomap.mjs blast <file> [--root <dir>] [--depth <n>] [--cochange <n>] [--commits <n>] [--json]\n',
    );
    return;
  }

  const [cmd, ...rest] = args;
  if (!['map', 'blast'].includes(cmd)) fail(`Unsupported subcommand: ${cmd}. Use "map" or "blast".`);

  let rootArg = cwd;
  let maxFiles = DEFAULT_MAX_FILES;
  let maxSymbols = DEFAULT_MAX_SYMBOLS;
  let depth = DEFAULT_DEPTH;
  let cochange = DEFAULT_COCHANGE;
  let commits = DEFAULT_COMMITS;
  let json = false;
  const positional = [];

  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    if (arg === '--json') json = true;
    else if (arg === '--root') rootArg = rest[++i] ?? fail('--root requires a directory.');
    else if (arg === '--max-files') maxFiles = parseIntOpt(rest[++i], '--max-files', 1, 500);
    else if (arg === '--max-symbols') maxSymbols = parseIntOpt(rest[++i], '--max-symbols', 0, 50);
    else if (arg === '--depth') depth = parseIntOpt(rest[++i], '--depth', 1, 10);
    else if (arg === '--cochange') cochange = parseIntOpt(rest[++i], '--cochange', 0, 50);
    else if (arg === '--commits') commits = parseIntOpt(rest[++i], '--commits', 1, 2000);
    else if (arg.startsWith('--')) fail(`Unknown flag: ${arg}`);
    else positional.push(arg);
  }

  const root = await fs.realpath(path.resolve(rootArg));
  const analysis = await analyzeRepo(root);

  if (cmd === 'map') {
    if (positional.length > 1) fail('Usage: repomap.mjs map [subdir] [options]');
    let subdir = '';
    if (positional[0]) {
      const resolved = path.resolve(root, positional[0]);
      if (!isInside(root, resolved)) fail('Subdir must stay inside repository root.');
      subdir = toPosix(path.relative(root, resolved));
    }
    const result = buildMap(analysis, { subdir, maxFiles, maxSymbols });
    write(json ? `${JSON.stringify(result, null, 2)}\n` : formatMap(result));
    return;
  }

  if (positional.length !== 1) fail('Usage: repomap.mjs blast <file> [options]');
  const resolvedTarget = path.resolve(root, positional[0]);
  if (!isInside(root, resolvedTarget)) fail('Target file must stay inside repository root.');
  const targetRel = toPosix(path.relative(root, resolvedTarget));
  const result = computeBlast(analysis, targetRel, { depth, cochange, commits });
  write(json ? `${JSON.stringify(result, null, 2)}\n` : formatBlast(result));
}

function isEntrypoint(url, argv1 = process.argv[1]) {
  if (!argv1) return false;
  try { return realpathSync(fileURLToPath(url)) === realpathSync(path.resolve(argv1)); }
  catch { return fileURLToPath(url) === path.resolve(argv1); }
}

if (isEntrypoint(import.meta.url)) {
  runCli(process.argv.slice(2)).catch(error => {
    process.stderr.write(`Repomap: ${error.message}\n`);
    process.exitCode = 1;
  });
}
