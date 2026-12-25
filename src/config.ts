import { PRACTICE_SCOPES } from './problem-lists'
import { MIX_POLICIES, type Limits } from './model'

export const fieldNames = ['problem_id', 'title', 'source', 'difficulty', 'patterns', 'subpatterns', 'companies', 'problem_sets',
  'practice_log', 'next_review', 'suspended'] as const
export type Field = typeof fieldNames[number]
export type Fields = Record<Field, string>
export const yamlKey = (name: string) => /^[a-z_][a-z_0-9]*$/i.test(name) && !/^(true|false|null)$/i.test(name) ? name : JSON.stringify(name)
export const defaultFields = Object.fromEntries(fieldNames.map(key => [key, key])) as Fields
const previousPracticeHead = 'Practice {{title}} with me. Ask for my approach first. Give one small hint at a time when I get stuck. Review the code and explanation I actually provide.'
  + '\n\nProblem ID: {{id}}\nNote: {{path}}\nLink: {{url}}\nPractice date: {{date}}\n\nRead the Problem section. Keep the saved solution and sub-pattern hidden until I choose an approach. '
/** Earlier versions asked the chat to write the rating into the note. Saved prompts still equal to it are upgraded. */
const legacyPracticePrompt = previousPracticeHead + 'When I say summarize, add observations and my original code under the practice date in Practice History. If I have rated this session, extend that entry. Otherwise include one `- Rating:` line.'
const previousPracticePrompt = previousPracticeHead + 'When I say summarize, write what I learned, my mistakes and my original code into this note, in any format. Leave the note properties alone: I rate the practice in the Coding Practice plugin, which keeps the practice_log and review dates.'
const previousDefaults = {
  zh: [
    'Practice {{title}} with me.',
    'Problem link: {{url}}\nProblem ID: {{id}}\nNote file: {{path}}',
    'Give me time to think independently. If you need to check the problem statement, read only the `# Problem` section of the note. Unless I explicitly ask, hold back hints, leading questions, corrections, and reminders about missed edge cases. When I ask a question, answer only that question. If I ask for a hint, give me one small hint and wait.',
    'When I explicitly say "summarize", review the reasoning, code, and explanations I shared in this conversation. For each mistake or gap you can point to, write one short bullet in the first person. Say where I went wrong and what I can check next time. Combine observations that share a cause. If you find no clear issue, just tell me.',
    'Append the review bullets to {{path}} under `# Practice History` in the `## {{date}}` subsection. Create any missing headings at those levels. If the date already has entries, append only new observations. Preserve all existing content and note properties unless I ask you to change them.',
  ].join('\n\n'),
  en: [
    'Practice {{title}} with me.',
    'Problem link: {{url}}\nProblem ID: {{id}}\nNote file: {{path}}',
    'Give me time to think independently. If you need to check the problem statement, read only the `# Problem` section of the note. Unless I explicitly ask, hold back hints, leading questions, corrections, and reminders about missed edge cases. When I ask a question, answer only that question. If I ask for a hint, give me one small hint and wait.',
    'When I explicitly say "summarize", review the reasoning, code, and explanations I shared in this conversation. For each mistake or gap you can point to, write one short bullet in the first person. Say where I went wrong and what I can check next time. Combine observations that share a cause. If you find no clear issue, just tell me.',
    'Append the review bullets to {{path}} under `# Practice History` in the `## {{date}}` subsection. Create any missing headings at those levels. If the date already has entries, append only new observations. Preserve all existing content and note properties unless I ask you to change them.',
  ].join('\n\n'),
}
const recapDefaults = {
  zh: [
    'Practice {{title}} with me. Let me think independently. Answer only what I ask. Hold back corrections and reminders unless requested. When I ask for a hint, give one small hint at a time.',
    'When I say "summarize", append my approach and original code for this attempt to {{path}} under `# History` in `## {{date}}`. Briefly record any observed mistakes and what I can check next time in the first person. Create missing headings and preserve existing content and note properties.',
  ].join('\n\n'),
  en: [
    'Practice {{title}} with me. Let me think independently. Answer only what I ask. Hold back corrections and reminders unless requested. When I ask for a hint, give one small hint at a time.',
    'When I say "summarize", append my approach and original code for this attempt to {{path}} under `# History` in `## {{date}}`. Briefly record any observed mistakes and what I can check next time in the first person. Create missing headings and preserve existing content and note properties.',
  ].join('\n\n'),
}
const practiceDefaults = {
  en: 'Practice {{title}} with me.\nNote: {{path}}',
  zh: 'Practice {{title}} with me.\nNote: {{path}}',
}
// Historical English defaults that use the "Help me practice" wording instead of
// "Practice ... with me." They are all upgraded to the current `practiceDefaults.en`.
const helpPracticeDefaults = [
  'Help me practice {{title}}. Ask for my approach first. Give one small hint at a time when I get stuck. Review only the code and explanation I actually write.\n\nProblem ID: {{id}}\nNote: {{path}}\nLink: {{url}}\nPractice date: {{date}}\n\nRead the Problem section. Keep the saved solution and sub-pattern hidden until I choose an approach. When I say organize, add my observations and original code under the practice date in Practice History. If I have already rated this session, extend that entry. Otherwise include one `- Rating:` line.',
  'Help me practice {{title}}. Ask for my approach first. Give one small hint at a time when I get stuck. Review only the code and explanation I actually write.\n\nProblem ID: {{id}}\nNote: {{path}}\nLink: {{url}}\nPractice date: {{date}}\n\nRead the Problem section. Keep the saved solution and sub-pattern hidden until I choose an approach. When I say organize, write what I learned, my mistakes, and my original code into this note in any format. Leave the note properties untouched: I rate the practice in the Coding Practice plugin, which manages the practice_log and review dates.',
  'Help me practice {{title}}.\n\nProblem link: {{url}}\nProblem ID: {{id}}\nNote file: {{path}}\n\nGive me time to think independently. If you need to check the problem statement, read only the `# Problem` section of the note. Unless I explicitly ask, hold back hints, leading questions, corrections, and reminders about missed edge cases. When I ask a question, answer only that question. If I ask for a hint, give me one small hint and wait.\n\nWhen I explicitly say "summarize" or "organize", review the reasoning, code, and explanations I shared in this conversation. For each mistake or gap you can point to, write one short bullet in the first person. Say where I went wrong and what I can check next time. Combine observations that share a cause. If you find no clear issue, just tell me.\n\nAppend the review bullets to {{path}} under `# Practice History` in the `## {{date}}` subsection. Create any missing headings at those levels. If the date already has entries, append only new observations. Preserve all existing content and note properties unless I ask you to change them.',
  'Help me practice {{title}}. Let me think independently. Answer only what I ask. Hold back corrections and reminders unless requested. When I ask for a hint, give one small hint at a time.\n\nWhen I say "summarize" or "organize", append my approach and original code for this attempt to {{path}} under `# History` in `## {{date}}`. Briefly record any observed mistakes and what I can check next time in the first person. Create missing headings and preserve existing content and note properties.',
]
const knownPracticeDefaults = new Map([
  [legacyPracticePrompt, practiceDefaults.en],
  [previousPracticePrompt, practiceDefaults.en],
  [previousDefaults.en, practiceDefaults.en],
  [previousDefaults.zh, practiceDefaults.zh],
  [recapDefaults.en, practiceDefaults.en],
  [recapDefaults.zh, practiceDefaults.zh],
  ...helpPracticeDefaults.map(text => [text, practiceDefaults.en] as [string, string]),
  [practiceDefaults.en, practiceDefaults.en],
  [practiceDefaults.zh, practiceDefaults.zh],
])
export const legacyFolder = 'Job-Search/Coding/Problems'
export const defaultSettings = {
  folder: 'Coding/Problems', fields: defaultFields, reviewLimit: 10, newLimit: 2, patternLimit: 0,
  practiceScope: 'all' as Limits['practiceScope'],
  mixPolicy: 'reviews-first' as Limits['mixPolicy'],
  language: 'auto' as 'auto' | 'zh' | 'en',
  practiceOverride: '',
}
export type Settings = typeof defaultSettings
export function promptTemplate(settings: Settings, t: (en: string, zh: string) => string): string {
  return settings.practiceOverride || t(practiceDefaults.en, practiceDefaults.zh)
}

/** A daily-rule draft must never include unrelated plugin settings. */
export function queueRules({ practiceScope, reviewLimit, newLimit, patternLimit, mixPolicy }: Limits): Limits {
  return { practiceScope, reviewLimit, newLimit, patternLimit, mixPolicy }
}

export function sameRules(a: Limits, b: Limits) {
  return (Object.keys(queueRules(a)) as (keyof Limits)[]).every(key => a[key] === b[key])
}
/** Only supported options are written back to the vault. */
export function loadSettings(saved: Partial<Settings> & { rotate?: boolean; practice?: string } = {}): Settings {
  const config = { ...defaultSettings }
  for (const key of Object.keys(defaultSettings) as (keyof Settings)[]) {
    if (saved[key] !== undefined) Object.assign(config, { [key]: saved[key] })
  }
  if (!PRACTICE_SCOPES.includes(config.practiceScope)) config.practiceScope = 'all'
  if (!Number.isSafeInteger(config.patternLimit) || config.patternLimit < 0) config.patternLimit = 0
  if (!MIX_POLICIES.includes(config.mixPolicy)) config.mixPolicy = defaultSettings.mixPolicy
  if (saved.practiceOverride !== undefined) {
    config.practiceOverride = knownPracticeDefaults.get(saved.practiceOverride) ?? saved.practiceOverride
  } else if (typeof saved.practice === 'string' && !knownPracticeDefaults.has(saved.practice)) {
    // Legacy defaults followed the interface language. Only carry over custom text.
    config.practiceOverride = saved.practice
  }
  config.fields = Object.fromEntries(fieldNames.map(key => [key, saved.fields?.[key] ?? defaultFields[key]])) as Fields
  return config
}

export const fill = (template: string, values: Record<string, string>) =>
  template.replace(/\{\{(\w+)\}\}/g, (match, key: string) => Object.hasOwn(values, key) ? values[key] : match)

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function canonical(input: unknown, fields: Fields) {
  const properties = isRecord(input) ? input : {}
  return Object.fromEntries(fieldNames.map(key => [key, properties[fields[key]]]))
}

export function validFields(fields: Fields) {
  const values = fieldNames.map(key => fields[key])
  return values.every(name => typeof name === 'string' && !!name.trim() && !/[\r\n]/.test(name)
    && !['__proto__', 'prototype', 'constructor', 'position'].includes(name)) && new Set(values.map(value => value.toLowerCase())).size === values.length
}
