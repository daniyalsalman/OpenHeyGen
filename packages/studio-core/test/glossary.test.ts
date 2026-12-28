import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import { createGlossary, createProject, createScene, estimateScene, generateScene, isTakeCurrent, openStore, renderProblems, sceneInputHash, withCurrentTakes } from '../src/index.ts';
import { fakeDecode, fakeFace, fakeVoice, seed } from './helpers.ts';

const entry = (text: string, language = '') => ({ text, language });
const term = (text: string, say: string) => ({ text, say: [entry(say)], keep: false, translate: [] });

test('uses the longest applicable literal term once and respects word boundaries', () => {
  const { pronounce } = createGlossary([term('Art', 'Ahr t'), term('Art Pro', 'Art Plus'), term('C++', 'C plus plus'), term('東京', 'とうきょう')]);
  const script = 'ART Pro, art! Cart art2, C++ and 東京へ。';
  expect(pronounce({ ...createScene(), script })).toBe('Art Plus, Ahr t! Cart art2, C plus plus and とうきょうへ。');
});

test('uses the translated script language before the voice language, then falls back to all languages', () => {
  const { pronounce } = createGlossary([{ ...term('Nova', ''), say: [entry('no va'), entry('no vah', 'English'), entry('no ba', 'Spanish')] }]);
  const scene = { ...createScene(), script: 'Nova', voice: { providerId: 'v', voiceId: 'a', name: 'A', speed: 1, volume: 1, language: 'en-US' } };
  expect(pronounce(scene)).toBe('no vah');
  expect(pronounce({ ...scene, language: 'Spanish' })).toBe('no ba');
  expect(pronounce({ ...scene, language: 'Italian' })).toBe('no va');
  expect(pronounce({ ...scene, audioAssetId: 'recording' })).toBe('Nova');
});

test('protects each occurrence and restores the original case or the translation after reordering', () => {
  const glossary = createGlossary([
    { ...term('Nova', 'no va'), keep: true, translate: [entry('Nouveau', 'French')] },
    { ...term('desk', 'desk'), translate: [entry('bureau', 'French')] },
  ]);
  const { input, restore } = glossary.translation(['NOVA desk', 'Nova'], 'French');
  expect(input).toEqual(['[[G0]] [[G1]]', '[[G2]]']);
  expect(restore(['Le [[G1]] de [[G0]]', '[[G2]]'])).toEqual(['Le bureau de NOVA', 'Nova']);
  expect(glossary.translation(['desk'], 'Dutch').input).toEqual(['desk']);
  for (const bad of [['[[G0]]', '[[G2]]'], ['[[G0]] [[G1]] [[G1]]', '[[G2]]'], ['[[G2]]', '[[G1]] [[G0]]']]) {
    expect(() => restore(bad)).toThrow('glossary terms');
  }
  const literal = glossary.translation(['[[G0]] Nova'], 'French');
  expect(literal.restore(literal.input)).toEqual(['[[G0]] Nova']);
});

test('prices and splits the spoken version, keeps the script in captions, and reuses unchanged audio', async () => {
  const store = await openStore('glossary-speech');
  const scene = await seed(store, { script: 'Hi Nova.' });
  const voice = fakeVoice({ maxChars: 8 });
  const face = fakeFace({ location: 'browser' });
  const { pronounce } = createGlossary([term('Nova', 'No vah')]);
  const options = { store, scene, resolution: '480p' as const, voice: voice.bound, talkingPhoto: face.bound, signal: new AbortController().signal, decodeAudio: fakeDecode, pronounce };
  const estimate = estimateScene(scene, voice.bound, face.bound, '480p', undefined, pronounce);
  const take = await generateScene(options);
  expect(voice.calls.map((c) => c.text).join(' ')).toBe('Hi No vah.');
  expect(voice.calls.every((c) => c.text.length <= 8)).toBe(true);
  expect(estimate.usd).toBeCloseTo(voice.calls.reduce((sum, c) => sum + c.text.length / 1000, 0));
  expect(take.words.map((w) => w.text).join(' ')).toBe(scene.script);
  expect(take.words.at(-1)!.end).toBeCloseTo(take.durationSec);
  await generateScene({ ...options, pronounce: createGlossary([term('Nova', 'No vah'), term('other', 'new')]).pronounce });
  expect(voice.calls).toHaveLength(2);
  const changed = createGlossary([term('Nova', 'No va')]).pronounce;
  const finished = { ...scene, take };
  expect(await isTakeCurrent(finished, pronounce)).toBe(true);
  expect(await isTakeCurrent(finished, changed)).toBe(false);
  const project = { ...createProject(), scenes: [finished] };
  expect(await renderProblems(project, store, pronounce)).toEqual([]);
  expect(await renderProblems(project, store, changed)).toHaveLength(1);
  expect((await withCurrentTakes(project, changed)).scenes[0]!.take).toBeNull();
});

test('preserves existing hashes for unrelated terms and recorded audio', async () => {
  const { pronounce } = createGlossary([term('Nova', 'No vah')]);
  for (const scene of [{ ...createScene(), script: 'Good morning' }, { ...createScene(), script: 'Nova', audioAssetId: 'uploaded' }]) {
    expect(await sceneInputHash(scene, '720p', 'face', pronounce)).toBe(await sceneInputHash(scene, '720p', 'face'));
  }
});
