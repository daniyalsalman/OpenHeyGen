import type { Scene } from '@openheygen/contracts';
import type { Pronounce } from './glossary.ts';

export async function sha256(data: string | ArrayBuffer): Promise<string> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) => b.toString(16).padStart(2, '0')).join('');
}
export async function hashBlob(blob: Blob): Promise<string> { return sha256(await blob.arrayBuffer()); }

/** The words that are spoken, without differences nobody can hear. */
export const spokenText = (scene: Scene): string => scene.script.replace(/\r\n?/g, '\n').trim();

/**
 * Covers only what a provider receives. Layout, elements, background, volume and names are applied while drawing
 * and mixing, so changing them keeps the take. With an uploaded recording the script is captions only.
 */
export function sceneInputHash(scene: Scene, resolution: '480p' | '720p', talkingPhotoProviderId: string, pronounce: Pronounce = spokenText): Promise<string> {
  const original = spokenText(scene);
  const speech = scene.audioAssetId ? original : pronounce(scene);
  const voice = scene.audioAssetId
    ? ['recording', scene.audioAssetId]
    : ['speech', original, scene.voice?.providerId ?? null, scene.voice?.voiceId ?? null, scene.voice?.speed ?? null];
  // Keep old hashes for unchanged scripts. Only the words actually sent affect reuse.
  if (speech !== original) voice.push(speech);
  return sha256(JSON.stringify([1, voice, scene.avatarId, scene.motionPrompt.trim(), resolution, talkingPhotoProviderId]));
}

/** The scene as the source sees it. Movement directions are left out when it would ignore them, so typing some never costs a new video. */
export const seenBySource = (scene: Scene, usesMotion: boolean): Scene => (usesMotion || !scene.motionPrompt ? scene : { ...scene, motionPrompt: '' });

/** The resolution a finished take was made at, or null when the scene has changed since. */
export async function takeResolution(scene: Scene, pronounce?: Pronounce): Promise<'720p' | '480p' | null> {
  const { take } = scene;
  if (!take) return null;
  const seen = seenBySource(scene, !take.ignoresMotion);
  for (const resolution of ['720p', '480p'] as const) if (take.inputHash === await sceneInputHash(seen, resolution, take.talkingPhotoProviderId ?? '', pronounce)) return resolution;
  return null;
}
export async function isTakeCurrent(scene: Scene, pronounce?: Pronounce): Promise<boolean> { return await takeResolution(scene, pronounce) !== null; }
