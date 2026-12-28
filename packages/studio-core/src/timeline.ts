/** Pure timing maths for playback and export. */
import type { Project, TakeSegment } from '@openheygen/contracts';
import { sceneDuration } from './captions.ts';
import { isTakeCurrent } from './hash.ts';
import type { Pronounce } from './glossary.ts';

export interface Clip { sceneIndex: number; /** Seconds from the start of the scene and of the project. */ inScene: number; start: number; duration: number; segment: TakeSegment | null }
export interface Timeline { clips: Clip[]; sceneStarts: number[]; duration: number }

/** The same project with out-of-date takes removed, so old voices are never shown as finished. */
export async function withCurrentTakes(project: Project, pronounce?: Pronounce): Promise<Project> {
  const scenes = await Promise.all(project.scenes.map(async (s) => (!s.take || await isTakeCurrent(s, pronounce) ? s : { ...s, take: null })));
  return { ...project, scenes };
}

export function buildTimeline(project: Project): Timeline {
  const clips: Clip[] = []; const sceneStarts: number[] = [];
  let at = 0;
  project.scenes.forEach((scene, sceneIndex) => {
    sceneStarts.push(at);
    const length = sceneDuration(scene);
    let inScene = 0;
    for (const segment of scene.take?.segments ?? []) {
      clips.push({ sceneIndex, inScene, start: at + inScene, duration: segment.durationSec, segment });
      inScene += segment.durationSec;
    }
    if (!scene.take?.segments.length) clips.push({ sceneIndex, inScene: 0, start: at, duration: length, segment: null });
    at += length;
  });
  return { clips, sceneStarts, duration: at };
}
export function clipIndexAt({ clips }: Timeline, time: number): number { return Math.max(0, clips.findLastIndex((c) => c.start <= time)); }

/** Stretches with speech, joined across short pauses. Music is lowered during these and returns between them. */
export function speechRanges(project: Project, joinGap = 1.2): Array<{ start: number; end: number }> {
  const { sceneStarts } = buildTimeline(project);
  const ranges: Array<{ start: number; end: number }> = [];
  project.scenes.forEach((scene, i) => {
    if (!scene.take) return;
    const words = scene.take.words.length ? scene.take.words : [{ start: 0, end: scene.take.durationSec }];
    for (const w of words) {
      const start = sceneStarts[i]! + w.start; const end = sceneStarts[i]! + w.end; const last = ranges.at(-1);
      if (last && start - last.end < joinGap) last.end = Math.max(last.end, end); else ranges.push({ start, end });
    }
  });
  return ranges;
}
