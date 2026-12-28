import type { Avatar, TextElement } from '@openheygen/contracts';
import { describe, expect, it } from 'vitest';
import { availableStarters, starters } from '../avatars/starters.ts';
import { draftProject } from '../common/projects.ts';
import { movePanel, panel, splitPanel, storyboard } from '../common/storyboard.ts';
import { readDraft } from '../common/tab-draft.ts';
import { reviewedCopy, translationLines } from '../translate/copy.ts';

describe('storyboard', () => {
  it('respects blank lines, supports sentence boundaries in other scripts and keeps repeated sentences distinct', () => {
    const brief = 'Go home. Go home.\r\n\r\n今日は。明日は？';
    expect(storyboard(brief, 'paragraph')).toEqual(['Go home. Go home.', '今日は。明日は？']);
    const items = storyboard(brief, 'sentence').map(panel);
    expect(items.map((p) => p.text)).toEqual(['Go home.', 'Go home.', '今日は。', '明日は？']);
    expect(new Set(items.map((p) => p.id)).size).toBe(4);
  });
  it('auto-splits long paragraphs without dropping punctuation or merging scenes', () => {
    const long = 'By the sea '.repeat(12).trim() + '.';
    expect(storyboard(long + ' Another day.\n\n...\n\nStop.', 'auto'))
      .toEqual([long, 'Another day.', '...', 'Stop.']);
    expect(storyboard(' \n', 'auto')).toEqual([]);
  });
  it('only splits at a usable cursor and leaves the previous list intact for undo', () => {
    const items = [panel('Left.  Right.'), panel('Last.')];
    expect(splitPanel(items, 0, 0)).toBe(items);
    expect(splitPanel(items, 0, 13)).toBe(items);
    const result = splitPanel(items, 0, 6);
    expect(result.map((s) => s.text)).toEqual(['Left.', 'Right.', 'Last.']);
    expect(result[0]!.id).toBe(items[0]!.id);
    expect(result[1]!.id).not.toBe(items[0]!.id);
    expect(items[0]!.text).toBe('Left.  Right.');
    expect(movePanel(result, 0, -1)).toBe(result);
    expect(movePanel(result, 2, 1)).toBe(result);
    expect(movePanel(result, 0, 1)).toEqual([result[1], result[0], result[2]]);
  });
});

describe('tab drafts', () => {
  const initial = { text: '', seconds: 30, scenes: [] as string[] };
  const valid = (d: typeof initial) => [15, 30].includes(d.seconds) && d.scenes.every((s) => typeof s === 'string');
  it('only hydrates declared fields and keeps the original defaults intact', () => {
    const draft = { text: 'A walk.', seconds: 15, scenes: ['Start here.'] };
    expect(readDraft({ ...draft, unknown: 'old setting' }, initial, valid)).toEqual(draft);
    expect(initial.scenes).toEqual([]);
    expect(initial.text).toBe('');
  });
  it('discards incompatible fields, unsupported options and malformed nested values', () => {
    for (const input of [null, {}, 'bad', { ...initial, text: 0 }, { ...initial, scenes: {} }, { ...initial, scenes: [null] }, { ...initial, seconds: 88 }]) {
      expect(readDraft(input, initial, valid)).toBe(initial);
    }
  });
});

describe('reviewed translations', () => {
  const layer: TextElement = {
    type: 'text', name: 'Note', id: 'note', text: 'Hello', size: 42, weight: 600, color: '#222222', align: 'left',
    x: 0.1, y: 0.2, w: 0.4, h: 0.1, from: 0.1, to: 0.8, cue: { start: 0, end: 1 },
  };
  const example = () => {
    const project = draftProject({ title: 'Field notes', scripts: ['Hello there.', '   '] });
    project.scenes[0]!.elements = [structuredClone(layer)];
    project.scenes[1]!.elements = [{ ...layer, id: 'other', text: 'Sunrise', cue: { start: null, end: null } }];
    return project;
  };
  it('keeps source order, includes text-only scenes and updates only a fresh copy', () => {
    const project = example();
    const before = structuredClone(project);
    const lines = translationLines(project, true);
    expect(lines.map((l) => l.text)).toEqual(['Hello there.', 'Hello', 'Sunrise']);
    const copy = reviewedCopy(project, 'French', lines, ['Bonjour.', ' Salut ', 'Aube'], null);
    expect(copy.id).not.toBe(project.id);
    expect(copy.title).toBe('Field notes (French)');
    expect(copy.scenes[0]!.language).toBe('French');
    expect(copy.scenes[0]!.id).not.toBe(project.scenes[0]!.id);
    expect(copy.scenes[0]!.elements[0]!.id).not.toBe('note');
    expect(copy.scenes[0]!.elements[0]).toMatchObject({ text: 'Salut', cue: { start: 'missing', end: 'missing' }, from: 0.1, to: 0.8 });
    expect(copy.scenes[1]!.elements[0]).toMatchObject({ text: 'Aube', cue: { start: null, end: null } });
    expect(project).toEqual(before);
  });
  it('links copied notes to the new scene and leaves the originals alone', () => {
    const project = example();
    const note = { id: 'reminder', sceneId: project.scenes[1]!.id, text: 'Check the title', createdAt: 1, done: true };
    project.notes = [note];
    const copy = reviewedCopy(project, 'French', translationLines(project, false), ['Bonjour.'], null);
    expect(copy.notes?.[0]).toMatchObject({ text: note.text, sceneId: copy.scenes[1]!.id, done: true });
    expect(copy.notes?.[0]?.id).not.toBe(note.id);
    expect(note.sceneId).toBe(project.scenes[1]!.id);
  });
  it('leaves on-screen text alone when excluded and rejects empty or partial reviews', () => {
    const project = example();
    const lines = translationLines(project, false);
    expect(lines).toHaveLength(1);
    for (const values of [[], ['  '], ['A', 'B']]) expect(() => reviewedCopy(project, 'French', lines, values, null)).toThrow(/Finish every/);
    const copy = reviewedCopy(project, 'French', lines, ['Bonjour.'], null);
    expect(copy.scenes[0]!.elements[0]).toMatchObject({ text: 'Hello' });
  });
});

it('keeps starter choices available until the corresponding portrait is saved, even with duplicate names', () => {
  const first = starters[0];
  const existing: Avatar = { id: 'one', name: first.name, photoAssetId: 'one', createdAt: 1, consent: { basis: 'synthetic', attestedAt: 1 } };
  expect(availableStarters([existing])).toEqual(starters);
  expect(availableStarters([{ ...existing, name: 'Custom', starterId: first.id }])).toEqual(starters.slice(1));
  expect(availableStarters([])).toEqual(starters);
});
