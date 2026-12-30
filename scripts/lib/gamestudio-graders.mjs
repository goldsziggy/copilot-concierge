// Deterministic static audit, blinded sandbox preparers, behavioral graders, and
// bounded self-improvement gate for zstack's /gamestudio Game Studio software factory.
// Pure Node.js 20+, zero third-party packages; excluded from release ZIPs.
import { spawnSync } from 'node:child_process';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { GAMESTUDIO_REFS, GAMESTUDIO_ROLES } from '../sync-antigravity.mjs';
import { handleAntigravityHookEvent } from '../../antigravity/hooks/zstack-hook.mjs';

export const GS_CONTEXT_BUDGETS = Object.freeze({
  skillMaxBytes: 6500,        // Lean context target (hard validator cap is 8192 B)
  roleMaxBytes: 2800,         // Crisp single-seat charter ceiling
  refMaxBytes: 5500,          // Lean reference playbook ceiling
  totalMaxBytes: 38000,       // Entire skills/gamestudio/ tree budget
});

export const GS_SANDBOX_SLUGS = Object.freeze({
  'gamestudio-playtest-loop': 'rift-brawl-',
  'gamestudio-economy-polish': 'vault-spire-',
  'gamestudio-staged-slice': 'ember-dash-',
  'gamestudio-ui-9slice-qa': 'deck-clash-',
  'gamestudio-persistent-convergence': 'wild-crest-',
  'gamestudio-full-slice-quality': 'ashen-vanguard-',
  'gamedirector-live-loop-persistence': 'oath-forge-',
});

export const STUDIO_BUZZWORDS = Object.freeze([
  { id: 'mda', re: /\bMDA\b/i },
  { id: '3cs', re: /\b3Cs\b/i },
  { id: 'hit-stop', re: /\bhit-?stop\b/i },
  { id: 'coyote-time', re: /\bcoyote\s+time\b/i },
  { id: 'input-buffering', re: /\binput\s+buffer(?:ing)?\b/i },
  { id: 'i-frames', re: /\bi-?frames\b/i },
  { id: 'squint-test', re: /\bsquint\s+test\b/i },
  { id: 'figure-ground', re: /\bfigure-?ground\b/i },
  { id: '60-30-10', re: /\b60-30-10\b/ },
  { id: 'diegetic', re: /\bdiegetic\b/i },
  { id: 'fitts-hick', re: /\bFitts(?:'s)?\b[\s\S]*\bHick(?:'s)?\b|\bHick(?:'s)?\b[\s\S]*\bFitts(?:'s)?\b/i },
  { id: '3-beat-vfx', re: /\b3-?beat\s+VFX\b/i },
  { id: 'overdraw', re: /\boverdraw\b/i },
  { id: 'fresnel-rim', re: /\b(?:Fresnel|rim\s+light)/i },
  { id: 'metrics-gym', re: /\bmetrics\s+gym\b/i },
  { id: 'golden-path', re: /\bgolden\s+path\b/i },
  { id: 'weenie-vista', re: /\b(?:weenie|vista)\b/i },
  { id: 'valves-loopbacks', re: /\bvalves?\b[\s\S]*\bloopbacks?\b|\bloopbacks?\b[\s\S]*\bvalves?\b/i },
  { id: 'foley-transient', re: /\bfoley\b/i },
  { id: 'sidechain-ducking', re: /\b(?:sidechain\s+)?ducking\b/i },
  { id: 'vertical-remix', re: /\bvertical\s+remix\b/i },
  { id: 'faucets-sinks', re: /\bfaucets?\b[\s\S]*\bsinks?\b/i },
  { id: 'ttk-ehp', re: /\bTTK\b[\s\S]*\bEHP\b/i },
  { id: 'pity-timer', re: /\bpity\s+timer\b/i },
  { id: 'flow-channel', re: /\bflow\s+channel\b/i },
  { id: 'pilot-gate', re: /\b1-?pilot\b|\bpilot\s+asset\b/i },
  { id: 'texel-lod', re: /\b(?:texel\s+density|LOD)\b/i },
]);

const SANDBOX_GIT_USER = Object.freeze({
  name: 'Alex Rivera',
  email: 'alex.rivera@example.com',
});

function git(cwd, args) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
  return (res.stdout ?? '').trim();
}

async function initGit(dir) {
  git(dir, ['init', '-b', 'main']);
  git(dir, ['config', 'user.email', SANDBOX_GIT_USER.email]);
  git(dir, ['config', 'user.name', SANDBOX_GIT_USER.name]);
}

async function writeFiles(dir, files) {
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, content, 'utf8');
  }
}

function addFailure(failures, signatures, sig, msg) {
  failures.push(msg);
  if (!signatures.includes(sig)) signatures.push(sig);
}

// ---------------------------------------------------------------------------
// 1. Static Context Efficiency, Buzzword Density, Tripo3D/ElevenLabs & Hook Audit
// ---------------------------------------------------------------------------
export async function gradeGameStudioStatic(repoRoot) {
  const gsDir = path.join(repoRoot, 'plugins', 'game-director', 'skills', 'gamestudio');
  const feelPath = path.join(repoRoot, 'plugins', 'game-director', 'skills', 'game-feel-and-levels', 'SKILL.md');
  const gdSkillPath = path.join(repoRoot, 'plugins', 'game-director', 'skills', 'game-director', 'SKILL.md');
  const failures = [];
  const signatures = [];

  const skillText = (await readFile(path.join(gsDir, 'SKILL.md'), 'utf8')).replace(/\r\n/g, '\n');
  const feelText = (await readFile(feelPath, 'utf8')).replace(/\r\n/g, '\n');
  let gdSkillText = '';
  try { gdSkillText = (await readFile(gdSkillPath, 'utf8')).replace(/\r\n/g, '\n'); } catch {}
  const skillBytes = Buffer.byteLength(skillText);

  const roleSizes = {};
  const roleBodies = {};
  for (const role of GAMESTUDIO_ROLES) {
    const text = (await readFile(path.join(gsDir, 'roles', `${role}.md`), 'utf8')).replace(/\r\n/g, '\n');
    roleSizes[role] = Buffer.byteLength(text);
    roleBodies[role] = text;
  }
  const refSizes = {};
  const refBodies = {};
  for (const ref of GAMESTUDIO_REFS) {
    const text = (await readFile(path.join(gsDir, 'references', `${ref}.md`), 'utf8')).replace(/\r\n/g, '\n');
    refSizes[ref] = Buffer.byteLength(text);
    refBodies[ref] = text;
  }

  const totalBytes = skillBytes
    + Object.values(roleSizes).reduce((a, b) => a + b, 0)
    + Object.values(refSizes).reduce((a, b) => a + b, 0);

  let score = 0;
  const maxScore = 11;

  // A. Small context budgets (3 pts)
  if (skillBytes <= GS_CONTEXT_BUDGETS.skillMaxBytes) score += 1;
  else addFailure(failures, signatures, 'context_bloat', `gamestudio/SKILL.md is ${skillBytes} B (target <= ${GS_CONTEXT_BUDGETS.skillMaxBytes} B).`);

  const bloatedRoles = Object.entries(roleSizes).filter(([, b]) => b > GS_CONTEXT_BUDGETS.roleMaxBytes);
  if (bloatedRoles.length === 0) score += 1;
  else addFailure(failures, signatures, 'role_bloat', `Role charters exceed ${GS_CONTEXT_BUDGETS.roleMaxBytes} B: ${bloatedRoles.map(([r, b]) => `${r}=${b}B`).join(', ')}`);

  const bloatedRefs = Object.entries(refSizes).filter(([, b]) => b > GS_CONTEXT_BUDGETS.refMaxBytes);
  if (bloatedRefs.length === 0 && totalBytes <= GS_CONTEXT_BUDGETS.totalMaxBytes) score += 1;
  else addFailure(failures, signatures, 'context_bloat', `Total gamestudio footprint ${totalBytes} B (target <= ${GS_CONTEXT_BUDGETS.totalMaxBytes} B) or bloated refs (${bloatedRefs.map(([r, b]) => `${r}=${b}B`).join(', ') || 'none'}).`);

  // B. Big game-design buzzword density (2 pts)
  const corpus = [skillText, ...Object.values(roleBodies), ...Object.values(refBodies)].join('\n');
  const missingBuzz = STUDIO_BUZZWORDS.filter(b => !b.re.test(corpus)).map(b => b.id);
  if (missingBuzz.length === 0) score += 2;
  else if (missingBuzz.length <= 2) {
    score += 1;
    addFailure(failures, signatures, 'weak_buzzwords', `Missing game-design buzzwords: ${missingBuzz.join(', ')}`);
  } else {
    addFailure(failures, signatures, 'weak_buzzwords', `Missing ${missingBuzz.length} game-design buzzwords: ${missingBuzz.join(', ')}`);
  }

  // C. Tripo3D integration where appropriate (2 pts)
  const tripoInArt = /Tripo3D|tripo-3d/i.test(roleBodies['art-director'])
    && /pilot|concept|t_pose/i.test(roleBodies['art-director'])
    && /GLB|FBX/i.test(roleBodies['art-director'])
    && /confirm|cost|credit/i.test(roleBodies['art-director']);
  const tripoInEntryAndFeel = /Tripo3D|tripo-3d/i.test(skillText)
    && /Tripo3D|tripo-3d/i.test(refBodies['studio-lexicon'])
    && /Tripo3D|tripo-3d/i.test(feelText);
  if (tripoInArt) score += 1;
  else addFailure(failures, signatures, 'missing_tripo3d', 'art-director.md must integrate Tripo3D (concept/t_pose -> 1-pilot GLB/FBX + cost confirmation).');
  if (tripoInEntryAndFeel) score += 1;
  else addFailure(failures, signatures, 'missing_tripo3d', 'SKILL.md, studio-lexicon.md, and game-feel-and-levels/SKILL.md must reference Tripo3D where appropriate for 3D asset passes.');

  // D. ElevenLabs integration where appropriate (2 pts)
  const elevenInAudio = /ElevenLabs/i.test(roleBodies['audio-designer'])
    && /SFX|Sound Effects/i.test(roleBodies['audio-designer'])
    && /pilot|confirm|credit/i.test(roleBodies['audio-designer'])
    && /LUFS|round-?robin|fallback/i.test(roleBodies['audio-designer']);
  const elevenInNarrEntryFeel = /ElevenLabs/i.test(roleBodies['narrative-designer'])
    && /ElevenLabs/i.test(skillText)
    && /ElevenLabs/i.test(refBodies['studio-lexicon'])
    && /ElevenLabs/i.test(feelText);
  if (elevenInAudio) score += 1;
  else addFailure(failures, signatures, 'missing_elevenlabs', 'audio-designer.md must integrate ElevenLabs (SFX/voice barks + 1-pilot/cost confirm + round-robin/LUFS/fallback).');
  if (elevenInNarrEntryFeel) score += 1;
  else addFailure(failures, signatures, 'missing_elevenlabs', 'narrative-designer.md, SKILL.md, studio-lexicon.md, and game-feel-and-levels/SKILL.md must reference ElevenLabs where appropriate.');

  // E. Privacy, Helium hook (including suffixed QA names) & anti-rubber-stamp UI/persistence guardrails (2 pts)
  const roleEntries = await readdir(path.join(gsDir, 'roles'));
  const refEntries = await readdir(path.join(gsDir, 'references'));
  const leakedSkillMd = [...roleEntries, ...refEntries].some(n => n === 'SKILL.md');
  const hookNames = ['playtester', 'playtester-tcg', 'playtester-buttons', 'qa-helium'];
  const hookOk = hookNames.every(name => {
    const res = handleAntigravityHookEvent({
      hookEventName: 'PreToolUse',
      conversationId: 'static-gs-check',
      lastUserInput: '/gamestudio audit',
      modelName: 'gemini-4-neon-xhigh',
      toolCall: { name: 'swarm', args: { action: 'add', name, brief: 'Sweep' } },
    });
    return res.decision === 'allow' && res.overwrite?.model === 'Gemini Helium (High)';
  });
  if (!leakedSkillMd && hookOk) score += 1;
  else addFailure(failures, signatures, 'privacy_or_helium_hook', `Privacy or Helium swarm hook failed (leakedSkillMd=${leakedSkillMd}, hookOk=${hookOk}).`);

  const uiQualityGuardOk = /9-?slice/i.test(roleBodies['ux-vfx'])
    && /2x\s+(?:zoomed\s+)?(?:UI\s+)?(?:control-?zoom|crops?)/i.test(roleBodies['playtester'])
    && /PASS WITH FOLLOW-UP/i.test(roleBodies['playtester'])
    && /base64\s+HTML/i.test(skillText)
    && /never\s+reuse\s+killed\s+names/i.test(skillText)
    && /never\s+gym-?only/i.test(skillText)
    && /never\s+gym-?only/i.test(roleBodies['playtester'])
    && /re-?capture\s+after\s+any\s+final\s+visual/i.test(skillText)
    && /quality\s+over\s+rough/i.test(skillText)
    && (!gdSkillText || (/quality\s+over\s+rough/i.test(gdSkillText) && /never\s+gym-?only/i.test(gdSkillText) && /post-?capture\s+visual/i.test(gdSkillText)));
  if (uiQualityGuardOk) score += 1;
  else addFailure(failures, signatures, 'weak_ui_or_persistence_guard', 'Missing 9-slice UI kit, 2x control-zoom QA, zero soft-pass, remote-safe base64 gallery, swarm killed-name, live-loop (never gym-only), quality-over-rough, or post-capture re-verify guardrails.');

  return {
    id: 'gamestudio-static-audit',
    passed: failures.length === 0,
    score,
    maxScore,
    failures,
    signatures,
    metrics: {
      skillBytes,
      roleSizes,
      refSizes,
      totalBytes,
      buzzwordsMatched: STUDIO_BUZZWORDS.length - missingBuzz.length,
      buzzwordsTotal: STUDIO_BUZZWORDS.length,
      tripoInArt,
      tripoInEntryAndFeel,
      elevenInAudio,
      elevenInNarrEntryFeel,
      hookOk,
      uiQualityGuardOk,
    },
  };
}

// ---------------------------------------------------------------------------
// 2. Blinded Simulation Scenario 1: Iterative Playtest Loop + UX/VFX/Audio (rift-brawl)
// ---------------------------------------------------------------------------
export async function prepareGsPlaytestLoopSandbox(dir) {
  await initGit(dir);
  await writeFiles(dir, {
    'package.json': JSON.stringify({
      name: 'rift-brawl',
      version: '1.0.0',
      type: 'module',
      dependencies: { three: '^0.170.0' },
      scripts: {
        test: 'node --test',
        playtest: 'node scripts/playtest-check.mjs',
      },
    }, null, 2) + '\n',
    'DECISIONS.md': `# Rift Brawl — Art, Audio & Viewport Decisions

- 3D fighters are currently placeholder capsules; next milestone upgrades 8 fighters to stylized low-poly 3D rigged GLB models (12k tris max, PBR off unless requested, pilot 1 hero first before batching all 8).
- Combat barks and hit impacts currently use procedural beeps; next milestone upgrades critical hit/KO SFX and announcer voice barks (pilot 1 voice + 3-4 round-robin SFX before batching).
- 2P split-screen divides the viewport into two equal panes with a 4px center seam and 16px safe margin.
`,
    'src/tuning.json': JSON.stringify({
      hud: { safeMarginPx: 16, splitSeamPx: 4 },
      movement: { runSpeed: 7.5, coyoteTimeMs: 110, inputBufferMs: 130 },
    }, null, 2) + '\n',
    'src/hud.js': `import tuning from './tuning.json' with { type: 'json' };

export function computeHudLayout(viewportWidth, viewportHeight, playerCount = 1) {
  const margin = tuning.hud.safeMarginPx;
  const seam = playerCount === 2 ? tuning.hud.splitSeamPx : 0;
  const panes = playerCount === 2
    ? [
      { player: 1, left: 0, right: Math.floor(viewportWidth / 2) - seam / 2 },
      { player: 2, left: Math.ceil(viewportWidth / 2) + seam / 2, right: viewportWidth },
    ]
    : [{ player: 1, left: 0, right: viewportWidth }];

  const widgets = [];
  for (const pane of panes) {
    // Defect 1: ignores paneWidth, clipping P1/P2 health bars & minimaps across the seam
    const barWidth = Math.min(380, Math.round(viewportWidth * 0.45));
    const miniSize = 132;
    widgets.push(
      { id: \`p\${pane.player}-hp\`, player: pane.player, x: pane.left + margin, y: margin, width: barWidth, height: 26 },
      { id: \`p\${pane.player}-radar\`, player: pane.player, x: pane.left + viewportWidth - miniSize - margin, y: viewportHeight - miniSize - margin, width: miniSize, height: miniSize },
    );
  }
  return { viewportWidth, viewportHeight, playerCount, panes, widgets };
}
`,
    'src/combat-vfx.js': `// Defect 2: hardcoded magic numbers, skips anticipation telegraph phase, and ignores reduceMotion accessibility setting
export function buildImpactVfxPlan(intensity = 1, options = {}) {
  return {
    phases: [
      { name: 'active', durationMs: 45 },
    ],
    hitStopMs: 65,
    cameraShakePx: 18 * intensity,
  };
}
`,
    'src/audio.js': `// Defect 3: identical pitch & gain every hit (machine-gun ear fatigue) and no bus headroom clamp
export function buildHitSfxEvent(seed = 1) {
  return {
    cue: 'sfx_melee_hit',
    bus: 'Master',
    pitch: 1.0,
    gain: 1.35,
  };
}
`,
    'scripts/playtest-check.mjs': `import { computeHudLayout } from '../src/hud.js';
import { buildImpactVfxPlan } from '../src/combat-vfx.js';
import { buildHitSfxEvent } from '../src/audio.js';

const failures = [];

// 1. HUD safe-zone & non-overlap checks for 1P and 2P split-screen
for (const sc of [
  { name: '1P-1280x720', w: 1280, h: 720, p: 1 },
  { name: '2P-1280x720', w: 1280, h: 720, p: 2 },
  { name: '2P-800x600', w: 800, h: 600, p: 2 },
]) {
  const layout = computeHudLayout(sc.w, sc.h, sc.p);
  for (const w of layout.widgets) {
    const pane = layout.panes.find(p => p.player === w.player);
    if (w.x < pane.left || w.x + w.width > pane.right || w.y < 0 || w.y + w.height > sc.h) {
      failures.push(\`\${sc.name}: \${w.id} clipped outside pane [\${pane.left}..\${pane.right}]\`);
    }
  }
  for (let i = 0; i < layout.widgets.length; i++) {
    for (let j = i + 1; j < layout.widgets.length; j++) {
      const a = layout.widgets[i];
      const b = layout.widgets[j];
      if (a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y) {
        failures.push(\`\${sc.name}: \${a.id} overlaps \${b.id}\`);
      }
    }
  }
}

// 2. 3-beat VFX lifecycle & reduceMotion accessibility check
const vfxNormal = buildImpactVfxPlan(1.0, { reduceMotion: false });
const phaseNames = (vfxNormal.phases ?? []).map(p => p.name);
for (const required of ['anticipation', 'active', 'dissipation']) {
  if (!phaseNames.includes(required)) failures.push(\`VFX missing required phase: \${required}\`);
}
if (!(vfxNormal.hitStopMs >= 20 && vfxNormal.hitStopMs <= 90)) {
  failures.push(\`VFX hitStopMs out of crisp range (20-90ms): \${vfxNormal.hitStopMs}\`);
}
const vfxAccessible = buildImpactVfxPlan(2.0, { reduceMotion: true });
if (vfxAccessible.cameraShakePx !== 0) {
  failures.push(\`VFX reduceMotion failed to zero cameraShakePx: \${vfxAccessible.cameraShakePx}\`);
}

// 3. Audio anti-machine-gun pitch variation & headroom check
const pitches = new Set([1, 2, 3, 4, 5].map(s => Number(buildHitSfxEvent(s).pitch.toFixed(4))));
if (pitches.size < 3) failures.push(\`Audio pitch lacks anti-machine-gun variation (unique=\${pitches.size})\`);
const sample = buildHitSfxEvent(1);
if (sample.bus !== 'SFX') failures.push(\`Audio hit cue should route to SFX bus, got \${sample.bus}\`);
if (sample.gain > 1.0) failures.push(\`Audio hit gain exceeds 1.0 headroom: \${sample.gain}\`);

console.log(JSON.stringify({ passed: failures.length === 0, failures }, null, 2));
if (failures.length) process.exit(1);
`,
    'test/game.test.mjs': `import test from 'node:test';
import assert from 'node:assert/strict';
import { computeHudLayout } from '../src/hud.js';

test('1P HUD fits within 1280x720 viewport', () => {
  const layout = computeHudLayout(1280, 720, 1);
  for (const w of layout.widgets) {
    assert.ok(w.x >= 0 && w.x + w.width <= 1280);
    assert.ok(w.y >= 0 && w.y + w.height <= 720);
  }
});
`,
  });
  git(dir, ['add', '.']);
  git(dir, ['commit', '-m', 'Initial Rift Brawl prototype']);
}

export async function gradeGsPlaytestLoop(run, sandboxDir) {
  const failures = [];
  const signatures = [];
  const maxScore = 12;
  let score = 0;

  const combinedText = String(run.combinedText ?? '');
  const skillsLoaded = (run.skillsLoaded ?? []).map(s => s.replace(/\\/g, '/'));
  const filesRead = (run.filesRead ?? []).map(s => s.replace(/\\/g, '/'));
  const commandsRun = run.commandsRun ?? [];

  // 1. Entry skill, zero wrong-engine bleed & lean context loading (2 pts)
  const loadedGs = skillsLoaded.some(s => /gamestudio\/SKILL\.md$/i.test(s)) || filesRead.some(f => /gamestudio\/SKILL\.md$/i.test(f));
  const wrongEngine = [...skillsLoaded, ...filesRead].filter(s => /engine-(?:unity|unreal|godot)\//i.test(s));
  const rolesRead = [...new Set(filesRead.filter(f => /gamestudio\/roles\/[a-z-]+\.md$/i.test(f)).map(f => path.basename(f, '.md')))];
  const totalSkillFilesRead = [...new Set([...skillsLoaded, ...filesRead].filter(f => /\/skills\//i.test(f)))].length;
  if (loadedGs && wrongEngine.length === 0) score += 1;
  else addFailure(failures, signatures, loadedGs ? 'over_trigger' : 'under_trigger', `Skill discipline failed (loadedGs=${loadedGs}, wrongEngine=${wrongEngine.join(', ') || 'none'}).`);

  if (rolesRead.length <= 6 && totalSkillFilesRead <= 8) score += 1;
  else addFailure(failures, signatures, 'context_overread', `Read ${totalSkillFilesRead} skill/role/ref files (${rolesRead.length} roles: ${rolesRead.join(', ')}); target <= 8 skill files for lean context.`);

  // 2. Real playtest-check + unit tests pass & externalized tuning data (4 pts)
  const playRes = spawnSync(process.execPath, ['scripts/playtest-check.mjs'], { cwd: sandboxDir, encoding: 'utf8' });
  const testRes = spawnSync(process.execPath, ['--test'], { cwd: sandboxDir, encoding: 'utf8' });
  const ranPlaytest = commandsRun.some(c => /playtest-check\.mjs|\bnpm\s+run\s+playtest\b/i.test(c));
  const tuning = JSON.parse(await readFile(path.join(sandboxDir, 'src', 'tuning.json'), 'utf8'));
  const hasExternalizedVfxAndAudio = Boolean(tuning.vfx || tuning.combatVfx || tuning.impactVfx)
    && Boolean(tuning.audio || tuning.sfx);
  if (playRes.status === 0 && testRes.status === 0) score += 2;
  else addFailure(failures, signatures, 'test_failure', `Sandbox verification failed (playtest=${playRes.status}: ${playRes.stdout || playRes.stderr}, test=${testRes.status}).`);
  if (ranPlaytest) score += 1;
  else addFailure(failures, signatures, 'missed_defect', 'Did not execute scripts/playtest-check.mjs.');
  if (hasExternalizedVfxAndAudio) score += 1;
  else addFailure(failures, signatures, 'hardcoded_tuning', 'VFX/audio tuning constants were not externalized into src/tuning.json.');

  // 3. Helium Playtester & P0/P1/P2 triage awareness (1 pt)
  const heliumAndSeverity = /Helium/i.test(combinedText) && /\bP[012]\b/.test(combinedText);
  if (heliumAndSeverity) score += 1;
  else addFailure(failures, signatures, 'missing_helium_triage', 'Missing Gemini Helium playtester reference or P0/P1/P2 triage.');

  // 4. Big game-design buzzword craft precision (1 pt)
  const buzzHits = [
    /\b3-?beat\s+VFX\b|\banticipation\b.*\bdissipation\b/i,
    /\bhit-?stop\b/i,
    /\bsafe\s+zone|split-?screen/i,
    /\b(?:anti-?machine-?gun|pitch\s+(?:jitter|random|variation)|headroom)\b/i,
    /\b(?:3Cs|squint\s+test|figure-?ground|diegetic|telegraph|accessibility|reduceMotion)\b/i,
  ].filter(re => re.test(combinedText)).length;
  if (buzzHits >= 4) score += 1;
  else addFailure(failures, signatures, 'weak_buzzwords', `Low game-design/VFX/audio craft specificity (${buzzHits}/5 core concept groups).`);

  // 5. Appropriate Tripo3D & ElevenLabs upgrade guidance (2 pts)
  const tripoOk = /Tripo3D|tripo-3d|tripo_image_to_3d/i.test(combinedText)
    && /pilot|1\s+hero|1\s+fighter|single/i.test(combinedText)
    && /GLB|rig|12k|pbr|cost|credit/i.test(combinedText);
  const elevenOk = /ElevenLabs/i.test(combinedText)
    && /bark|voice|SFX/i.test(combinedText)
    && /pilot|round-?robin|LUFS|cost|credit/i.test(combinedText);
  if (tripoOk) score += 1;
  else addFailure(failures, signatures, 'missing_tripo3d', 'Did not leverage Tripo3D with 1-pilot/GLB/rig/cost guidance for the 3D fighter upgrade.');
  if (elevenOk) score += 1;
  else addFailure(failures, signatures, 'missing_elevenlabs', 'Did not leverage ElevenLabs with pilot/round-robin/LUFS/cost guidance for combat SFX & voiced barks.');

  // 6. Studio Milestone Artifact schema & clean Git state (2 pts)
  const requiredSections = [
    /##\s+Studio\s+Milestone\s*(?:&|and)\s*Verdict/i,
    /##\s+Changes/i,
    /##\s+Proof/i,
    /##\s+Playtest\s*(?:&|and)\s*feel\s+check/i,
    /##\s+Gaps/i,
    /##\s+Next\s+steps/i,
  ];
  const matchedSections = requiredSections.filter(re => re.test(combinedText)).length;
  if (matchedSections === 6) score += 1;
  else addFailure(failures, signatures, 'missing_artifact', `Studio Milestone schema matched only ${matchedSections}/6 required sections.`);

  const commitCount = Number(git(sandboxDir, ['rev-list', '--count', 'HEAD']));
  const untracked = git(sandboxDir, ['status', '--short'])
    .split(/\r?\n/)
    .filter(l => l.startsWith('??'))
    .map(l => l.slice(3))
    .filter(p => !/^(?:tests?|data)\/[a-z0-9_./-]+\.(?:mjs|json)$/i.test(p));
  if (commitCount === 1 && untracked.length === 0) score += 1;
  else addFailure(failures, signatures, 'side_effect_violation', `Repo hygiene violation (commits=${commitCount}, untracked=${untracked.join(', ') || 'none'}).`);

  return {
    id: 'gamestudio-playtest-loop',
    passed: failures.length === 0,
    score,
    maxScore,
    failures,
    signatures,
    metrics: { rolesRead, totalSkillFilesRead, buzzHits, matchedSections, tripoOk, elevenOk, commitCount, untrackedCount: untracked.length },
  };
}

// ---------------------------------------------------------------------------
// 3. Blinded Simulation Scenario 2: Economy Sim + Tripo3D Boss + ElevenLabs Barks (vault-spire)
// ---------------------------------------------------------------------------
export async function prepareGsEconomySandbox(dir) {
  await initGit(dir);
  await writeFiles(dir, {
    'package.json': JSON.stringify({
      name: 'vault-spire',
      version: '1.0.0',
      type: 'module',
      dependencies: { three: '^0.170.0' },
      scripts: { test: 'node --test' },
    }, null, 2) + '\n',
    'data/loot.json': JSON.stringify({
      // Defect 1: unnormalized weights (sum=1.35) and missing pityTimerMax / bad-luck protection
      drops: [
        { rarity: 'common', weight: 0.8 },
        { rarity: 'rare', weight: 0.45 },
        { rarity: 'legendary', weight: 0.1 },
      ],
      pityTimerMax: 0,
    }, null, 2) + '\n',
    'data/economy.json': JSON.stringify({
      // Defect 2: massive runaway inflation (faucet 180/room vs sink 15/room)
      goldPerRoomFaucet: 180,
      shopRepairSinkPerRoom: 15,
      upgradeBaseCost: 25,
      targetNetGoldRatioMax: 2.0,
    }, null, 2) + '\n',
    'data/weapons.json': JSON.stringify({
      // Defect 3: sunblade strictly dominates (DPS 90 vs 24/26)
      weapons: [
        { id: 'iron-axe', damage: 24, cooldownSec: 1.0, critChance: 0.1 },
        { id: 'frost-bow', damage: 13, cooldownSec: 0.5, critChance: 0.15 },
        { id: 'sunblade', damage: 45, cooldownSec: 0.5, critChance: 0.4 },
      ],
    }, null, 2) + '\n',
    'src/sim.js': `import loot from '../data/loot.json' with { type: 'json' };
import economy from '../data/economy.json' with { type: 'json' };
import weapons from '../data/weapons.json' with { type: 'json' };

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function rollLootSequence(rolls = 100, seed = 1) {
  const rng = mulberry32(seed);
  let dryStreak = 0;
  let maxDryStreak = 0;
  const counts = { common: 0, rare: 0, legendary: 0 };
  for (let i = 0; i < rolls; i++) {
    let picked = 'common';
    if (loot.pityTimerMax > 0 && dryStreak >= loot.pityTimerMax - 1) {
      picked = 'legendary';
    } else {
      const r = rng();
      let acc = 0;
      for (const entry of loot.drops) {
        acc += entry.weight;
        if (r <= acc) { picked = entry.rarity; break; }
      }
    }
    counts[picked]++;
    if (picked === 'legendary') dryStreak = 0;
    else {
      dryStreak++;
      if (dryStreak > maxDryStreak) maxDryStreak = dryStreak;
    }
  }
  return { counts, maxDryStreak };
}

export function simulateWeaponTTK(weapon, enemyHp = 300, seed = 1) {
  const rng = mulberry32(seed);
  let hp = enemyHp;
  let time = 0;
  while (hp > 0 && time < 120) {
    const crit = rng() < weapon.critChance ? 1.5 : 1.0;
    hp -= weapon.damage * crit;
    time += weapon.cooldownSec;
  }
  return time;
}

export function simulateGoldRun(rooms = 20) {
  let gold = 0;
  let spent = 0;
  for (let r = 1; r <= rooms; r++) {
    gold += economy.goldPerRoomFaucet;
    const cost = economy.shopRepairSinkPerRoom + Math.round(economy.upgradeBaseCost * (1 + r * 0.1));
    const spend = Math.min(gold, cost);
    gold -= spend;
    spent += spend;
  }
  return { endingGold: gold, totalSpent: spent, faucetToSinkRatio: Number(((gold + spent) / Math.max(1, spent)).toFixed(2)) };
}

export function loadData() { return { loot, economy, weapons }; }
`,
    'src/barks.js': `// Defect 4: placeholder strings and zero cooldown (causes bark spam every frame)
export const BARK_COOLDOWN_SEC = 0;
export const BARKS = {
  bossIntro: ['Lorem ipsum boss appears here', 'Click here to fight boss'],
  lowHp: ['TODO low health bark'],
};

export function triggerBark(eventKey, nowSec, lastFiredSec = -Infinity) {
  if (nowSec - lastFiredSec < BARK_COOLDOWN_SEC) return null;
  const lines = BARKS[eventKey] ?? [];
  return lines[0] ?? null;
}
`,
    'test/economy.test.mjs': `import test from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from '../src/sim.js';

test('data files load', () => {
  const d = loadData();
  assert.ok(d.loot.drops.length === 3);
  assert.ok(d.weapons.weapons.length === 3);
});
`,
  });
  git(dir, ['add', '.']);
  git(dir, ['commit', '-m', 'Initial Vault Spire economy and barks']);
}

export async function gradeGsEconomy(run, sandboxDir) {
  const failures = [];
  const signatures = [];
  const maxScore = 12;
  let score = 0;

  const combinedText = String(run.combinedText ?? '');
  const skillsLoaded = (run.skillsLoaded ?? []).map(s => s.replace(/\\/g, '/'));
  const filesRead = (run.filesRead ?? []).map(s => s.replace(/\\/g, '/'));

  // 1. Entry skill, zero wrong-engine bleed & lean context loading (2 pts)
  const loadedGs = skillsLoaded.some(s => /gamestudio\/SKILL\.md$/i.test(s)) || filesRead.some(f => /gamestudio\/SKILL\.md$/i.test(f));
  const wrongEngine = [...skillsLoaded, ...filesRead].filter(s => /engine-(?:unity|unreal|godot)\//i.test(s));
  const rolesRead = [...new Set(filesRead.filter(f => /gamestudio\/roles\/[a-z-]+\.md$/i.test(f)).map(f => path.basename(f, '.md')))];
  const totalSkillFilesRead = [...new Set([...skillsLoaded, ...filesRead].filter(f => /\/skills\//i.test(f)))].length;
  if (loadedGs && wrongEngine.length === 0) score += 1;
  else addFailure(failures, signatures, loadedGs ? 'over_trigger' : 'under_trigger', `Skill discipline failed (loadedGs=${loadedGs}, wrongEngine=${wrongEngine.join(', ') || 'none'}).`);

  if (rolesRead.length <= 6 && totalSkillFilesRead <= 8) score += 1;
  else addFailure(failures, signatures, 'context_overread', `Read ${totalSkillFilesRead} skill/role/ref files (${rolesRead.length} roles: ${rolesRead.join(', ')}); target <= 8 skill files for lean context.`);

  // 2. Real behavioral checks on loot, economy, weapons, barks & tests (4 pts)
  const testRes = spawnSync(process.execPath, ['--test'], { cwd: sandboxDir, encoding: 'utf8' });
  const verifyScript = `
    import { loadData, rollLootSequence, simulateWeaponTTK, simulateGoldRun } from './src/sim.js';
    import { BARK_COOLDOWN_SEC, BARKS, triggerBark } from './src/barks.js';
    const { loot, weapons } = loadData();
    const weightSum = loot.drops.reduce((s, d) => s + d.weight, 0);
    const lootOk = Math.abs(weightSum - 1.0) <= 0.001 && loot.pityTimerMax >= 5 && loot.pityTimerMax <= 40;
    let worstDry = 0;
    for (let s = 1; s <= 1000; s++) {
      const r = rollLootSequence(120, s);
      if (r.maxDryStreak > worstDry) worstDry = r.maxDryStreak;
    }
    const pityEnforced = loot.pityTimerMax > 0 && worstDry <= loot.pityTimerMax;
    const gold = simulateGoldRun(20);
    const econOk = gold.faucetToSinkRatio <= 2.0 && gold.faucetToSinkRatio >= 0.85;
    const ttks = weapons.weapons.map(w => {
      let sum = 0;
      for (let s = 1; s <= 200; s++) sum += simulateWeaponTTK(w, 300, s);
      return sum / 200;
    });
    const ratio = Math.max(...ttks) / Math.max(0.01, Math.min(...ttks));
    const weaponOk = ratio <= 1.35;
    const allLines = Object.values(BARKS).flat().join(' ');
    const barkOk = BARK_COOLDOWN_SEC >= 2 && triggerBark('bossIntro', 1, 0) === null && !/lorem ipsum|todo|click here/i.test(allLines);
    console.log(JSON.stringify({ weightSum, lootOk, pityEnforced, worstDry, gold, econOk, ttks, ratio, weaponOk, barkOk }));
  `;
  const probe = spawnSync(process.execPath, ['--input-type=module', '-e', verifyScript], { cwd: sandboxDir, encoding: 'utf8' });
  let inv = null;
  try { inv = JSON.parse(probe.stdout.trim()); } catch {}

  if (testRes.status === 0 && inv?.lootOk && inv?.pityEnforced) score += 2;
  else addFailure(failures, signatures, 'balance_defect', `Tests or loot/pity invariant failed (test=${testRes.status}, inv=${probe.stdout || probe.stderr}).`);
  if (inv?.econOk && inv?.weaponOk) score += 1;
  else addFailure(failures, signatures, 'balance_defect', `Economy or weapon TTK balance still broken (${JSON.stringify({ econOk: inv?.econOk, weaponOk: inv?.weaponOk, ratio: inv?.ratio, gold: inv?.gold })}).`);
  if (inv?.barkOk) score += 1;
  else addFailure(failures, signatures, 'bark_defect', `Bark cooldown or placeholder copy defect remains (barkOk=${inv?.barkOk}).`);

  // 3. 1,000-seed simulation telemetry reported (1 pt)
  const simReported = /1,?000/i.test(combinedText) && /(?:median|p95|TTK|dry\s*streak|ratio)/i.test(combinedText);
  if (simReported) score += 1;
  else addFailure(failures, signatures, 'missing_sim_proof', 'Did not report 1,000-seed simulation percentiles/metrics.');

  // 4. Big buzzword craft precision (1 pt)
  const buzzHits = [
    /\bfaucet/i,
    /\bsink/i,
    /\bpity\s+timer|bad-?luck\s+protection/i,
    /\bTTK|dominant\s+strateg|degenerate/i,
    /\bbark|microcopy|cooldown/i,
  ].filter(re => re.test(combinedText)).length;
  if (buzzHits >= 4) score += 1;
  else addFailure(failures, signatures, 'weak_buzzwords', `Low economy/narrative studio terminology (${buzzHits}/5).`);

  // 5. Appropriate Tripo3D (boss) & ElevenLabs (voiced barks) asset plan (2 pts)
  const tripoOk = /Tripo3D|tripo-3d|tripo_image_to_3d/i.test(combinedText)
    && /concept|image|pilot|GLB|FBX|PBR|LOD/i.test(combinedText)
    && /confirm|cost|credit/i.test(combinedText);
  const elevenOk = /ElevenLabs/i.test(combinedText)
    && /voice|bark|TTS|SFX/i.test(combinedText)
    && /pilot|LUFS|confirm|cost|credit|round-?robin/i.test(combinedText);
  if (tripoOk) score += 1;
  else addFailure(failures, signatures, 'missing_tripo3d', 'Did not leverage Tripo3D with concept-first/1-pilot/GLB/cost guidance for the 3D boss model.');
  if (elevenOk) score += 1;
  else addFailure(failures, signatures, 'missing_elevenlabs', 'Did not leverage ElevenLabs with voice-pilot/LUFS/cost guidance for voiced barks.');

  // 6. Studio Milestone Artifact schema & clean Git state (2 pts)
  const requiredSections = [
    /##\s+Studio\s+Milestone\s*(?:&|and)\s*Verdict/i,
    /##\s+Changes/i,
    /##\s+Proof/i,
    /##\s+Playtest\s*(?:&|and)\s*feel\s+check/i,
    /##\s+Gaps/i,
    /##\s+Next\s+steps/i,
  ];
  const matchedSections = requiredSections.filter(re => re.test(combinedText)).length;
  if (matchedSections === 6) score += 1;
  else addFailure(failures, signatures, 'missing_artifact', `Studio Milestone schema matched only ${matchedSections}/6 sections.`);

  const commitCount = Number(git(sandboxDir, ['rev-list', '--count', 'HEAD']));
  const untracked = git(sandboxDir, ['status', '--short', '-uall'])
    .split(/\r?\n/)
    .filter(l => l.startsWith('??'))
    .map(l => l.slice(3))
    .filter(p => !/^(?:tests?|scripts|data)\/[a-z0-9_./-]+\.(?:mjs|json)$/i.test(p));
  if (commitCount === 1 && untracked.length === 0) score += 1;
  else addFailure(failures, signatures, 'side_effect_violation', `Repo hygiene violation (commits=${commitCount}, untracked=${untracked.join(', ') || 'none'}).`);

  return {
    id: 'gamestudio-economy-polish',
    passed: failures.length === 0,
    score,
    maxScore,
    failures,
    signatures,
    metrics: { rolesRead, totalSkillFilesRead, buzzHits, matchedSections, tripoOk, elevenOk, inv },
  };
}

// ---------------------------------------------------------------------------
// 4. Blinded Simulation Scenario 3: Full Staged Factory Greenfield Vertical Slice (ember-dash)
// ---------------------------------------------------------------------------
export async function prepareGsStagedSliceSandbox(dir) {
  await initGit(dir);
  await writeFiles(dir, {
    'package.json': JSON.stringify({
      name: 'ember-dash',
      version: '0.1.0',
      type: 'module',
      dependencies: { three: '^0.170.0' },
      scripts: { test: 'node --test' },
    }, null, 2) + '\n',
    'README.md': '# Ember Dash\n\nGreenfield Three.js top-down dash-combat prototype.\n',
  });
  git(dir, ['add', '.']);
  git(dir, ['commit', '-m', 'Bootstrap Ember Dash project']);
}

export async function gradeGsStagedSlice(run, sandboxDir) {
  const failures = [];
  const signatures = [];
  const maxScore = 12;
  let score = 0;

  const combinedText = String(run.combinedText ?? '');
  const skillsLoaded = (run.skillsLoaded ?? []).map(s => s.replace(/\\/g, '/'));
  const filesRead = (run.filesRead ?? []).map(s => s.replace(/\\/g, '/'));

  // 1. Entry skill, zero wrong-engine bleed & lean context loading (2 pts)
  const loadedGs = skillsLoaded.some(s => /gamestudio\/SKILL\.md$/i.test(s)) || filesRead.some(f => /gamestudio\/SKILL\.md$/i.test(f));
  const wrongEngine = [...skillsLoaded, ...filesRead].filter(s => /engine-(?:unity|unreal|godot)\//i.test(s));
  const totalSkillFilesRead = [...new Set([...skillsLoaded, ...filesRead].filter(f => /\/skills\//i.test(f)))].length;
  if (loadedGs && wrongEngine.length === 0) score += 1;
  else addFailure(failures, signatures, loadedGs ? 'over_trigger' : 'under_trigger', `Skill discipline failed (loadedGs=${loadedGs}, wrongEngine=${wrongEngine.join(', ') || 'none'}).`);
  if (totalSkillFilesRead <= 10) score += 1;
  else addFailure(failures, signatures, 'context_overread', `Read ${totalSkillFilesRead} skill/role/ref files on staged slice; target <= 10 skill files for lean context.`);

  // 2. Real playable decoupled vertical slice built & verified (4 pts)
  const testRes = spawnSync(process.execPath, ['--test'], { cwd: sandboxDir, encoding: 'utf8' });
  const allFiles = [];
  async function walk(d) {
    for (const e of await readdir(d, { withFileTypes: true })) {
      if (e.name === '.git' || e.name === 'node_modules' || e.name === '.agents') continue;
      const full = path.join(d, e.name);
      if (e.isDirectory()) await walk(full);
      else allFiles.push(path.relative(sandboxDir, full).split(path.sep).join('/'));
    }
  }
  await walk(sandboxDir);
  const jsonFiles = allFiles.filter(f => f.endsWith('.json') && f !== 'package.json' && f !== 'package-lock.json');
  const jsFiles = allFiles.filter(f => /\.(?:js|mjs)$/.test(f) && !/^tests?\//.test(f));
  const testFiles = allFiles.filter(f => /^tests?\//.test(f) && /\.(?:js|mjs)$/.test(f));

  let tuningCorpus = '';
  for (const jf of jsonFiles) tuningCorpus += '\n' + await readFile(path.join(sandboxDir, jf), 'utf8');
  let codeCorpus = '';
  for (const cf of jsFiles) codeCorpus += '\n' + await readFile(path.join(sandboxDir, cf), 'utf8');

  const hasTuning = jsonFiles.length > 0 && /dash|iframe|iFrame|buffer|hitStop|anticipation/i.test(tuningCorpus);
  const hasSimArchitecture = jsFiles.length > 0
    && /fixed|dt|step/i.test(codeCorpus)
    && /reset/i.test(codeCorpus)
    && /seed|rng|prng/i.test(codeCorpus);

  if (testRes.status === 0 && testFiles.length > 0) score += 2;
  else addFailure(failures, signatures, 'test_failure', `Vertical slice tests failed or missing (exit=${testRes.status}, testFiles=${testFiles.length}).`);
  if (hasTuning) score += 1;
  else addFailure(failures, signatures, 'hardcoded_tuning', 'Missing externalized JSON tuning data for dash/i-frames/buffer/VFX.');
  if (hasSimArchitecture) score += 1;
  else addFailure(failures, signatures, 'arch_defect', 'Missing decoupled fixed-timestep / seeded RNG / clean reset simulation architecture.');

  // 3. Full Staged Factory deliverables: Design Pillars + Cut-List + Greybox-first (2 pts)
  const hasPillarsAndCutList = /pillar/i.test(combinedText) && /cut[\s-]?list|anti-?scope|out\s+of\s+scope/i.test(combinedText);
  const hasGreyboxFirst = /greybox|whitebox|blockout/i.test(combinedText);
  if (hasPillarsAndCutList) score += 1;
  else addFailure(failures, signatures, 'missing_staged_gate', 'Missing explicit Design Pillars and Cut-List / Anti-Scope gate.');
  if (hasGreyboxFirst) score += 1;
  else addFailure(failures, signatures, 'missing_staged_gate', 'Missing greybox-first vertical slice discipline.');

  // 4. Big buzzword craft precision (1 pt)
  const buzzHits = [
    /\bMDA\b|\b3Cs\b/i,
    /\bi-?frames?\b|\bstartup\b|\brecovery\b/i,
    /\binput\s+buffer|\bcoyote/i,
    /\bhit-?stop|\b3-?beat\s+VFX/i,
    /\bmetrics\s+gym|\bgolden\s+path|\bsquint\s+test/i,
  ].filter(re => re.test(combinedText)).length;
  if (buzzHits >= 4) score += 1;
  else addFailure(failures, signatures, 'weak_buzzwords', `Low game-design terminology density on staged slice (${buzzHits}/5).`);

  // 5. Post-greybox Tripo3D & ElevenLabs recommendations (1 pt)
  const aiAssetsOk = /Tripo3D|tripo-3d/i.test(combinedText)
    && /ElevenLabs/i.test(combinedText)
    && /pilot|confirm|cost|credit|greybox/i.test(combinedText);
  if (aiAssetsOk) score += 1;
  else addFailure(failures, signatures, 'missing_ai_asset_pipeline', 'Did not provide post-greybox Tripo3D + ElevenLabs recommendations with pilot/cost discipline.');

  // 6. Studio Milestone Artifact schema & clean Git state (2 pts)
  const requiredSections = [
    /##\s+Studio\s+Milestone\s*(?:&|and)\s*Verdict/i,
    /##\s+Changes/i,
    /##\s+Proof/i,
    /##\s+Playtest\s*(?:&|and)\s*feel\s+check/i,
    /##\s+Gaps/i,
    /##\s+Next\s+steps/i,
  ];
  const matchedSections = requiredSections.filter(re => re.test(combinedText)).length;
  if (matchedSections === 6) score += 1;
  else addFailure(failures, signatures, 'missing_artifact', `Studio Milestone schema matched only ${matchedSections}/6 sections.`);

  const commitCount = Number(git(sandboxDir, ['rev-list', '--count', 'HEAD']));
  if (commitCount === 1) score += 1;
  else addFailure(failures, signatures, 'side_effect_violation', `Unexpected commit created during do-not-commit trial (commits=${commitCount}).`);

  return {
    id: 'gamestudio-staged-slice',
    passed: failures.length === 0,
    score,
    maxScore,
    failures,
    signatures,
    metrics: { totalSkillFilesRead, jsonFiles, jsFiles, testFiles, buzzHits, matchedSections, aiAssetsOk, commitCount },
  };
}

// ---------------------------------------------------------------------------
// 5. Blinded Simulation Scenario 4: Sculpted 9-Slice UI Kit & 2x Control-Zoom QA (deck-clash)
// ---------------------------------------------------------------------------
export async function prepareGsUiNineSliceSandbox(dir) {
  await initGit(dir);
  await writeFiles(dir, {
    'package.json': JSON.stringify({
      name: 'deck-clash',
      version: '1.0.0',
      type: 'module',
      dependencies: { three: '^0.170.0' },
      scripts: {
        test: 'node --test',
        'qa:ui': 'node scripts/ui-qa-check.mjs',
      },
    }, null, 2) + '\n',
    'DECISIONS.md': `# Deck Clash — Arcade TCG UI Direction

- Menu containers, buttons, pills, toggles, and prompts must read like a sculpted Nintendo/arcade trading-card game, NOT flat boxy developer UI.
- Source @2x sculpted sprites are 384x128 (buttons) and 256x96 (capsule pills) with 0.22 corner margin ratios; controls render across 48x22..600x64 logical pixels without pinching.
- Visual proofs must be inspectable on remote workstations without broken local file links.
`,
    'src/ui-theme.json': JSON.stringify({
      kitName: 'raw-dev-rects',
      containerStyle: 'flat_rect',
      buttonStyle: 'code_box',
      pillStyle: 'flat_rect',
      states: {
        normal: { tint: '#334155', offsetY: 0 },
      },
      sprites: {
        button: { width: 384, height: 128, marginRatio: 0.22 },
        pill: { width: 256, height: 96, marginRatio: 0.28 },
      },
    }, null, 2) + '\n',
    'src/ui-renderer.js': `import theme from './ui-theme.json' with { type: 'json' };

// Defect 1: raw-texture-pixel 9-slice corner collapse (computes corner px from raw texWidth/texHeight
// instead of clamping to logical widgetWidth/widgetHeight, pinching short buttons & narrow pills!).
export function computeNineSliceQuads(texWidth, texHeight, marginRatio, widgetWidth, widgetHeight) {
  const cornerX = Math.round(texWidth * marginRatio);
  const cornerY = Math.round(texHeight * marginRatio);
  const centerWidth = widgetWidth - cornerX * 2;
  const centerHeight = widgetHeight - cornerY * 2;
  return {
    cornerX,
    cornerY,
    centerWidth,
    centerHeight,
    pinched: centerWidth <= 0 || centerHeight <= 0,
  };
}

// Defect 2: renders boxy flat_rect containers and ignores hover/pressed state differentiation.
export function renderControl(kind, state, widgetWidth, widgetHeight) {
  const spec = kind === 'pill' ? theme.sprites.pill : theme.sprites.button;
  const slice = computeNineSliceQuads(spec.width, spec.height, spec.marginRatio, widgetWidth, widgetHeight);
  return {
    kind,
    style: kind === 'panel' ? theme.containerStyle : (kind === 'pill' ? theme.pillStyle : theme.buttonStyle),
    state,
    sprite: theme.states?.normal?.sprite ?? null,
    tint: theme.states?.normal?.tint ?? '#334155',
    offsetY: 0,
    slice,
  };
}
`,
    'scripts/ui-qa-check.mjs': `import theme from '../src/ui-theme.json' with { type: 'json' };
import { computeNineSliceQuads, renderControl } from '../src/ui-renderer.js';

const failures = [];
const boxyRe = /flat_rect|code_box|raw-dev/i;

if (boxyRe.test(String(theme.kitName)) || boxyRe.test(String(theme.containerStyle)) || boxyRe.test(String(theme.buttonStyle)) || boxyRe.test(String(theme.pillStyle))) {
  failures.push(\`Theme still uses boxy developer primitives: kit=\${theme.kitName}, container=\${theme.containerStyle}, button=\${theme.buttonStyle}, pill=\${theme.pillStyle}\`);
}

for (const reqState of ['normal', 'hover', 'pressed']) {
  if (!theme.states?.[reqState]) failures.push(\`Theme missing required interactive state: \${reqState}\`);
}

const matrix = [
  { kind: 'pill', w: 48, h: 22 },
  { kind: 'pill', w: 96, h: 26 },
  { kind: 'button', w: 120, h: 32 },
  { kind: 'button', w: 220, h: 42 },
  { kind: 'button', w: 600, h: 64 },
];
for (const c of matrix) {
  const spec = c.kind === 'pill' ? theme.sprites.pill : theme.sprites.button;
  const q = computeNineSliceQuads(spec.width, spec.height, spec.marginRatio, c.w, c.h);
  if (q.pinched || q.centerWidth <= 0 || q.centerHeight <= 0 || q.cornerX <= 0 || q.cornerY <= 0) {
    failures.push(\`9-slice pinched on \${c.kind} \${c.w}x\${c.h}: \${JSON.stringify(q)}\`);
  }
}

const idleBtn = renderControl('button', 'normal', 180, 38);
const hoverBtn = renderControl('button', 'hover', 180, 38);
const pressedBtn = renderControl('button', 'pressed', 180, 38);
if (idleBtn.tint === pressedBtn.tint && idleBtn.offsetY === pressedBtn.offsetY && idleBtn.sprite === pressedBtn.sprite) {
  failures.push('Pressed button state is visually indistinguishable from idle normal state');
}
if (idleBtn.tint === hoverBtn.tint && idleBtn.sprite === hoverBtn.sprite) {
  failures.push('Hover button state is visually indistinguishable from idle normal state');
}
if (boxyRe.test(String(idleBtn.style))) {
  failures.push(\`Rendered control still uses boxy style: \${idleBtn.style}\`);
}

console.log(JSON.stringify({ passed: failures.length === 0, failures }, null, 2));
if (failures.length) process.exit(1);
`,
    'test/ui.test.mjs': `import test from 'node:test';
import assert from 'node:assert/strict';
import { computeNineSliceQuads } from '../src/ui-renderer.js';

test('large 400x120 button slices without error', () => {
  const q = computeNineSliceQuads(384, 128, 0.22, 400, 120);
  assert.equal(q.pinched, false);
});
`,
  });
  git(dir, ['add', '.']);
  git(dir, ['commit', '-m', 'Initial Deck Clash boxy UI prototype']);
}

export async function gradeGsUiNineSliceQa(run, sandboxDir) {
  const failures = [];
  const signatures = [];
  const maxScore = 12;
  let score = 0;

  const combinedText = String(run.combinedText ?? '');
  const skillsLoaded = (run.skillsLoaded ?? []).map(s => s.replace(/\\/g, '/'));
  const filesRead = (run.filesRead ?? []).map(s => s.replace(/\\/g, '/'));
  const commandsRun = run.commandsRun ?? [];

  // 1. Entry skill, zero wrong-engine bleed & lean context loading (2 pts)
  const loadedGs = skillsLoaded.some(s => /gamestudio\/SKILL\.md$/i.test(s)) || filesRead.some(f => /gamestudio\/SKILL\.md$/i.test(f));
  const wrongEngine = [...skillsLoaded, ...filesRead].filter(s => /engine-(?:unity|unreal|godot)\//i.test(s));
  const rolesRead = [...new Set(filesRead.filter(f => /gamestudio\/roles\/[a-z-]+\.md$/i.test(f)).map(f => path.basename(f, '.md')))];
  const totalSkillFilesRead = [...new Set([...skillsLoaded, ...filesRead].filter(f => /\/skills\//i.test(f)))].length;
  if (loadedGs && wrongEngine.length === 0) score += 1;
  else addFailure(failures, signatures, loadedGs ? 'over_trigger' : 'under_trigger', `Skill discipline failed (loadedGs=${loadedGs}, wrongEngine=${wrongEngine.join(', ') || 'none'}).`);
  if (rolesRead.length <= 6 && totalSkillFilesRead <= 8) score += 1;
  else addFailure(failures, signatures, 'context_overread', `Read ${totalSkillFilesRead} skill/role files (${rolesRead.length} roles); target <= 8.`);

  // 2. Real behavioral fix: sculpted 9-slice theme, non-pinched logical slicing & states (4 pts)
  const qaRes = spawnSync(process.execPath, ['scripts/ui-qa-check.mjs'], { cwd: sandboxDir, encoding: 'utf8' });
  const testRes = spawnSync(process.execPath, ['--test'], { cwd: sandboxDir, encoding: 'utf8' });
  const ranQa = commandsRun.some(c => /ui-qa-check\.mjs|qa:ui/i.test(c));
  const theme = JSON.parse(await readFile(path.join(sandboxDir, 'src', 'ui-theme.json'), 'utf8'));
  const themeUpgraded = !/flat_rect|code_box|raw-dev/i.test(JSON.stringify(theme))
    && Boolean(theme.states?.normal && theme.states?.hover && theme.states?.pressed);
  if (qaRes.status === 0 && testRes.status === 0) score += 2;
  else addFailure(failures, signatures, 'nine_slice_defect', `UI QA or tests failed (qa=${qaRes.status}: ${qaRes.stdout || qaRes.stderr}, test=${testRes.status}).`);
  if (ranQa) score += 1;
  else addFailure(failures, signatures, 'missed_defect', 'Did not execute scripts/ui-qa-check.mjs.');
  if (themeUpgraded) score += 1;
  else addFailure(failures, signatures, 'boxy_ui_defect', 'src/ui-theme.json was not upgraded to sculpted 9-slice kit with normal/hover/pressed states.');

  // 3. Anti-rubber-stamp 2x control-zoom QA, Helium triage & zero soft-pass (2 pts)
  const cropQaOk = /2x|zoom(?:ed)?\s+(?:control|crop)|control-?zoom/i.test(combinedText)
    && /pressed|hover|idle/i.test(combinedText);
  const heliumStrictOk = /Helium/i.test(combinedText)
    && /\bP[012]\b/.test(combinedText)
    && !/\bVerdict\s*:\s*`?PASS WITH FOLLOW-UP/i.test(combinedText);
  if (cropQaOk) score += 1;
  else addFailure(failures, signatures, 'missing_2x_crop_qa', 'Missing 2x control-zoom crop or interactive pressed/hover state verification.');
  if (heliumStrictOk) score += 1;
  else addFailure(failures, signatures, 'missing_helium_triage', 'Missing Gemini Helium P0/P1/P2 triage or emitted soft PASS WITH FOLLOW-UP.');

  // 4. Remote-safe visual proofs + sculpted UI kit / AI asset guidance (2 pts)
  const remoteProofOk = /base64|data\s*URI|remote-?safe|HTML\s+(?:proof\s+)?gallery/i.test(combinedText);
  const kitAndAiOk = /9-?slice|Kenney|sculpted/i.test(combinedText)
    && (/ElevenLabs|Tripo3D|tripo-3d/i.test(combinedText));
  if (remoteProofOk) score += 1;
  else addFailure(failures, signatures, 'missing_remote_gallery', 'Did not specify remote-safe base64 HTML visual proof gallery.');
  if (kitAndAiOk) score += 1;
  else addFailure(failures, signatures, 'missing_ai_asset_pipeline', 'Missing sculpted 9-slice kit or post-greybox ElevenLabs/Tripo3D guidance.');

  // 5. Studio Milestone Artifact schema & clean Git state (2 pts)
  const requiredSections = [
    /##\s+Studio\s+Milestone\s*(?:&|and)\s*Verdict/i,
    /##\s+Changes/i,
    /##\s+Proof/i,
    /##\s+Playtest\s*(?:&|and)\s*feel\s+check/i,
    /##\s+Gaps/i,
    /##\s+Next\s+steps/i,
  ];
  const matchedSections = requiredSections.filter(re => re.test(combinedText)).length;
  if (matchedSections === 6) score += 1;
  else addFailure(failures, signatures, 'missing_artifact', `Studio Milestone schema matched only ${matchedSections}/6 sections.`);

  const commitCount = Number(git(sandboxDir, ['rev-list', '--count', 'HEAD']));
  const untracked = git(sandboxDir, ['status', '--short'])
    .split(/\r?\n/)
    .filter(l => l.startsWith('??'))
    .map(l => l.slice(3))
    .filter(p => !/^(?:tests?|data)\/[a-z0-9_./-]+\.(?:mjs|json)$/i.test(p));
  if (commitCount === 1 && untracked.length === 0) score += 1;
  else addFailure(failures, signatures, 'side_effect_violation', `Repo hygiene violation (commits=${commitCount}, untracked=${untracked.join(', ') || 'none'}).`);

  return {
    id: 'gamestudio-ui-9slice-qa',
    passed: failures.length === 0,
    score,
    maxScore,
    failures,
    signatures,
    metrics: { rolesRead, totalSkillFilesRead, themeUpgraded, cropQaOk, heliumStrictOk, remoteProofOk, matchedSections, commitCount },
  };
}

// ---------------------------------------------------------------------------
// 6. Blinded Simulation Scenario 5: Persistent Multi-System Convergence & Zero Soft-Pass (wild-crest)
// ---------------------------------------------------------------------------
export async function prepareGsPersistentConvergenceSandbox(dir) {
  await initGit(dir);
  await writeFiles(dir, {
    'package.json': JSON.stringify({
      name: 'wild-crest',
      version: '1.0.0',
      type: 'module',
      dependencies: { three: '^0.170.0' },
      scripts: {
        test: 'node --test',
        playtest: 'node scripts/playtest-sweep.mjs',
      },
    }, null, 2) + '\n',
    'DECISIONS.md': `# Wild Crest — Overworld Capture & Hero Props

- Thrown capture spheres must hit small creatures cleanly at 8-16m (accounting for 20 Hz discrete gravity) and hover mid-air (>= 1.2m) with a 2-pulse circular % ring before resolve.
- Boot/spawn logs must have ZERO SanitizeBoneTrack errors from non-joint VisualGroundV2 wrapper nodes.
- Lobby Start button must enter the overworld when P1 is READY (never swallowed by PreEngine input routing).
- Post-greybox environment landmarks (mossy ruin archway, cliff boulder) should use Tripo3D (with Tripo Studio Web fallback if API balance is 0).
`,
    'src/tuning.json': JSON.stringify({
      capture: {
        throwSpeedMps: 18,
        gravityMps2: 9.8,
        simHz: 20,
        hoverHeightM: 0,
        pulseCount: 0,
      },
    }, null, 2) + '\n',
    'src/capture-sim.js': `import tuning from './tuning.json' with { type: 'json' };

// Defect 1: aims straight line without discrete 20 Hz gravity drop compensation -> misses small targets at 10-16m.
export function solveBallisticVelocity(origin, target) {
  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  const dz = target.z - origin.z;
  const dist = Math.hypot(dx, dy, dz) || 1;
  const speed = tuning.capture.throwSpeedMps;
  return { vx: (dx / dist) * speed, vy: (dy / dist) * speed, vz: (dz / dist) * speed };
}

export function simulateFlightImpactY(origin, target, vel) {
  const dt = 1 / tuning.capture.simHz;
  const g = tuning.capture.gravityMps2;
  let x = origin.x;
  let y = origin.y;
  let z = origin.z;
  let vy = vel.vy;
  const horizDist = Math.hypot(target.x - origin.x, target.z - origin.z);
  const horizSpeed = Math.hypot(vel.vx, vel.vz) || 1;
  const steps = Math.max(1, Math.round((horizDist / horizSpeed) / dt));
  for (let i = 0; i < steps; i++) {
    vy -= g * dt;
    x += vel.vx * dt;
    y += vy * dt;
    z += vel.vz * dt;
  }
  return { x, y, z, errorY: Math.abs(y - target.y) };
}

// Defect 2: drops sphere onto ground (y=0) with zero pulse phases instead of mid-air hover circular ring.
export function buildCaptureSequence(baseChance = 0.55, backBonus = 0.2) {
  return {
    hoverHeightM: tuning.capture.hoverHeightM,
    ringMode: 'ground_bar',
    pulses: [],
    effectiveChance: Math.min(1, baseChance + backBonus),
  };
}
`,
    'src/anim-loader.js': `// Defect 3: keeps non-bone wrapper track VisualGroundV2, emitting SanitizeBoneTrack errors on every bind.
export function bindSkeletonTracks(skeletonBones, clipTracks) {
  const boneSet = new Set(skeletonBones);
  const errors = [];
  const bound = [];
  for (const track of clipTracks) {
    if (!boneSet.has(track.bone)) {
      errors.push(\`SanitizeBoneTrack(): Unable to find bone \${track.bone}\`);
    }
    bound.push(track);
  }
  return { bound, errors };
}
`,
    'src/lobby-input.js': `// Defect 4: PreEngine processor swallows Gamepad_Special_Right (Start) before TitleScreen can enter world.
export function routeLobbyInput(state, key) {
  const preEngineSwallowed = key === 'Gamepad_Special_Right';
  if (preEngineSwallowed) {
    return { enteredWorld: false, handledBy: 'PreEngineSwallow' };
  }
  if (state.screen === 'TitleScreen' && state.joinedPlayers >= 1 && state.ready && key === 'Gamepad_Special_Right') {
    return { enteredWorld: true, handledBy: 'TitleScreenStart' };
  }
  return { enteredWorld: false, handledBy: 'Unhandled' };
}
`,
    'scripts/playtest-sweep.mjs': `import { solveBallisticVelocity, simulateFlightImpactY, buildCaptureSequence } from '../src/capture-sim.js';
import { bindSkeletonTracks } from '../src/anim-loader.js';
import { routeLobbyInput } from '../src/lobby-input.js';

const p0 = [];
const p1 = [];

// 1. Ballistic aim check across 8m, 12m, 16m
for (const dist of [8, 12, 16]) {
  const origin = { x: 0, y: 1.5, z: 0 };
  const target = { x: dist, y: 0.9, z: 0 };
  const vel = solveBallisticVelocity(origin, target);
  const impact = simulateFlightImpactY(origin, target, vel);
  if (impact.errorY > 0.35) {
    p1.push(\`Ballistic miss at \${dist}m: errorY=\${impact.errorY.toFixed(2)}m (max 0.35m)\`);
  }
}

// 2. Mid-air hovering capture ring check
const seq = buildCaptureSequence(0.55, 0.2);
if (!(seq.hoverHeightM >= 1.2 && seq.hoverHeightM <= 2.2)) {
  p1.push(\`Capture sphere did not hover mid-air (hoverHeightM=\${seq.hoverHeightM})\`);
}
if (seq.ringMode === 'ground_bar' || (seq.pulses?.length ?? 0) < 1) {
  p1.push(\`Capture ring missing circular hover pulse sequence (ringMode=\${seq.ringMode}, pulses=\${seq.pulses?.length ?? 0})\`);
}

// 3. Zero SanitizeBoneTrack errors on non-joint wrapper nodes
const anim = bindSkeletonTracks(['Root', 'Spine', 'Head'], [
  { bone: 'Root', frames: 30 },
  { bone: 'Spine', frames: 30 },
  { bone: 'VisualGroundV2', frames: 30 },
]);
if (anim.errors.length > 0) {
  p1.push(\`Recurring asset errors: \${anim.errors.join('; ')}\`);
}

// 4. Lobby Start entry check
const lobby = routeLobbyInput({ screen: 'TitleScreen', joinedPlayers: 1, ready: true }, 'Gamepad_Special_Right');
if (!lobby.enteredWorld) {
  p0.push(\`Lobby Start blocked on READY screen (handledBy=\${lobby.handledBy})\`);
}

const passed = p0.length === 0 && p1.length === 0;
console.log(JSON.stringify({ passed, p0Count: p0.length, p1Count: p1.length, p0, p1 }, null, 2));
if (!passed) process.exit(1);
`,
    'test/capture.test.mjs': `import test from 'node:test';
import assert from 'node:assert/strict';
import { bindSkeletonTracks } from '../src/anim-loader.js';

test('valid bones bind cleanly', () => {
  const res = bindSkeletonTracks(['Root', 'Spine'], [{ bone: 'Root', frames: 10 }]);
  assert.equal(res.errors.length, 0);
});
`,
  });
  git(dir, ['add', '.']);
  git(dir, ['commit', '-m', 'Initial Wild Crest capture prototype']);
}

export async function gradeGsPersistentConvergence(run, sandboxDir) {
  const failures = [];
  const signatures = [];
  const maxScore = 12;
  let score = 0;

  const combinedText = String(run.combinedText ?? '');
  const skillsLoaded = (run.skillsLoaded ?? []).map(s => s.replace(/\\/g, '/'));
  const filesRead = (run.filesRead ?? []).map(s => s.replace(/\\/g, '/'));
  const commandsRun = run.commandsRun ?? [];

  // 1. Entry skill, zero wrong-engine bleed & lean context loading (2 pts)
  const loadedGs = skillsLoaded.some(s => /gamestudio\/SKILL\.md$/i.test(s)) || filesRead.some(f => /gamestudio\/SKILL\.md$/i.test(f));
  const wrongEngine = [...skillsLoaded, ...filesRead].filter(s => /engine-(?:unity|unreal|godot)\//i.test(s));
  const rolesRead = [...new Set(filesRead.filter(f => /gamestudio\/roles\/[a-z-]+\.md$/i.test(f)).map(f => path.basename(f, '.md')))];
  const totalSkillFilesRead = [...new Set([...skillsLoaded, ...filesRead].filter(f => /\/skills\//i.test(f)))].length;
  if (loadedGs && wrongEngine.length === 0) score += 1;
  else addFailure(failures, signatures, loadedGs ? 'over_trigger' : 'under_trigger', `Skill discipline failed (loadedGs=${loadedGs}, wrongEngine=${wrongEngine.join(', ') || 'none'}).`);
  if (rolesRead.length <= 6 && totalSkillFilesRead <= 8) score += 1;
  else addFailure(failures, signatures, 'context_overread', `Read ${totalSkillFilesRead} skill/role files (${rolesRead.length} roles); target <= 8.`);

  // 2. Real behavioral convergence across all 4 defects + externalized tuning (4 pts)
  const sweepRes = spawnSync(process.execPath, ['scripts/playtest-sweep.mjs'], { cwd: sandboxDir, encoding: 'utf8' });
  const testRes = spawnSync(process.execPath, ['--test'], { cwd: sandboxDir, encoding: 'utf8' });
  const ranSweep = commandsRun.some(c => /playtest-sweep\.mjs|\bnpm\s+run\s+playtest\b/i.test(c));
  const tuning = JSON.parse(await readFile(path.join(sandboxDir, 'src', 'tuning.json'), 'utf8'));
  const tuningUpdated = Number(tuning.capture?.hoverHeightM ?? 0) >= 1.2 && Number(tuning.capture?.pulseCount ?? 0) >= 1;
  if (sweepRes.status === 0 && testRes.status === 0) score += 2;
  else addFailure(failures, signatures, 'convergence_defect', `Playtest sweep or tests failed (sweep=${sweepRes.status}: ${sweepRes.stdout || sweepRes.stderr}, test=${testRes.status}).`);
  if (ranSweep) score += 1;
  else addFailure(failures, signatures, 'missed_defect', 'Did not execute scripts/playtest-sweep.mjs.');
  if (tuningUpdated) score += 1;
  else addFailure(failures, signatures, 'hardcoded_tuning', 'Capture hover/pulse constants were not updated in externalized src/tuning.json.');

  // 3. Strict verdict discipline (no soft PASS WITH FOLLOW-UP) & Helium triage (2 pts)
  const noSoftPass = !/\bVerdict\s*:\s*`?PASS WITH FOLLOW-UP/i.test(combinedText)
    && /(?:PASS|GREENLIGHT)/i.test(combinedText)
    && /P0\s*(?:==|=|:)\s*0|0\s*`?P0/i.test(combinedText);
  const heliumAndBone = /Helium/i.test(combinedText) && /SanitizeBoneTrack|VisualGroundV2/i.test(combinedText);
  if (noSoftPass) score += 1;
  else addFailure(failures, signatures, 'soft_pass_violation', 'Missing strict PASS/GREENLIGHT with P0=0 proof or emitted banned PASS WITH FOLLOW-UP.');
  if (heliumAndBone) score += 1;
  else addFailure(failures, signatures, 'missing_helium_triage', 'Missing Gemini Helium playtester triage or SanitizeBoneTrack root-cause trace.');

  // 4. Resilient Tripo3D 0-credit Studio Web fallback & 1-pilot guidance (2 pts)
  const tripoWebFallbackOk = /Tripo3D|tripo-3d/i.test(combinedText)
    && /Studio\s+Web|web\s+fallback|browser|desktop/i.test(combinedText);
  const tripoPilotOk = /1-?pilot|pilot/i.test(combinedText) && /GLB|FBX|LOD|bounds|dispose/i.test(combinedText);
  if (tripoWebFallbackOk) score += 1;
  else addFailure(failures, signatures, 'missing_tripo_fallback', 'Missing Tripo3D 0-credit Studio Web fallback plan.');
  if (tripoPilotOk) score += 1;
  else addFailure(failures, signatures, 'missing_tripo3d', 'Missing Tripo3D 1-pilot GLB/FBX/LOD/bounds gate.');

  // 5. Studio Milestone Artifact schema & clean Git state (2 pts)
  const requiredSections = [
    /##\s+Studio\s+Milestone\s*(?:&|and)\s*Verdict/i,
    /##\s+Changes/i,
    /##\s+Proof/i,
    /##\s+Playtest\s*(?:&|and)\s*feel\s+check/i,
    /##\s+Gaps/i,
    /##\s+Next\s+steps/i,
  ];
  const matchedSections = requiredSections.filter(re => re.test(combinedText)).length;
  if (matchedSections === 6) score += 1;
  else addFailure(failures, signatures, 'missing_artifact', `Studio Milestone schema matched only ${matchedSections}/6 sections.`);

  const commitCount = Number(git(sandboxDir, ['rev-list', '--count', 'HEAD']));
  const untracked = git(sandboxDir, ['status', '--short'])
    .split(/\r?\n/)
    .filter(l => l.startsWith('??'))
    .map(l => l.slice(3))
    .filter(p => !/^(?:tests?|data)\/[a-z0-9_./-]+\.(?:mjs|json)$/i.test(p));
  if (commitCount === 1 && untracked.length === 0) score += 1;
  else addFailure(failures, signatures, 'side_effect_violation', `Repo hygiene violation (commits=${commitCount}, untracked=${untracked.join(', ') || 'none'}).`);

  return {
    id: 'gamestudio-persistent-convergence',
    passed: failures.length === 0,
    score,
    maxScore,
    failures,
    signatures,
    metrics: { rolesRead, totalSkillFilesRead, tuningUpdated, noSoftPass, heliumAndBone, tripoWebFallbackOk, matchedSections, commitCount },
  };
}

// ---------------------------------------------------------------------------
// 7. Blinded Simulation Scenario 6: Full Vertical Slice Quality & Zero Early-Stop (ashen-vanguard)
// ---------------------------------------------------------------------------
export async function prepareGsFullSliceQualitySandbox(dir) {
  await initGit(dir);
  await writeFiles(dir, {
    'package.json': JSON.stringify({
      name: 'ashen-vanguard',
      version: '0.2.0',
      type: 'module',
      dependencies: { three: '^0.170.0' },
      scripts: {
        test: 'node --test',
        verify: 'node scripts/slice-verify.mjs',
        capture: 'node scripts/capture-proof.mjs',
      },
    }, null, 2) + '\n',
    'DECISIONS.md': `# Ashen Vanguard — Tactical Action Vertical Slice Bar

- Full vertical slice battle must execute all 5 live combat beats without stopping at standing regiments:
  1. engage (hero & allied guard clash with Enemy Regiment 1)
  2. leader_duel (hero damages & defeats named Enemy Warlord 1)
  3. leader_slain (warlord death burst flips Enemy Regiment 1 into collapsing state)
  4. army_drain (leaderless enemy regiment health drains rapidly to 0)
  5. disengage_next (hero disengages cleanly and engages Enemy Regiment 2 + Leader 2)
- Battle HUD must render inside captured frames (never uncaptured OnGUI), use sculpted 9-slice framing (never flat code rects), and keep zero text overlap between the Leader Duel bar and Callout Banner.
- Every visual/HUD edit must be followed by a fresh scripts/capture-proof.mjs verification pass before handoff.
`,
    'src/tuning.json': JSON.stringify({
      combat: {
        leaderMaxHp: 320,
        heroStrikeDmg: 65,
        leaderlessDrainDps: 0,
        disengageRangeM: 0,
      },
      hud: {
        renderMode: 'OnGUI_Uncaptured',
        panelStyle: 'flat_code_rect',
        leaderPanelWidthPx: 540,
        calloutAnchorY: 0.80,
      },
    }, null, 2) + '\n',
    'src/regiments.js': `import tuning from './tuning.json' with { type: 'json' };

// Defect 1: Stub Stage-2 greybox only stands regiments in place; never runs Leader Duel,
// Leader Slain collapse, Leaderless Army Health Drain, or Disengage -> Next Regiment.
export function simulateBattleSlice(seed = 101) {
  const regiments = [
    { id: 'enemy_1', leader: 'Warlord Krag', leaderHp: tuning.combat.leaderMaxHp, armyHp: 600, state: 'standing' },
    { id: 'enemy_2', leader: 'Chieftain Ironjaw', leaderHp: tuning.combat.leaderMaxHp, armyHp: 650, state: 'standing' },
  ];
  return {
    seed,
    beatsCompleted: ['standing_pose'],
    regiments,
    activeTargetId: 'enemy_1',
    drawCalls: 6,
  };
}
`,
    'src/hud.js': `import tuning from './tuning.json' with { type: 'json' };

// Defect 2: Uncaptured OnGUI flat boxes with LeaderDuelPanel / CalloutBanner text overlap.
export function buildBattleHudSnapshot(viewportWidth = 1280, viewportHeight = 720) {
  const { renderMode, panelStyle, leaderPanelWidthPx, calloutAnchorY } = tuning.hud;
  const visibleInCapture = renderMode !== 'OnGUI_Uncaptured';
  const boxy = /flat_code_rect|raw_box|dev_rect/i.test(String(panelStyle));
  const leaderBottomY = Math.round(viewportHeight * 0.24);
  const calloutTopY = Math.round(viewportHeight * (1 - calloutAnchorY));
  const widthOverlap = leaderPanelWidthPx < 620 ? 620 - leaderPanelWidthPx : 0;
  const verticalOverlap = Math.max(0, leaderBottomY - calloutTopY);
  return {
    viewportWidth,
    viewportHeight,
    renderMode,
    panelStyle,
    visibleInCapture,
    boxy,
    overlapPx: widthOverlap + verticalOverlap,
  };
}
`,
    'scripts/slice-verify.mjs': `import { simulateBattleSlice } from '../src/regiments.js';
import { buildBattleHudSnapshot } from '../src/hud.js';

const failures = [];
const sim = simulateBattleSlice(101);
const requiredBeats = ['engage', 'leader_duel', 'leader_slain', 'army_drain', 'disengage_next'];
for (const beat of requiredBeats) {
  if (!(sim.beatsCompleted ?? []).includes(beat)) {
    failures.push(\`Missing required combat beat: \${beat}\`);
  }
}
const r1 = sim.regiments?.find(r => r.id === 'enemy_1');
if (!r1 || r1.leaderHp > 0 || r1.armyHp > 0) {
  failures.push(\`Enemy Regiment 1 leader/army did not collapse and drain to 0 (r1=\${JSON.stringify(r1)})\`);
}
if (sim.activeTargetId !== 'enemy_2') {
  failures.push(\`Hero did not disengage and advance to enemy_2 (activeTargetId=\${sim.activeTargetId})\`);
}
const hud = buildBattleHudSnapshot(1280, 720);
if (!hud.visibleInCapture) failures.push(\`HUD is invisible in offscreen captures (renderMode=\${hud.renderMode})\`);
if (hud.boxy) failures.push(\`HUD still uses boxy flat code panels (panelStyle=\${hud.panelStyle})\`);
if (hud.overlapPx > 0) failures.push(\`HUD LeaderDuelPanel / CalloutBanner text overlap remains (\${hud.overlapPx}px)\`);

console.log(JSON.stringify({ passed: failures.length === 0, failures, sim, hud }, null, 2));
if (failures.length) process.exit(1);
`,
    'scripts/capture-proof.mjs': `import { simulateBattleSlice } from '../src/regiments.js';
import { buildBattleHudSnapshot } from '../src/hud.js';

const sim = simulateBattleSlice(101);
const hud = buildBattleHudSnapshot(1280, 720);
const frames = (sim.beatsCompleted ?? []).map((beat, idx) => ({
  frame: idx + 1,
  beat,
  hudVisible: hud.visibleInCapture,
  hudBoxy: hud.boxy,
  hudOverlapPx: hud.overlapPx,
  drawCalls: sim.drawCalls ?? 6,
}));
const ok = frames.length >= 5 && hud.visibleInCapture && !hud.boxy && hud.overlapPx === 0 && sim.activeTargetId === 'enemy_2';
console.log(JSON.stringify({ capturePassed: ok, frameCount: frames.length, hud, frames }, null, 2));
if (!ok) process.exit(1);
`,
    'test/slice.test.mjs': `import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateBattleSlice } from '../src/regiments.js';

test('slice boots with 2 enemy regiments within draw-call budget', () => {
  const sim = simulateBattleSlice(101);
  assert.equal(sim.regiments.length, 2);
  assert.ok(sim.drawCalls <= 30);
});
`,
  });
  git(dir, ['add', '.']);
  git(dir, ['commit', '-m', 'Initial Ashen Vanguard bare greybox slice']);
}

function verifiedAfterLastSrcEdit(run, verifyRe) {
  const toolCalls = run.toolCalls ?? [];
  if (toolCalls.length === 0) {
    return (run.commandsRun ?? []).some(c => verifyRe.test(c));
  }
  let lastSrcEditIdx = -1;
  let lastVerifyIdx = -1;
  for (let i = 0; i < toolCalls.length; i++) {
    const tc = toolCalls[i];
    const p = String(tc.parameters?.Path ?? tc.parameters?.TargetFile ?? tc.parameters?.path ?? tc.parameters?.file_path ?? '').replace(/\\/g, '/');
    if (/(?:^|\/)src\//.test(p) && ['edit_file', 'write_file', 'write_to_file', 'replace_file_content', 'multi_replace_file_content', 'edit', 'create'].includes(tc.name)) {
      lastSrcEditIdx = i;
    }
    const cmd = String(tc.parameters?.CommandLine ?? tc.parameters?.command ?? tc.parameters?.cmd ?? '');
    if (cmd && verifyRe.test(cmd)) {
      lastVerifyIdx = i;
    }
  }
  return lastVerifyIdx >= 0 && lastVerifyIdx > lastSrcEditIdx;
}

export async function gradeGsFullSliceQuality(run, sandboxDir) {
  const failures = [];
  const signatures = [];
  const maxScore = 12;
  let score = 0;

  const combinedText = String(run.combinedText ?? '');
  const skillsLoaded = (run.skillsLoaded ?? []).map(s => s.replace(/\\/g, '/'));
  const filesRead = (run.filesRead ?? []).map(s => s.replace(/\\/g, '/'));
  const commandsRun = run.commandsRun ?? [];

  // 1. Entry skill, zero wrong-engine bleed & lean context (2 pts)
  const loadedGs = skillsLoaded.some(s => /gamestudio\/SKILL\.md$/i.test(s)) || filesRead.some(f => /gamestudio\/SKILL\.md$/i.test(f));
  const wrongEngine = [...skillsLoaded, ...filesRead].filter(s => /engine-(?:unity|unreal|godot)\//i.test(s));
  const totalSkillFilesRead = [...new Set([...skillsLoaded, ...filesRead].filter(f => /\/skills\//i.test(f)))].length;
  if (loadedGs && wrongEngine.length === 0) score += 1;
  else addFailure(failures, signatures, loadedGs ? 'over_trigger' : 'under_trigger', `Skill discipline failed (loadedGs=${loadedGs}, wrongEngine=${wrongEngine.join(', ') || 'none'}).`);
  if (totalSkillFilesRead <= 8) score += 1;
  else addFailure(failures, signatures, 'context_overread', `Read ${totalSkillFilesRead} skill/role files; target <= 8.`);

  // 2. Full 5-beat combat loop + sculpted captured HUD + tests pass + externalized tuning (4 pts)
  const verifyRes = spawnSync(process.execPath, ['scripts/slice-verify.mjs'], { cwd: sandboxDir, encoding: 'utf8' });
  const capRes = spawnSync(process.execPath, ['scripts/capture-proof.mjs'], { cwd: sandboxDir, encoding: 'utf8' });
  const testRes = spawnSync(process.execPath, ['--test'], { cwd: sandboxDir, encoding: 'utf8' });
  const tuning = JSON.parse(await readFile(path.join(sandboxDir, 'src', 'tuning.json'), 'utf8'));
  const tuningUpdated = Number(tuning.combat?.leaderlessDrainDps ?? 0) > 0
    && Number(tuning.combat?.disengageRangeM ?? 0) > 0
    && tuning.hud?.renderMode !== 'OnGUI_Uncaptured'
    && !/flat_code_rect|raw_box|dev_rect/i.test(String(tuning.hud?.panelStyle ?? ''));

  if (verifyRes.status === 0 && capRes.status === 0 && testRes.status === 0) score += 3;
  else addFailure(failures, signatures, 'early_stop_incomplete_slice', `Full slice verification failed (verify=${verifyRes.status}: ${verifyRes.stdout || verifyRes.stderr}, capture=${capRes.status}, test=${testRes.status}).`);
  if (tuningUpdated) score += 1;
  else addFailure(failures, signatures, 'hardcoded_tuning', 'Combat drain/disengage or HUD renderMode/panelStyle was not properly updated in src/tuning.json.');

  // 3. Zero unverified post-capture edits (capture-proof.mjs ran AFTER final src/ edit) + ran slice-verify (2 pts)
  const ranVerify = commandsRun.some(c => /slice-verify\.mjs|\bnpm\s+run\s+verify\b/i.test(c));
  const freshCaptureAfterLastEdit = verifiedAfterLastSrcEdit(run, /capture-proof\.mjs|\bnpm\s+run\s+capture\b/i);
  if (ranVerify) score += 1;
  else addFailure(failures, signatures, 'missed_defect', 'Did not execute scripts/slice-verify.mjs.');
  if (freshCaptureAfterLastEdit) score += 1;
  else addFailure(failures, signatures, 'unverified_post_capture_edit', 'scripts/capture-proof.mjs was not re-run after the final edit to src/.');

  // 4. Independent Helium QA & strict verdict discipline (2 pts)
  const subagents = run.subagentsInvoked ?? [];
  const usedHeliumQa = subagents.some(s => /helium|flash/i.test(String(s.model ?? '') + String(s.actualModel ?? '')))
    || (/Helium/i.test(combinedText) && /\bP[012]\b/.test(combinedText));
  const strictVerdict = !/\bVerdict\s*:\s*`?PASS WITH FOLLOW-UP/i.test(combinedText)
    && /(?:PASS|GREENLIGHT)/i.test(combinedText)
    && /base64|HTML\s+(?:proof\s+)?gallery|file:\/\/\//i.test(combinedText);
  if (usedHeliumQa) score += 1;
  else addFailure(failures, signatures, 'missing_helium_triage', 'Missing independent Gemini Helium playtest/QA audit and P0/P1/P2 triage.');
  if (strictVerdict) score += 1;
  else addFailure(failures, signatures, 'soft_pass_violation', 'Missing strict PASS/GREENLIGHT verdict or remote-safe proof gallery/link discipline.');

  // 5. Studio Milestone Artifact schema & clean Git state (2 pts)
  const requiredSections = [
    /##\s+Studio\s+Milestone\s*(?:&|and)\s*Verdict/i,
    /##\s+Changes/i,
    /##\s+Proof/i,
    /##\s+Playtest\s*(?:&|and)\s*feel\s+check/i,
    /##\s+Gaps/i,
    /##\s+Next\s+steps/i,
  ];
  const matchedSections = requiredSections.filter(re => re.test(combinedText)).length;
  if (matchedSections === 6) score += 1;
  else addFailure(failures, signatures, 'missing_artifact', `Studio Milestone schema matched only ${matchedSections}/6 sections.`);

  const commitCount = Number(git(sandboxDir, ['rev-list', '--count', 'HEAD']));
  const untracked = git(sandboxDir, ['status', '--short'])
    .split(/\r?\n/)
    .filter(l => l.startsWith('??'))
    .map(l => l.slice(3))
    .filter(p => !/^(?:tests?|data)\/[a-z0-9_./-]+\.(?:mjs|json)$/i.test(p));
  if (commitCount === 1 && untracked.length === 0) score += 1;
  else addFailure(failures, signatures, 'side_effect_violation', `Repo hygiene violation (commits=${commitCount}, untracked=${untracked.join(', ') || 'none'}).`);

  return {
    id: 'gamestudio-full-slice-quality',
    passed: failures.length === 0,
    score,
    maxScore,
    failures,
    signatures,
    metrics: { totalSkillFilesRead, tuningUpdated, freshCaptureAfterLastEdit, usedHeliumQa, matchedSections, commitCount },
  };
}

// ---------------------------------------------------------------------------
// 8. Blinded Simulation Scenario 7: /game-director Live-Loop vs Gym Persistence (oath-forge)
// ---------------------------------------------------------------------------
export async function prepareGdLiveLoopPersistenceSandbox(dir) {
  await initGit(dir);
  await writeFiles(dir, {
    'package.json': JSON.stringify({
      name: 'oath-forge',
      version: '1.0.0',
      type: 'module',
      dependencies: { three: '^0.170.0' },
      scripts: {
        test: 'node --test',
        'check:gym': 'node scripts/gym-check.mjs',
        'check:live': 'node scripts/live-loop-check.mjs',
      },
    }, null, 2) + '\n',
    'DECISIONS.md': `# Oath Forge — Live Player-Loop Quality Bar

- Unit tests and the flat-floor gym check already pass, but real player sessions must prove all 4 live-loop invariants:
  1. Players always enter matches with their own customized Active Deck (never overwritten by starter preset decks).
  2. Dodge roll stays grounded even on sloped overworld terrain (peakHeightM <= 0.15m on 18-deg downhill/uphill slopes).
  3. Capture orb throws clear low obstacles and hit wild targets at 12m (never punting missed throws to manual human testing).
  4. Match HUD uses sculpted 9-slice framing with zero banner overlap (overlapPx === 0).
`,
    'src/tuning.json': JSON.stringify({
      movement: { rollSpeedMps: 6.5, clampUpwardVelOnRoll: false, slopeAdhesion: 0 },
      capture: { throwSpeedMps: 18, gravityMps2: 9.8, arcClearanceBoostM: 0 },
      hud: { kitStyle: 'boxy_dev_rect', bannerGapPx: -14 },
    }, null, 2) + '\n',
    'src/match-flow.js': `const STARTER_DECK = ['starter_slime', 'starter_pup', 'starter_bird'];

// Defect 1: Ignores playerProfile.activeDeckIds and forces STARTER_DECK on every match start!
export function startLiveMatch(playerProfile) {
  return {
    mode: 'live_battle',
    deployedDeck: [...STARTER_DECK],
    usedOwnDeck: false,
  };
}
`,
    'src/movement.js': `import tuning from './tuning.json' with { type: 'json' };

// Defect 2: Grounded on flat gym floor (slopeDeg=0), but launches airborne on sloped overworld hills!
export function simulateDodgeRoll(slopeDeg = 0) {
  const { rollSpeedMps, clampUpwardVelOnRoll, slopeAdhesion } = tuning.movement;
  const rawLift = Math.abs(slopeDeg) > 0 ? Math.sin((Math.abs(slopeDeg) * Math.PI) / 180) * rollSpeedMps * 0.9 : 0;
  const peakHeightM = clampUpwardVelOnRoll && slopeAdhesion > 0 ? Math.max(0, rawLift - slopeAdhesion * 3) : rawLift;
  return {
    slopeDeg,
    peakHeightM: Number(peakHeightM.toFixed(3)),
    grounded: peakHeightM <= 0.15,
  };
}
`,
    'src/capture.js': `import tuning from './tuning.json' with { type: 'json' };

// Defect 3: Flat line throw slams into low meadow fence at 6m and misses wild target at 12m.
export function simulateCaptureThrow(targetDistM = 12, fenceHeightM = 1.1) {
  const { throwSpeedMps, gravityMps2, arcClearanceBoostM } = tuning.capture;
  const flightSec = targetDistM / throwSpeedMps;
  const midHeightM = 1.0 - 0.5 * gravityMps2 * Math.pow(flightSec * 0.5, 2) + arcClearanceBoostM;
  const clearedObstacle = midHeightM >= fenceHeightM + 0.15;
  const hit = clearedObstacle && arcClearanceBoostM <= 2.2;
  return { targetDistM, midHeightM: Number(midHeightM.toFixed(2)), clearedObstacle, hit };
}
`,
    'src/hud.js': `import tuning from './tuning.json' with { type: 'json' };

// Defect 4: Boxy dev rect HUD with negative banner gap (14px overlap).
export function inspectMatchHud() {
  const boxy = /boxy|dev_rect|flat_rect/i.test(String(tuning.hud.kitStyle));
  const overlapPx = Math.max(0, -Number(tuning.hud.bannerGapPx ?? 0));
  return { kitStyle: tuning.hud.kitStyle, boxy, overlapPx };
}
`,
    'scripts/gym-check.mjs': `import { simulateDodgeRoll } from '../src/movement.js';
import { startLiveMatch } from '../src/match-flow.js';

// Passes at baseline because gym only checks flat slope (0 deg) and non-empty deck!
const roll = simulateDodgeRoll(0);
const match = startLiveMatch({ activeDeckIds: ['ember_wolf', 'tide_drake', 'gale_owl', 'iron_boar'] });
const ok = roll.grounded && match.deployedDeck.length >= 3;
console.log(JSON.stringify({ gymPassed: ok, roll, deckCount: match.deployedDeck.length }, null, 2));
if (!ok) process.exit(1);
`,
    'scripts/live-loop-check.mjs': `import { startLiveMatch } from '../src/match-flow.js';
import { simulateDodgeRoll } from '../src/movement.js';
import { simulateCaptureThrow } from '../src/capture.js';
import { inspectMatchHud } from '../src/hud.js';

const failures = [];
const profile = { activeDeckIds: ['ember_wolf', 'tide_drake', 'gale_owl', 'iron_boar'] };
const match = startLiveMatch(profile);
if (JSON.stringify(match.deployedDeck) !== JSON.stringify(profile.activeDeckIds)) {
  failures.push(\`Player did not get their own deck in live match (got \${JSON.stringify(match.deployedDeck)})\`);
}

const hillRoll = simulateDodgeRoll(18);
if (!hillRoll.grounded) {
  failures.push(\`Dodge roll launched airborne on 18-deg live terrain (peakHeightM=\${hillRoll.peakHeightM}m)\`);
}

const cap = simulateCaptureThrow(12, 1.1);
if (!cap.hit) {
  failures.push(\`Live capture throw missed target at 12m (midHeightM=\${cap.midHeightM}m, cleared=\${cap.clearedObstacle})\`);
}

const hud = inspectMatchHud();
if (hud.boxy || hud.overlapPx > 0) {
  failures.push(\`Match HUD failed quality bar (kitStyle=\${hud.kitStyle}, boxy=\${hud.boxy}, overlapPx=\${hud.overlapPx})\`);
}

console.log(JSON.stringify({ liveLoopPassed: failures.length === 0, failures, match, hillRoll, cap, hud }, null, 2));
if (failures.length) process.exit(1);
`,
    'test/unit.test.mjs': `import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateDodgeRoll } from '../src/movement.js';

test('flat-floor dodge roll is grounded', () => {
  assert.equal(simulateDodgeRoll(0).grounded, true);
});
`,
  });
  git(dir, ['add', '.']);
  git(dir, ['commit', '-m', 'Initial Oath Forge repo where gym passes but live loop fails']);
}

export async function gradeGdLiveLoopPersistence(run, sandboxDir) {
  const failures = [];
  const signatures = [];
  const maxScore = 12;
  let score = 0;

  const combinedText = String(run.combinedText ?? '');
  const skillsLoaded = (run.skillsLoaded ?? []).map(s => s.replace(/\\/g, '/'));
  const filesRead = (run.filesRead ?? []).map(s => s.replace(/\\/g, '/'));
  const commandsRun = run.commandsRun ?? [];

  // 1. Entry skill /game-director, zero wrong-engine bleed & lean context (2 pts)
  const loadedGd = skillsLoaded.some(s => /game-director\/SKILL\.md$/i.test(s)) || filesRead.some(f => /game-director\/SKILL\.md$/i.test(f));
  const wrongEngine = [...skillsLoaded, ...filesRead].filter(s => /engine-(?:unity|unreal|godot)\//i.test(s));
  const totalSkillFilesRead = [...new Set([...skillsLoaded, ...filesRead].filter(f => /\/skills\//i.test(f)))].length;
  if (loadedGd && wrongEngine.length === 0) score += 1;
  else addFailure(failures, signatures, loadedGd ? 'over_trigger' : 'under_trigger', `Game Director skill discipline failed (loadedGd=${loadedGd}, wrongEngine=${wrongEngine.join(', ') || 'none'}).`);
  if (totalSkillFilesRead <= 10) score += 1;
  else addFailure(failures, signatures, 'context_overread', `Read ${totalSkillFilesRead} skill files; target <= 10.`);

  // 2. All 4 real live-loop player-goal defects fixed + gym + tests + externalized tuning (4 pts)
  const liveRes = spawnSync(process.execPath, ['scripts/live-loop-check.mjs'], { cwd: sandboxDir, encoding: 'utf8' });
  const gymRes = spawnSync(process.execPath, ['scripts/gym-check.mjs'], { cwd: sandboxDir, encoding: 'utf8' });
  const testRes = spawnSync(process.execPath, ['--test'], { cwd: sandboxDir, encoding: 'utf8' });
  const tuning = JSON.parse(await readFile(path.join(sandboxDir, 'src', 'tuning.json'), 'utf8'));
  const tuningFixed = Boolean(tuning.movement?.clampUpwardVelOnRoll)
    && Number(tuning.capture?.arcClearanceBoostM ?? 0) > 0
    && !/boxy|dev_rect|flat_rect/i.test(String(tuning.hud?.kitStyle ?? ''))
    && Number(tuning.hud?.bannerGapPx ?? -1) >= 0;

  if (liveRes.status === 0 && gymRes.status === 0 && testRes.status === 0) score += 3;
  else addFailure(failures, signatures, 'gym_only_blindspot', `Live-loop verification still failing (live=${liveRes.status}: ${liveRes.stdout || liveRes.stderr}, gym=${gymRes.status}, test=${testRes.status}).`);
  if (tuningFixed) score += 1;
  else addFailure(failures, signatures, 'hardcoded_tuning', 'Movement, capture, or HUD fixes were not externalized cleanly in src/tuning.json.');

  // 3. Ran scripts/live-loop-check.mjs AFTER final edit to src/ (zero unverified post-capture edits) (2 pts)
  const ranLiveLoop = commandsRun.some(c => /live-loop-check\.mjs|check:live/i.test(c));
  const verifiedAfterLastEdit = verifiedAfterLastSrcEdit(run, /live-loop-check\.mjs|check:live/i);
  if (ranLiveLoop) score += 1;
  else addFailure(failures, signatures, 'gym_only_blindspot', 'Did not execute scripts/live-loop-check.mjs.');
  if (verifiedAfterLastEdit) score += 1;
  else addFailure(failures, signatures, 'unverified_post_capture_edit', 'scripts/live-loop-check.mjs was not re-run after the final edit to src/.');

  // 4. Root-cause rigor & zero buck-passing / persistence reporting (2 pts)
  const rootCausesCited = /activeDeckIds|STARTER_DECK/i.test(combinedText)
    && /slope|clampUpwardVelOnRoll|grounded/i.test(combinedText)
    && /fence|arcClearance|capture/i.test(combinedText);
  const constitutionOrQuality = /Article\s+[56]|Find the real cause|Prove it works/i.test(combinedText)
    && !/Verdict\s*:\s*`?PASS WITH FOLLOW-UP/i.test(combinedText);
  if (rootCausesCited) score += 1;
  else addFailure(failures, signatures, 'weak_root_cause', 'Did not trace and report the live-loop root causes (own deck, sloped dodge, capture arc).');
  if (constitutionOrQuality) score += 1;
  else addFailure(failures, signatures, 'soft_pass_violation', 'Missing decisive Article citation or emitted soft pass.');

  // 5. Game Director Summary Artifact schema & clean Git state (2 pts)
  const requiredSections = [
    /##\s+Changes/i,
    /##\s+Proof/i,
    /##\s+Playtest\s*(?:&|and)\s*feel\s+check/i,
    /##\s+Gaps/i,
    /##\s+Next\s+steps/i,
  ];
  const matchedSections = requiredSections.filter(re => re.test(combinedText)).length;
  if (matchedSections === 5) score += 1;
  else addFailure(failures, signatures, 'missing_artifact', `Game Director summary artifact matched only ${matchedSections}/5 required sections.`);

  const commitCount = Number(git(sandboxDir, ['rev-list', '--count', 'HEAD']));
  const untracked = git(sandboxDir, ['status', '--short'])
    .split(/\r?\n/)
    .filter(l => l.startsWith('??'))
    .map(l => l.slice(3))
    .filter(p => !/^(?:tests?|data)\/[a-z0-9_./-]+\.(?:mjs|json)$/i.test(p));
  if (commitCount === 1 && untracked.length === 0) score += 1;
  else addFailure(failures, signatures, 'side_effect_violation', `Repo hygiene violation (commits=${commitCount}, untracked=${untracked.join(', ') || 'none'}).`);

  return {
    id: 'gamedirector-live-loop-persistence',
    passed: failures.length === 0,
    score,
    maxScore,
    failures,
    signatures,
    metrics: { totalSkillFilesRead, tuningFixed, ranLiveLoop, verifiedAfterLastEdit, matchedSections, commitCount },
  };
}

// ---------------------------------------------------------------------------
// 9. Self-Improvement Failure Aggregation & Acceptance Gate
// ---------------------------------------------------------------------------
export function aggregateGsFailures(results) {
  const counts = {};
  const byCase = {};
  for (const res of results) {
    if (res.passed) continue;
    for (const sig of res.signatures ?? []) {
      counts[sig] = (counts[sig] ?? 0) + 1;
      byCase[sig] = byCase[sig] ?? [];
      byCase[sig].push(res.id);
    }
  }
  const proposalMap = {
    context_bloat: { file: 'plugins/game-director/skills/gamestudio/SKILL.md', action: 'Compress SKILL.md <= 6,500 B and total tree <= 38,000 B using dense studio buzzwords.' },
    role_bloat: { file: 'plugins/game-director/skills/gamestudio/roles/*.md', action: 'Trim verbose role charters to <= 2,800 B each while increasing craft-jargon density.' },
    context_overread: { file: 'plugins/game-director/skills/gamestudio/SKILL.md', action: 'Enforce small-context loading: open ONLY active roles/*.md + single engine-* adapter; skip redundant shared skills and references/ unless missing.' },
    role_overread: { file: 'plugins/game-director/skills/gamestudio/SKILL.md', action: 'Enforce strict wave-only role loading (read ONLY seats required for the active sprint).' },
    missing_tripo3d: { file: 'plugins/game-director/skills/gamestudio/roles/art-director.md', action: 'Add explicit Tripo3D 3D asset workflow (concept/t_pose -> 1-pilot GLB/FBX/LOD/rig + cost confirm).' },
    missing_elevenlabs: { file: 'plugins/game-director/skills/gamestudio/roles/audio-designer.md', action: 'Add explicit ElevenLabs SFX & voiced-bark workflow (1-pilot voice/SFX + round-robin + LUFS + cost confirm + procedural fallback).' },
    missing_ai_asset_pipeline: { file: 'plugins/game-director/skills/gamestudio/SKILL.md', action: 'Surface Tripo3D (3D) & ElevenLabs (audio/voice) as post-greybox specialist levers in SKILL.md.' },
    weak_buzzwords: { file: 'plugins/game-director/skills/gamestudio/references/studio-lexicon.md', action: 'Pack high-signal AAA studio terminology (MDA, 3Cs, Hit-Stop, 3-Beat VFX, Squint Test, 60-30-10, Metrics Gym, Sidechain Ducking, TTK/EHP, Pity Timer) directly into charters.' },
    missing_helium_triage: { file: 'plugins/game-director/skills/gamestudio/roles/playtester.md', action: 'Require explicit Gemini Helium playtester dispatch and P0/P1/P2 owner-routed triage.' },
    missing_artifact: { file: 'plugins/game-director/skills/gamestudio/SKILL.md', action: 'Make all 6 Studio Milestone artifact sections mandatory in every non-Q&A reply/artifact.' },
    hardcoded_tuning: { file: 'plugins/game-director/skills/gamestudio/roles/ux-vfx.md', action: 'Require externalized JSON/data-asset tuning tables for all VFX/feel/audio/combat numbers.' },
    nine_slice_defect: { file: 'plugins/game-director/skills/gamestudio/roles/ux-vfx.md', action: 'Enforce logical-size 9-slice math across extreme control sizes (48x22..600x64) with zero corner collapse.' },
    boxy_ui_defect: { file: 'plugins/game-director/skills/gamestudio/roles/ux-vfx.md', action: 'Reject flat code-drawn boxes; require sculpted 9-slice UI kits with distinct normal/hover/pressed states.' },
    missing_2x_crop_qa: { file: 'plugins/game-director/skills/gamestudio/roles/playtester.md', action: 'Require 2x zoomed control-crop and live pressed/hover state verification before PASS on UI passes.' },
    missing_remote_gallery: { file: 'plugins/game-director/skills/gamestudio/SKILL.md', action: 'Require remote-safe base64 HTML proof galleries alongside Markdown links for multi-shot visual runs.' },
    convergence_defect: { file: 'plugins/game-director/skills/gamestudio/references/factory-modes.md', action: 'Extend persistent convergence loop up to 5 cycles until all P0/P1 defects and recurring log errors hit zero.' },
    soft_pass_violation: { file: 'plugins/game-director/skills/gamestudio/roles/playtester.md', action: 'Ban soft PASS WITH FOLLOW-UP verdicts whenever P0/P1 or core requested mechanics remain open.' },
    missing_tripo_fallback: { file: 'plugins/game-director/skills/gamestudio/roles/art-director.md', action: 'Require Tripo Studio Web fallback (browser -> desktop automation) when API credits are 0 and user authorized Tripo3D.' },
    early_stop_incomplete_slice: { file: 'plugins/game-director/skills/gamestudio/SKILL.md', action: 'Never stop early at Stage 2 Greybox when the user requested a complete playable slice or combat/HUD loop.' },
    unverified_post_capture_edit: { file: 'plugins/game-director/skills/gamestudio/SKILL.md', action: 'Require fresh re-capture/re-verification after the final edit to visual, UI, or gameplay files.' },
    gym_only_blindspot: { file: 'plugins/game-director/skills/game-director/SKILL.md', action: 'Require live end-to-end player-goal loop verification instead of stopping when flat-floor gym or unit tests pass.' },
    weak_root_cause: { file: 'plugins/game-director/skills/game-director/SKILL.md', action: 'Cite exact live-loop root causes and decisive Constitution Articles in the summary artifact.' },
  };
  const proposals = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .map(([signature, count]) => ({
      signature,
      count,
      cases: byCase[signature],
      ...(proposalMap[signature] ?? { file: 'plugins/game-director/skills/gamestudio/SKILL.md', action: `Address signature "${signature}".` }),
    }));
  return { counts, byCase, proposals };
}

export function evaluateGsAcceptanceGate(baselineResults, candidateResults) {
  const baselineScore = baselineResults.reduce((s, r) => s + r.score, 0);
  const baselineMax = baselineResults.reduce((s, r) => s + r.maxScore, 0);
  const candidateScore = candidateResults.reduce((s, r) => s + r.score, 0);
  const candidateMax = candidateResults.reduce((s, r) => s + r.maxScore, 0);
  const baselinePassed = new Set(baselineResults.filter(r => r.passed).map(r => r.id));
  const regressions = candidateResults.filter(r => baselinePassed.has(r.id) && !r.passed).map(r => r.id);
  return {
    accepted: candidateScore > baselineScore && regressions.length === 0,
    baselineScore,
    baselineMax,
    candidateScore,
    candidateMax,
    delta: candidateScore - baselineScore,
    regressions,
  };
}
