#!/usr/bin/env node
/**
 * tools/topic-radar/radar-ingest.mjs
 *
 * Deterministic ingestion gate for Agent-discovered topic candidates.
 * Replaces prose-only instructions asking the Agent to hand-edit `.radar-state.json`.
 * Every candidate MUST pass `enforcePlatformTitleLimits`, `runSixGates`, and
 * `applyNarrativeRotationLock` before atomic persistence.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { applyNarrativeRotationLock, enforcePlatformTitleLimits, runSixGates } from './gates.mjs';
import {
  DEFAULT_STATE_FILE,
  getRecentNarrativeTypes,
  loadRadarState,
  mergeAndSaveRadarState,
} from './radar.mjs';

export function ingestAgentCandidates(
  rawCandidates,
  { stateFile = DEFAULT_STATE_FILE, wbRoot, now = new Date() } = {},
) {
  const list = Array.isArray(rawCandidates) ? rawCandidates : [];
  const state = loadRadarState(stateFile);
  const recentNarratives = getRecentNarrativeTypes(wbRoot, 2);
  const existingRecords = [
    ...(Array.isArray(state.promotedFingerprints) ? state.promotedFingerprints : []),
    ...(Array.isArray(state.candidates) ? state.candidates : []),
  ];

  const accepted = [];
  const rejected = [];

  for (const raw of list) {
    if (!raw || typeof raw !== 'object') {
      rejected.push({ id: '', reason: 'invalid_candidate_object' });
      continue;
    }
    const cand = { ...raw };
    const titleCheck = enforcePlatformTitleLimits(cand);
    if (titleCheck.ok) {
      cand.platformTitles = titleCheck.platformTitles;
      cand.xiaohongshuBrandProtected = titleCheck.xiaohongshuBrandProtected;
    }
    const gateRes = runSixGates(cand, { existingRecords, recentNarratives, now });
    if (!gateRes.ok) {
      rejected.push({
        id: cand.id || cand.title || '(unnamed)',
        failedGate: gateRes.failedGate || 'six_gates',
        reason: gateRes.reason || 'failed six gates',
      });
      continue;
    }
    const finalCand = gateRes.candidate || cand;
    accepted.push(finalCand);
    existingRecords.push(finalCand);
  }

  const rotated = applyNarrativeRotationLock(accepted, recentNarratives);
  const nextState = mergeAndSaveRadarState(stateFile, (prev) => ({
    ...prev,
    lastRunAt: now.toISOString(),
    candidates: rotated,
  }));

  return {
    ok: true,
    inputCount: list.length,
    acceptedCount: rotated.length,
    rejectedCount: rejected.length,
    rejected,
    stateFile,
    totalStored: nextState.candidates.length,
  };
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const inputIdx = process.argv.indexOf('--input');
  const inputPath = inputIdx >= 0 ? process.argv[inputIdx + 1] : '';
  const stateIdx = process.argv.indexOf('--state');
  const stateFile = stateIdx >= 0 ? path.resolve(process.argv[stateIdx + 1]) : DEFAULT_STATE_FILE;

  if (!inputPath || !fs.existsSync(inputPath)) {
    console.error('用法：node tools/topic-radar/radar-ingest.mjs --input <candidates.json> [--state <state.json>]');
    process.exit(2);
  }
  const parsed = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
  const candidates = Array.isArray(parsed) ? parsed : parsed?.candidates || [];
  const res = ingestAgentCandidates(candidates, { stateFile });
  console.log(JSON.stringify(res, null, 2));
}
