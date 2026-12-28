import type { ExportedVideo } from '@openheygen/contracts';
import { BRAND, Button, EmptyState, Modal, Notice } from '@openheygen/ui-theme';
import { buildSrt, withCurrentTakes } from '@openheygen/studio-core';
import { ArrowLeft, Captions, ChartLine, Clapperboard, Film, Heart, Languages, Laugh, MessageSquare, MessageSquareMore, PartyPopper, Pencil, SmilePlus, Star, ThumbsDown, ThumbsUp, Trash2, type LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { go, useRoute } from '../router.ts';
import { useApp, useAssetUrl, useCollection, useProjects } from '../services.tsx';
import { StubButton } from '../stubs/ui.tsx';
import { CardMenu } from './common/card-menu.tsx';
import { download, fileName } from './common/format.ts';
import { currentGlossary } from './glossary/use-glossary.ts';
import { removeUnusedAssets } from './common/projects.ts';
import { Loading } from './common/ui.tsx';
import { useTask } from './common/use-task.ts';
import { saveVideo } from './videos/file.ts';
import './common/cards.css';
import './watch/watch.css';

const REACTIONS: Array<[string, LucideIcon]> = [['Love it', Heart], ['Funny', Laugh], ['Like', ThumbsUp], ['Do not like', ThumbsDown], ['Celebrate', PartyPopper], ['Favourite', Star]];
export default function Watch() {
  const { id } = useRoute(); const videos = useCollection('exports'); const video = videos?.find((v) => v.id === id);
  const { store, toast } = useApp(); const project = useProjects()?.find((p) => p.id === video?.projectId); const task = useTask(); const [removed, setRemoved] = useState(false); const [asking, setAsking] = useState(false);
  useEffect(() => { document.title = `${video?.title ?? 'Watch'} - ${BRAND.name}`; }, [video?.title]);
  if (!videos || removed) return <div className="pg"><Loading label="Opening the video" /></div>;
  if (!video) return <div className="pg"><EmptyState icon={<Film />} title="This video is not in this browser" action={<a className="btn" href="#/videos">Go to exported videos</a>}>It may have been deleted, or exported on another device.</EmptyState></div>;
  const captions = () => task.run(async () => { const srt = project && buildSrt(await withCurrentTakes(project, currentGlossary().pronounce)); if (!srt) throw new Error('There are no captions yet. Generate the scenes of this project first.'); download(new Blob([srt], { type: 'text/plain' }), fileName(video.title, 'srt')); });
  const remove = () => task.run(async () => { setRemoved(true); await store.exports.remove(video.id); await removeUnusedAssets(store, [video.assetId]); toast(`Deleted "${video.title}"`); go('videos'); });
  return <div className="wa"><header className="wa-head"><a className="icon-btn" href="#/videos" aria-label="Back to exported videos" title="Back to exported videos"><ArrowLeft size={18} aria-hidden="true" /></a><h1 title={video.title}>{video.title}</h1>
    {project ? <a className="btn" href={`#/studio/${project.id}`}><Pencil size={16} aria-hidden="true" />Edit video</a> : null}
    <div className="wa-end"><Button disabled={task.busy} onClick={() => void task.run(() => saveVideo(store, video))}>Download</Button><StubButton stub="share-video" className="btn btn-primary">Share</StubButton>
      <CardMenu name={video.title} className="outlined" actions={[...(project ? [{ label: 'Open project', icon: Clapperboard, onSelect: () => go(`studio/${project.id}`) }] : []), { label: 'Delete for ever', icon: Trash2, danger: true, onSelect: () => setAsking(true) }]} /></div></header>
    {task.error ? <Notice tone="danger">{task.error}</Notice> : null}
    <div className="wa-main"><div className="wa-player"><Player key={video.id} video={video} /></div>
      <div className="wa-side"><StubButton stub="video-comments"><i><MessageSquareMore size={22} aria-hidden="true" /></i>Comments</StubButton>
        {project ? <a href={`#/translate?project=${encodeURIComponent(project.id)}`}><i><Languages size={22} aria-hidden="true" /></i>Translate</a> : <button type="button" disabled title="Its project is no longer here"><i><Languages size={22} aria-hidden="true" /></i>Translate</button>}
        <StubButton stub="video-insights"><i><ChartLine size={22} aria-hidden="true" /></i>Insights</StubButton>
        <button type="button" disabled={!project} title={project ? 'Download the captions' : 'Its project is no longer here'} onClick={() => void captions()}><i><Captions size={22} aria-hidden="true" /></i>Captions</button></div>
      <div className="wa-react" role="group" aria-label="Reactions">{REACTIONS.map(([label, Icon]) => <StubButton key={label} stub="video-reactions" aria-label={label}><Icon size={19} aria-hidden="true" /></StubButton>)}<StubButton stub="video-reactions" aria-label="More reactions"><SmilePlus size={19} aria-hidden="true" /></StubButton>
        <StubButton stub="video-comments" className="btn"><MessageSquare size={17} aria-hidden="true" />Comment</StubButton></div></div>
    <Modal title="Delete for ever?" open={asking} onClose={() => setAsking(false)} width={460}><p>"{video.title}" will be deleted from this browser. This cannot be undone. Its project stays.</p>
      <div className="pg-row"><Button variant="danger" onClick={() => void remove()}>Delete for ever</Button><Button onClick={() => setAsking(false)}>Keep</Button></div></Modal>
  </div>;
}
function Player({ video }: { video: ExportedVideo }) {
  const url = useAssetUrl(video.assetId); const [failed, setFailed] = useState(false);
  if (failed) return <Notice tone="danger">This browser could not play the file. Download it and open it in a video player.</Notice>;
  return url ? <video src={url} controls playsInline aria-label={video.title} onError={() => setFailed(true)} /> : <Loading label="Opening the video" />;
}
