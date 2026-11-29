#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { extraDirectoryArguments } from './lib/config.mjs';
import { createConfiguredSession, parseOptions } from './configure.mjs';

// Native arguments for an interactive session on a configured plugin copy.
// Full autonomy also removes the question tool at the host. Permission flags
// are never added.
export function nativeArguments(configured) {
  const args = [
    '--no-auto-update', '--plugin-dir', configured.pluginDirectory,
    ...extraDirectoryArguments(configured.value.extraDirectories),
    '--agent', 'copilot-concierge:concierge', '--model', configured.value.models.concierge,
  ];
  if (configured.value.autonomy === 'full') args.push('--no-ask-user');
  return args;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const args = process.argv.slice(2);
  if (args.includes('--help')) {
    console.log('Start an interactive Copilot CLI session with Concierge loaded from a fresh configured copy.\nConfiguration flags are the same as scripts/configure.mjs.\nNo global installation or permission bypass flags are used.');
  } else {
    let sessionDir;
    const cleanup = () => sessionDir ? rm(sessionDir, { recursive: true, force: true }).catch(() => {}) : Promise.resolve();
    try {
      const options = parseOptions(args);
      if (options.printOnly) throw new Error('Use scripts/configure.mjs --print-only to inspect without launching');
      const configured = await createConfiguredSession(options);
      sessionDir = configured.pluginDirectory;
      const cwd = options.project ? path.resolve(options.project) : process.cwd();
      console.log(`Plan approval: ${configured.value.planApproval} (${configured.source.planApproval})`);
      console.log(`Autonomy: ${configured.value.autonomy} (${configured.source.autonomy})`);
      console.log(`Models: ${JSON.stringify(configured.value.models)}`);
      if (configured.value.extraDirectories.length) console.log(`Extra agent directories: ${configured.value.extraDirectories.join(', ')}`);
      console.log(`Session-local plugin: ${configured.pluginDirectory}`);
      const child = spawn('copilot', nativeArguments(configured), { cwd, stdio: 'inherit' });
      const exitCode = await new Promise((resolve, reject) => {
        child.on('error', error => reject(new Error(`Copilot could not start: ${error.message}`)));
        child.on('exit', (code, signal) => resolve(code ?? (signal ? 1 : 0)));
      });
      process.exitCode = exitCode;
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    } finally {
      await cleanup();
    }
  }
}
