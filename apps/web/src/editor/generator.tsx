/** Runs generation and export. Lives in the studio, not the window, so closing the window does not stop paid work. */
import { ProviderError, type Progress } from '@openheygen/contracts';
import { generateScene, renderProject } from '@openheygen/studio-core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { fileName } from '../pages/common/format.ts';
import { currentGlossary } from '../pages/glossary/use-glossary.ts';
import { messageOf } from '../pages/common/use-task.ts';
import { useApp } from '../services.tsx';
import type { Editor } from './context.tsx';
import { runScenes, type RowStatus, type ScenePlan } from './generate.ts';
import { oldJobs, settleOldJob } from './old-jobs.ts';

export interface Exported { blob: Blob; name: string; durationSec: number; saved: boolean }
export type ExportState = { kind: 'idle' } | { kind: 'running'; fraction: number } | { kind: 'done'; video: Exported; project: Editor['project'] } | { kind: 'failed'; message: string };
export interface Generator {
  rows: ReadonlyMap<string, RowStatus>; generating: boolean; exporting: ExportState; busy: boolean;
  /** Short progress for the button in the top bar, or null when nothing is running. */
  label: string | null;
  /** fresh makes finished scenes again, and pays again. */
  /** resend goes ahead with work that may already have been sent and charged. */
  run(plans: ScenePlan[], how?: { fresh?: boolean; resend?: boolean }): Promise<void>; exportVideo(): Promise<void>; cancel(): void;
}

export function useGenerator(ed: Editor): Generator {
  const { store } = useApp(); const { state, face, resolution } = ed;
  const [rows, setRows] = useState<ReadonlyMap<string, RowStatus>>(() => new Map([...oldJobs(state.getSnapshot().project)].map(([id, message]) => [id, { kind: 'failed', message, unconfirmed: true }]))); const [generating, setGenerating] = useState(false);
  const [exporting, setExporting] = useState<ExportState>({ kind: 'idle' });
  const job = useRef<AbortController | null>(null);
  const busy = generating || exporting.kind === 'running';
  useEffect(() => () => job.current?.abort(), []);
  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener('beforeunload', warn); return () => removeEventListener('beforeunload', warn);
  }, [busy]);

  const run = async (plans: ScenePlan[], how: { fresh?: boolean; resend?: boolean } = {}) => {
    if (busy || !face || !plans.length) return;
    const { signal } = job.current = new AbortController(); const ownerId = state.getSnapshot().project.id;
    setGenerating(true); setRows(new Map());
    if (how.resend) for (const { scene } of plans) settleOldJob(ownerId, scene.id);
    const asked = oldJobs(state.getSnapshot().project);
    try {
      await runScenes(plans, {
        signal, face, onRow: (id, status) => setRows((r) => new Map(r).set(id, status)),
        onTake: ({ scene }, take) => { state.setTake(scene.id, scene, take); void state.flush(); },
        generate: async ({ scene, voice, pronounce }, onProgress: (p: Progress & { step: string }) => void) => {
          const old = asked.get(scene.id); if (old) throw new ProviderError(face.adapter.manifest.id, 'unconfirmed', old);
          return generateScene({ store, scene, voice, talkingPhoto: face, resolution, signal, onProgress, ownerId, ...(pronounce ? { pronounce } : {}), ...how });
        },
      });
    } finally { setGenerating(false); }
  };
  const exportVideo = async () => {
    if (busy) return;
    const { signal } = job.current = new AbortController(); const { project } = state.getSnapshot();
    setExporting({ kind: 'running', fraction: 0 });
    try {
      const { blob, mimeType, durationSec } = await renderProject({ store, project, signal, pronounce: currentGlossary().pronounce, onProgress: (fraction) => { if (!signal.aborted) setExporting({ kind: 'running', fraction }); } });
      const name = fileName(project.title, mimeType.includes('mp4') ? 'mp4' : 'webm');
      // Real-time work must not be lost because storage is full, so the download is offered either way.
      const saved = await store.addAsset({ kind: 'video', name, blob }).then((asset) => store.exports.put({ id: crypto.randomUUID(), projectId: project.id, title: project.title, assetId: asset.id, mimeType, durationSec, createdAt: Date.now() })).then(() => true, () => false);
      setExporting({ kind: 'done', project, video: { blob, name, durationSec, saved } });
    } catch (e) { setExporting(signal.aborted ? { kind: 'idle' } : { kind: 'failed', message: messageOf(e) }); }
  };
  const cancel = useCallback(() => job.current?.abort(), []);

  const settled = [...rows.values()].filter((r) => r.kind !== 'waiting' && r.kind !== 'running').length;
  const label = generating ? `Scene ${Math.min(settled + 1, rows.size)} of ${rows.size}` : exporting.kind === 'running' ? `Exporting ${Math.round(exporting.fraction * 100)}%` : null;
  return { rows, generating, exporting, busy, label, run, exportVideo, cancel };
}
