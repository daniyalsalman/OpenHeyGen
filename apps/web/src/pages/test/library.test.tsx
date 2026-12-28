// @vitest-environment jsdom
/** The library pages with real storage. Only the browser gaps and the translation source are stand-ins. */
import 'fake-indexeddb/auto';
import type { ProviderAdapter } from '@openheygen/contracts';
import { openStore, type StudioStore } from '@openheygen/studio-core';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { AppProvider } from '../../services.tsx';
import { App } from '../../shell/app.tsx';
import { setUpBrowser } from '../../test/browser.ts';
import { draftProject } from '../common/projects.ts';

vi.mock('@openheygen/providers', async (load) => {
  const real = await load<typeof import('@openheygen/providers')>();
  const cloud: ProviderAdapter = {
    manifest: { id: 'cloud', name: 'Cloud', tagline: 'Test source.', location: 'remote', stages: ['translate'], worksInBrowser: true, dataSent: 'Everything.', credentials: [{ key: 'apiKey', label: 'API key', secret: true, required: true }] },
    check: async () => ({ ok: true, message: 'Works.' }),
    translate: { translate: async ({ texts, targetLanguage }) => { if (targetLanguage === 'Thai') throw new Error('Thai is not possible.'); return { texts: texts.map((t) => `${targetLanguage}: ${t}`) }; } },
  };
  const providers = [...real.providers, cloud]; return { ...real, providers, getProvider: (id: string) => providers.find((p) => p.manifest.id === id) };
});

let store: StudioStore; let root: Root; let n = 0;
beforeEach(async () => { setUpBrowser(); localStorage.clear(); sessionStorage.clear(); document.body.innerHTML = '<div id="root"></div>'; store = await openStore(`library-pages-${n++}`); });
afterEach(async () => { await act(async () => root.unmount()); });
async function open(path: string): Promise<void> { location.hash = `#/${path}`; root = createRoot(document.getElementById('root')!); await act(async () => root.render(<AppProvider store={store}><App /></AppProvider>)); }
async function until<T>(what: string, find: () => T | null | undefined | false | Promise<T | null | undefined | false>): Promise<T> {
  for (let i = 0; i < 300; i++) { const hit = await find(); if (hit) return hit; await act(async () => { await new Promise((r) => { setTimeout(r, 10); }); }); }
  throw new Error(`Never found: ${what}. On screen: ${document.body.textContent?.slice(0, 1500)}`);
}
const named = (css: string, name: string) => until(`${css} ${name}`, () => [...document.querySelectorAll<HTMLElement>(css)].find((e) => (e.getAttribute('aria-label') ?? e.textContent ?? '').trim() === name));
/** A press gives the button the focus first, as in a browser. click() alone does not. */
const click = async (e: HTMLElement) => { await until('a button that is ready', () => !(e as HTMLButtonElement).disabled); await act(async () => { e.focus(); e.click(); }); };
const press = async (name: string) => click(await named('button', name));
const type = (e: HTMLInputElement | HTMLTextAreaElement, text: string) => act(async () => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), 'value')!.set!.call(e, text); e.dispatchEvent(new Event('input', { bubbles: true })); });
const focused = (name: string) => until(`the focus on ${name}`, () => { const e = document.activeElement; return (e?.getAttribute('aria-label') ?? e?.textContent) === name; });
const add = async (title: string, more = {}) => { const p = { ...draftProject({ title, scripts: ['Hello.'] }), ...more }; await store.projects.put(p); return p; };

test('ticked projects go to a folder and to the trash, and both can be undone', async () => {
  localStorage.setItem('ov.folders', JSON.stringify([{ id: 'f', name: 'Spring', parentId: null, createdAt: 1 }]));
  const a = await add('One'); const b = await add('Two'); const get = async (id: string) => (await store.projects.get(id))!;
  await open('projects'); const tick = async () => { for (const box of await until('two ticks', () => { const all = [...document.querySelectorAll<HTMLElement>('.lc-grid input[type=checkbox]')]; return all.length === 2 && all; })) await click(box); };
  await tick(); await press('Move the selected projects'); await press('Spring');
  await until('both in the folder', async () => (await get(a.id)).folderId === 'f' && (await get(b.id)).folderId === 'f');
  await press('Undo'); await until('both back', async () => !(await get(a.id)).folderId && !(await get(b.id)).folderId);
  await tick(); await press('Move the selected projects to the trash');
  await until('both in the trash', async () => (await get(a.id)).trashedAt && (await get(b.id)).trashedAt); await until('none on the page', () => !document.querySelector('.lc-grid'));
  await press('Undo'); await until('both restored', async () => !(await get(a.id)).trashedAt && !(await get(b.id)).trashedAt);
});

test('the trash restores one project, and asks before it deletes', async () => {
  const back = await add('Bring back', { trashedAt: 5 }); const gone = await add('Let go', { trashedAt: 6 }); await add('Not here');
  await open('trash'); await named('button', 'Restore Bring back'); expect(document.querySelector('.lc-grid')!.textContent).not.toContain('Not here');
  await press('Restore Bring back'); await until('restored', async () => !(await store.projects.get(back.id))!.trashedAt);
  await press('Delete Let go for ever'); await named('dialog button', 'Keep'); expect(await store.projects.get(gone.id)).toBeDefined();
  await press('Delete for ever'); await until('deleted', async () => !(await store.projects.get(gone.id))); expect(await store.projects.list()).toHaveLength(2);
});

test('several languages become several copies, and one that fails does not cost the others', async () => {
  localStorage.setItem('ov.settings', JSON.stringify({ sources: { translate: 'cloud' } })); sessionStorage.setItem('ov.keys.cloud', '{"apiKey":"k"}');
  const original = await add('Tour'); await open(`translate?project=${original.id}`);
  const pick = async (label: string) => click(await until(`language ${label}`, () => [...document.querySelectorAll('.tr-langs label')].find((l) => l.textContent === label)?.querySelector('input')));
  await press('Translate to: Choose languages'); await pick('Dutch'); await pick('Spanish'); await pick('Thai');
  await press('Translate 1 scene'); await until('the reason', () => document.body.textContent!.includes('Thai is not possible.'));
  await press('Create 2 translated copies');
  const copies = await until('two copies', async () => { const all = (await store.projects.list()).filter((p) => p.id !== original.id); return all.length === 2 && all; });
  expect(copies.map((p) => [p.title, p.scenes[0]!.script]).sort()).toEqual([['Tour (Dutch)', 'Dutch: Hello.'], ['Tour (Spanish)', 'Spanish: Hello.']]); await until('the projects page', () => location.hash === '#/projects');
});

test('a brand style becomes a system of its own', async () => {
  await open('brand/new'); await press('Start from Pine desk');
  const kit = await until('the system', async () => (await store.brandKits.list())[0]); expect(kit).toMatchObject({ name: 'Pine desk', logoAssetId: null }); await until('its page', () => location.hash === `#/brand/${kit.id}`);
  await press('Remove panel'); await until('one colour less', async () => (await store.brandKits.get(kit.id))!.colors.length === kit.colors.length - 1);
  await press('Undo'); await until('all colours', async () => (await store.brandKits.get(kit.id))!.colors.length === kit.colors.length);
});

test('undoing a removed colour keeps what was changed after it', async () => {
  await store.brandKits.put({ id: 'kit', name: 'Before', colors: ['#111111', '#222222', '#333333'], logoAssetId: null, createdAt: 1 });
  const kit = async () => (await store.brandKits.get('kit'))!;
  await open('brand/kit'); await press('Remove main text'); await named('button', 'Undo'); expect((await kit()).colors).toHaveLength(2);
  await press('Before, rename'); await type(await until('the name', () => document.querySelector<HTMLInputElement>('.by-head input')), 'After'); await press('Save name');
  await until('the new name', async () => (await kit()).name === 'After'); await focused('After, rename');
  await press('Undo'); await until('all colours', async () => (await kit()).colors.length === 3); expect(await kit()).toMatchObject({ name: 'After', colors: ['#111111', '#222222', '#333333'] });
});

test('the focus stays in the list when a project goes away', async () => {
  await add('One'); await open('projects'); (await named('button', 'New folder')).focus(); await press('New folder'); await press('Cancel'); await focused('New folder');
  const more = await named('button', 'More for One'); more.focus(); await click(more); await press('Move to trash'); await focused('Undo');
  await press('Undo'); await focused('Open One');
});

test('no window on the avatar page puts a form inside a form', async () => {
  await open('avatar'); await click(await until('the plus tile', () => document.querySelector<HTMLElement>('.av-add')));
  await until('the questions for a new avatar', () => document.querySelector('dialog[open] form')); expect(document.querySelector('form form')).toBeNull();
});

test('batch mode names a script it cannot save, and saves nothing', async () => {
  await open('batch'); await press('Add a script'); await type(await until('the text', () => document.querySelector<HTMLTextAreaElement>('.bt-body textarea')), 'Hello.');
  await press('Save as projects'); await until('the reason', () => document.body.textContent!.includes('Script 2 has no avatar.')); expect(await store.projects.list()).toHaveLength(0);
});

test('automatic translation restores glossary terms before review and keeps the target language', async () => {
  localStorage.setItem('ov.settings', JSON.stringify({ sources: { translate: 'cloud' } }));
  sessionStorage.setItem('ov.keys.cloud', '{"apiKey":"k"}');
  localStorage.setItem('ov.glossary', JSON.stringify([
    { id: 'a', text: 'Hello', translate: [{ id: 'fr', language: 'French', text: 'Bonjour' }] },
    { id: 'b', text: 'Nova', keep: true },
  ]));
  const project = draftProject({ title: 'Intro', scripts: ['Hello Nova.'] });
  await store.projects.put(project);
  await open(`translate?project=${project.id}`);
  await press('Translate to: Choose languages');
  await click(await until('French', () => [...document.querySelectorAll('.tr-langs label')].find((l) => l.textContent === 'French')?.querySelector('input')));
  await press('Translate 1 scene');
  const reviewed = await until('translated script', () => document.querySelector<HTMLTextAreaElement>('.tr textarea'));
  expect(reviewed.value).toBe('French: Bonjour Nova.');
  await press('Create translated copy');
  const copy = await until('translated copy', async () => (await store.projects.list()).find((p) => p.id !== project.id));
  expect(copy.scenes[0]).toMatchObject({ script: 'French: Bonjour Nova.', language: 'French' });
  expect((await store.projects.get(project.id))!.scenes[0]!.script).toBe('Hello Nova.');
});

test('a slider is called by its label and says its value the way it is shown', async () => {
  const { id } = await add('One'); await open(`studio/${id}`); await press('Preview volume, 100%');
  const slider = await until('the slider', () => document.querySelector('input[type=range][aria-label="Preview volume"]')); expect(slider.getAttribute('aria-valuetext')).toBe('100%');
});
