import type { Project } from '@openheygen/contracts';
import { Button, IconButton, Modal, Notice } from '@openheygen/ui-theme';
import { ArrowRight, ChevronDown, Link2, SlidersHorizontal, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { AppPage } from '../modules/frame.tsx';
import { go, useRoute } from '../router.ts';
import { useApp, useProjects } from '../services.tsx';
import { StubButton, useStub } from '../stubs/ui.tsx';
import { plural } from './common/format.ts';
import { SceneThumb } from './common/scene-thumb.tsx';
import { DataNote } from './common/sources.tsx';
import { Loading, SearchBox } from './common/ui.tsx';
import { progressText, useTask } from './common/use-task.ts';
import { useGlossary } from './glossary/use-glossary.ts';
import { LanguagePicker } from './translate/language-picker.tsx';
import { useTabDraft } from './common/tab-draft.ts';
import { translationLines } from './translate/copy.ts';
import { Review, type Result } from './translate/review.tsx';
import './common/cards.css';
import './translate/translate.css';

interface TranslationDraft {
  languages: string[];
  includeLayers: boolean;
  revision: number;
  results: Result[];
}

function validDraft({ languages, results }: TranslationDraft) {
  return languages.every((s) => typeof s === 'string' && s.trim())
    && results.every((r) => r && typeof r.language === 'string' && Array.isArray(r.texts)
      && r.texts.every((s) => typeof s === 'string'));
}

export default function Translate() {
  const id = useRoute().query.get('project') ?? '';
  const [targets, setTargets] = useState<string[]>([]);
  return <Translator key={id} projectId={id} targets={targets} onChoose={setTargets} />;
}

function Translator({ projectId, targets, onChoose }: { projectId: string; targets: string[]; onChoose: (languages: string[]) => void }) {
  const app = useApp();
  const projects = useProjects();
  const stub = useStub();
  const [choosing, setChoosing] = useState(false);
  const [over, setOver] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [initial] = useState<TranslationDraft>({ languages: targets, includeLayers: false, revision: 0, results: [] });
  const { draft, patch, clear } = useTabDraft('translate.' + projectId, initial, validDraft);
  const { languages, includeLayers, results } = draft;
  const glossary = useGlossary();
  const review = useRef<HTMLElement>(null);
  const task = useTask();
  const source = app.bound('translate');
  const project = projects?.find((p) => p.id === projectId);
  const lines = project ? translationLines(project, includeLayers) : [];
  const count = new Set(lines.map((line) => line.scene)).size;
  const hasLayers = project?.scenes.some((s) => s.elements.some((e) => e.type === 'text' && e.text.trim()));
  const selected = results.filter((r) => languages.includes(r.language));
  const pending = languages.filter((l) => !results.some((r) => r.language === l));
  const stale = results.length > 0 && (draft.revision !== project?.updatedAt || results.some((r) => r.texts.length !== lines.length));
  const canStart = !stale && !task.busy && lines.length > 0 && pending.length > 0;
  const choose = (id: string) => {
    onChoose(languages);
    go(id ? 'translate?project=' + encodeURIComponent(id) : 'translate');
    setChoosing(false);
  };
  const show = () => {
    review.current?.scrollIntoView({ block: 'start' });
    review.current?.focus({ preventScroll: true });
  };
  const translate = (manual: boolean) => {
    if (!project || !canStart) return;
    const automatic = manual ? undefined : source?.adapter.translate;
    void task.run(async (ctx) => {
      const next = [...results];
      for (const language of pending) {
        const rules = automatic && glossary.translation(lines.map((l) => l.text), language);
        const texts = automatic && source && rules
          ? (await automatic.translate({ texts: rules.input, targetLanguage: language, ...(rules.protectedTerms ? { protectedTerms: true } : {}) }, { credentials: source.credentials, ...ctx })).texts
          : lines.map(() => '');
        if (ctx.signal.aborted) return;
        if (texts.length !== lines.length || texts.some((s) => typeof s !== 'string')) throw new Error(`The translation to ${language} came back incomplete. Try again.`);
        // Keep completed languages, even when the next request fails or is cancelled.
        next.push({ language, texts: rules ? rules.restore(texts) : texts });
        patch({ results: [...next], revision: project.updatedAt });
      }
      requestAnimationFrame(show);
    });
  };

  return <AppPage title="Translate a video" name="Translate" className="tr">
    <nav className="tr-pills" aria-label="Translation"><a href="#/translate" aria-current="page">Translate</a><a href="#/glossary">Glossary and rules</a></nav>
    <form className="tr-form" inert={task.busy} onSubmit={(e) => { e.preventDefault(); translate(!source?.adapter.translate); }}>
      <div>Original language<StubButton stub="translate-source" className="tr-field" aria-label="Original language: Auto-detect"><span>Auto-detect</span><ChevronDown size={16} aria-hidden="true" /></StubButton></div><ArrowRight size={18} aria-hidden="true" />
      <div>Translate to<LanguagePicker value={languages} onChange={(languages) => patch({ languages })} /></div>
      <div>Lips<StubButton stub="translate-engine" className="tr-field" aria-label="Lips: Original"><span>Original</span><ChevronDown size={16} aria-hidden="true" /></StubButton></div>
      <Button type="submit" variant="primary" disabled={!canStart}
        aria-label={count && source?.adapter.translate ? `Translate ${plural(count, 'scene')}` : undefined}>
        {source?.adapter.translate ? 'Translate' : 'Start'}
      </Button>
    </form>
    {project && !source?.adapter.translate ? <p className="small muted">Choose a language and press Start to enter your translation here. <a href="#/settings?stage=translate">Set up automatic translation</a></p> : null}
    {task.busy ? <div className="pg-row"><span role="status">{progressText(task.progress, 'Working...')}</span><Button variant="quiet" onClick={task.cancel}>Cancel</Button></div> : null}
    {task.error ? <Notice tone="danger">{task.error}</Notice> : null}
    {!projects ? <Loading /> : project ? <>
      {count ? null : <Notice tone="warn">This project has no script to translate. <a href={`#/studio/${project.id}`}>Open it in the studio</a> to write one.</Notice>}
      <section className="tr-card" aria-label="Chosen project"><div className="tr-top"><i><SceneThumb project={project} /></i><h2>{project.title}</h2><span>{plural(count, 'scene')}</span></div>
        <div className="tr-picture"><SceneThumb project={project} /><IconButton label="Choose something else" disabled={task.busy} onClick={() => choose('')}><X size={17} /></IconButton></div>
        {hasLayers ? <label className="pg-check"><input type="checkbox" checked={includeLayers} disabled={!!results.length || task.busy}
          onChange={(e) => patch({ includeLayers: e.target.checked })} />Include on-screen text</label> : null}
        <div className="tr-end">
          <StubButton stub="translate-advanced" className="btn btn-quiet"><SlidersHorizontal size={16} aria-hidden="true" />Advanced settings</StubButton>
          {source?.adapter.translate && pending.length ? <Button disabled={!canStart} onClick={() => translate(true)}>Enter translations</Button> : null}
          {results.length ? <Button variant="quiet" disabled={task.busy} onClick={() => setDiscarding(true)}>Discard drafts</Button> : null}
          <Button disabled={!selected.length || stale} onClick={show}>Review script</Button>
        </div>
      </section>
      <DataNote stage="translate" />
      {stale ? <Notice tone="warn">The original project changed. Discard the drafts to translate the current version.</Notice> : null}
      {results.length && !stale ? <p className="small muted">Drafts stay in this tab. Choose a language again to see its edits. Only new languages are translated.</p> : null}
    </> : <>
      <section className={`tr-drop ${over ? 'tr-over' : ''}`} aria-label="Video to translate" onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); stub('translate-file'); }}>
        <h2>Choose what to translate</h2><p>A project from this browser is copied into the new language.</p><p>Your original stays as it is.</p>
        <div><StubButton stub="translate-file" className="btn btn-primary">Browse local files</StubButton><Button onClick={() => setChoosing(true)}>Select an existing project</Button></div></section>
      <div className="tr-or">OR</div><StubButton stub="translate-link" className="tr-field tr-link"><Link2 size={16} aria-hidden="true" /><span>Use the address of a video</span></StubButton></>}
    {project && !stale && selected.length ? <Review ref={review} project={project} lines={lines} results={selected} task={task}
      onEdit={(r) => patch({ results: results.map((x) => x.language === r.language ? r : x) })}
      onSaved={(saved) => {
        const remaining = results.filter((r) => !saved.includes(r.language));
        if (remaining.length) patch({ results: remaining });
        else clear();
      }} /> : null}
    <Modal title="Discard translation drafts?" open={discarding} onClose={() => setDiscarding(false)}>
      <p>This removes your translations for this project from this tab.</p>
      <div className="pg-row">
        <Button onClick={() => setDiscarding(false)}>Keep editing</Button>
        <Button onClick={() => { task.cancel(); patch({ results: [], revision: 0 }); setDiscarding(false); }}>Discard all</Button>
      </div>
    </Modal>
    <p className="small muted">Translating a finished video file is not built yet. It will need the local runner, because this page cannot do that work.</p>
    <Modal title="Select a project" open={choosing} onClose={() => setChoosing(false)} width={560}>{choosing ? <Chooser projects={projects ?? []} onPick={choose} /> : null}</Modal>
  </AppPage>;
}
function Chooser({ projects, onPick }: { projects: Project[]; onPick: (id: string) => void }) {
  const [query, setQuery] = useState(''); const shown = projects.filter((p) => p.title.toLowerCase().includes(query.trim().toLowerCase())).sort((a, b) => b.updatedAt - a.updatedAt);
  if (!projects.length) return <><p>There are no projects to translate yet. Create one first.</p><div className="pg-row"><a className="btn" href="#/home">Create a video</a></div></>;
  return <>
    <SearchBox label="Search projects" value={query} onChange={setQuery} />
    {shown.length ? <ul className="tr-list">
      {shown.map((p) => <li key={p.id}>
        <button type="button" onClick={() => onPick(p.id)}>
          <i><SceneThumb project={p} /></i>
          <span>{p.title}</span>
          <small>{plural(p.scenes.length, 'scene')}</small>
        </button>
      </li>)}
    </ul> : <p className="muted">No projects match.</p>}
  </>;
}
