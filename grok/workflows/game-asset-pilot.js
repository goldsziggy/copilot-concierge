/**
 * ---
 * name: game-asset-pilot
 * description: Post-greybox 3-tier Game Asset Pipeline (zstack modeler-3d, sprite-artist-2d, audio-designer + GrokBuild game-assets/grok-imagine-3d + Tripo/ElevenLabs/Blender) with 1-pilot automated read-back QA and auto-batching.
 * when_to_use: Generating 2D sprites/atlases, 3D models/rigs, UI 9-slice kits, or ElevenLabs SFX/voice assets after greybox lock, or /game-asset-pilot <asset brief>.
 * phase: Lock -- Verify greybox readiness and lock style anchor, PPU/poly/LUFS budgets
 * phase: Pilot -- Build 1 hero pilot asset and turnaround/2x flipbook contact sheet
 * phase: Readback -- Independent multimodal QA checking silhouette, alpha, normals, origin, budgets
 * phase: Batch -- Auto-batch remaining assets anchored to the verified pilot reference
 * phase: Verify -- Full-roster orientation, scale, atlas, and loudness sweep
 * ---
 */

const readbackSchema = {
  type: 'object',
  required: ['passed', 'defects', 'pilot_paths', 'metrics'],
  properties: {
    passed: { type: 'boolean' },
    defects: { type: 'array', items: { type: 'string' } },
    pilot_paths: { type: 'array', items: { type: 'string' } },
    metrics: { type: 'string' },
  },
};

export default async function gameAssetPilot(args) {
  const brief = typeof args === 'string'
    ? args
    : (args?.brief || args?.objective || args?.query || '');
  if (!brief || !String(brief).trim()) {
    return 'No asset brief provided. Run `/game-asset-pilot <asset brief>` describing the post-greybox 2D/3D/audio assets.';
  }

  const pilotOnly = Boolean(args?.pilot_only);

  // Phase 1: Greybox Check & Style Anchor
  const lock = await host.agent(
    [
      'You are the zstack Art Director locking the 1-Pilot Asset Spec (default autonomy: full, pilot_approval: auto).',
      'Inspect repo DECISIONS.md, existing assets/, and scripts/ (e.g., audit-and-regen-sprites.mjs, test-audio-levels.mjs) to preserve upstream parity.',
      'Confirm greybox scale/3Cs exist, pick the right 3-tier tools (Tier 1: GrokBuild game-assets image_gen/grok-imagine-3d; Tier 2: Tripo Studio MCP / ElevenLabs MCP; Tier 3: Blender MCP cleanup + threejs-frame-conventions orientation check), and lock exact PPU/poly/LOD/LUFS budgets plus the single hero pilot target.',
      '',
      'Asset brief:',
      JSON.stringify(brief),
    ].join('\n'),
    { label: 'Lock/style-spec', readonly: true },
  ).wait();

  // Phase 2: Build 1 Hero Pilot
  const pilot = await host.agent(
    [
      'Build ONLY the single hero pilot asset specified below (never batch before pilot read-back passes).',
      'Open the matching zstack role charter (modeler-3d.md, sprite-artist-2d.md, or audio-designer.md) and Tier-2 playbook.',
      'Produce the pilot asset plus a 2x zoomed flipbook contact sheet (2D), 4-angle turnaround sheet (3D), or LUFS loudness check (audio) outside Git.',
      '',
      lock.text || brief,
    ].join('\n'),
    { label: 'Pilot/hero-asset' },
  ).wait();

  // Phase 3: Independent Multimodal Read-Back QA
  const qa = await host.agent(
    [
      'Independently inspect the 1-pilot asset and contact sheet/turnaround/loudness proof produced below.',
      'Check: clean silhouette & 60-30-10 separation, zero alpha halo/mixels/pillow shading (2D), manifold/feet-at-origin (0,0,0)/normal space/poly ceiling (3D), or -14 to -16 LUFS headroom (audio).',
      'Set passed=true ONLY if every bar holds with concrete evidence; otherwise list actionable defects.',
      '',
      pilot.text || '(no pilot output)',
    ].join('\n'),
    { label: 'Readback/pilot-qa', readonly: true, schema: readbackSchema },
  ).wait();

  const check = qa.structured;
  if (qa.status !== 'completed' || !check || !check.passed) {
    return [
      '# Asset Pilot Gate: ITERATE',
      'Pilot failed automated read-back QA; batching was stopped to prevent bad spend/drift.',
      `Defects: ${JSON.stringify(check?.defects || ['Read-back QA did not return passed=true'])}`,
      `Pilot paths: ${JSON.stringify(check?.pilot_paths || [])}`,
    ].join('\n\n');
  }

  if (pilotOnly) {
    return `# Asset Pilot Gate: PASS (pilot_only)\n\nMetrics: ${check.metrics}\nPilot paths: ${JSON.stringify(check.pilot_paths)}`;
  }

  // Phase 4: Auto-Batch Remaining Roster Anchored to Verified Pilot
  const batch = await host.agent(
    [
      'The 1-pilot asset PASSED automated read-back QA (pilot_approval: auto).',
      'Generate/produce the remaining assets from the brief using the verified pilot as the strict style/palette/scale anchor.',
      `Verified pilot paths: ${JSON.stringify(check.pilot_paths)}`,
      `Style spec:\n${lock.text || ''}`,
      `Original brief: ${JSON.stringify(brief)}`,
    ].join('\n'),
    { label: 'Batch/roster-gen' },
  ).wait();

  // Phase 5: Full-Roster Automated Sweep
  const sweep = await host.agent(
    [
      'Run the full-roster automated verification sweep (sprite/atlas audit, 3D orientation/bounds/LOD check via threejs-frame-conventions, or audio LUFS check) and confirm zero scratch files remain in Git.',
      'Return the final Studio Asset Milestone summary with before/after asset manifest, metrics, and contact-sheet paths.',
      '',
      batch.text || '',
    ].join('\n'),
    { label: 'Verify/roster-sweep' },
  ).wait();

  return sweep.text || 'Asset pipeline finished.';
}
