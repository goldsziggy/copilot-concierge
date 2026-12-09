#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { loadConfig } from './lib/config.mjs';
import { copyRuntime, configureProfiles } from './lib/package.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OPTION_NAMES = {
  '--project': 'project',
  '--user-config': 'userConfig',
  '--project-config': 'projectConfig',
  '--session-config': 'sessionConfig',
  '--plan-approval': 'planApproval',
  '--autonomy': 'autonomy',
  '--output-parent': 'outputParent',
};

export function parseOptions(args) {
  const options = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--print-only') { options.printOnly = true; continue; }
    const key = OPTION_NAMES[args[i]];
    if (!key || !args[i + 1] || args[i + 1].startsWith('--')) throw new Error(`Unknown or incomplete option: ${args[i]}`);
    if (Object.hasOwn(options, key)) throw new Error(`Repeated option: ${args[i]}`);
    options[key] = args[++i];
  }
  return options;
}

export async function createConfiguredSession(options, packageRoot = root) {
  const config = await loadConfig(options);
  const parent = path.resolve(options.outputParent ?? path.join(packageRoot, '.generated'));
  await mkdir(parent, { recursive: true });
  const destination = await mkdtemp(path.join(parent, 'session-'));
  try {
    await copyRuntime(packageRoot, destination);
    await configureProfiles(destination, config);
    return { pluginDirectory: destination, ...config };
  } catch (error) {
    await rm(destination, { recursive: true, force: true });
    throw error;
  }
}

function isEntrypoint(url, argv1 = process.argv[1]) {
  if (!argv1) return false;
  try { return realpathSync(fileURLToPath(url)) === realpathSync(path.resolve(argv1)); }
  catch { return fileURLToPath(url) === path.resolve(argv1); }
}

if (isEntrypoint(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    if (args.includes('--help')) {
      console.log('Configure a fresh session-local plugin copy. No installation or model calls.\n\nnode scripts/configure.mjs [--project DIR] [--user-config FILE] [--project-config FILE]\n  [--session-config FILE] [--plan-approval ask|auto] [--autonomy guided|full]\n  [--output-parent DIR] [--print-only]\n\nFiles default to ~/.config/copilot-concierge/config.json and PROJECT/.copilot-concierge/config.json.\nMissing defaults inherit. Explicit missing files and invalid settings fail.\nGenerated files default to .generated/session-* under this package.');
    } else {
      const options = parseOptions(args);
      if (options.printOnly) {
        console.log(JSON.stringify(await loadConfig(options), null, 2));
      } else {
        const result = await createConfiguredSession(options);
        console.log(JSON.stringify({ ...result, next: 'Load this directory with copilot --plugin-dir, or use scripts/launch.mjs.' }, null, 2));
      }
    }
  } catch (error) {
    console.error(`Configuration failed: ${error.message}`);
    process.exitCode = 1;
  }
}
