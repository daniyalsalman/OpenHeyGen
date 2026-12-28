/** The one contract every AI source implements: local, ImagineArt, or the user's own vendor key. */

export type Stage = 'voice' | 'talking-photo' | 'script' | 'translate' | 'image';
/** browser = no AI service, runs in the page. local = the user's machine. remote = a vendor over the internet. */
export type ProviderLocation = 'browser' | 'local' | 'remote';

export interface CredentialField {
  key: string;
  label: string;
  /** Secret values are never logged, exported or placed in URLs. */
  secret: boolean;
  required: boolean;
  placeholder?: string;
  help?: string;
  /** Used when the user leaves an optional field empty. */
  defaultValue?: string;
}

export interface ProviderManifest {
  id: string;
  name: string;
  tagline: string;
  location: ProviderLocation;
  stages: Stage[];
  credentials: CredentialField[];
  /** Plain-language statement of what leaves the browser. Shown before first use. */
  dataSent: string;
  /** True if it can be called from a static site. False means the local runner is needed. */
  worksInBrowser: boolean;
  keyUrl?: string;
  docsUrl?: string;
}

export interface Progress { phase: 'uploading' | 'queued' | 'running' | 'downloading'; note?: string; fraction?: number }

/**
 * Remembers a job that may cost money, so a dropped connection or a reload never pays for it twice.
 * The caller keeps the record. Adapters only report to it.
 */
export interface JobLog {
  /** A ticket from an earlier attempt. Collect that job instead of starting another. */
  resume?: string;
  /** Call right before the request that can cost money. */
  sending(): Promise<void>;
  /** Call once the job is accepted. The ticket must be enough to find it again, and must hold no secret. */
  accepted(ticket: string): Promise<void>;
  /** Call when nothing is left to collect: the job was refused, failed or was cancelled at the source. */
  over(): Promise<void>;
}

export interface RunContext {
  credentials: Readonly<Record<string, string>>;
  signal: AbortSignal;
  onProgress?: (p: Progress) => void;
  /** Injected so adapters can be tested with recorded responses. */
  fetch?: typeof fetch;
  /** Absent for work that is not tracked, such as a short voice sample. */
  job?: JobLog;
}

export interface Estimate { usd: number | null; note: string }
export interface CheckResult { ok: boolean; message: string }

export interface Voice { id: string; name: string; language?: string; gender?: string; description?: string; previewUrl?: string }
export interface WordTiming { text: string; start: number; end: number }
export interface VoiceRequest { text: string; voiceId: string; /** 0.5 to 2, 1 is normal */ speed: number; language?: string }
export interface VoiceResult { audio: Blob; words?: WordTiming[] }

export interface TalkingPhotoRequest { photo: Blob; audio: Blob; durationSec: number; resolution: '480p' | '720p'; motionPrompt?: string }
export interface TalkingPhotoResult { video: Blob }

export interface VoiceStage {
  maxChars: number;
  /** Speeds it can speak at. 0.5 to 2 when absent. */
  speed?: { min: number; max: number };
  listVoices(ctx: RunContext): Promise<Voice[]>;
  speak(req: VoiceRequest, ctx: RunContext): Promise<VoiceResult>;
  estimate(req: VoiceRequest): Estimate;
}
export interface TalkingPhotoStage {
  minSeconds: number;
  maxSeconds: number;
  resolutions: Array<'480p' | '720p'>;
  /** False when motionPrompt would be ignored with these settings. True when absent. */
  usesMotion?(credentials: Readonly<Record<string, string>>): boolean;
  animate(req: TalkingPhotoRequest, ctx: RunContext): Promise<TalkingPhotoResult>;
  estimate(req: { durationSec: number; resolution: '480p' | '720p' }): Estimate;
}
export interface ScriptStage { write(req: { instruction: string; language?: string; targetSeconds?: number }, ctx: RunContext): Promise<{ scenes: string[] }> }
export interface TranslateStage {
  /** With protected terms, preserve each [[G0]]-style marker exactly once in its own line. */
  translate(req: { texts: string[]; targetLanguage: string; protectedTerms?: boolean }, ctx: RunContext): Promise<{ texts: string[] }>;
}
export interface ImageStage {
  create(req: { prompt: string; aspect: '16:9' | '9:16' | '1:1' }, ctx: RunContext): Promise<{ image: Blob }>;
  estimate(): Estimate;
}

export interface ProviderAdapter {
  manifest: ProviderManifest;
  /** Cheap call that proves the key or server works. Must never start paid work. */
  check(ctx: RunContext): Promise<CheckResult>;
  /** For sources whose limits depend on the user's own setup. Runs before a script is split, so maxChars, minSeconds and maxSeconds are right. Free. */
  prepare?(ctx: RunContext): Promise<void>;
  /** Licence limits of what is installed, in plain words. Known after prepare(). Shown wherever its work is used. */
  notices?(): string[];
  voice?: VoiceStage;
  talkingPhoto?: TalkingPhotoStage;
  script?: ScriptStage;
  translate?: TranslateStage;
  image?: ImageStage;
}

export type ProviderErrorCode =
  | 'auth' | 'balance' | 'rate-limit' | 'rejected' | 'invalid-input'
  | 'network' | 'unsupported' | 'timeout' | 'cancelled' | 'unknown'
  /** It may already have been sent and charged. Only the user can decide to send it again. */
  | 'unconfirmed';

/** Every adapter converts vendor failures to this, with a message a person can act on. */
export class ProviderError extends Error {
  readonly code: ProviderErrorCode;
  readonly providerId: string;
  readonly retryAfterSec: number | undefined;
  constructor(providerId: string, code: ProviderErrorCode, message: string, retryAfterSec?: number) {
    super(message);
    this.name = 'ProviderError';
    this.providerId = providerId;
    this.code = code;
    this.retryAfterSec = retryAfterSec;
  }
}
