/** The open project: edits, undo, selection and autosave. No React in here. */
import type { Project, Scene, SceneElement, SceneNote, SceneTake } from '@openheygen/contracts';
import { rebaseCues, type StudioStore } from '@openheygen/studio-core';

export type SaveStatus = 'saved' | 'unsaved' | 'saving' | 'failed';
/** Set when storage no longer holds the version this tab last read or wrote. Saving stops until the user decides. */
export type Conflict = 'newer' | 'deleted';
export interface Snapshot {
  project: Project; sceneId: string; elementId: string | null;
  save: SaveStatus; conflict: Conflict | null; canUndo: boolean; canRedo: boolean;
}
export interface EditOptions {
  /** Edits in a row with the same key become one undo step. */
  key?: string;
  /** Keep merging however long the gesture takes. For drags, with a key unique to the drag. */
  hold?: boolean;
}

/** Stands in for an element id when the avatar itself is selected on the canvas. */
export const AVATAR = 'avatar';
const MERGE_MS = 1000; const SAVE_MS = 700; const HISTORY = 100;
/** Saves still running after an editor closed, so reopening the project does not read the old copy. */
const closing = new Map<string, Promise<void>>();

/** Two tabs must not both pass the "is it still my version" test before either writes. */
const exclusive = <T,>(id: string, fn: () => Promise<T>): Promise<T> =>
  typeof navigator !== 'undefined' && navigator.locks ? navigator.locks.request(`ov.project.${id}`, fn) as Promise<T> : fn();

/** What the voice and face are made from. A new take belongs to every undo step that shares these. */
const takeInputs = (s: Scene) => JSON.stringify([s.script, s.avatarId, s.voice?.providerId, s.voice?.voiceId, s.voice?.speed, s.audioAssetId, s.motionPrompt, s.language ?? s.voice?.language]);

export async function openProject(store: StudioStore, id: string): Promise<EditorState | null> {
  await closing.get(id);
  const project = await store.projects.get(id);
  return project?.scenes.length ? new EditorState(store, project) : null;
}

export class EditorState {
  private readonly store: StudioStore;
  private past: Project[] = []; private future: Project[] = [];
  private lastKey: string | undefined; private lastAt = 0;
  private saved: Project; private base: number;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private queue: Promise<void> = Promise.resolve();
  private listeners = new Set<() => void>();
  private snap: Snapshot;
  private closed = false;

  constructor(store: StudioStore, project: Project) {
    this.store = store; this.saved = project; this.base = project.updatedAt;
    this.snap = { project, sceneId: project.scenes[0]!.id, elementId: null, save: 'saved', conflict: null, canUndo: false, canRedo: false };
  }

  getSnapshot = (): Snapshot => this.snap;
  subscribe = (fn: () => void): (() => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };

  /** Watch for changes from other tabs. Returns a function that stops watching and saves what is left. */
  attach(): () => void {
    this.closed = false;
    const check = () => void this.enqueue(() => this.check());
    const off = this.store.subscribe((c) => { if (c === 'projects') check(); });
    const hide = () => { if (document.visibilityState === 'hidden') void this.flush(); else check(); };
    const leave = (e: BeforeUnloadEvent) => { if (this.dirty && !this.snap.conflict) { void this.flush(); e.preventDefault(); } };
    const pagehide = () => void this.flush();
    document.addEventListener('visibilitychange', hide); addEventListener('focus', check);
    addEventListener('beforeunload', leave); addEventListener('pagehide', pagehide);
    return () => {
      off(); document.removeEventListener('visibilitychange', hide); removeEventListener('focus', check);
      removeEventListener('beforeunload', leave); removeEventListener('pagehide', pagehide);
      const id = this.snap.project.id; const done = this.flush().finally(() => { if (closing.get(id) === done) closing.delete(id); });
      closing.set(id, done);
    };
  }

  // Edits

  update(recipe: (p: Project) => Project, { key, hold }: EditOptions = {}): void {
    const before = this.snap.project; const next = recipe(before);
    if (next === before) return;
    const now = Date.now();
    const merge = key !== undefined && key === this.lastKey && this.past.length > 0 && (hold || now - this.lastAt < MERGE_MS);
    if (!merge) this.past = [...this.past.slice(1 - HISTORY), before];
    this.future = []; this.lastKey = key; this.lastAt = now;
    this.commit(next);
  }
  updateScene(id: string, patch: Partial<Scene> | ((s: Scene) => Scene), options?: EditOptions & { caret?: number }): void {
    this.update((p) => {
      const index = p.scenes.findIndex((s) => s.id === id);
      const scene = p.scenes[index];
      if (!scene) return p;
      const next = typeof patch === 'function' ? patch(scene) : { ...scene, ...patch };
      if (next === scene) return p;
      return { ...p, scenes: p.scenes.with(index, rebaseCues(scene, next, options?.caret)) };
    }, options);
  }
  updateElement(sceneId: string, id: string, patch: Partial<SceneElement>, options?: EditOptions): void {
    this.updateScene(sceneId, (s) => ({ ...s, elements: s.elements.map((e) => (e.id === id ? { ...e, ...patch } as SceneElement : e)) }), options);
  }
  addElements(sceneId: string, elements: SceneElement[]): void {
    this.updateScene(sceneId, (s) => ({ ...s, elements: [...s.elements, ...elements] }));
    if (this.snap.sceneId === sceneId) this.select(sceneId, elements.at(-1)?.id ?? null);
  }
  removeElement(sceneId: string, id: string): void {
    this.updateScene(sceneId, (s) => ({ ...s, elements: s.elements.filter((e) => e.id !== id) }));
  }
  /** to is a place in the paint order, where 0 is at the back. */
  moveElement(sceneId: string, id: string, to: number): void {
    this.update((p) => {
      const elements = p.scenes.find((s) => s.id === sceneId)?.elements ?? []; const from = elements.findIndex((e) => e.id === id);
      if (from < 0 || to < 0 || to >= elements.length || to === from) return p;
      const next = [...elements]; next.splice(to, 0, ...next.splice(from, 1));
      return { ...p, scenes: p.scenes.map((s) => (s.id === sceneId ? { ...s, elements: next } : s)) };
    });
  }
  addScene(scene: Scene, afterId?: string): void {
    this.update((p) => { const at = afterId ? p.scenes.findIndex((s) => s.id === afterId) + 1 : p.scenes.length; return { ...p, scenes: [...p.scenes.slice(0, at), scene, ...p.scenes.slice(at)] }; });
    this.select(scene.id);
  }
  removeScene(id: string): void {
    const { project, sceneId } = this.snap; const at = project.scenes.findIndex((s) => s.id === id);
    if (at < 0 || project.scenes.length < 2) return;
    const neighbour = project.scenes[at + 1] ?? project.scenes[at - 1]!;
    this.update((p) => ({ ...p, scenes: p.scenes.filter((s) => s.id !== id), ...(p.notes ? { notes: p.notes.filter((n) => n.sceneId !== id) } : {}) }));
    if (sceneId === id) this.select(neighbour.id);
  }
  moveScene(id: string, by: -1 | 1): void {
    this.update((p) => {
      const from = p.scenes.findIndex((s) => s.id === id); const to = from + by;
      if (from < 0 || to < 0 || to >= p.scenes.length) return p;
      const scenes = [...p.scenes]; scenes.splice(to, 0, ...scenes.splice(from, 1));
      return { ...p, scenes };
    });
  }
  setNotes(change: (notes: SceneNote[]) => SceneNote[]): void { this.update((p) => ({ ...p, notes: change(p.notes ?? []) })); }
  /** Not an undo step: a take costs money, so undo must never throw one away. */
  setTake(sceneId: string, from: Scene, take: SceneTake): void {
    const inputs = takeInputs(from);
    const apply = (p: Project, always = false): Project => ({ ...p, scenes: p.scenes.map((s) => (s.id === sceneId && (always || takeInputs(s) === inputs) ? { ...s, take } : s)) });
    this.past = this.past.map((p) => apply(p)); this.future = this.future.map((p) => apply(p));
    this.commit(apply(this.snap.project, true));
  }
  undo(): void { const p = this.past.at(-1); if (!p) return; this.past = this.past.slice(0, -1); this.future = [this.snap.project, ...this.future]; this.lastKey = undefined; this.commit(p); }
  redo(): void { const p = this.future[0]; if (!p) return; this.future = this.future.slice(1); this.past = [...this.past, this.snap.project]; this.lastKey = undefined; this.commit(p); }

  select(sceneId: string, elementId: string | null = null): void {
    if (this.snap.sceneId !== sceneId || this.snap.elementId !== elementId) this.set({ sceneId, elementId });
  }

  // Saving

  flush(): Promise<void> { clearTimeout(this.timer); return this.enqueue(() => this.write(false)); }
  /** Recheck the saved copy even if the browser skipped a focus event. */
  saveNow(): Promise<void> {
    clearTimeout(this.timer);
    return this.enqueue(() => this.dirty ? this.write(false) : this.check());
  }
  /** Skip the final write when discarding edits or moving a project to the trash. */
  async abandon(): Promise<void> { this.closed = true; clearTimeout(this.timer); await this.queue; }
  async loadLatest(): Promise<boolean> {
    const project = await this.store.projects.get(this.snap.project.id);
    if (!project?.scenes.length) return false;
    this.past = []; this.future = []; this.saved = project; this.base = project.updatedAt;
    this.set({ project, conflict: null, save: 'saved', ...this.selectionIn(project) });
    return true;
  }
  keepMine(): Promise<void> { return this.enqueue(() => this.write(true)); }

  private get dirty(): boolean { return !this.closed && this.saved !== this.snap.project; }
  private enqueue(job: () => Promise<void>): Promise<void> { return this.queue = this.queue.then(job, job); }
  private compare(stored: Project | undefined): Conflict | null { return !stored ? 'deleted' : stored.updatedAt !== this.base ? 'newer' : null; }
  private async check(): Promise<void> {
    if (this.closed || this.snap.conflict) return;
    const conflict = await this.store.projects.get(this.snap.project.id).then((p) => this.compare(p), () => null);
    if (conflict && !this.closed) this.set({ conflict });
  }
  private async write(force: boolean): Promise<void> {
    if (this.closed || (!force && (!this.dirty || this.snap.conflict))) return;
    const project = this.snap.project;
    this.set({ save: 'saving' });
    try {
      await exclusive(project.id, async () => {
        const stored = await this.store.projects.get(project.id); const conflict = force ? null : this.compare(stored);
        if (conflict) { this.set({ conflict, save: 'unsaved' }); return; }
        await this.store.projects.put({ ...project, updatedAt: Math.max(Date.now(), (stored?.updatedAt ?? this.base) + 1) });
        // Read back, in case the store stamps its own time.
        this.base = (await this.store.projects.get(project.id))?.updatedAt ?? this.base;
        this.saved = project;
        this.set({ conflict: null, save: this.dirty ? 'unsaved' : 'saved' });
      });
    } catch { this.set({ save: 'failed' }); }
  }
  private selectionIn(project: Project): Pick<Snapshot, 'sceneId' | 'elementId'> {
    const scene = project.scenes.find((s) => s.id === this.snap.sceneId) ?? project.scenes[0]!;
    return { sceneId: scene.id, elementId: this.snap.elementId === AVATAR || scene.elements.some((e) => e.id === this.snap.elementId) ? this.snap.elementId : null };
  }
  private commit(project: Project): void {
    this.set({ project, save: project === this.saved ? 'saved' : 'unsaved', ...this.selectionIn(project) });
    clearTimeout(this.timer); this.timer = setTimeout(() => void this.flush(), SAVE_MS);
  }
  private set(patch: Partial<Snapshot>): void {
    this.snap = { ...this.snap, ...patch, canUndo: this.past.length > 0, canRedo: this.future.length > 0 };
    for (const fn of this.listeners) fn();
  }
}
