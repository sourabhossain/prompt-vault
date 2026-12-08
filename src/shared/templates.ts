// Curated, fully offline prompt template gallery. Pure data: no imports, no network.
// Bodies use the variable grammar documented in variables.ts. Never use block or profile tokens
// here: those depend on user data.

export type TemplateLang = 'en' | 'bn';
export type TemplateCategory =
  | 'writing'
  | 'coding'
  | 'research'
  | 'business'
  | 'marketing'
  | 'education'
  | 'productivity'
  | 'career'
  | 'data'
  | 'design'
  | 'support'
  | 'personal';

export const TEMPLATE_CATEGORIES: Record<TemplateCategory, { en: string; bn: string }> = {
  writing: { en: 'Writing', bn: 'লেখালেখি' },
  coding: { en: 'Coding', bn: 'কোডিং' },
  research: { en: 'Research', bn: 'গবেষণা' },
  business: { en: 'Business', bn: 'ব্যবসা' },
  marketing: { en: 'Marketing', bn: 'মার্কেটিং' },
  education: { en: 'Education', bn: 'শিক্ষা' },
  productivity: { en: 'Productivity', bn: 'কর্মদক্ষতা' },
  career: { en: 'Career', bn: 'ক্যারিয়ার' },
  data: { en: 'Data', bn: 'ডেটা' },
  design: { en: 'Design', bn: 'ডিজাইন' },
  support: { en: 'Support', bn: 'গ্রাহকসেবা' },
  personal: { en: 'Personal', bn: 'ব্যক্তিগত' },
};

export interface PromptTemplate {
  id: string;
  lang: TemplateLang;
  category: TemplateCategory;
  title: string;
  description: string;
  body: string;
  tags: string[];
  notes?: string;
}

function tpl(
  lang: TemplateLang,
  category: TemplateCategory,
  slug: string,
  title: string,
  description: string,
  tags: string[],
  body: string,
  notes?: string,
): PromptTemplate {
  const t: PromptTemplate = {
    id: `tpl-${lang}-${slug}`,
    lang,
    category,
    title,
    description,
    body: body.trim(),
    tags,
  };
  if (notes) t.notes = notes;
  return t;
}

const EN: PromptTemplate[] = [
  tpl(
    'en',
    'writing',
    'email-reply',
    'Reply to an email',
    'Draft a clear reply to an email you received.',
    ['email', 'reply'],
    `You are a thoughtful professional who writes concise, courteous emails.

Write a reply to the email below.

Email received:
{{email!:long}}

What I want to say: {{points!:long}}
Tone: {{tone:formal|friendly|direct}}
{{#if short}}Keep it under 80 words.{{else}}Keep it under 150 words.{{/if}}

Constraints: answer every question asked, state any next step with an owner and a date, and do not invent facts. Output only the email, starting with the greeting. Offer a subject line only if the original subject should change.`,
    'Type anything in the "short" field for a reply under 80 words; leave it empty for up to 150 words.',
  ),
  tpl(
    'en',
    'writing',
    'rewrite-tone',
    'Rewrite in another tone',
    'Rewrite text while keeping the meaning and changing the tone.',
    ['rewrite', 'tone'],
    `Rewrite the text below in a {{tone:friendly|formal|confident|warm|neutral}} tone for {{audience=a general reader}}.

Rules:
- Keep every fact and number exactly as written.
- Do not make it longer than the original by more than 10 percent.
- Prefer plain words and short sentences.

Text:
{{text!:long}}

Return the rewritten text first, then a short list of the three biggest changes you made.`,
  ),
  tpl(
    'en',
    'writing',
    'proofread',
    'Proofread and explain fixes',
    'Fix grammar and clarity, and show what changed.',
    ['proofread', 'grammar'],
    `Act as a careful copy editor. Proofread the text below for grammar, spelling, punctuation and clarity. Use {{variant:US|UK}} English.

Text:
{{text!:long}}

Output:
1. The corrected text.
2. A bullet list of each meaningful change, with a one-line reason.
3. Up to two suggestions for improving flow, clearly marked as optional.

Do not change the author's voice or meaning.`,
  ),
  tpl(
    'en',
    'writing',
    'blog-outline',
    'Blog post outline',
    'Plan a blog post with a hook, sections and a conclusion.',
    ['blog', 'outline'],
    `You are an editor who plans useful, well-structured articles.

Create an outline for a blog post.
Topic: {{topic!}}
Reader: {{reader=busy beginners}}
Target length: {{words:number=1200}} words

Include: three headline options, a one-sentence hook, 4 to 6 sections each with a one-line summary and a key point or example, a conclusion with a call to action, and 5 search keywords. Avoid filler and clickbait.`,
  ),
  tpl(
    'en',
    'coding',
    'code-review',
    'Code review',
    'Get a prioritized review of a code change.',
    ['review', 'code'],
    `You are a senior engineer doing a code review. Language or framework: {{language=TypeScript}}.

Review the code below. Focus on correctness, edge cases, security, readability and performance, in that order.

Code:
{{code!:long}}

Output format:
- Summary in two sentences.
- Issues, each labeled blocker, major or minor, with the line or snippet, why it matters, and a concrete fix.
- Things done well (at most three).
- Questions for the author.

Do not nitpick formatting that a linter would catch.`,
  ),
  tpl(
    'en',
    'coding',
    'debug-error',
    'Debug an error',
    'Find the likely cause of an error and a fix.',
    ['debug', 'error'],
    `Help me debug a problem. Act as a patient senior engineer.

Environment: {{environment=unknown}}
Error message or symptom:
{{error!:long}}

Relevant code:
{{code:long}}

What I already tried: {{tried=nothing yet}}

Respond with: (1) the most likely root cause and why, (2) two other plausible causes ranked by likelihood, (3) the smallest fix with a code snippet, (4) how to confirm the fix worked, (5) one way to prevent it next time. If you need more information, ask at most three specific questions first.`,
  ),
  tpl(
    'en',
    'coding',
    'sql-query',
    'Write a SQL query',
    'Turn a plain-language request into a SQL query.',
    ['sql', 'database'],
    `You are a database expert. Write a {{dialect:PostgreSQL|MySQL|SQLite|SQL Server}} query.

Schema:
{{schema!:long}}

Request: {{request!:long}}

Requirements:
- Use explicit JOINs and clear aliases.
- Handle NULLs and duplicates deliberately.
- Add a short comment above each major clause.

Return the query, a plain-language explanation, and any index that would help. If the request is ambiguous, state your assumption before the query.`,
  ),
  tpl(
    'en',
    'coding',
    'unit-tests',
    'Generate unit tests',
    'Produce a thorough set of unit test cases.',
    ['testing', 'unit-tests'],
    `Write unit tests for the code below using {{framework=Vitest}}.

Code under test:
{{code!:long}}

Cover: the happy path, boundary values, invalid input, error handling, and any state or ordering issues. Use descriptive test names in the form "should <behavior> when <condition>". Keep tests independent, avoid testing implementation details, and mock only external I/O.

First list the test cases in a table (name, input, expected result), then give the complete test file.`,
  ),
  tpl(
    'en',
    'coding',
    'commit-message',
    'Conventional commit message',
    'Write a clean commit message from a diff or description.',
    ['git', 'commit'],
    `Write a commit message in the Conventional Commits format.

Changes (diff or description):
{{changes!:long}}

Rules:
- Subject line: type(scope): imperative summary, at most 72 characters, no trailing period.
- Body: explain what changed and why, wrapped at 80 characters.
{{#if breaking}}- Add a BREAKING CHANGE footer describing the migration.{{/if}}
- Reference an issue as {{issue=none}} if provided.

Return only the commit message.`,
  ),
  tpl(
    'en',
    'coding',
    'readme',
    'Project README',
    'Draft a README that a new contributor can follow.',
    ['readme', 'docs'],
    `Write a README.md for a project.

Project name: {{name!}}
What it does: {{summary!:long}}
Tech stack: {{stack}}

Sections: one-line description, features, quick start (install, run, test), configuration with an environment variable table (use [PLACEHOLDER] for any secret value), project structure, contributing, and license. Use short paragraphs, runnable code blocks and no marketing language. Mark anything you had to assume with a TODO.`,
  ),
  tpl(
    'en',
    'coding',
    'explain-code',
    'Explain selected code',
    'Explain code you selected on a page.',
    ['explain', 'code'],
    `Explain the following code to a {{level:beginner|intermediate|expert}} developer.

{{@selection}}

Give: a one-paragraph overview, a step-by-step walkthrough, the time and space complexity if relevant, any bugs or risky spots, and a simpler or safer rewrite if one exists.{{cursor}}`,
    'Select the code on the page first, then insert this prompt.',
  ),
  tpl(
    'en',
    'research',
    'summarize-article',
    'Summarize an article',
    'Get a faithful summary with key claims and caveats.',
    ['summary', 'article'],
    `Summarize the text below for {{audience=a busy professional}}.

Text:
{{text!:long}}

Output:
- TL;DR in one sentence.
- Five key points, in order of importance.
- The main evidence or numbers cited.
- Weaknesses, missing context or possible bias.
- One question this leaves unanswered.

Stay faithful to the source. If something is not in the text, say so instead of guessing.`,
  ),
  tpl(
    'en',
    'research',
    'compare-options',
    'Compare options',
    'Compare alternatives against clear criteria.',
    ['compare', 'decision'],
    `Compare the following options for {{goal!}}.

Options: {{options!:long}}
Criteria that matter most: {{criteria=cost, effort, risk, long-term fit}}

Produce a table with one row per option and one column per criterion, rating each cell from 1 to 5 with a short reason. Then give a recommendation, the conditions under which a different option would win, and the biggest unknown that could change the answer. Be explicit about uncertainty.`,
  ),
  tpl(
    'en',
    'research',
    'research-questions',
    'Research question builder',
    'Turn a vague topic into sharp research questions.',
    ['research', 'questions'],
    `I am starting research on: {{topic!}}
Context or constraints: {{context}}

Help me sharpen it. Provide: 5 focused research questions (from descriptive to causal), the key terms and synonyms to search, the types of sources that would best answer each question, likely counterarguments to check, and a simple 5-step plan to get from here to a first draft.`,
  ),
  tpl(
    'en',
    'business',
    'meeting-notes',
    'Meeting notes to action items',
    'Turn raw notes into decisions and action items.',
    ['meeting', 'notes'],
    `Turn the raw meeting notes below into a clean summary.

Meeting: {{title=Team sync}} on {{date:date}}
Notes:
{{notes!:long}}

Output:
1. Purpose in one line.
2. Decisions made.
3. Action items as a table: task, owner, due date. Write "unassigned" when no owner was named.
4. Open questions and risks.
5. A three-line message to send to attendees.

Do not add anything that is not in the notes.`,
  ),
  tpl(
    'en',
    'business',
    'project-plan',
    'Project plan',
    'Create a phased plan with milestones and risks.',
    ['project', 'plan'],
    `Act as an experienced project manager. Draft a plan for this project.

Goal: {{goal!:long}}
Deadline: {{deadline:date}}
Team size: {{team:number=4}}
Constraints: {{constraints}}

Include: scope (in and out), phases with milestones, a work breakdown with rough effort, dependencies, the top five risks with mitigations, success metrics, and a weekly check-in agenda. Flag any part of the plan that looks unrealistic for the deadline.`,
  ),
  tpl(
    'en',
    'business',
    'swot',
    'SWOT analysis',
    'Run a balanced SWOT analysis with next steps.',
    ['swot', 'strategy'],
    `Perform a SWOT analysis for {{subject!}} in the context of {{market=its current market}}.

Background: {{background:long}}

List 4 to 6 items for each of strengths, weaknesses, opportunities and threats. Each item must be specific and tied to evidence or an assumption you name. Finish with the three strategic moves that combine strengths with opportunities, and the two most urgent weaknesses to fix.`,
  ),
  tpl(
    'en',
    'business',
    'decision-memo',
    'Decision memo',
    'Write a one-page memo that supports a decision.',
    ['memo', 'decision'],
    `Write a one-page decision memo.

Decision needed: {{decision!}}
Background: {{background:long}}
Options considered: {{options:long}}
Decision maker: {{reader=leadership team}}

Structure: recommendation first, then context, options with pros and cons, cost and risk, what happens if we do nothing, and the exact approval requested. Use plain language and no more than 400 words.`,
  ),
  tpl(
    'en',
    'marketing',
    'social-post',
    'Social media posts',
    'Create platform-specific posts from one idea.',
    ['social', 'post'],
    `You are a social media writer who values clarity over hype.

Write 3 post variations for {{platform:LinkedIn|X|Facebook|Instagram}}.
Message: {{message!:long}}
Audience: {{audience}}
Tone: {{tone:friendly|professional|playful}}
{{#if hashtags}}Add 3 relevant hashtags to each.{{/if}}

Each variation should use a different hook (question, bold claim, short story). Respect the platform's length norms, avoid exaggerated claims, and end with a clear call to action.`,
  ),
  tpl(
    'en',
    'marketing',
    'product-description',
    'Product description',
    'Write a benefit-led product description.',
    ['product', 'copywriting'],
    `Write a product description.

Product: {{product!}}
Key features: {{features!:long}}
Customer: {{customer}}
Length: about {{words:number=120}} words

Lead with the main benefit, translate features into outcomes, use concrete details instead of adjectives, and end with a short call to action. Then add a 60-character page title and a 150-character meta description. Do not make claims that are not supported by the features listed.`,
  ),
  tpl(
    'en',
    'marketing',
    'ad-variants',
    'Ad copy variants',
    'Generate short ad headlines and bodies to test.',
    ['ads', 'copywriting'],
    `Create ad copy to A/B test.

Offer: {{offer!}}
Audience: {{audience}}
Channel: {{channel=search ads}}

Give 5 headlines (max 30 characters) and 3 descriptions (max 90 characters), each testing a different angle: benefit, urgency, social proof, price and curiosity. Label the angle. Keep the claims truthful and compliant with common ad policies, and finish with two test ideas.`,
  ),
  tpl(
    'en',
    'education',
    'lesson-plan',
    'Lesson plan',
    'Build a timed lesson plan with activities.',
    ['lesson', 'teaching'],
    `You are an experienced teacher and curriculum designer. Plan a lesson.

Topic: {{topic!}}
Learners: {{learners=beginners}}
Duration: {{minutes:number=45}} minutes

Include: 2 or 3 measurable learning objectives, prior knowledge needed, a timed agenda (warm-up, instruction, guided practice, independent practice, wrap-up), one activity for fast finishers, one support strategy for struggling learners, a quick exit-ticket question, and the materials list.`,
  ),
  tpl(
    'en',
    'education',
    'quiz',
    'Quiz generator',
    'Create a quiz with an answer key and explanations.',
    ['quiz', 'assessment'],
    `Create a quiz on {{topic!}} for {{level=high school}} learners.

Number of questions: {{n:number=8}}
Format: {{format:multiple choice|true or false|short answer|mixed}}

Mix easy, medium and hard questions. For multiple choice, give 4 options with plausible distractors. Provide an answer key after the quiz with a one-sentence explanation for each answer and the skill it tests. Do not repeat the same idea twice.`,
  ),
  tpl(
    'en',
    'education',
    'eli-beginner',
    'Explain like I am a beginner',
    'Understand a hard idea with analogies and checks.',
    ['explain', 'learning'],
    `Explain {{concept!}} to someone who is completely new to it.

Start with a one-sentence definition, then an everyday analogy, then a simple worked example. Define any jargon the first time it appears. List two common misconceptions. Finish with three questions that let me check my own understanding, and put the answers at the very end.

My background: {{background=no prior knowledge}}`,
  ),
  tpl(
    'en',
    'education',
    'study-plan',
    'Study plan',
    'Get a realistic, spaced study schedule.',
    ['study', 'plan'],
    `Make a study plan for me.

Subject or exam: {{subject!}}
Exam or goal date: {{date:date}}
Hours available per week: {{hours:number=8}}
My weak areas: {{weak}}

Break it into weekly goals, with daily sessions of manageable length. Use spaced repetition and active recall (practice questions, self-testing), schedule review weeks and a mock test, and add rest days. End with how to adjust the plan if I fall behind.`,
  ),
  tpl(
    'en',
    'productivity',
    'weekly-plan',
    'Weekly plan',
    'Turn goals and commitments into a realistic week.',
    ['planning', 'week'],
    `Help me plan the week starting {{start:date}}.

My top priorities: {{priorities!:long}}
Fixed commitments: {{commitments:long}}
Working hours per day: {{hours:number=6}}

Create a day-by-day schedule that places the hardest work in my best focus hours ({{focus:morning|afternoon|evening}}), leaves buffer time, and groups similar tasks. End with the three things that must happen even if everything else slips.`,
  ),
  tpl(
    'en',
    'productivity',
    'prioritize-tasks',
    'Prioritize my tasks',
    'Sort a messy task list by impact and urgency.',
    ['tasks', 'priority'],
    `Prioritize this task list using impact and urgency.

Tasks:
{{tasks!:long}}

Goal for this period: {{goal}}

Return a table with columns: task, impact (1-5), urgency (1-5), effort (S/M/L), decision (do now, schedule, delegate, drop). Then list the first three tasks to start with and explain why. Ask me about any task that is too vague to rate.`,
  ),
  tpl(
    'en',
    'productivity',
    'summarize-selection',
    'Summarize the selected text',
    'Summarize whatever you highlighted on the page.',
    ['summary', 'selection'],
    `Summarize the text I selected on the page "{{@title}}" ({{@url}}).

{{@selection}}

Give a {{length:3 bullets|one paragraph|detailed outline}} summary, then list any action I should take. If the selection looks incomplete, say so.`,
    'Highlight text on the page before inserting.',
  ),
  tpl(
    'en',
    'career',
    'resume-bullets',
    'Resume bullet points',
    'Turn duties into achievement-focused bullets.',
    ['resume', 'cv'],
    `You are a resume coach. Rewrite my experience as strong resume bullets.

Role: {{role!}}
What I did:
{{duties!:long}}
Target job: {{target}}

Write 4 to 6 bullets starting with strong action verbs, in the form "did X, measured by Y, by doing Z". Where I gave no numbers, suggest a placeholder like [METRIC] for me to fill rather than inventing one. Keep each bullet under 25 words and use keywords from the target job.`,
  ),
  tpl(
    'en',
    'career',
    'interview-prep',
    'Interview preparation',
    'Practice likely questions with model answers.',
    ['interview', 'practice'],
    `Prepare me for a {{role!}} interview.

My background: {{background:long}}

Provide: 8 likely questions (mix of behavioral, technical and situational), what the interviewer is really testing, an outline of a strong answer using the STAR method for each behavioral one, 3 smart questions for me to ask them, and a checklist for the day before. Then offer to run a mock interview, asking one question at a time.`,
  ),
  tpl(
    'en',
    'career',
    'cover-letter',
    'Cover letter',
    'Write a tailored, honest cover letter.',
    ['cover-letter', 'job'],
    `Write a cover letter of about {{words:number=250}} words.

Role: {{role!}} at {{employer=the company}}
Job description highlights: {{jd:long}}
My relevant experience: {{experience!:long}}

Open with a specific reason I am interested, connect two or three of my experiences directly to their needs, and close with a confident call to action. Use a {{tone:professional|warm|enthusiastic}} tone. Do not invent achievements or repeat my resume line by line.`,
  ),
  tpl(
    'en',
    'data',
    'analysis-plan',
    'Data analysis plan',
    'Plan an analysis from question to conclusion.',
    ['analysis', 'plan'],
    `Act as a data analyst. Draft an analysis plan.

Business question: {{question!:long}}
Available data: {{data:long}}

Cover: the precise metric definitions, hypotheses, required data fields and likely quality issues, cleaning steps, the analyses and charts you would run in order, how to test whether the result is statistically meaningful, possible confounders, and how to present the answer to a non-technical audience. State assumptions explicitly.`,
  ),
  tpl(
    'en',
    'data',
    'chart-explain',
    'Explain a chart',
    'Interpret a chart or table in plain language.',
    ['chart', 'insights'],
    `Interpret this chart or table for {{audience=a manager}}.

Description or data:
{{data!:long}}

Give: what is being shown, the three most important patterns, anything surprising, possible explanations (labeled as hypotheses, not facts), caveats such as sample size or scale, and one recommended action. Close with a one-sentence headline that could be used as the chart title.`,
  ),
  tpl(
    'en',
    'data',
    'metrics-definition',
    'Define success metrics',
    'Choose clear metrics for a product or campaign.',
    ['metrics', 'kpi'],
    `Propose metrics for {{initiative!}}.

Goal: {{goal:long}}

Return: one primary metric, 3 supporting metrics, and 2 guardrail metrics. For each, give the exact formula, data source, time window, a reasonable target range to discuss, and how it could be gamed or misread. End with a suggested dashboard layout in a short list.`,
  ),
  tpl(
    'en',
    'design',
    'ux-review',
    'UX review',
    'Review a screen or flow against usability heuristics.',
    ['ux', 'review'],
    `Act as a UX researcher. Review the following design using Nielsen's usability heuristics.

Screen or flow: {{description!:long}}
Users and goal: {{users}}

List findings in a table: heuristic, issue, severity (low, medium, high), and a specific recommendation. Highlight the top three fixes by expected impact and propose one quick usability test to validate them.`,
  ),
  tpl(
    'en',
    'design',
    'a11y-review',
    'Accessibility review',
    'Check a design or markup against WCAG basics.',
    ['accessibility', 'wcag'],
    `Review this {{kind:UI design|HTML markup|component}} for accessibility against WCAG 2.2 AA.

{{input!:long}}

Check color contrast, keyboard operation and focus order, labels and names, semantics and landmarks, error messages, motion, touch target size and zoom. For each issue give the WCAG criterion, who is affected, and a concrete fix. Finish with a short manual test checklist using only a keyboard and a screen reader.`,
  ),
  tpl(
    'en',
    'design',
    'microcopy',
    'UI microcopy',
    'Write clear button labels, errors and empty states.',
    ['microcopy', 'ux-writing'],
    `You are a UX writer. Write microcopy for {{element:button labels|error messages|empty state|onboarding tips}} in {{product!}}.

Context: {{context:long}}
Voice: {{voice=clear, calm and helpful}}

Give 3 options for each item, shortest first. Error messages must say what happened, why, and how to fix it, without blame. Avoid jargon and exclamation marks.`,
  ),
  tpl(
    'en',
    'support',
    'support-reply',
    'Customer support reply',
    'Respond to a customer with empathy and a clear fix.',
    ['support', 'customer'],
    `You are a friendly, competent support agent.

Customer message:
{{message!:long}}

Known facts or policy: {{facts:long}}
Tone: {{tone:warm|formal|concise}}

Write a reply that acknowledges the issue in the first line, gives the solution in numbered steps, and states what happens next. Apologize only once, do not promise anything outside the facts given, and never ask for passwords or full card details. Sign off as {{agent=Support Team}}.`,
  ),
  tpl(
    'en',
    'support',
    'faq-draft',
    'FAQ from tickets',
    'Turn repeated questions into FAQ entries.',
    ['faq', 'support'],
    `From the support questions below, write an FAQ.

Questions or tickets:
{{tickets!:long}}

Group similar questions, write each question as a customer would phrase it, and answer in two to four sentences with steps where needed. Order from most to least common. Flag any answer that needs confirmation from the product team, and avoid including personal data.`,
  ),
  tpl(
    'en',
    'support',
    'escalation-summary',
    'Escalation summary',
    'Summarize a ticket for the next team.',
    ['escalation', 'ticket'],
    `Summarize this support case for an engineering escalation.

Conversation or notes:
{{case!:long}}

Format: customer impact (one line), environment, steps to reproduce, expected versus actual behavior, what has been tried, severity with justification, and the exact ask. Remove personal data and replace any identifiers with [PLACEHOLDER].`,
  ),
  tpl(
    'en',
    'personal',
    'daily-reflection',
    'Daily reflection',
    'Guided end-of-day reflection with one next step.',
    ['journal', 'reflection'],
    `Guide me through a short evening reflection for {{@date}}.

How today went: {{today!:long}}
Mood: {{mood:great|good|okay|low}}

Ask me three gentle questions about what went well, what drained me and what I learned, one at a time. After I answer, summarize a pattern you notice and suggest one small action for tomorrow. Be kind and practical, not clinical.`,
  ),
  tpl(
    'en',
    'personal',
    'travel-plan',
    'Trip itinerary',
    'Plan a balanced multi-day trip.',
    ['travel', 'itinerary'],
    `Plan a {{days:number=3}}-day trip to {{place!}}.

Interests: {{interests}}
Budget level: {{budget:low|medium|high}}
Travelling with: {{company=just me}}
{{#if relaxed}}Keep the pace relaxed with at most two activities per day.{{/if}}

For each day give a morning, afternoon and evening plan with rough travel times, a food suggestion, and a rainy-day backup. Add a packing list, local etiquette tips and a reminder to verify opening hours and entry rules from official sources.`,
  ),
  tpl(
    'en',
    'personal',
    'gift-ideas',
    'Gift ideas',
    'Brainstorm thoughtful gifts within a budget.',
    ['gift', 'ideas'],
    `Suggest 8 gift ideas for {{person!}}.

Occasion: {{occasion}}
Their interests: {{interests}}
Budget: {{budget=moderate}}

Group the ideas as practical, experience and handmade. For each, explain why it fits and where to find it in general terms. Add one idea under a very small budget and a short handwritten note I could include.`,
  ),
];

const BN: PromptTemplate[] = [
  tpl(
    'bn',
    'writing',
    'office-application',
    'অফিসের আবেদনপত্র',
    'প্রাতিষ্ঠানিক বাংলায় ছুটি বা অন্য আবেদনের চিঠি লেখা।',
    ['আবেদন', 'চিঠি', 'application'],
    `তুমি একজন অভিজ্ঞ প্রশাসনিক কর্মকর্তা, যিনি শুদ্ধ ও মার্জিত প্রতিষ্ঠানিক বাংলায় চিঠি লেখেন।

নিচের তথ্য দিয়ে একটি আবেদনপত্র লেখো।

আবেদনের বিষয়: {{বিষয়!}}
আবেদনকারীর নাম ও পদবি: {{নাম!}}
প্রাপক (পদবি ও প্রতিষ্ঠান): {{প্রাপক!}}
বিস্তারিত কারণ: {{কারণ:long}}
তারিখ: {{@date}}

নিয়ম: প্রথমে তারিখ, তারপর প্রাপকের ঠিকানা, "বিষয়" লাইন, সম্বোধন, মূল বক্তব্য এবং বিনীত সমাপ্তি রাখবে। ভাষা হবে সংক্ষিপ্ত ও সৌজন্যপূর্ণ, কোনো অপ্রয়োজনীয় আবেগ নয়। সবশেষে "বিনীত নিবেদক" লিখে নাম বসাবে।`,
  ),
  tpl(
    'bn',
    'writing',
    'bn-to-en',
    'বাংলা থেকে ইংরেজি অনুবাদ',
    'অর্থ ঠিক রেখে স্বাভাবিক ইংরেজিতে অনুবাদ।',
    ['অনুবাদ', 'translation', 'english'],
    `তুমি একজন দক্ষ অনুবাদক। নিচের বাংলা লেখাটি স্বাভাবিক ও সাবলীল ইংরেজিতে অনুবাদ করো।

লেখা:
{{লেখা!:long}}

ধরন: {{ধরন:formal|casual|business}}

নিয়ম:
- শব্দে শব্দে নয়, অর্থ ধরে অনুবাদ করবে।
- নাম, সংখ্যা ও তারিখ অপরিবর্তিত রাখবে।
- কোনো অংশের একাধিক অর্থ হতে পারলে সংক্ষেপে জানাবে।

প্রথমে অনুবাদ দেবে, তারপর কঠিন শব্দ বা বাগধারার ব্যাখ্যা বাংলায় দুই-তিন লাইনে লিখবে।`,
  ),
  tpl(
    'bn',
    'writing',
    'en-to-bn',
    'ইংরেজি থেকে বাংলা অনুবাদ',
    'ইংরেজি লেখাকে প্রাঞ্জল বাংলায় রূপান্তর করা।',
    ['অনুবাদ', 'translation', 'bangla'],
    `নিচের ইংরেজি লেখাটি প্রাঞ্জল ও স্বাভাবিক বাংলায় অনুবাদ করো, যেন বাংলাভাষী পাঠক সহজে বোঝেন।

Text:
{{text!:long}}

পাঠক: {{পাঠক=সাধারণ পাঠক}}

নিয়ম: "API", "software"-এর মতো প্রচলিত প্রযুক্তিগত শব্দ ইংরেজিতেই রাখবে, বাকি অংশে অপ্রচলিত কঠিন শব্দ এড়াবে। বাক্য ছোট রাখবে। শেষে যেসব শব্দের অনুবাদে দ্বিধা ছিল সেগুলোর তালিকা দেবে।`,
  ),
  tpl(
    'bn',
    'business',
    'email-reply',
    'ইমেইলের উত্তর',
    'পেশাদার ভঙ্গিতে বাংলায় ইমেইলের উত্তর লেখা।',
    ['ইমেইল', 'email', 'উত্তর'],
    `তুমি একজন পেশাদার যোগাযোগ বিশেষজ্ঞ। নিচের ইমেইলের একটি উত্তর বাংলায় লেখো।

পাওয়া ইমেইল:
{{ইমেইল!:long}}

আমি যা জানাতে চাই: {{বক্তব্য!:long}}
সুর: {{সুর:আনুষ্ঠানিক|বন্ধুসুলভ|সরাসরি}}

নিয়ম: প্রশ্নগুলোর উত্তর দেবে, পরবর্তী পদক্ষেপ থাকলে দায়িত্বশীল ব্যক্তি ও তারিখসহ লিখবে, নিজে থেকে কোনো তথ্য বানাবে না। উত্তরটি ১৫০ শব্দের মধ্যে রাখবে এবং শুধু ইমেইলটি দেবে।`,
  ),
  tpl(
    'bn',
    'business',
    'meeting-minutes',
    'সভার কার্যবিবরণী',
    'এলোমেলো নোট থেকে সিদ্ধান্ত ও করণীয় বের করা।',
    ['সভা', 'meeting', 'কার্যবিবরণী'],
    `নিচের সভার নোট থেকে একটি গোছানো কার্যবিবরণী তৈরি করো।

সভার বিষয়: {{বিষয়=দলীয় সভা}}
তারিখ: {{তারিখ:date}}
নোট:
{{নোট!:long}}

কাঠামো:
১. সভার উদ্দেশ্য (এক লাইনে)
২. গৃহীত সিদ্ধান্ত
৩. করণীয় তালিকা: কাজ, দায়িত্বপ্রাপ্ত ব্যক্তি, শেষ তারিখ (নাম না থাকলে "নির্ধারিত হয়নি" লিখবে)
৪. অমীমাংসিত বিষয় ও ঝুঁকি
৫. অংশগ্রহণকারীদের জন্য তিন লাইনের বার্তা

নোটে নেই এমন কিছু যোগ করবে না।`,
  ),
  tpl(
    'bn',
    'education',
    'class-notes',
    'ক্লাস নোটের সারসংক্ষেপ',
    'পাঠের নোট থেকে পরীক্ষার উপযোগী সারসংক্ষেপ।',
    ['নোট', 'সারসংক্ষেপ', 'study'],
    `তুমি একজন সহায়ক শিক্ষক। নিচের ক্লাস নোট থেকে পরীক্ষার প্রস্তুতির উপযোগী সারসংক্ষেপ বানাও।

বিষয়: {{বিষয়!}}
শ্রেণি বা স্তর: {{স্তর=উচ্চ মাধ্যমিক}}

নোট:
{{নোট!:long}}

দেবে: (১) মূল ধারণাগুলো ছোট ছোট পয়েন্টে, (২) গুরুত্বপূর্ণ সংজ্ঞা ও সূত্র, (৩) মনে রাখার সহজ কৌশল, (৪) নিজেকে যাচাই করার ৫টি প্রশ্ন, উত্তরসহ। সহজ বাংলা ব্যবহার করবে, নোটে নেই এমন তথ্য যোগ করবে না।`,
  ),
  tpl(
    'bn',
    'education',
    'quiz',
    'কুইজ তৈরি',
    'উত্তরসহ বহুনির্বাচনি বা সংক্ষিপ্ত প্রশ্ন তৈরি।',
    ['কুইজ', 'quiz', 'প্রশ্ন'],
    `"{{বিষয়!}}" বিষয়ে {{স্তর=নবম-দশম শ্রেণি}}-এর শিক্ষার্থীদের জন্য একটি কুইজ তৈরি করো।

প্রশ্নের সংখ্যা: {{সংখ্যা:number=8}}
ধরন: {{ধরন:বহুনির্বাচনি|সত্য-মিথ্যা|সংক্ষিপ্ত উত্তর|মিশ্র}}

সহজ, মাঝারি ও কঠিন প্রশ্ন মিশিয়ে দেবে। বহুনির্বাচনি হলে চারটি যুক্তিসঙ্গত বিকল্প রাখবে। শেষে উত্তরমালা দেবে এবং প্রতিটি উত্তরের এক বাক্যে ব্যাখ্যা লিখবে।`,
  ),
  tpl(
    'bn',
    'education',
    'explain-simple',
    'সহজ ভাষায় ব্যাখ্যা',
    'কঠিন বিষয় উদাহরণসহ সহজে বোঝা।',
    ['ব্যাখ্যা', 'explain', 'শেখা'],
    `"{{বিষয়!}}" ধারণাটি এমন একজনকে বোঝাও, যিনি এ বিষয়ে একেবারেই নতুন।

প্রথমে এক বাক্যে সংজ্ঞা, তারপর দৈনন্দিন জীবনের একটি তুলনা, এরপর একটি সহজ উদাহরণ দেবে। কঠিন শব্দ প্রথমবার এলে ব্যাখ্যা করবে। দুটি সাধারণ ভুল ধারণা উল্লেখ করবে। শেষে নিজেকে যাচাই করার তিনটি প্রশ্ন দেবে, উত্তর থাকবে সবার শেষে।

আমার পূর্বজ্ঞান: {{পূর্বজ্ঞান=কিছুই জানি না}}`,
  ),
  tpl(
    'bn',
    'career',
    'job-application',
    'চাকরির আবেদন ও কভার লেটার',
    'পদের সঙ্গে মানানসই আবেদনপত্র লেখা।',
    ['চাকরি', 'cover-letter', 'আবেদন'],
    `তুমি একজন ক্যারিয়ার উপদেষ্টা। নিচের তথ্য দিয়ে একটি চাকরির আবেদনপত্র (কভার লেটার) {{ভাষা:বাংলা|English}} ভাষায় লেখো।

পদ: {{পদ!}}
প্রতিষ্ঠান: {{প্রতিষ্ঠান=সংশ্লিষ্ট প্রতিষ্ঠান}}
বিজ্ঞপ্তির মূল চাহিদা: {{চাহিদা:long}}
আমার অভিজ্ঞতা ও যোগ্যতা: {{অভিজ্ঞতা!:long}}

প্রায় ২৫০ শব্দে লিখবে। শুরুতে আগ্রহের নির্দিষ্ট কারণ, মাঝে আমার দুই-তিনটি অভিজ্ঞতা কীভাবে তাদের চাহিদা মেটায়, শেষে বিনীত অনুরোধ। এমন কোনো অর্জন যোগ করবে না যা আমি দিইনি।`,
  ),
  tpl(
    'bn',
    'career',
    'resume-bullets',
    'সিভির কাজের বিবরণ',
    'দায়িত্বকে অর্জনভিত্তিক পয়েন্টে রূপ দেওয়া।',
    ['সিভি', 'resume', 'cv'],
    `তুমি একজন সিভি পরামর্শক। আমার কাজের অভিজ্ঞতাকে ইংরেজিতে শক্তিশালী resume bullet point-এ রূপ দাও।

পদ: {{পদ!}}
আমি যা করেছি:
{{কাজ!:long}}
লক্ষ্য চাকরি: {{লক্ষ্য}}

৪ থেকে ৬টি পয়েন্ট লিখবে, প্রতিটি জোরালো action verb দিয়ে শুরু। সংখ্যা না দিলে নিজে বানাবে না, বরং [METRIC] বসিয়ে দেবে। প্রতিটি পয়েন্ট ২৫ শব্দের কম হবে। শেষে বাংলায় দুই লাইনে কী উন্নতি করলে তা জানাবে।`,
  ),
  tpl(
    'bn',
    'career',
    'interview-prep',
    'ইন্টারভিউ প্রস্তুতি',
    'সম্ভাব্য প্রশ্ন ও উত্তরের কাঠামো সহ অনুশীলন।',
    ['ইন্টারভিউ', 'interview', 'প্রস্তুতি'],
    `আমি "{{পদ!}}" পদের ইন্টারভিউয়ের প্রস্তুতি নিচ্ছি।

আমার পটভূমি: {{পটভূমি:long}}

দাও: সম্ভাব্য ৮টি প্রশ্ন (আচরণগত, কারিগরি ও পরিস্থিতিভিত্তিক), প্রতিটি প্রশ্নে ইন্টারভিউয়ার আসলে কী যাচাই করেন, উত্তর সাজানোর কাঠামো (STAR পদ্ধতিতে), আমার জিজ্ঞাসার জন্য ৩টি ভালো প্রশ্ন এবং আগের দিনের প্রস্তুতির তালিকা। তারপর একটি করে প্রশ্ন করে আমাকে মক ইন্টারভিউ করানোর প্রস্তাব দেবে।`,
  ),
  tpl(
    'bn',
    'support',
    'customer-reply',
    'গ্রাহকের প্রশ্নের উত্তর',
    'সহানুভূতিশীল ও স্পষ্ট বাংলায় গ্রাহককে উত্তর।',
    ['গ্রাহক', 'support', 'উত্তর'],
    `তুমি একজন বিনয়ী ও দক্ষ গ্রাহকসেবা প্রতিনিধি।

গ্রাহকের বার্তা:
{{বার্তা!:long}}

আমাদের নীতিমালা বা জানা তথ্য: {{তথ্য:long}}
সুর: {{সুর:আন্তরিক|আনুষ্ঠানিক|সংক্ষিপ্ত}}

বাংলায় একটি উত্তর লেখো। প্রথম লাইনেই সমস্যাটি স্বীকার করবে, সমাধান ধাপে ধাপে দেবে এবং এরপর কী হবে তা জানাবে। একবারই দুঃখপ্রকাশ করবে। দেওয়া তথ্যের বাইরে কোনো প্রতিশ্রুতি দেবে না এবং কখনো পাসওয়ার্ড, ওটিপি বা কার্ডের পূর্ণ তথ্য চাইবে না।`,
    'গ্রাহকের ব্যক্তিগত তথ্য থাকলে আগে মুছে বা আড়াল করে নিন।',
  ),
  tpl(
    'bn',
    'support',
    'complaint-response',
    'অভিযোগের জবাব',
    'ক্ষুব্ধ গ্রাহকের অভিযোগে শান্ত ও কার্যকর জবাব।',
    ['অভিযোগ', 'complaint', 'support'],
    `একজন গ্রাহক ক্ষুব্ধ হয়ে অভিযোগ জানিয়েছেন। তাঁর জন্য একটি শান্ত, দায়িত্বশীল জবাব লেখো।

অভিযোগ:
{{অভিযোগ!:long}}

আমরা যা করতে পারি: {{সমাধান!:long}}
{{#if ক্ষতিপূরণ}}জবাবে ক্ষতিপূরণ বা ছাড়ের প্রস্তাব উল্লেখ করবে।{{/if}}

কাঠামো: আন্তরিক দুঃখপ্রকাশ, ঘটনার সংক্ষিপ্ত স্বীকৃতি, সমাধানের ধাপ, সময়সীমা এবং যোগাযোগের পথ। কাউকে দোষারোপ করবে না এবং অতিরিক্ত অজুহাত দেবে না।`,
  ),
  tpl(
    'bn',
    'marketing',
    'facebook-post',
    'ফেসবুক পোস্ট',
    'আকর্ষণীয় অথচ সৎ বাংলা পোস্ট তৈরি।',
    ['ফেসবুক', 'social', 'পোস্ট'],
    `তুমি একজন সৃজনশীল সোশ্যাল মিডিয়া লেখক।

"{{বার্তা!:long}}" এই বার্তা নিয়ে ফেসবুকের জন্য ৩টি ভিন্ন পোস্ট লেখো।

পাঠক: {{পাঠক}}
সুর: {{সুর:বন্ধুসুলভ|পেশাদার|মজার}}
{{#if হ্যাশট্যাগ}}প্রতিটি পোস্টে ৩টি প্রাসঙ্গিক হ্যাশট্যাগ দেবে।{{/if}}

প্রতিটির শুরু আলাদা ধরনের হবে (প্রশ্ন, জোরালো বক্তব্য, ছোট গল্প)। বাড়িয়ে বলা দাবি এড়াবে এবং শেষে স্পষ্ট আহ্বান রাখবে।`,
  ),
  tpl(
    'bn',
    'marketing',
    'product-description',
    'পণ্যের বর্ণনা',
    'ক্রেতার উপকারকেন্দ্রিক বাংলা পণ্য বিবরণ।',
    ['পণ্য', 'product', 'কপিরাইটিং'],
    `একটি পণ্যের বর্ণনা বাংলায় লেখো।

পণ্য: {{পণ্য!}}
প্রধান বৈশিষ্ট্য: {{বৈশিষ্ট্য!:long}}
ক্রেতা: {{ক্রেতা}}
দৈর্ঘ্য: প্রায় {{শব্দ:number=100}} শব্দ

শুরুতে সবচেয়ে বড় সুবিধা তুলে ধরবে, বৈশিষ্ট্যগুলোকে ক্রেতার লাভে রূপ দেবে এবং বিশেষণের বদলে নির্দিষ্ট তথ্য ব্যবহার করবে। শেষে একটি ছোট আহ্বান রাখবে। দেওয়া বৈশিষ্ট্যের বাইরে কোনো দাবি করবে না।`,
  ),
  tpl(
    'bn',
    'coding',
    'code-explain',
    'কোড ব্যাখ্যা',
    'নির্বাচিত কোড বাংলায় ধাপে ধাপে বোঝানো।',
    ['কোড', 'explain', 'code'],
    `নিচের কোডটি একজন {{স্তর:নতুন|মাঝারি|অভিজ্ঞ}} ডেভেলপারকে বাংলায় বুঝিয়ে দাও। প্রযুক্তিগত শব্দ (যেমন function, API, loop) ইংরেজিতেই রাখবে।

{{@selection}}

দেবে: এক অনুচ্ছেদে সারকথা, ধাপে ধাপে ব্যাখ্যা, সম্ভাব্য বাগ বা ঝুঁকি এবং চাইলে আরও সহজ বা নিরাপদ রূপ।{{cursor}}`,
    'পাতায় কোড নির্বাচন করে তারপর প্রম্পট বসান।',
  ),
  tpl(
    'bn',
    'coding',
    'bug-report',
    'বাগ রিপোর্ট',
    'স্পষ্ট ও পুনরুৎপাদনযোগ্য বাগ রিপোর্ট লেখা।',
    ['বাগ', 'bug', 'report'],
    `নিচের বর্ণনা থেকে একটি পরিষ্কার বাগ রিপোর্ট তৈরি করো। প্রযুক্তিগত শব্দ ইংরেজিতে রাখতে পারো।

সমস্যার বর্ণনা:
{{বর্ণনা!:long}}

পরিবেশ: {{পরিবেশ=অজানা}}

কাঠামো: শিরোনাম, গুরুত্ব (Severity) ও কারণ, পুনরুৎপাদনের ধাপ, প্রত্যাশিত ফল, প্রকৃত ফল, প্রাসঙ্গিক লগ বা স্ক্রিনশটের তালিকা। কোনো তথ্য না থাকলে "জানা নেই" লিখবে, অনুমান করে বসাবে না। পাসওয়ার্ড বা টোকেন থাকলে [PLACEHOLDER] দিয়ে ঢেকে দেবে।`,
  ),
  tpl(
    'bn',
    'research',
    'article-summary',
    'প্রবন্ধের সারাংশ',
    'দীর্ঘ লেখার বিশ্বস্ত সারাংশ ও সীমাবদ্ধতা।',
    ['সারাংশ', 'summary', 'গবেষণা'],
    `নিচের লেখাটির সারাংশ {{পাঠক=ব্যস্ত পাঠক}}-এর জন্য বাংলায় তৈরি করো।

লেখা:
{{লেখা!:long}}

দেবে: এক বাক্যে মূল কথা, গুরুত্ব অনুযায়ী পাঁচটি প্রধান পয়েন্ট, উল্লিখিত মূল তথ্য বা সংখ্যা, দুর্বলতা বা পক্ষপাতের সম্ভাবনা এবং একটি অমীমাংসিত প্রশ্ন। লেখায় যা নেই তা অনুমান করবে না।`,
  ),
  tpl(
    'bn',
    'research',
    'research-topic',
    'গবেষণার প্রশ্ন ঠিক করা',
    'অস্পষ্ট বিষয় থেকে স্পষ্ট গবেষণা প্রশ্ন বের করা।',
    ['গবেষণা', 'research', 'প্রশ্ন'],
    `আমি "{{বিষয়!}}" নিয়ে গবেষণা শুরু করছি।
প্রেক্ষাপট বা সীমাবদ্ধতা: {{প্রেক্ষাপট}}

আমাকে বিষয়টি ধারালো করতে সাহায্য করো। দাও: ৫টি নির্দিষ্ট গবেষণা প্রশ্ন, খোঁজার জন্য মূল শব্দ ও সমার্থক শব্দ (বাংলা ও ইংরেজি দুটোতেই), কোন ধরনের উৎস কাজে লাগবে, যাচাই করার মতো বিপরীত যুক্তি এবং প্রথম খসড়া পর্যন্ত পৌঁছানোর পাঁচ ধাপের পরিকল্পনা।`,
  ),
  tpl(
    'bn',
    'productivity',
    'weekly-plan',
    'সাপ্তাহিক পরিকল্পনা',
    'কাজ ও দায়িত্ব মিলিয়ে বাস্তবসম্মত সপ্তাহ সাজানো।',
    ['পরিকল্পনা', 'planning', 'সপ্তাহ'],
    `আমার {{শুরু:date}} থেকে শুরু হওয়া সপ্তাহের একটি পরিকল্পনা করে দাও।

প্রধান অগ্রাধিকার: {{অগ্রাধিকার!:long}}
নির্দিষ্ট কাজ বা দায়িত্ব: {{দায়িত্ব:long}}
প্রতিদিন কাজের সময়: {{ঘণ্টা:number=6}} ঘণ্টা

দিনভিত্তিক সূচি দেবে, যেখানে কঠিন কাজ আমার মনোযোগের সেরা সময় ({{সময়:সকাল|দুপুর|সন্ধ্যা}}) পড়বে, মাঝে বিরতি থাকবে এবং একই ধরনের কাজ একসঙ্গে থাকবে। শেষে এমন তিনটি কাজ বলবে যা সবকিছু পিছিয়ে গেলেও করতেই হবে।`,
  ),
  tpl(
    'bn',
    'productivity',
    'selection-summary',
    'নির্বাচিত লেখার সারাংশ',
    'পাতায় হাইলাইট করা অংশ বাংলায় সংক্ষেপ।',
    ['সারাংশ', 'selection', 'সংক্ষেপ'],
    `"{{@title}}" ({{@url}}) পাতা থেকে আমি যে অংশ নির্বাচন করেছি, তা বাংলায় সংক্ষেপ করো।

{{@selection}}

সংক্ষেপের ধরন: {{ধরন:তিন পয়েন্ট|এক অনুচ্ছেদ|বিস্তারিত রূপরেখা}}। শেষে আমার কোনো করণীয় থাকলে জানাবে। নির্বাচিত অংশ অসম্পূর্ণ মনে হলে সেটিও বলবে।`,
    'পাতায় লেখা হাইলাইট করে তারপর প্রম্পট বসান।',
  ),
  tpl(
    'bn',
    'data',
    'data-insight',
    'ডেটা থেকে অন্তর্দৃষ্টি',
    'সংখ্যা বা চার্ট সহজ বাংলায় ব্যাখ্যা করা।',
    ['ডেটা', 'data', 'চার্ট'],
    `তুমি একজন ডেটা বিশ্লেষক। নিচের ডেটা বা চার্টের বর্ণনা {{পাঠক=একজন ব্যবস্থাপক}}-কে সহজ বাংলায় ব্যাখ্যা করো।

ডেটা:
{{ডেটা!:long}}

দেবে: কী দেখানো হচ্ছে, তিনটি গুরুত্বপূর্ণ প্যাটার্ন, অপ্রত্যাশিত কিছু থাকলে তা, সম্ভাব্য কারণ (অনুমান হিসেবে চিহ্নিত), সীমাবদ্ধতা (যেমন নমুনার আকার) এবং একটি সুপারিশ। শেষে চার্টের জন্য এক বাক্যের শিরোনাম প্রস্তাব করবে।`,
  ),
  tpl(
    'bn',
    'personal',
    'trip-plan',
    'ভ্রমণ পরিকল্পনা',
    'বাজেট ও আগ্রহ অনুযায়ী ভ্রমণসূচি তৈরি।',
    ['ভ্রমণ', 'travel', 'পরিকল্পনা'],
    `{{দিন:number=3}} দিনের জন্য "{{গন্তব্য!}}" ভ্রমণের একটি সূচি তৈরি করো।

আগ্রহ: {{আগ্রহ}}
বাজেট: {{বাজেট:কম|মাঝারি|বেশি}}
সঙ্গে কারা: {{সঙ্গী=আমি একা}}
{{#if ধীরে}}গতি ধীর রাখবে, দিনে সর্বোচ্চ দুটি কাজ।{{/if}}

প্রতিদিনের সকাল, দুপুর ও সন্ধ্যার পরিকল্পনা দেবে, সঙ্গে যাতায়াতের আনুমানিক সময় ও খাবারের পরামর্শ। বৃষ্টি হলে বিকল্প রাখবে। শেষে ব্যাগ গোছানোর তালিকা দেবে এবং খোলার সময়, টিকিট ও প্রবেশের নিয়ম সরকারি বা অফিসিয়াল সূত্রে যাচাই করতে মনে করিয়ে দেবে।`,
  ),
  tpl(
    'bn',
    'personal',
    'budget-plan',
    'মাসিক বাজেট পরিকল্পনা',
    'আয়-ব্যয় ভাগ করে সঞ্চয়ের সহজ পরিকল্পনা।',
    ['বাজেট', 'budget', 'সঞ্চয়'],
    `আমার জন্য একটি মাসিক বাজেট পরিকল্পনা করো।

মাসিক আয়: {{আয়!:number}} টাকা
স্থির খরচ (বাসাভাড়া, বিল, কিস্তি ইত্যাদি): {{স্থির খরচ:long}}
লক্ষ্য: {{লক্ষ্য=জরুরি তহবিল গড়া}}

খরচকে প্রয়োজন, চাহিদা ও সঞ্চয় ভাগে সাজাবে (৫০/৩০/২০ কাঠামো ভিত্তি ধরে আমার অবস্থা অনুযায়ী বদলাবে)। খরচ কমানোর তিনটি বাস্তবসম্মত উপায় এবং ছয় মাসের সঞ্চয় লক্ষ্য দেখাবে। ব্যাংক অ্যাকাউন্ট নম্বর বা পিনের মতো সংবেদনশীল তথ্য আমার কাছে চাইবে না।`,
    'ব্যক্তিগত আর্থিক তথ্য শেয়ার করার আগে ভেবে নিন; সংবেদনশীল নম্বর কখনো দেবেন না।',
  ),
  tpl(
    'bn',
    'design',
    'ux-feedback',
    'ইউএক্স পর্যালোচনা',
    'স্ক্রিন বা ফ্লো ব্যবহারযোগ্যতার দিক থেকে যাচাই।',
    ['ux', 'design', 'পর্যালোচনা'],
    `তুমি একজন UX গবেষক। নিচের ডিজাইনটি Nielsen-এর usability heuristics অনুযায়ী বাংলায় পর্যালোচনা করো।

স্ক্রিন বা ফ্লোর বর্ণনা: {{বর্ণনা!:long}}
ব্যবহারকারী ও লক্ষ্য: {{ব্যবহারকারী}}

একটি টেবিলে দেবে: heuristic, সমস্যা, গুরুত্ব (কম, মাঝারি, বেশি) ও নির্দিষ্ট সুপারিশ। সবচেয়ে কার্যকর তিনটি সমাধান আলাদা করে লিখবে এবং সেগুলো যাচাইয়ের জন্য একটি ছোট usability test প্রস্তাব করবে।`,
  ),
];

export const TEMPLATES: readonly PromptTemplate[] = [...EN, ...BN];

function norm(s: string): string {
  return s.normalize('NFC').toLowerCase();
}

/** Filter the gallery by language, category and a free-text query (title, description, tags). */
export function templatesFor(
  lang: TemplateLang | 'all',
  category: TemplateCategory | 'all' = 'all',
  query = '',
): PromptTemplate[] {
  const q = norm(query).trim();
  return TEMPLATES.filter((t) => {
    if (lang !== 'all' && t.lang !== lang) return false;
    if (category !== 'all' && t.category !== category) return false;
    if (!q) return true;
    return norm(`${t.title}\n${t.description}\n${t.tags.join(' ')}`).includes(q);
  });
}
