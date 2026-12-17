// Optional on-device writing help via Chrome's built-in Prompt API (Gemini Nano). Everything
// runs locally on the user's machine: prompt text is never sent to any server by Prompt Vault.
// Feature-detected at runtime: when the API or model is unavailable the UI simply hides the
// buttons. Model download (if needed) is started only from an explicit user click.

type Availability = 'unavailable' | 'downloadable' | 'downloading' | 'available';

interface LanguageModelSession {
  prompt(input: string, options?: { signal?: AbortSignal }): Promise<string>;
  destroy(): void;
}

interface LanguageModelApi {
  availability(options?: unknown): Promise<Availability>;
  create(
    options?: LanguageOptions & {
      signal?: AbortSignal;
      initialPrompts?: Array<{ role: string; content: string }>;
      /** Chrome reports model download progress here ("downloadprogress", loaded 0 to 1). */
      monitor?: (m: EventTarget) => void;
    },
  ): Promise<LanguageModelSession>;
}

interface LanguageOptions {
  expectedInputs: Array<{ type: 'text'; languages: string[] }>;
  expectedOutputs: Array<{ type: 'text'; languages: string[] }>;
}

// Chrome asks for the same options in availability() and create(); without an output language
// create() logs "No output language was specified in a LanguageModel API request".
const LANGUAGE_OPTIONS: LanguageOptions = {
  expectedInputs: [{ type: 'text', languages: ['en'] }],
  expectedOutputs: [{ type: 'text', languages: ['en'] }],
};

function api(): LanguageModelApi | null {
  const lm = (globalThis as { LanguageModel?: LanguageModelApi }).LanguageModel;
  return lm && typeof lm.availability === 'function' && typeof lm.create === 'function' ? lm : null;
}

/**
 * Where on-device AI stands on this browser. "downloadable" and "downloading" mean Chrome still
 * has to fetch its model (Chrome does that, from Google, on the first use; Prompt Vault sends
 * nothing), so the editor says so before the user clicks.
 */
export async function aiStatus(): Promise<Availability> {
  const lm = api();
  if (!lm) return 'unavailable';
  try {
    return await lm.availability(LANGUAGE_OPTIONS);
  } catch {
    return 'unavailable';
  }
}

/** True when on-device AI can be used (possibly after a one-time model download). */
export async function aiAvailable(): Promise<boolean> {
  return (await aiStatus()) !== 'unavailable';
}

export type AiTask = 'improve' | 'variation' | 'title' | 'tags';

/**
 * Chrome's on-device model reads and writes English, Spanish, Japanese, German and French. Text
 * in Bangla (Bengali script) is not supported yet, so the editor explains that instead of
 * returning a poor result.
 */
export function aiUnsupportedText(text: string): boolean {
  return /[\u0980-\u09FF]/.test(text);
}

const SYSTEM =
  'You help users write reusable text templates ("prompts"). Never add commentary. ' +
  'Keep any {{placeholder}} tokens exactly as written.';

function instruction(task: AiTask, title: string, body: string): string {
  switch (task) {
    case 'improve':
      return `Rewrite this template to be clearer and more effective. Keep the same language, intent and every {{placeholder}}. Reply with only the rewritten template.\n\n${body}`;
    case 'variation':
      return `Write one alternative version of this template that reaches the same goal with a different structure or wording. Keep the same language and every {{placeholder}}. Reply with only the new template.\n\n${body}`;
    case 'title':
      return `Suggest a short title (max 6 words) for this template. Reply with only the title, no quotes.\n\n${body}`;
    case 'tags':
      return `Suggest up to 4 short lowercase tags for this template${title ? ` titled "${title}"` : ''}. Reply with only the tags, comma-separated.\n\n${body}`;
  }
}

/**
 * Run one task. Rejects when unavailable or aborted. `onDownload` receives Chrome's model
 * download progress (0 to 1) when the model is not on this computer yet.
 */
export async function runAi(
  task: AiTask,
  input: { title: string; body: string },
  signal?: AbortSignal,
  onDownload?: (loaded: number) => void,
): Promise<string> {
  const lm = api();
  if (!lm) throw new Error('unavailable');
  // Chrome always fires at least two "downloadprogress" events (0 and 1) from create(), even
  // when its model is already on this computer. Report progress only when a download is really
  // needed, or every click would claim the model is being downloaded again.
  const needsDownload = (await aiStatus()) !== 'available';
  const session = await lm.create({
    ...LANGUAGE_OPTIONS,
    signal,
    initialPrompts: [{ role: 'system', content: SYSTEM }],
    monitor: (m) =>
      m.addEventListener('downloadprogress', (e) => {
        if (!needsDownload) return;
        const loaded = (e as Event & { loaded?: number }).loaded;
        if (typeof loaded === 'number') onDownload?.(loaded);
      }),
  });
  try {
    const out = await session.prompt(instruction(task, input.title, input.body.slice(0, 6000)), {
      signal,
    });
    return out.trim();
  } finally {
    session.destroy();
  }
}

/** Parse a comma/newline separated tag suggestion into clean tags. */
export function parseTags(text: string): string[] {
  return [
    ...new Set(
      text
        .split(/[,\n]/)
        .map((s) =>
          s
            .replace(/^[#\s\-*]+/, '')
            .trim()
            .toLowerCase(),
        )
        .filter((s) => s !== '' && s.length <= 32),
    ),
  ].slice(0, 4);
}
