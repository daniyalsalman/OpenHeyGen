/** Decides which scenes need work and runs them one at a time. No React in here. */
import { ProviderError, type Asset, type Avatar, type Estimate, type Progress, type Project, type Scene, type SceneTake } from '@openheygen/contracts';
import { estimateScene, sceneInputHash, sceneProblems, seenBySource, usesMotion, type BoundProvider, type SceneProblem, type Pronounce } from '@openheygen/studio-core';

export type Resolution = '480p' | '720p';
export interface ScenePlan {
  pronounce?: Pronounce;
  scene: Scene; index: number; state: 'ready' | 'needed' | 'blocked';
  problems: SceneProblem[]; voice: BoundProvider | null; estimate: Estimate | null;
}
export interface PlanInput {
  pronounce?: Pronounce;
  project: Project; avatars: Avatar[]; resolution: Resolution; face: BoundProvider | null;
  /** Stored files, so recordings can be checked. */
  assets?: Asset[] | undefined;
  /** The chosen voice source, or null when it is not the one this scene's voice came from. A script never goes to a source nobody chose. */
  voiceFor(scene: Scene): BoundProvider | null;
}

/** Everything that stops a scene, including missing AI sources. */
export function problemsFor(scene: Scene, avatars: Avatar[], voice: BoundProvider | null, face: BoundProvider | null, assets?: Asset[]): SceneProblem[] {
  const found = [...sceneProblems(scene, avatars, assets)];
  const add = (code: SceneProblem['code'], message: string) => { if (!found.some((p) => p.code === code)) found.push({ code, message }); };
  if (!scene.audioAssetId && scene.voice && !voice) add('no-voice-provider', `The voice "${scene.voice.name}" is not from your chosen voice source. Pick another voice, or change the source.`);
  if (!face) add('no-animation-provider', 'No AI source is set up to animate the photo.');
  return found;
}

export async function planScenes({ project, avatars, resolution, face, voiceFor, assets, pronounce }: PlanInput): Promise<ScenePlan[]> {
  return Promise.all(project.scenes.map(async (scene, index): Promise<ScenePlan> => {
    const input = pronounce ? { pronounce } : {};
    const voice = scene.audioAssetId ? null : voiceFor(scene);
    const problems = problemsFor(scene, avatars, voice, face, assets);
    const length = scene.audioAssetId ? assets?.find((a) => a.id === scene.audioAssetId)?.durationSec : undefined;
    // These also stop an export, so a finished scene is not ready while one is open.
    const unusable = problems.some((p) => p.code === 'no-avatar' || p.code === 'no-consent' || p.code === 'no-recording-consent');
    if (!unusable && scene.take && face && scene.take.inputHash === await sceneInputHash(seenBySource(scene, usesMotion(face)), resolution, face.adapter.manifest.id, pronounce)) {
      // Finished even if its voice source was disconnected since. The estimate is for making it again, null when that is not possible.
      const redo = !problems.length && (voice || face.adapter.manifest.location !== 'browser');
      return { ...input, scene, index, state: 'ready', problems: [], voice, estimate: redo ? estimateScene(scene, voice, face, resolution, length, pronounce) : null };
    }
    if (problems.length || !face) return { ...input, scene, index, state: 'blocked', problems, voice, estimate: null };
    return { ...input, scene, index, state: 'needed', problems, voice, estimate: estimateScene(scene, voice, face, resolution, length, pronounce) };
  }));
}

export interface CostTotal { usd: number; unknown: number }
export const totalCost = (estimates: Array<Estimate | null>): CostTotal =>
  estimates.reduce<CostTotal>((t, e) => (e?.usd == null ? { ...t, unknown: t.unknown + 1 } : { ...t, usd: t.usd + e.usd }), { usd: 0, unknown: 0 });
export function money(usd: number): string { return usd === 0 ? 'free' : usd < 0.01 ? 'under $0.01' : `about $${usd.toFixed(2)}`; }
export function describeCost({ usd, unknown }: CostTotal, count: number): string {
  if (unknown === 0) return money(usd);
  if (unknown === count) return 'unknown';
  return `${money(usd)} plus ${unknown} ${unknown === 1 ? 'scene' : 'scenes'} with unknown cost`;
}
export const describeEstimate = (e: Estimate): string => (e.usd === null ? 'unknown' : money(e.usd));
/** For use on its own, without the word cost before it. */
export const costLabel = (e: Estimate | null): string => { if (!e || e.usd === null) return 'Cost unknown'; const m = money(e.usd); return m.charAt(0).toUpperCase() + m.slice(1); };

export type RowStatus =
  | { kind: 'waiting' } | { kind: 'running'; step: string; fraction?: number } | { kind: 'done' }
  | { kind: 'failed'; message: string; /** It may already be paid for, so sending it again needs a yes. */ unconfirmed?: boolean }
  /** Was running when the user cancelled. */ | { kind: 'cancelled'; message: string }
  /** Never started. */ | { kind: 'stopped' };

export function errorMessage(e: unknown): string {
  return e instanceof Error && e.message ? e.message : 'Something went wrong. Try again.';
}
/** The online sources a scene uses. Work already sent to them may be charged, whatever happens next. */
export function chargedBy(plan: ScenePlan, face: BoundProvider | null): string[] {
  return [...new Set([plan.voice, face].flatMap((p) => (p?.adapter.manifest.location === 'remote' ? [p.adapter.manifest.name] : [])))];
}
export const cancelNote = (names: string[]): string => (names.length ? `Cancelled. ${names.join(' and ')} may still charge you for work already sent. Finished parts are kept.` : 'Cancelled. Finished parts are kept.');
/** These fail the same way for every scene, so stop instead of repeating the error. */
const isFatal = (e: unknown) => e instanceof ProviderError && (e.code === 'auth' || e.code === 'balance');

export async function runScenes(plans: ScenePlan[], options: {
  signal: AbortSignal; face: BoundProvider | null;
  generate(plan: ScenePlan, onProgress: (p: Progress & { step: string }) => void): Promise<SceneTake>;
  onRow(sceneId: string, status: RowStatus): void;
  onTake(plan: ScenePlan, take: SceneTake): void;
}): Promise<void> {
  const { signal, generate, onRow, onTake, face } = options;
  let stop = false;
  for (const { scene } of plans) onRow(scene.id, { kind: 'waiting' });
  for (const plan of plans) {
    const id = plan.scene.id;
    if (stop || signal.aborted) { onRow(id, { kind: 'stopped' }); continue; }
    onRow(id, { kind: 'running', step: 'Starting' });
    try {
      const take = await generate(plan, (p) => {
        if (!signal.aborted) onRow(id, { kind: 'running', step: p.note ? `${p.step}: ${p.note}` : p.step, ...(p.fraction === undefined ? {} : { fraction: p.fraction }) });
      });
      onTake(plan, take); onRow(id, { kind: 'done' });
    } catch (e) {
      if (signal.aborted || (e instanceof ProviderError && e.code === 'cancelled')) { stop = true; onRow(id, { kind: 'cancelled', message: cancelNote(chargedBy(plan, face)) }); }
      else { stop = isFatal(e); onRow(id, { kind: 'failed', message: errorMessage(e), ...(e instanceof ProviderError && e.code === 'unconfirmed' ? { unconfirmed: true } : {}) }); }
    }
  }
}
