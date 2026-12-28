import { ProviderError, type Avatar, type ProviderAdapter, type SceneTake } from '@openheygen/contracts';
import { createGlossary, createProject, createScene, sceneInputHash, type BoundProvider } from '@openheygen/studio-core';
import { describe, expect, it } from 'vitest';
import { costLabel, describeCost, planScenes, runScenes, totalCost, type RowStatus, type ScenePlan } from './generate.ts';

const manifest = (id: string, location: 'browser' | 'remote') => ({ id, name: id, tagline: '', location, stages: [], credentials: [], dataSent: '', worksInBrowser: true });
const bind = (adapter: Partial<ProviderAdapter>): BoundProvider => ({ adapter: adapter as ProviderAdapter, credentials: {} });
const voice = bind({ manifest: manifest('v', 'remote'), voice: { maxChars: 1000, listVoices: async () => [], speak: async () => { throw new Error('not used'); }, estimate: () => ({ usd: 0.02, note: '' }) } });
const face = bind({ manifest: manifest('f', 'browser') });
const avatars: Avatar[] = [{ id: 'a', name: 'A', photoAssetId: 'p', consent: { basis: 'synthetic', attestedAt: 1 }, createdAt: 1 }];
const take = (inputHash: string): SceneTake => ({ inputHash, segments: [], words: [], durationSec: 1, createdAt: 1, talkingPhotoProviderId: 'f' });
const scene = (script: string) => ({ ...createScene(), script, avatarId: 'a', voice: { providerId: 'v', voiceId: '1', name: 'One', speed: 1, volume: 1 } });
const input = (scenes: ReturnType<typeof scene>[], over = {}) => ({ project: { ...createProject(), scenes }, avatars, resolution: '720p' as const, face, voiceFor: () => voice, ...over });

describe('planScenes', () => {
  it('refreshes only the scene whose pronunciation changed', async () => {
    const scenes = [scene('Nova'), scene('Hello')];
    for (const s of scenes) s.take = take(await sceneInputHash(s, '720p', 'f'));
    const { pronounce } = createGlossary([{ text: 'Nova', say: [{ language: '', text: 'no vah' }], keep: false, translate: [] }]);
    const plans = await planScenes(input(scenes, { pronounce }));
    expect(plans.map((p) => p.state)).toEqual(['needed', 'ready']);
    expect(plans[0]!.pronounce).toBe(pronounce);
  });

  it('keeps current scenes, prices changed ones and blocks broken ones', async () => {
    const done = scene('Done.'); done.take = take(await sceneInputHash(done, '720p', 'f'));
    const changed = { ...scene('New words.'), take: done.take }; const empty = scene(' ');
    const plans = await planScenes(input([done, changed, empty]));
    expect(plans.map((p) => p.state)).toEqual(['ready', 'needed', 'blocked']);
    expect(plans[1]!.estimate!.usd).toBeCloseTo(0.02); expect(plans[2]!.problems.map((p) => p.code)).toEqual(['no-script']);
  });
  it('keeps the existing take when a word cue moves and generates only changed speech', async () => {
    const first = scene('Walk to the river.');
    const second = scene('Cross the red bridge.');
    const request = input([first, second]);
    const render = async () => {
      const jobs = (await planScenes(request)).filter((p) => p.state === 'needed');
      const calls: number[] = [];
      await runScenes(jobs, {
        signal: new AbortController().signal, face,
        generate: async ({ scene, index }) => {
          calls.push(index);
          return take(await sceneInputHash(scene, '720p', 'f'));
        },
        onTake: ({ scene }, result) => { scene.take = result; },
        onRow: (_, row) => { if (row.kind === 'failed') throw new Error(row.message); },
      });
      return calls;
    };
    expect(await render()).toEqual([0, 1]);
    const original = first.take;
    first.elements = [{
      id: 'pin', name: 'Pin', type: 'shape', shape: 'circle', color: '#000000',
      x: 0, y: 0, w: 0.2, h: 0.2, from: 0.3, to: 1, cue: { start: 1, end: 2 },
    }];
    expect(await render()).toEqual([]);
    first.elements[0]!.cue = { start: 2, end: null };
    second.script = 'Cross the blue bridge.';
    expect(await render()).toEqual([1]);
    expect(first.take).toBe(original);
    expect(await render()).toEqual([]);
  });
  it('prices making a finished scene again only when an AI source did the work', async () => {
    const done = scene('Done.'); done.take = take(await sceneInputHash(done, '720p', 'f'));
    const recorded = { ...done, audioAssetId: 'r' }; recorded.take = take(await sceneInputHash(recorded, '720p', 'f'));
    const plans = await planScenes(input([done, recorded])); expect(plans.map((p) => p.state)).toEqual(['ready', 'ready']);
    expect(plans[0]!.estimate?.usd).toBeCloseTo(0.02); expect(plans[1]!.estimate).toBeNull();
    expect((await planScenes(input([done], { voiceFor: () => null })))[0]).toMatchObject({ state: 'ready', estimate: null });
  });
  it('does not call a finished scene ready when an export would refuse it', async () => {
    const done = scene('Done.'); done.take = take(await sceneInputHash(done, '720p', 'f'));
    expect((await planScenes(input([done], { avatars: [] })))[0]).toMatchObject({ state: 'blocked', problems: [{ code: 'no-avatar' }] });
    const recorded = { ...done, audioAssetId: 'r' }; recorded.take = take(await sceneInputHash(recorded, '720p', 'f')); const file = { id: 'r', kind: 'audio', name: 'r', blob: new Blob(), createdAt: 1 };
    expect((await planScenes(input([recorded], { assets: [file] })))[0]).toMatchObject({ state: 'blocked', problems: [{ code: 'no-recording-consent' }] });
    expect((await planScenes(input([recorded], { assets: [{ ...file, consent: { basis: 'self', attestedAt: 1 } }] })))[0]!.state).toBe('ready');
  });
  it('blocks a scene whose sources are not set up, but not a finished one', async () => {
    const done = scene('Done.'); done.take = take(await sceneInputHash(done, '720p', 'f'));
    const plans = await planScenes(input([done, scene('Hi.')], { voiceFor: () => null }));
    expect(plans.map((p) => p.state)).toEqual(['ready', 'blocked']); expect(plans[1]!.problems[0]!.code).toBe('no-voice-provider');
    expect((await planScenes(input([scene('Hi.')], { face: null })))[0]!.problems.map((p) => p.code)).toEqual(['no-animation-provider']);
  });
});

describe('cost text', () => {
  it('never shows an unknown cost as zero', () => {
    const known = { usd: 0.5, note: '' }; const unknown = { usd: null, note: '' };
    expect(describeCost(totalCost([known, unknown]), 2)).toBe('about $0.50 plus 1 scene with unknown cost');
    expect(describeCost(totalCost([unknown]), 1)).toBe('unknown'); expect(costLabel(unknown)).toBe('Cost unknown'); expect(costLabel({ usd: 0.001, note: '' })).toBe('Under $0.01');
  });
});

describe('runScenes', () => {
  const plans = ['1', '2', '3'].map((id, index): ScenePlan => ({ scene: { ...scene('x'), id }, index, state: 'needed', problems: [], voice, estimate: null }));
  const run = async (generate: (id: string, abort: () => void) => Promise<SceneTake>) => {
    const rows: Record<string, RowStatus> = {}; const takes: string[] = []; const job = new AbortController();
    await runScenes(plans, { signal: job.signal, face, generate: (p) => generate(p.scene.id, () => job.abort()), onRow: (id, s) => { rows[id] = s; }, onTake: (p) => takes.push(p.scene.id) });
    return { kinds: Object.values(rows).map((r) => r.kind), rows, takes };
  };
  it('carries on after one scene fails, and shows the provider message', async () => {
    const r = await run(async (id) => { if (id === '2') throw new ProviderError('v', 'rate-limit', 'Too many requests.', 12.2); return take(id); });
    expect(r.kinds).toEqual(['done', 'failed', 'done']); expect(r.rows['2']).toEqual({ kind: 'failed', message: 'Too many requests.' }); expect(r.takes).toEqual(['1', '3']);
  });
  it('stops when the key or balance is the problem', async () => {
    const calls: string[] = []; const r = await run(async (id) => { calls.push(id); throw new ProviderError('v', 'balance', 'Add credit.'); });
    expect(calls).toEqual(['1']); expect(r.kinds).toEqual(['failed', 'stopped', 'stopped']);
  });
  it('marks work that may already be paid for', async () => {
    const r = await run(async (id) => { if (id === '1') throw new ProviderError('v', 'unconfirmed', 'It may be charged.'); return take(id); });
    expect(r.rows['1']).toEqual({ kind: 'failed', message: 'It may be charged.', unconfirmed: true });
  });
  it('stops on cancel and keeps what was finished', async () => {
    const r = await run(async (id, abort) => { if (id === '2') { abort(); throw new Error('aborted'); } return take(id); });
    expect(r.kinds).toEqual(['done', 'cancelled', 'stopped']); expect(r.rows['2']).toMatchObject({ message: expect.stringMatching(/^Cancelled. v may still charge/) as string }); expect(r.takes).toEqual(['1']);
  });
});
