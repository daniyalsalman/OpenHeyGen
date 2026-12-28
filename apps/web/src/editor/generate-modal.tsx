/** Shows what will be made, by whom and for how much, before anything is sent. */
import type { ProviderManifest } from '@openheygen/contracts';
import { canExport, isTakeCurrent } from '@openheygen/studio-core';
import { Button, Chip, Modal, Notice, ProgressBar, Segmented } from '@openheygen/ui-theme';
import { Check, Download, RotateCcw, TriangleAlert } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { download, plural } from '../pages/common/format.ts';
import { useGlossary } from '../pages/glossary/use-glossary.ts';
import { useLicences } from '../pages/common/sources.tsx';
import { messageOf } from '../pages/common/use-task.ts';
import { useApp } from '../services.tsx';
import { useEditor } from './context.tsx';
import { chargedBy, costLabel, describeCost, planScenes, totalCost, type RowStatus, type ScenePlan } from './generate.ts';
import { AiLabelSwitch } from './controls.tsx';
import type { Generator } from './generator.tsx';
import { clock } from './geometry.ts';

export function GenerateModal({ open, onClose, generator }: { open: boolean; onClose: () => void; generator: Generator }) {
  return <Modal title="Generate video" open={open} onClose={onClose} width={640}><Content generator={generator} onClose={onClose} /></Modal>;
}

function usePlans(): { plans: ScenePlan[] | null; exportable: boolean; error: string | null } {
  const { pronounce } = useGlossary();
  const { project, avatars, assets, resolution, face, voiceFor } = useEditor(); const { settings } = useApp();
  const [result, setResult] = useState<{ plans: ScenePlan[] | null; exportable: boolean; error: string | null }>({ plans: null, exportable: false, error: null });
  useEffect(() => {
    let live = true;
    Promise.all([planScenes({ project, avatars, assets, resolution, face, voiceFor, pronounce }), Promise.all(project.scenes.map((s) => isTakeCurrent(s, pronounce)))])
      .then(([plans, current]) => { if (live) setResult({ plans, exportable: current.every(Boolean), error: null }); }, (e: unknown) => { if (live) setResult({ plans: null, exportable: false, error: messageOf(e) }); });
    return () => { live = false; };
    // voiceFor and face are new on every render. The settings they come from are not.
  }, [project, avatars, assets, resolution, settings, face?.adapter, pronounce]);
  return result;
}

function Content({ generator, onClose }: { generator: Generator; onClose: () => void }) {
  const { face, resolution, fix } = useEditor(); const app = useApp(); const { updateSettings } = app; const { plans, exportable, error } = usePlans();
  const licences = useLicences([app.bound('voice'), face]);
  const { rows, generating, exporting } = generator;
  const needed = plans?.filter((p) => p.state === 'needed') ?? []; const blocked = plans?.filter((p) => p.state === 'blocked') ?? [];
  const sources = useMemo(() => {
    const used = new Map<string, { manifest: ProviderManifest; jobs: string[] }>();
    const add = (manifest: ProviderManifest | undefined, job: string) => { if (!manifest) return; const e = used.get(manifest.id) ?? { manifest, jobs: [] }; if (!e.jobs.includes(job)) e.jobs.push(job); used.set(manifest.id, e); };
    for (const p of needed) { add(p.voice?.adapter.manifest, 'Voice'); add(face?.adapter.manifest, 'Photo'); }
    return [...used.values()];
  }, [plans, face?.adapter]);
  // An export already under way stays visible whatever the scenes look like now.
  const showExport = !generating && (exportable || exporting.kind === 'running' || exporting.kind === 'failed');
  const exports = <>{showExport ? <ExportBox generator={generator} ready={exportable} outdated={needed.length > 0} /> : null}{exporting.kind === 'done' ? <Exported generator={generator} /> : null}</>;
  if (error) return <><Notice tone="danger">{error}</Notice>{exports}</>;
  if (!plans) return <p className="muted" role="status">Checking your scenes</p>;

  const cost = describeCost(totalCost(needed.map((p) => p.estimate)), needed.length);
  const notes = [...new Set(needed.map((p) => p.estimate?.note).filter(Boolean))];
  const charging = [...new Set(plans.flatMap((p) => (rows.has(p.scene.id) ? chargedBy(p, face) : [])))];
  const resolutions = face && face.adapter.manifest.location !== 'browser' ? face.adapter.talkingPhoto?.resolutions ?? [] : [];
  return <>
    {canExport() ? null : <Notice tone="warn">This browser cannot record video, so you could not export the result here. Use a current version of Chrome, Edge, Firefox or Safari before you pay for scenes.</Notice>}
    <p className="muted">{blocked.length ? `${plural(blocked.length, 'scene')} ${blocked.length === 1 ? 'needs' : 'need'} fixing first.` : needed.length ? `${plural(needed.length, 'scene')} to generate. Scenes that are up to date are not made again.` : 'Every scene is up to date.'}</p>
    <ul className="ed-plan">{plans.map((p) => <PlanRow key={p.scene.id} plan={p} status={rows.get(p.scene.id)} busy={generator.busy} onRun={(resend) => void generator.run([p], { fresh: p.state === 'ready', resend })} onFix={(problem) => { onClose(); fix(problem, p.scene.id); }} />)}</ul>

    {generating ? <div className="ed-row"><p className="small muted ed-grow">You can close this window and keep editing. Stay in the studio until it is done.{charging.length ? ` Cancelling does not undo a charge for work already sent to ${charging.join(' or ')}.` : ''}</p><Button onClick={generator.cancel}>Cancel</Button></div> : needed.length ? <>
      {resolutions.length > 1 ? <div className="ed-row"><b>Resolution</b><Segmented label="Resolution" value={resolution} onChange={(r) => updateSettings({ resolution: r })} options={resolutions.map((r) => ({ value: r, label: r }))} /></div> : null}
      <dl className="ed-sources">{sources.map(({ manifest: m, jobs }) => <div key={m.id}><dt>{jobs.join(' and ')}: {m.name}</dt><dd className="small muted">{m.dataSent}</dd></div>)}</dl>
      <div className="ed-total"><div><b>Estimated cost: {cost}</b>{notes.map((n) => <p key={n} className="small muted">{n}</p>)}</div>
        <Button variant="primary" disabled={generator.busy} onClick={() => void generator.run(needed)}>Generate {plural(needed.length, 'scene')}</Button></div>
    </> : null}

    {licences.map((n) => <Notice key={n} tone="warn">{n}</Notice>)}
    {exports}
  </>;
}

function PlanRow({ plan, status, busy, onRun, onFix }: { plan: ScenePlan; status: RowStatus | undefined; busy: boolean; onRun: (resend: boolean) => void; onFix: (p: ScenePlan['problems'][number]) => void }) {
  const { scene, index, state, problems, estimate } = plan; const words = scene.script.replace(/\s+/g, ' ').trim();
  const running = status?.kind === 'running' ? status : null; const failed = status?.kind === 'failed' ? status : null; const cancelled = status?.kind === 'cancelled' ? status : null;
  return <li>
    <span className="ed-badge">{index + 1}</span>
    <div className="ed-grow">
      <p className="ed-clip">{words || (scene.audioAssetId ? 'Recording' : 'No script yet')}</p>
      {!scene.audioAssetId && plan.pronounce && plan.pronounce(scene) !== scene.script.replace(/\r\n?/g, '\n').trim()
        ? <p className="small muted">Uses glossary pronunciations. Caption timing is estimated.</p> : null}
      {running ? <><p className="small muted" role="status">{running.step}</p><ProgressBar value={running.fraction ?? 0} label={`Scene ${index + 1} progress`} /></> : null}
      {failed ? <p className="small ed-bad" role="alert">{failed.message}</p> : null}
      {cancelled ? <p className="small ed-problem" role="status">{cancelled.message}</p> : null}
      {problems.map((p) => <p key={p.code} className="small ed-problem"><TriangleAlert size={13} /><span>{p.message}</span><button type="button" onClick={() => onFix(p)}>Fix</button></p>)}
    </div>
    {running ? null : failed && !busy ? <Button onClick={() => onRun(failed.unconfirmed ?? false)}><RotateCcw size={14} />{failed.unconfirmed ? 'Send again' : 'Retry'} ({costLabel(estimate).toLowerCase()})</Button>
      : state === 'ready' ? <span className="ed-row"><Chip tone="ok"><Check size={12} />Up to date</Chip>{estimate && !busy ? <Button aria-label={`Make scene ${index + 1} again`} title="Replaces the voice and face with a new version" onClick={() => onRun(false)}><RotateCcw size={14} />Make again ({costLabel(estimate).toLowerCase()})</Button> : null}</span> : state === 'blocked' ? <Chip tone="warn">Needs fixing</Chip>
      : status?.kind === 'waiting' ? <Chip>Waiting</Chip> : <span className="small muted">{status?.kind === 'stopped' ? 'Not started. ' : ''}{costLabel(estimate)}</span>}
  </li>;
}

function ExportBox({ generator, ready, outdated }: { generator: Generator; ready: boolean; outdated: boolean }) {
  const { timeline } = useEditor(); const { exporting } = generator;
  return <section className="ed-export">
    <div className="ed-grow"><b>{exporting.kind === 'running' ? 'Exporting' : ready ? 'Ready to export' : 'Not ready to export again'}</b>
      <p className="small muted">The video is recorded in real time, so this takes about {clock(timeline.duration)}. Keep this tab visible: export pauses while it is hidden.{outdated ? ' Your scenes were made with other settings. You can export them as they are.' : ''}</p></div>
    {exporting.kind === 'running' ? <Button onClick={generator.cancel}>Cancel</Button> : !ready ? null : <Button variant={outdated ? 'default' : 'primary'} onClick={() => void generator.exportVideo()}>Export video</Button>}
    {ready && exporting.kind !== 'running' ? <AiLabelSwitch /> : null}
    {exporting.kind === 'running' ? <ProgressBar value={exporting.fraction} label="Export progress" /> : null}
    {exporting.kind === 'failed' ? <Notice tone="danger">{exporting.message}</Notice> : null}
  </section>;
}
function Exported({ generator: { exporting } }: { generator: Generator }) {
  const { project } = useEditor();
  if (exporting.kind !== 'done') return null;
  const { video } = exporting;
  return <Notice icon={<Check size={17} />}><div className="ed-stack">
    <p>{video.name} is ready ({clock(video.durationSec)}). {video.saved ? <>It is also in <a href="#/videos">Videos</a>.</> : 'Your browser had no room to keep a copy, so download it now.'}{project.scenes !== exporting.project.scenes ? ' You have edited the project since.' : ''}</p>
    <Button variant="primary" onClick={() => download(video.blob, video.name)}><Download size={15} />Download</Button></div></Notice>;
}
