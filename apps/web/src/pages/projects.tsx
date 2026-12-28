import type { Aspect, Project } from '@openheygen/contracts';
import { Button, EmptyState, IconButton, Notice, Popover } from '@openheygen/ui-theme';
import { Clapperboard, Copy, FileDown, FileUp, Folder as FolderIcon, FolderInput, FolderPlus, Languages, LibraryBig, ListFilter, Pencil, Plus, Share2, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { go, useRoute } from '../router.ts';
import { useApp, useProjects } from '../services.tsx';
import { StubButton, useStub } from '../stubs/ui.tsx';
import { CardMenu } from './common/card-menu.tsx';
import { inItem, useKeepFocus } from './common/focus.ts';
import { download, fileName, plural } from './common/format.ts';
import { ProjectCard } from './common/project-card.tsx';
import { draftProject, duplicateProject, isReady, openNew, patchProjects } from './common/projects.ts';
import { ASPECTS, Loading, Page, RenameForm, SearchBox, Select } from './common/ui.tsx';
import { useUndo } from './common/undo.tsx';
import { useTask } from './common/use-task.ts';
import { useGlossary } from './glossary/use-glossary.ts';
import { dragStart, useDrop, type Dragged } from './projects/drag.ts';
import { FolderRow } from './projects/folder-row.tsx';
import { addFolder, childrenOf, folderOf, folderPath, folderStore, moveFolder, removeFolder, renameFolder, type Folder } from './projects/folders.ts';
import { MoveDialog } from './projects/move-dialog.tsx';
import { exportProject, importProject, MAX_FILE_BYTES } from './projects/project-file.ts';
import './projects/projects.css';

type Sort = 'created' | 'edited' | 'title';
const SORTS: Record<Sort, (a: Project, b: Project) => number> = {
  edited: (a, b) => b.updatedAt - a.updatedAt, created: (a, b) => b.createdAt - a.createdAt, title: (a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }),
};
type Shown = Aspect | 'ready' | 'draft';
/** Which projects could be exported right now. Missing until it is known. */
function useReady(projects: Project[] | undefined): Map<string, boolean> {
  const [ready, setReady] = useState(new Map<string, boolean>());
  const { pronounce } = useGlossary();
  useEffect(() => { let live = true; if (projects) void Promise.all(projects.map(async (p) => [p.id, await isReady(p, pronounce)] as const)).then((r) => { if (live) setReady(new Map(r)); }); return () => { live = false; }; }, [projects, pronounce]);
  return ready;
}

/** The folder is part of the address, so Back leaves it and its name, ticks and search start fresh. */
export default function Projects() { const { id } = useRoute(); return <Library key={id ?? ''} folderId={id} />; }

function Library({ folderId }: { folderId: string | null }) {
  const { store, toast } = useApp(); const projects = useProjects(); const folders = folderStore.use(); const stub = useStub();
  const path = folderPath(folders, folderId); const here = path.at(-1) ?? null; const up = path.at(-2)?.id ?? null;
  const [query, setQuery] = useState(''); const [sort, setSort] = useState<Sort>('created'); const [filters, setFilters] = useState<Shown[]>([]);
  const [renaming, setRenaming] = useState<string | null>(null); const [naming, setNaming] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]); const [moving, setMoving] = useState<Folder | string[] | null>(null);
  const [unconfirmed, setUnconfirmed] = useState<string[]>([]);
  const task = useTask(); const undo = useUndo(); const keep = useKeepFocus(); const ready = useReady(projects);
  const words = query.trim().toLowerCase();
  const shown = useMemo(() => {
    const shapes = filters.filter((f): f is Aspect => f.includes(':')); const states = filters.filter((f) => !f.includes(':'));
    return projects?.filter((p) => (words ? p.title.toLowerCase().includes(words) : folderOf(folders, p) === (here?.id ?? null))
      && (!shapes.length || shapes.includes(p.aspect)) && (!states.length || states.includes(ready.get(p.id) ? 'ready' : 'draft'))).sort(SORTS[sort]);
  }, [projects, folders, here?.id, words, filters, ready, sort]);
  const rows = words ? folders.filter((f) => f.name.toLowerCase().includes(words)) : childrenOf(folders, here?.id ?? null);
  // A tick on a card that is not on screen would be acted on unseen.
  const chosen = picked.filter((id) => shown?.some((p) => p.id === id));

  const names = (ids: string[]) => (ids.length === 1 ? `"${projects?.find((p) => p.id === ids[0])?.title ?? 'project'}"` : plural(ids.length, 'project'));
  const trash = (ids: string[]) => task.run(async () => {
    await patchProjects(store, ids, { trashedAt: Date.now() }); setPicked([]);
    undo.offer({ label: `Moved ${names(ids)} to the trash`, key: ids[0], undo: () => patchProjects(store, ids, { trashedAt: null }) });
  });
  const move = (ids: string[], to: string | null) => task.run(async () => {
    const before = ids.map((id) => ({ id, folderId: projects?.find((p) => p.id === id)?.folderId ?? null }));
    await patchProjects(store, ids, { folderId: to }); setPicked([]);
    undo.offer({ label: `Moved ${names(ids)} to ${folders.find((f) => f.id === to)?.name ?? 'Projects'}`, key: ids[0], undo: async () => { for (const b of before) await patchProjects(store, [b.id], { folderId: b.folderId }); } });
  });
  const nest = (id: string, to: string | null) => task.run(async () => { if (id === to) return; folderStore.set(moveFolder(folderStore.get(), id, to)); keep(() => document.querySelector<HTMLElement>('.pr-folder a, .pr-head button')); });
  const drop = (d: Dragged, to: string | null) => void (d.kind === 'folder' ? nest(d.ids[0] ?? '', to) : move(d.ids, to));
  const nameFolder = (id: string, name: string) => task.run(async () => { const now = folderStore.get(); folderStore.set(id === 'new' ? addFolder(now, name, here?.id ?? null).folders : renameFolder(now, id, name)); setNaming(null); });
  const dropFolder = (f: Folder) => task.run(async () => {
    const before = folderStore.get(); const next = removeFolder(before, f.id);
    // The ones in the trash go along, so that restoring them later puts them somewhere that exists.
    const inIt = (await store.projects.list()).filter((p) => p.folderId === f.id).map((p) => p.id);
    await patchProjects(store, inIt, { folderId: next.parentId }); folderStore.set(next.folders);
    undo.offer({ label: `Deleted the folder "${f.name}". Its projects were kept`, key: f.id, undo: async () => { folderStore.set(before); await patchProjects(store, inIt, { folderId: f.id }); } });
    if (here?.id === f.id) go(next.parentId ? `projects/${encodeURIComponent(next.parentId)}` : 'projects');
  });
  const rename = (p: Project, title: string) => task.run(async () => { await patchProjects(store, [p.id], { title, updatedAt: Date.now() }); setRenaming(null); });
  const save = (p: Project) => task.run(async () => download(await exportProject(store, p), fileName(p.title, 'json')));
  const load = (file: File | undefined) => { if (file) void task.run(async () => {
    if (file.size > MAX_FILE_BYTES) throw new Error('This file is over 350 MB, which is more than a browser can open.');
    const { project, unconfirmed: people } = await importProject(store, await file.text());
    if (here) await patchProjects(store, [project.id], { folderId: here.id });
    setUnconfirmed(people.map((a) => a.name)); toast(`Imported "${project.title}"`);
  }); };
  const create = () => void task.run(() => openNew(store, { ...draftProject({}), folderId: here?.id ?? null }));
  const toggle = (id: string) => setPicked((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]));
  const bin = useDrop((d) => { if (d.kind === 'projects') void trash(d.ids); else { const f = folders.find((x) => x.id === d.ids[0]); if (f) void dropFolder(f); } });
  const out = useDrop((d) => drop(d, up));
  const filter = (value: Shown, label: string) => <label key={value} className="pg-check"><input type="checkbox" checked={filters.includes(value)} onChange={() => setFilters(filters.includes(value) ? filters.filter((f) => f !== value) : [...filters, value])} />{label}</label>;
  const actions = (p: Project) => [
    { label: 'Rename', icon: Pencil, onSelect: () => setRenaming(p.id) }, { label: 'Move', icon: FolderInput, onSelect: () => setMoving([p.id]) },
    { label: 'Duplicate', icon: Copy, disabled: task.busy, onSelect: () => void task.run(() => store.projects.put(duplicateProject(p))) },
    { label: 'Translate', icon: Languages, onSelect: () => go(`translate?project=${encodeURIComponent(p.id)}`) }, { label: 'Share', icon: Share2, onSelect: () => stub('share-project') },
    { label: 'Export', icon: FileDown, disabled: task.busy, onSelect: () => void save(p) }, { label: 'Move to trash', icon: Trash2, danger: true, disabled: task.busy, onSelect: () => void trash([p.id]) },
  ];

  return <Page title={here?.name ?? 'Projects'} className="pg-lib pr" back={folderId ? { href: up ? `#/projects/${encodeURIComponent(up)}` : '#/projects', label: up ? 'Back to the folder above' : 'Back to all projects' } : undefined}
    beside={<><SearchBox label="Search projects and folders" value={query} onChange={setQuery} />
      <Popover label={filters.length ? `Filters, ${filters.length} on` : 'Filters'} className="btn pr-filter" trigger={<><ListFilter size={16} aria-hidden="true" />Filters{filters.length ? <b>{filters.length}</b> : null}</>}>{() => <>
        <fieldset><legend>Status</legend>{filter('ready', 'Ready to export')}{filter('draft', 'Draft')}</fieldset><fieldset><legend>Video shape</legend>{ASPECTS.map((a) => filter(a.value, a.name))}</fieldset>
        <Button block variant="quiet" disabled={!filters.length} onClick={() => setFilters([])}>Clear filters</Button></>}</Popover>
      <Select label="Sort by" value={sort} onChange={(v) => setSort(v as Sort)}><option value="created">Newest</option><option value="edited">Last edited</option><option value="title">Name</option></Select></>}>
    {task.error ? <Notice tone="danger">{task.error}</Notice> : null}
    {unconfirmed.length ? <Notice tone="warn">The imported file has {plural(unconfirmed.length, 'avatar')} ({unconfirmed.join(', ')}). Confirm that you may use {unconfirmed.length === 1 ? 'this photo' : 'these photos'} before animating. <a href="#/avatars">Go to avatars</a></Notice> : null}
    {path.length ? <nav aria-label="Folder path"><ol className="pr-path"><li {...out.target}><a href="#/projects">Projects</a></li>{path.map((f) => <li key={f.id}>{f === here ? <span aria-current="page">{f.name}</span> : <a href={`#/projects/${encodeURIComponent(f.id)}`}>{f.name}</a>}</li>)}</ol></nav> : null}
    <section className={`pr-part pr-first ${rows.length || naming === 'new' ? '' : 'pr-none'}`} aria-label="Folders"><div className="pr-head"><h2>Folders</h2>
      <IconButton label="New folder" onClick={() => setNaming('new')}><FolderPlus size={18} /></IconButton>
      <a className={`icon-btn ${bin.over ? 'pr-over' : ''}`} href="#/trash" aria-label="Open the trash" title="Trash. Drop projects here to delete them" {...bin.target}><Trash2 size={18} aria-hidden="true" /></a></div>
      <FolderRow folders={rows} naming={naming} onName={setNaming} onSave={(id, name) => void nameFolder(id, name)} onMove={setMoving} onDelete={(f) => void dropFolder(f)} onDrop={drop} /></section>
    <section className="pr-part" aria-label="Videos"><div className="pr-head"><h2>Videos</h2><Button disabled={task.busy} onClick={create}><Plus size={16} aria-hidden="true" />New video</Button>
      <label className={`btn pg-file ${task.busy ? 'pg-off' : ''}`}><FileUp size={16} aria-hidden="true" />Import<input type="file" className="sr-only" accept=".json,application/json" disabled={task.busy} onChange={(e) => { load(e.target.files?.[0]); e.target.value = ''; }} /></label>{task.busy ? <Loading label="Working" /> : null}</div>
      {!projects || !shown ? <Loading /> : !shown.length ? words || filters.length ? <EmptyState icon={<Clapperboard />} title="No projects match">Try a different name or fewer filters.</EmptyState>
        : here ? <EmptyState icon={<FolderIcon />} title="This folder is empty">Drag projects onto a folder, or use Move in their menu.</EmptyState>
          : <EmptyState icon={<Clapperboard />} title={projects.length ? 'Every project is in a folder' : 'No projects yet'}>{projects.length ? 'Open a folder to see them.' : 'Start a new video, or import a project file. Projects are saved in this browser only, so export the ones you want to keep safe.'}</EmptyState>
        : <ul className={`lc-grid ${chosen.length ? 'lc-picking' : ''}`}>{shown.map((p) => <ProjectCard key={p.id} project={p} ready={ready.get(p.id)} picked={chosen.includes(p.id)} onPick={() => toggle(p.id)}
          onDragStart={(e) => dragStart(e, { kind: 'projects', ids: chosen.includes(p.id) ? chosen : [p.id] })} menu={<CardMenu name={p.title} actions={actions(p)} />}
          title={renaming === p.id ? <RenameForm label="Project name" value={p.title} onSave={(t) => void rename(p, t)} onCancel={() => setRenaming(null)} /> : undefined} />)}</ul>}</section>
    {chosen.length ? <div className="pr-bulk" role="region" aria-label="Selected projects"><b role="status">{chosen.length} selected</b>
      <Button aria-label="Move the selected projects" onClick={() => setMoving(chosen)}><FolderInput size={16} aria-hidden="true" /><span>Move</span></Button>
      <StubButton stub="collections" className="btn" aria-label="Add to a collection"><LibraryBig size={16} aria-hidden="true" /><span>Collect</span></StubButton>
      <Button variant="danger" aria-label="Move the selected projects to the trash" onClick={() => void trash(chosen)}><Trash2 size={16} aria-hidden="true" /><span>Trash</span></Button>
      <IconButton label="Clear the selection" onClick={() => { const id = chosen[0]!; setPicked([]); keep(() => inItem(id)); }}><X size={17} /></IconButton></div> : null}
    <MoveDialog open={moving !== null} title={Array.isArray(moving) ? `Move ${names(moving)}` : `Move the folder "${moving?.name ?? ''}"`} folders={folders} moving={Array.isArray(moving) ? undefined : moving?.id}
      current={Array.isArray(moving) ? here?.id ?? null : moving?.parentId ?? null} onClose={() => setMoving(null)} onPick={(to) => { if (Array.isArray(moving)) void move(moving, to); else if (moving) void nest(moving.id, to); setMoving(null); }} />
    {undo.bar}
  </Page>;
}
