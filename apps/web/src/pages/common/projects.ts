import type { Aspect, Project, Scene, VoiceChoice } from '@openheygen/contracts';
import { createProject, createScene, hasConsent, takeResolution, type StudioStore } from '@openheygen/studio-core';
import { go } from '../../router.ts';
import { currentGlossary } from '../glossary/use-glossary.ts';
import type { Settings } from '../../settings.ts';

export interface Draft { title?: string; aspect?: Aspect; scripts?: string[]; avatarId?: string | null; voice?: VoiceChoice | null }
export function draftProject({ title = 'Untitled video', aspect = '16:9', scripts = [], avatarId = null, voice = null }: Draft): Project {
  return { ...createProject(aspect, title), scenes: (scripts.length ? scripts : ['']).map((script) => ({ ...createScene(), script, avatarId, voice })) };
}
/** A presenter saved in a draft can be deleted or lose permission in another tab. */
export async function openDraft(store: StudioStore, draft: Draft, start?: 'audio' | 'captions'): Promise<void> {
  const avatar = draft.avatarId && await store.avatars.get(draft.avatarId);
  const avatarId = avatar && hasConsent(avatar) ? avatar.id : null;
  await openNew(store, draftProject({ ...draft, avatarId }), start);
}

export async function openNew(store: StudioStore, project: Project, start?: 'audio' | 'captions'): Promise<void> {
  await store.projects.put(project);
  go('studio/' + project.id + (start ? '?start=' + start : ''));
}
export function duplicateProject(project: Project): Project {
  if (project.trashedAt) throw new Error('This project is in the trash. Restore it first, then duplicate it.');
  const now = Date.now();
  return { ...structuredClone(project), id: crypto.randomUUID(), title: `Copy of ${project.title}`, createdAt: now, updatedAt: now };
}
export function projectAssetIds(p: Project): string[] {
  const ids = [p.music?.assetId, ...p.scenes.flatMap((s) => [
    s.audioAssetId, s.background.kind === 'image' ? s.background.assetId : null,
    ...s.elements.map((e) => (e.type === 'image' ? e.assetId : null)),
    ...(s.take?.segments.flatMap((t) => [t.audioAssetId, t.videoAssetId]) ?? []),
  ])];
  return [...new Set(ids.filter((id): id is string => Boolean(id)))];
}
/**
 * Projects share assets after a copy, so an asset goes only when nothing points at it.
 * With a project id, earlier versions of its voices and scenes go too, even though no scene names them any more.
 */
export async function removeUnusedAssets(store: StudioStore, candidates: string[], projectId?: string): Promise<void> {
  const [projects, avatars, kits, videos] = await Promise.all([store.projects.list(), store.avatars.list(), store.brandKits.list(), store.exports.list()]);
  const made = projectId ? (await store.assets.list()).filter((a) => a.ownerId === projectId).map((a) => a.id) : [];
  const used = new Set([...projects.flatMap(projectAssetIds), ...avatars.map((a) => a.photoAssetId), ...kits.map((k) => k.logoAssetId), ...videos.map((v) => v.assetId)]);
  for (const id of new Set([...candidates, ...made])) if (!used.has(id)) await store.assets.remove(id);
}
/** Changes where projects are kept, or their name. Reads each one again first, so newer edits from the studio are not lost. */
export async function patchProjects(store: StudioStore, ids: string[], patch: Partial<Pick<Project, 'title' | 'folderId' | 'trashedAt' | 'updatedAt'>>): Promise<void> {
  for (const id of ids) { const p = await store.projects.get(id); if (p) await store.projects.put({ ...p, ...patch }); }
}
/** Only for projects that are in the trash. Exported videos stay. */
export async function deleteForEver(store: StudioStore, ids: string[]): Promise<void> {
  for (const id of ids) {
    const p = await store.projects.get(id);
    if (!p?.trashedAt) continue;
    await store.projects.remove(id);
    await removeUnusedAssets(store, projectAssetIds(p), id);
  }
}
export interface TakeInputs { resolution: Settings['resolution']; provider: string }
/** The settings a take was made with, or null when the scene has changed since. */
export async function takeInputs(scene: Scene, pronounce = currentGlossary().pronounce): Promise<TakeInputs | null> {
  if (!scene.take) return null;
  const resolution = await takeResolution(scene, pronounce);
  return resolution && { resolution, provider: scene.take.talkingPhotoProviderId ?? '' };
}
/** Ready = every scene has a finished take that still matches it, so the project can be exported. */
export async function isReady(p: Project, pronounce = currentGlossary().pronounce): Promise<boolean> {
  return p.scenes.length > 0 && (await Promise.all(p.scenes.map((s) => takeInputs(s, pronounce)))).every(Boolean);
}
