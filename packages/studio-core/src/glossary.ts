import type { Scene } from '@openheygen/contracts';
import { spokenText } from './hash.ts';
import { protectTerms } from './glossary-translation.ts';

export interface GlossaryTerm {
  text: string;
  keep: boolean;
  say: readonly { language: string; text: string }[];
  translate: readonly { language: string; text: string }[];
}

export type Pronounce = (scene: Scene) => string;

// A voice can report "en-US" where the glossary says "English".
function languageName(value: string): string {
  const name = value.trim().toLowerCase();
  if (!/^[a-z]{2,3}(?:[-_][a-z0-9]+)*$/i.test(name)) return name;
  try {
    const locale = new Intl.Locale(name.replaceAll('_', '-'));
    if (locale.language === 'pt' && locale.region === 'BR') return 'portuguese (brazil)';
    if (locale.language === 'zh' && (locale.script || locale.region)) return locale.maximize().script === 'Hant' ? 'chinese (traditional)' : 'chinese (simplified)';
    return new Intl.DisplayNames('en', { type: 'language' }).of(locale.language)?.toLowerCase() ?? name;
  } catch { return name; }
}

function wording(entries: GlossaryTerm['say'], language: string): string | undefined {
  const exact = entries.find((e) => e.language.trim().toLowerCase() === language);
  if (exact) return exact.text;
  const name = languageName(language);
  return (entries.find((e) => e.language && languageName(e.language) === name)
    ?? entries.find((e) => !e.language))?.text;
}

export type Replace = (text: string, resolve: (original: string, replacement: string | null) => string) => string;
const word = /[\p{L}\p{M}\p{N}_]/u;
const unspaced = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Match the longest applicable term once, without feeding its replacement back through the rules. */
function matcher(terms: readonly GlossaryTerm[], kind: 'say' | 'translate', language: string): Replace {
  const rules = new Map<string, string | null>();
  for (const term of terms) {
    const value = kind === 'translate' && term.keep ? null : wording(term[kind], language);
    if (term.text && (value === null || value)) rules.set(term.text.toLowerCase(), value);
  }
  if (!rules.size) return (text) => text;
  const patterns = [...rules.keys()].sort((a, b) => b.length - a.length).map((text) => {
    const chars = Array.from(text);
    const boundary = (ch: string) => word.test(ch) && !unspaced.test(ch);
    const left = boundary(chars[0]!) ? '(?<![\\p{L}\\p{M}\\p{N}_])' : '';
    const right = boundary(chars.at(-1)!) ? '(?![\\p{L}\\p{M}\\p{N}_])' : '';
    return left + escape(text) + right;
  });
  const pattern = new RegExp(patterns.join('|'), 'giu');
  return (text, resolve) => text.replace(pattern, (original: string) => {
    const value = rules.get(original.toLowerCase());
    return value === undefined ? original : resolve(original, value);
  });
}

export function createGlossary(terms: readonly GlossaryTerm[]) {
  const cache = new Map<string, Replace>();
  function forLanguage(kind: 'say' | 'translate', language: string) {
    const key = kind + ':' + language;
    let match = cache.get(key);
    if (!match) { match = matcher(terms, kind, language); cache.set(key, match); }
    return match;
  }
  const pronounce: Pronounce = (scene) => {
    const text = spokenText(scene);
    if (scene.audioAssetId) return text;
    const language = (scene.language ?? scene.voice?.language ?? '').trim().toLowerCase();
    return forLanguage('say', language)(text, (original, value) => value ?? original);
  };

  const translation = (texts: string[], target: string) => protectTerms(texts, forLanguage('translate', target.trim().toLowerCase()));
  return { pronounce, translation };
}
