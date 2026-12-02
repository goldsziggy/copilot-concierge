import { existsSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

export const DEFAULTS = Object.freeze({
  planApproval: 'auto',
  autonomy: 'guided',
  models: Object.freeze({ concierge: 'auto', worker: 'auto' }),
  extraDirectories: Object.freeze([]),
});

export const AUTONOMY_MODES = Object.freeze(['guided', 'full']);

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const modelPattern = /^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,99}$/;

export function validateConfig(config, source = 'configuration') {
  if (!object(config)) throw new Error(`${source}: expected a JSON object`);
  for (const key of Object.keys(config)) {
    if (!['planApproval', 'autonomy', 'models', 'extraDirectories'].includes(key)) {
      throw new Error(`${source}: unknown setting ${key}`);
    }
  }
  if ('planApproval' in config && !['ask', 'auto'].includes(config.planApproval)) {
    throw new Error(`${source}: planApproval must be ask or auto; omit it to inherit`);
  }
  if ('autonomy' in config && !AUTONOMY_MODES.includes(config.autonomy)) {
    throw new Error(`${source}: autonomy must be ${AUTONOMY_MODES.join(' or ')}; omit it to inherit`);
  }
  if ('models' in config) {
    if (!object(config.models)) throw new Error(`${source}: models must be an object`);
    for (const [role, model] of Object.entries(config.models)) {
      if (!Object.hasOwn(DEFAULTS.models, role)) throw new Error(`${source}: unknown model role ${role}`);
      if (typeof model !== 'string' || !modelPattern.test(model)) throw new Error(`${source}: ${role} must name one model ID`);
    }
  }
  if ('extraDirectories' in config) {
    if (!Array.isArray(config.extraDirectories) || config.extraDirectories.some(dir => typeof dir !== 'string' || !dir.trim() || /[\0\n\r]/.test(dir))) {
      throw new Error(`${source}: extraDirectories must be a list of directory paths`);
    }
  }
  return config;
}

// Nearest scope wins for planApproval, autonomy and each model role.
// Extra directories accumulate across scopes.
export function resolveConfig(layers = []) {
  const value = { planApproval: DEFAULTS.planApproval, autonomy: DEFAULTS.autonomy, models: { ...DEFAULTS.models }, extraDirectories: [] };
  const source = { planApproval: 'default', autonomy: 'default', models: { concierge: 'default', worker: 'default' }, extraDirectories: [] };
  for (const layer of layers) {
    validateConfig(layer.value, layer.source);
    if (Object.hasOwn(layer.value, 'planApproval')) {
      value.planApproval = layer.value.planApproval;
      source.planApproval = layer.source;
    }
    if (Object.hasOwn(layer.value, 'autonomy')) {
      value.autonomy = layer.value.autonomy;
      source.autonomy = layer.source;
    }
    for (const [role, model] of Object.entries(layer.value.models ?? {})) {
      value.models[role] = model;
      source.models[role] = layer.source;
    }
    for (const dir of layer.value.extraDirectories ?? []) {
      const homeExpanded = dir.startsWith('~') && (dir.length === 1 || dir[1] === '/' || dir[1] === '\\')
        ? path.join(os.homedir(), dir.slice(2))
        : dir;
      const resolved = layer.base ? path.resolve(layer.base, homeExpanded) : dir;
      if (!value.extraDirectories.includes(resolved)) {
        value.extraDirectories.push(resolved);
        source.extraDirectories.push(layer.source);
      }
    }
  }
  return { value, source };
}

async function readLayer(file, scope, required) {
  try {
    if ((await stat(file)).size > 16384) throw new Error(`${scope}: configuration exceeds 16 KiB`);
    const content = await readFile(file, 'utf8');
    let value;
    try { value = JSON.parse(content); }
    catch { throw new Error(`${scope}: invalid JSON in ${file}`); }
    return { source: `${scope}: ${file}`, base: path.dirname(file), value: validateConfig(value, scope) };
  } catch (error) {
    if (error.code === 'ENOENT' && !required) return undefined;
    throw error;
  }
}

export async function loadConfig(options = {}) {
  const project = path.resolve(options.project ?? process.cwd());
  const candidates = [
    [options.userConfig ?? path.join(os.homedir(), '.config/copilot-concierge/config.json'), 'user', Boolean(options.userConfig)],
    [options.projectConfig ?? path.join(project, '.copilot-concierge/config.json'), 'project', Boolean(options.projectConfig)],
  ];
  if (options.sessionConfig) candidates.push([options.sessionConfig, 'session', true]);
  const layers = [];
  for (const [file, scope, required] of candidates) {
    const layer = await readLayer(path.resolve(file), scope, required);
    if (layer) layers.push(layer);
  }
  if (options.planApproval !== undefined) layers.push({ source: 'task: --plan-approval', value: { planApproval: options.planApproval } });
  if (options.autonomy !== undefined) layers.push({ source: 'task: --autonomy', value: { autonomy: options.autonomy } });
  return resolveConfig(layers);
}

// An extra directory that is itself a plugin loads with --plugin-dir; any other
// directory loads its .github/agents and .github/skills through native --add-dir.
export function extraDirectoryArguments(directories) {
  return directories.flatMap(dir => existsSync(path.join(dir, 'plugin.json')) ? ['--plugin-dir', dir] : ['--add-dir', dir]);
}
