import type { Category, Prompt } from './types';

// Curated starter prompts, installable from onboarding and the options page. Ids are STABLE,
// so installing a pack twice never duplicates anything (merge-import skips existing ids), and
// the content is generic — no personal names, no sample secrets.

export interface StarterPack {
  id: 'essentials-en' | 'essentials-bn';
  /** i18n key for the pack name. */
  nameKey: 'packEssentialsEn' | 'packEssentialsBn';
  lang: 'en' | 'bn';
  prompts: Array<
    Pick<Prompt, 'id' | 'title' | 'body' | 'category' | 'tags'> & { shortcut?: string }
  >;
}

const STARTER_CATEGORIES: Array<{ id: string; en: string; bn: string }> = [
  { id: 'starter-writing', en: 'Writing', bn: 'লেখা' },
  { id: 'starter-work', en: 'Work', bn: 'কাজ' },
  { id: 'starter-ai', en: 'AI assistants', bn: 'এআই সহকারী' },
];

export const STARTER_PACKS: StarterPack[] = [
  {
    id: 'essentials-en',
    nameKey: 'packEssentialsEn',
    lang: 'en',
    prompts: [
      {
        id: 'starter-en-reply',
        title: 'Polite email reply',
        body: 'Hi {{name}},\n\nThank you for your message. {{cursor}}\n\nPlease let me know if you have any questions.\n\nBest regards,\n{{your name=Your Name}}',
        category: 'starter-writing',
        tags: ['email', 'reply'],
        shortcut: 'reply',
      },
      {
        id: 'starter-en-followup',
        title: 'Follow-up after a meeting',
        body: 'Hi {{name}},\n\nThanks for your time today. As discussed:\n\n{{summary:long}}\n\nNext steps:\n- {{next step}}\n\nI will follow up by {{@date:dddd, D MMMM}}.',
        category: 'starter-work',
        tags: ['meeting', 'follow-up'],
      },
      {
        id: 'starter-en-summarize',
        title: 'Summarize this text',
        body: 'Summarize the text below in {{length:3 bullet points|one paragraph|one sentence}}. Keep names, numbers and decisions; drop filler.\n\n{{clipboard}}',
        category: 'starter-ai',
        tags: ['ai', 'summary'],
        shortcut: 'sum',
      },
      {
        id: 'starter-en-improve',
        title: 'Improve my writing',
        body: 'Improve the clarity and tone of the text below. Tone: {{tone:professional|friendly|concise}}. Keep my meaning and language. Return only the improved text.\n\n{{clipboard}}',
        category: 'starter-ai',
        tags: ['ai', 'editing'],
      },
      {
        id: 'starter-en-code-review',
        title: 'Code review request',
        body: 'Review this change for correctness, edge cases, error handling and readability. For each issue, cite the line and suggest a concrete fix. Separate blockers from nice-to-haves.\n\n{{clipboard}}',
        category: 'starter-ai',
        tags: ['code', 'review'],
      },
      {
        id: 'starter-en-standup',
        title: 'Daily stand-up',
        body: 'Yesterday: {{yesterday}}\nToday: {{today}}\nBlockers: {{blockers=None}}',
        category: 'starter-work',
        tags: ['standup'],
        shortcut: 'standup',
      },
    ],
  },
  {
    id: 'essentials-bn',
    nameKey: 'packEssentialsBn',
    lang: 'bn',
    prompts: [
      {
        id: 'starter-bn-reply',
        title: 'ভদ্র ইমেইল উত্তর',
        body: 'প্রিয় {{নাম}},\n\nআপনার বার্তার জন্য ধন্যবাদ। {{cursor}}\n\nকোনো প্রশ্ন থাকলে জানাবেন।\n\nশুভেচ্ছান্তে,\n{{আপনার নাম=আপনার নাম}}',
        category: 'starter-writing',
        tags: ['ইমেইল'],
        shortcut: 'uttor',
      },
      {
        id: 'starter-bn-summary',
        title: 'লেখাটির সারসংক্ষেপ',
        body: 'নিচের লেখাটি {{দৈর্ঘ্য:৩টি পয়েন্টে|এক অনুচ্ছেদে|এক বাক্যে}} সংক্ষেপ করো। নাম, সংখ্যা ও সিদ্ধান্ত রাখো; অপ্রয়োজনীয় অংশ বাদ দাও।\n\n{{clipboard}}',
        category: 'starter-ai',
        tags: ['এআই', 'সারাংশ'],
      },
      {
        id: 'starter-bn-translate',
        title: 'বাংলায় অনুবাদ',
        body: 'নিচের লেখাটি সহজ, স্বাভাবিক বাংলায় অনুবাদ করো। প্রযুক্তিগত শব্দ ইংরেজিতে রাখতে পারো।\n\n{{clipboard}}',
        category: 'starter-ai',
        tags: ['অনুবাদ'],
      },
      {
        id: 'starter-bn-meeting',
        title: 'মিটিং ফলো-আপ',
        body: 'প্রিয় {{নাম}},\n\nআজকের আলোচনার জন্য ধন্যবাদ। সিদ্ধান্তসমূহ:\n\n{{সিদ্ধান্ত:long}}\n\nপরবর্তী পদক্ষেপ: {{পদক্ষেপ}}\nতারিখ: {{@date}}',
        category: 'starter-work',
        tags: ['মিটিং'],
      },
    ],
  },
];

/** Build importable prompts for a pack (fresh timestamps, zero usage). */
export function packToImport(
  pack: StarterPack,
  now = Date.now(),
): { prompts: Prompt[]; categories: Category[] } {
  const used = new Set(pack.prompts.map((p) => p.category));
  return {
    categories: STARTER_CATEGORIES.filter((c) => used.has(c.id)).map((c) => ({
      id: c.id,
      name: c[pack.lang],
      createdAt: now,
    })),
    prompts: pack.prompts.map((p) => {
      const prompt: Prompt = {
        id: p.id,
        title: p.title,
        body: p.body,
        category: p.category,
        tags: [...p.tags],
        pinned: false,
        createdAt: now,
        updatedAt: now,
        lastUsedAt: now,
        usageCount: 0,
      };
      if (p.shortcut) prompt.shortcut = p.shortcut;
      return prompt;
    }),
  };
}

/** The pack that matches the UI language best. */
export function defaultPackFor(locale: string): StarterPack {
  return STARTER_PACKS.find((p) => locale.toLowerCase().startsWith(p.lang)) ?? STARTER_PACKS[0]!;
}
