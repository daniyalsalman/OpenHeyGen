import { Notice } from '@openheygen/ui-theme';
import { FileDown, Languages, Pencil, Trash2 } from 'lucide-react';
import { go } from '../../router.ts';
import { CardMenu } from '../common/card-menu.tsx';
import { Page } from '../common/ui.tsx';
import { useUndo } from '../common/undo.tsx';
import { useTask } from '../common/use-task.ts';
import { termStore } from './terms.ts';
import { useTransfer } from './transfer.tsx';

export function GlossaryHome() {
  const terms = termStore.use(); const task = useTask(); const undo = useUndo(); const { save } = useTransfer(task.run);
  const sum = (f: 'say' | 'translate') => terms.reduce((n, t) => n + t[f].length, 0);
  const clear = () => task.run(async () => { const before = termStore.get(); termStore.set([]); undo.offer({ label: 'Deleted every term', undo: async () => termStore.set(before) }); });
  return <Page title="Brand glossary" className="pg-lib gh-page">
    {task.error ? <Notice tone="danger">{task.error}</Notice> : null}
    <section className="gh" aria-label="Overview"><div className="gh-top"><i aria-hidden="true"><Languages size={26} /></i><div><h2><a href="#/glossary/terms">Brand glossary</a></h2><p>Kept in this browser</p></div>
      <a className="icon-btn" href="#/glossary/terms" aria-label="Edit the terms" title="Edit the terms"><Pencil size={16} aria-hidden="true" /></a>
      <CardMenu name="the glossary" actions={[{ label: 'Edit the terms', icon: Pencil, onSelect: () => go('glossary/terms') }, { label: 'Export', icon: FileDown, disabled: !terms.length, onSelect: save }, { label: 'Delete all terms', icon: Trash2, danger: true, disabled: !terms.length, onSelect: () => void clear() }]} /></div>
      <dl>{([['Terms', terms.length], ['Pronunciations', sum('say')], ['Translations', sum('translate')], ['Kept as they are', terms.filter((t) => t.keep).length]] as const).map(([name, n]) => <div key={name}><dt>{name}</dt><dd>{n}</dd></div>)}</dl></section>
    <div className="pg-row"><p className="muted">Studio uses pronunciations when it makes a voice. Your script and captions keep the original spelling. Automatic translation uses your translations and keeps protected terms as written.</p><a href="#/glossary/terms" className="btn">Edit terms</a></div>
    {undo.bar}
  </Page>;
}
