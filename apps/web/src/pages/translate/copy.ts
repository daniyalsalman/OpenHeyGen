import type { Project, VoiceChoice } from '@openheygen/contracts';
import { createScene, layerForScript } from '@openheygen/studio-core';

export interface TranslationLine { scene: number; layer?: number; name: string; text: string }

/** Scene and layer order are fixed for the review. Provider input and reviewed output use this same order. */
export function translationLines(project: Project, includeLayers: boolean): TranslationLine[] {
  const lines: TranslationLine[] = [];
  project.scenes.forEach((scene, index) => {
    if (scene.script.trim()) lines.push({ scene: index, name: 'Script', text: scene.script });
    if (includeLayers) scene.elements.forEach((el, layer) => {
      if (el.type === 'text' && el.text.trim()) lines.push({ scene: index, layer, name: el.name || 'Text', text: el.text });
    });
  });
  return lines;
}

/** Copy only reviewed strings. New IDs, no recordings or generated speech. */
export function translatedCopy(project: Project, language: string, texts: Record<string, string>, voice: VoiceChoice | null): Project {
  const now = Date.now();
  const copy: Project = {
    ...structuredClone(project), id: crypto.randomUUID(), title: project.title + ' (' + language + ')', createdAt: now, updatedAt: now,
    scenes: project.scenes.map((s) => {
      const scene = createScene(s);
      const script = Object.hasOwn(texts, s.id) ? texts[s.id]! : s.script;
      scene.elements = scene.elements.map((layer) => layerForScript(layer, s.script, script));
      return {
        ...scene, script, language, voice: voice ? { ...voice, speed: s.voice?.speed ?? voice.speed, volume: s.voice?.volume ?? voice.volume } : scene.voice,
        audioAssetId: null, take: null,
      };
    }),
  };
  if (project.notes?.length) {
    const ids = new Map(project.scenes.map((s, i) => [s.id, copy.scenes[i]!.id]));
    copy.notes = project.notes.flatMap((note) => {
      const sceneId = ids.get(note.sceneId);
      return sceneId ? [{ ...note, sceneId, id: crypto.randomUUID() }] : [];
    });
  }
  return copy;
}

export function reviewedCopy(project: Project, language: string, lines: TranslationLine[], values: string[], voice: VoiceChoice | null): Project {
  if (lines.length !== values.length || !lines.length || values.some((s) => !s.trim())) throw new Error('Finish every translation before creating a copy.');
  const scripts = Object.fromEntries(lines.flatMap(({ scene, layer }, i) =>
    layer === undefined ? [[project.scenes[scene]!.id, values[i]!.trim()]] : []));
  const copy = translatedCopy(project, language, scripts, voice);
  lines.forEach(({ scene, layer }, i) => {
    if (layer === undefined) return;
    const el = copy.scenes[scene]?.elements[layer];
    if (el?.type === 'text') el.text = values[i]!.trim();
  });
  return copy;
}
