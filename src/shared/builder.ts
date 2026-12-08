// Visual prompt builder model: ordered sections rendered to Markdown-style text, and parsed back.
// Round trips are lossless by construction: parse() only returns sections when building them
// reproduces the input exactly; anything else comes back as one raw section with the original
// text untouched.

export type SectionKind =
  | 'role'
  | 'objective'
  | 'task'
  | 'context'
  | 'background'
  | 'instructions'
  | 'requirements'
  | 'constraints'
  | 'examples'
  | 'reference'
  | 'output'
  | 'tone'
  | 'language'
  | 'quality'
  | 'custom';

export const SECTION_KINDS: SectionKind[] = [
  'role',
  'objective',
  'task',
  'context',
  'background',
  'instructions',
  'requirements',
  'constraints',
  'examples',
  'reference',
  'output',
  'tone',
  'language',
  'quality',
  'custom',
];

export interface BuilderSection {
  id: string;
  kind: SectionKind;
  /** The heading written into the prompt ("" for a preamble with no heading). */
  heading: string;
  body: string;
  enabled: boolean;
}

/** Render enabled sections. Headings become "## Heading" lines; sections are blank-line separated. */
export function buildPrompt(sections: readonly BuilderSection[]): string {
  return sections
    .filter((s) => s.enabled && (s.heading.trim() !== '' || s.body.trim() !== ''))
    .map((s) =>
      s.heading.trim() === ''
        ? s.body.trim()
        : `## ${s.heading.trim()}\n${s.body.trim()}`.trimEnd(),
    )
    .join('\n\n');
}

/** Map a heading back to a section kind using the given labels (any language), else custom. */
export function kindForHeading(
  heading: string,
  labels: Readonly<Record<SectionKind, string>>,
): SectionKind {
  const h = heading.trim().toLocaleLowerCase();
  for (const k of SECTION_KINDS)
    if (k !== 'custom' && labels[k].toLocaleLowerCase() === h) return k;
  return 'custom';
}

let seq = 0;
const sid = (): string => `s${Date.now().toString(36)}${(seq++).toString(36)}`;

/**
 * Split text on "## " headings. Returns `lossless: false` (one raw section holding the exact
 * input) when the text cannot be rebuilt byte for byte from sections.
 */
export function parsePrompt(
  text: string,
  labels: Readonly<Record<SectionKind, string>>,
): { sections: BuilderSection[]; lossless: boolean } {
  const raw = (): { sections: BuilderSection[]; lossless: boolean } => ({
    sections: [{ id: sid(), kind: 'custom', heading: '', body: text, enabled: true }],
    lossless: false,
  });
  if (text.trim() === '') return { sections: [], lossless: true };
  const lines = text.split('\n');
  const sections: BuilderSection[] = [];
  let current: BuilderSection | null = null;
  const pre: string[] = [];
  for (const line of lines) {
    const m = /^## (.+)$/.exec(line);
    if (m) {
      current = {
        id: sid(),
        kind: kindForHeading(m[1]!, labels),
        heading: m[1]!.trim(),
        body: '',
        enabled: true,
      };
      sections.push(current);
    } else if (current) current.body += (current.body === '' ? '' : '\n') + line;
    else pre.push(line);
  }
  const preamble = pre.join('\n');
  if (preamble.trim() !== '')
    sections.unshift({ id: sid(), kind: 'custom', heading: '', body: preamble, enabled: true });
  for (const s of sections) s.body = s.body.replace(/^\n+|\n+$/g, '');
  if (sections.length === 0 || buildPrompt(sections) !== text) return raw();
  return { sections, lossless: true };
}

export function newSection(kind: SectionKind, heading: string, body = ''): BuilderSection {
  return { id: sid(), kind, heading, body, enabled: true };
}

/** Move a section up (-1) or down (+1); returns a new array. */
export function moveSection(
  sections: readonly BuilderSection[],
  id: string,
  delta: -1 | 1,
): BuilderSection[] {
  const i = sections.findIndex((s) => s.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= sections.length) return [...sections];
  const out = [...sections];
  [out[i], out[j]] = [out[j]!, out[i]!];
  return out;
}
