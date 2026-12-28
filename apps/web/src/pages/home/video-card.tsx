import type { Project } from '@openheygen/contracts';
import { Video } from 'lucide-react';
import { useEffect, useState } from 'react';
import { relativeTime } from '../common/format.ts';
import { isReady } from '../common/projects.ts';
import { useGlossary } from '../glossary/use-glossary.ts';
import { SceneThumb } from '../common/scene-thumb.tsx';

/** A recent project: its first scene fills the card, with the name under it. */
export function VideoCard({ project }: { project: Project }) {
  const [ready, setReady] = useState<boolean>();
  const { pronounce } = useGlossary();
  useEffect(() => { let live = true; void isReady(project, pronounce).then((r) => { if (live) setReady(r); }); return () => { live = false; }; }, [project, pronounce]);
  return <li className="hm-card"><a className="hm-video" href={`#/studio/${project.id}`} aria-label={`Open ${project.title}`}>
    <span className="hm-frame"><SceneThumb project={project} /></span>
    <span className="hm-caption"><b title={project.title}>{project.title}</b><small>{ready === undefined ? '' : ready ? 'Ready, ' : 'Draft, '}{relativeTime(project.updatedAt)}</small></span></a></li>;
}
export function EmptyCard() { return <li className="hm-card hm-empty" aria-hidden="true"><Video size={24} strokeWidth={1.75} /></li>; }
