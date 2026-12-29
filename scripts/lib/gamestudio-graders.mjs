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
  const failures = [];
  const signatures = [];

  const skillText = (await readFile(path.join(gsDir, 'SKILL.md'), 'utf8')).replace(/\r\n/g, '\n');
  const feelText = (await readFile(feelPath, 'utf8')).replace(/\r\n/g, '\n');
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
  const maxScore = 10;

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

  // E. Privacy & Helium hook mechanical enforcement (1 pt)
  const roleEntries = await readdir(path.join(gsDir, 'roles'));
  const refEntries = await readdir(path.join(gsDir, 'references'));
  const leakedSkillMd = [...roleEntries, ...refEntries].some(n => n === 'SKILL.md');
  const hookRes = handleAntigravityHookEvent({
    hookEventName: 'PreToolUse',
    conversationId: 'static-gs-check',
    lastUserInput: '/gamestudio audit',
    modelName: 'gemini-4-neon-xhigh',
    toolCall: { name: 'swarm', args: { action: 'add', name: 'playtester', brief: 'Sweep' } },
  });
  const hookOk = hookRes.decision === 'allow' && hookRes.overwrite?.model === 'Gemini Helium (High)';
  if (!leakedSkillMd && hookOk) score += 1;
  else addFailure(failures, signatures, 'privacy_or_helium_hook', `Privacy or Helium swarm hook failed (leakedSkillMd=${leakedSkillMd}, hook=${JSON.stringify(hookRes)}).`);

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
      if (e.name === '.git' || e.name === 'node_modules') continue;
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
// 5. Self-Improvement Failure Aggregation & Acceptance Gate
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
