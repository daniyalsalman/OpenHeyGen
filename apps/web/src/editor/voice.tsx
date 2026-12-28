/** Hearing and choosing voices. */
import type { Scene, Voice, VoiceChoice } from '@openheygen/contracts';
import type { BoundProvider } from '@openheygen/studio-core';
import { Button, IconButton, Notice, Popover, Slider } from '@openheygen/ui-theme';
import { AudioLines, Check, Pause, Play } from 'lucide-react';
import { useEffect, useState } from 'react';
import { SetupNotice, useVoices, voiceChoice } from '../pages/common/sources.tsx';
import { useGlossary } from '../pages/glossary/use-glossary.ts';
import { SearchBox } from '../pages/common/ui.tsx';
import { messageOf, useTask } from '../pages/common/use-task.ts';
import { useApp } from '../services.tsx';
import { useEditor } from './context.tsx';
import { percent } from './controls.tsx';
import { describeEstimate } from './generate.ts';
import { playSound, stopSound, usePlaying } from './sound.ts';

const SAMPLE = 'Hello. This is how I sound when I read your script.';
const MAX_SAMPLE = 160;
/** Enough of the script to judge the voice, cut at a word, because every character may cost money. */
export function sampleText(script: string): string {
  const text = script.replace(/\s+/g, ' ').trim();
  if (text.length <= MAX_SAMPLE) return text || SAMPLE;
  const cut = text.slice(0, MAX_SAMPLE + 1); const space = cut.lastIndexOf(' ');
  return cut.slice(0, space > MAX_SAMPLE / 2 ? space : MAX_SAMPLE);
}
/** Paid samples, kept until the page is reloaded so the same words in the same voice are never paid for twice. */
const samples = new Map<string, Blob>();
const sampleKey = (v: VoiceChoice, text: string) => JSON.stringify([v.providerId, v.voiceId, v.speed, text]);

export function VoiceSample({ scene, voice, source, className = 'ed-mini' }: { scene: Scene; voice: VoiceChoice; source: BoundProvider | null; className?: string }) {
  const { toast } = useApp();
  const { pronounce } = useGlossary();
  const text = sampleText(pronounce({ ...scene, voice })); const key = sampleKey(voice, text); const stage = source?.adapter.voice;
  const playing = usePlaying(key); const { run, busy, error, cancel } = useTask();
  if (!stage || !source) return null;
  const { name, location } = source.adapter.manifest; const cost = stage.estimate({ text, voiceId: voice.voiceId, speed: voice.speed });
  const play = (blob: Blob) => playSound(key, blob, voice.volume).catch((e: unknown) => toast(messageOf(e)));
  const make = async (close?: () => void) => {
    const made = await run((ctx) => stage.speak({ text, voiceId: voice.voiceId, speed: voice.speed }, { credentials: source.credentials, ...ctx }));
    if (made) { samples.set(key, made.audio); close?.(); await play(made.audio); }
  };
  const saved = samples.get(key); const free = cost.usd === 0 && location !== 'remote';
  if (saved || playing) return <button type="button" className={className} aria-label={playing ? 'Stop the sample' : `Play a sample of ${voice.name}`} title={playing ? 'Stop' : 'Play the sample again. No extra cost.'} onClick={() => (playing ? stopSound() : saved && void play(saved))}>{playing ? <Pause size={13} /> : <Play size={13} />}</button>;
  return <Popover label={`Hear a sample of ${voice.name}`} title={`Hear this script in ${voice.name}. ${free ? 'Free.' : `Cost: ${describeEstimate(cost)}.`}`} className={className} width={250} trigger={<Play size={13} />}>
    {(close) => <div className="ed-form">
      <p className="small">Sends {text.length} characters to {name}. Cost: {describeEstimate(cost)}. {cost.usd === null ? cost.note : ''}</p>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {busy ? <Button block onClick={cancel}>Making the sample. Cancel</Button> : <Button variant="primary" block onClick={() => void make(close)}><Play size={15} />{error ? 'Try again' : 'Play sample'}</Button>}
    </div>}
  </Popover>;
}

/** The small voice button in the script panel. */
export function VoicePill({ scene }: { scene: Scene }) {
  const { state, openTool, voiceFor } = useEditor(); const { voice } = scene;
  return <span className="ed-pill">
    <button type="button" className="ed-pill-name" title={voice ? 'Change the voice' : 'Choose a voice'} onClick={() => { state.select(scene.id); openTool('avatar'); }}>{voice ? voice.name : 'Choose voice'}</button>
    {voice ? <VoiceSample scene={scene} voice={voice} source={voiceFor(scene)} /> : null}
  </span>;
}

/** Speed and volume of a generated voice. */
export function VoiceSliders({ scene, voice }: { scene: Scene; voice: VoiceChoice }) {
  const { state, voiceFor } = useEditor(); const range = voiceFor(scene)?.adapter.voice?.speed;
  const set = (patch: Partial<VoiceChoice>, key: string) => state.updateScene(scene.id, (s) => (s.voice ? { ...s, voice: { ...s.voice, ...patch } } : s), { key: `${key}:${scene.id}` });
  return <>
    <Slider label="Speed" min={range?.min ?? 0.5} max={range?.max ?? 2} step={0.05} value={voice.speed} format={(v) => `${v.toFixed(2)}x`} onChange={(speed) => set({ speed }, 'speed')} />
    <Slider label="Volume" min={0} max={1} step={0.05} value={voice.volume} format={percent} onChange={(volume) => set({ volume }, 'volume')} />
  </>;
}
export function VoiceSettingsButton({ scene }: { scene: Scene }) {
  const { state, openTool } = useEditor(); const { voice } = scene;
  return <Popover label="Voice settings" className="ed-mini" width={260} trigger={<AudioLines size={15} />}>{(close) => <div className="ed-form">
    {scene.audioAssetId ? <p className="small">This scene uses a recording. Speed and volume are for generated voices.</p> : <>
      <b className="ed-clip">{voice ? voice.name : 'No voice yet'}</b>
      {voice ? <><VoiceSliders scene={scene} voice={voice} /><p className="small muted">A new speed means this scene must be generated again. Volume does not.</p></> : null}
      <Button block onClick={() => { close(); state.select(scene.id); openTool('avatar'); }}>{voice ? 'Change the voice' : 'Choose a voice'}</Button></>}
  </div>}</Popover>;
}

export function VoicePicker({ value, onPick }: { value: VoiceChoice | null; onPick: (v: VoiceChoice) => void }) {
  const { source, voices, loading, error, reload } = useVoices();
  const [query, setQuery] = useState(''); const [limit, setLimit] = useState(30);
  useEffect(() => setLimit(30), [query]);
  if (!source) return <SetupNotice stage="voice" purpose="Choosing a voice" />;
  const id = source.adapter.manifest.id; const range = source.adapter.voice?.speed ?? { min: 0.5, max: 2 }; const licences = voices ? source.adapter.notices?.() ?? [] : []; const q = query.trim().toLowerCase();
  const shown = voices?.filter((v) => !q || [v.name, v.language, v.gender, v.description].some((x) => x?.toLowerCase().includes(q))) ?? [];
  return <div className="ed-stack">
    {error ? <Notice tone="danger">{error} <Button onClick={reload}>Try again</Button></Notice> : null}
    {loading ? <p className="small muted" role="status">Getting voices from {source.adapter.manifest.name}</p> : null}
    {licences.map((n) => <Notice key={n} tone="warn">{n}</Notice>)}
    {voices ? <><SearchBox label="Search voices" value={query} onChange={setQuery} />
      {shown.length ? <ul className="ed-voices">{shown.slice(0, limit).map((v) => <VoiceRow key={v.id} voice={v} chosen={value?.providerId === id && value.voiceId === v.id}
        onPick={() => onPick({ ...voiceChoice(id, v), speed: Math.min(range.max, Math.max(range.min, value?.speed ?? 1)), volume: value?.volume ?? 1 })} />)}</ul> : <p className="small muted">{voices.length ? 'No voices match. Try another word.' : 'This source has no voices yet.'}</p>}
      {shown.length > limit ? <Button block onClick={() => setLimit((l) => l + 60)}>Show more voices</Button> : null}</> : null}
  </div>;
}
function VoiceRow({ voice, chosen, onPick }: { voice: Voice; chosen: boolean; onPick: () => void }) {
  const { toast } = useApp(); const key = `voice:${voice.id}`; const playing = usePlaying(key); const { previewUrl } = voice;
  return <li>
    {previewUrl ? <IconButton label={playing ? `Stop ${voice.name}` : `Play the free sample of ${voice.name}`} onClick={() => (playing ? stopSound() : void playSound(key, previewUrl).catch((e: unknown) => toast(messageOf(e))))}>{playing ? <Pause size={15} /> : <Play size={15} />}</IconButton> : <AudioLines size={15} className="ed-voice-icon" aria-hidden="true" />}
    <button type="button" className="ed-voice" aria-pressed={chosen} onClick={onPick}><span><b>{voice.name}</b><span className="small muted">{[voice.language, voice.gender, voice.description].filter(Boolean).join(', ')}</span></span>{chosen ? <Check size={15} /> : null}</button>
  </li>;
}
