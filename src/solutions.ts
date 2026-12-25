import { parse as parseYamlLib, stringify as stringifyYamlLib } from 'yaml'
import type { Problem } from './model'

export const SOLUTION_LANGS = ['java', 'javascript', 'cpp', 'python'] as const
export type SolutionLang = (typeof SOLUTION_LANGS)[number]

export const LANG_META: Record<SolutionLang, { label: string; short: string; fence: string; placeholder: string }> = {
  java: {
    label: 'Java',
    short: 'Java',
    fence: 'java',
    placeholder: 'class Solution {\n    public int[] solve(...) {\n        \n    }\n}',
  },
  javascript: {
    label: 'JavaScript',
    short: 'JS',
    fence: 'javascript',
    placeholder: 'function solve(...) {\n    \n}',
  },
  cpp: {
    label: 'C++',
    short: 'C++',
    fence: 'cpp',
    placeholder: 'class Solution {\npublic:\n    int solve(...) {\n        \n    }\n};',
  },
  python: {
    label: 'Python',
    short: 'Py',
    fence: 'python',
    placeholder: 'class Solution:\n    def solve(self, ...):\n        pass',
  },
}

export const ROADMAP_STATUSES = ['not-started', 'in-progress', 'solved', 'revisit'] as const
export type RoadmapStatus = (typeof ROADMAP_STATUSES)[number]

export const STATUS_LABEL: Record<RoadmapStatus, string> = {
  'not-started': 'Not Started',
  'in-progress': 'In Progress',
  solved: 'Solved',
  revisit: 'Revisit',
}

export type SolutionsMap = Record<SolutionLang, string>

export interface NoteExtras {
  status: RoadmapStatus
  notes: string
  bruteForce: string
  bruteTime: string
  bruteSpace: string
  optimalApproach: string
  timeComplexity: string
  spaceComplexity: string
  companyCount: number | null
  acceptance: string
  customExcel: boolean
  solutions: SolutionsMap
}

export const BUILT_IN_SETS = ['Blind75', 'NeetCode150', 'NeetCode250'] as const
export type BuiltInSet = (typeof BUILT_IN_SETS)[number]
const BUILT_IN_SET_LOOKUP = new Set<string>(BUILT_IN_SETS.map(s => s.toLowerCase()))

export function isBuiltInSetName(name: string): boolean {
  return BUILT_IN_SET_LOOKUP.has(name.trim().toLowerCase().replace(/\s+/g, ''))
}

export function hasSet(problemSets: string[], target: BuiltInSet): boolean {
  const norm = target.toLowerCase()
  return problemSets.some(s => s.trim().toLowerCase().replace(/\s+/g, '') === norm)
}

export function isCustomExcelEntry(entry: RoadmapEntry): boolean {
  if (entry.extras.customExcel) return true
  if (entry.problem.problemSets.some(s => !isBuiltInSetName(s))) return true
  if (entry.problem.problemSets.length === 0) return true
  return false
}

export const emptySolutions = (): SolutionsMap => ({
  java: '',
  javascript: '',
  cpp: '',
  python: '',
})

const SECTION_HEADINGS: Record<SolutionLang, string> = {
  java: 'Solution (Java)',
  javascript: 'Solution (JavaScript)',
  cpp: 'Solution (C++)',
  python: 'Solution (Python)',
}

const HEADING_TO_LANG: Array<{ pattern: RegExp; lang: SolutionLang }> = [
  { pattern: /^###?\s+Solution\s*\(\s*Java\s*\)\s*$/i, lang: 'java' },
  { pattern: /^###?\s+Solution\s*\(\s*(?:JavaScript|JS)\s*\)\s*$/i, lang: 'javascript' },
  { pattern: /^###?\s+Solution\s*\(\s*(?:C\+\+|CPP)\s*\)\s*$/i, lang: 'cpp' },
  { pattern: /^###?\s+Solution\s*\(\s*(?:Python|Py)\s*\)\s*$/i, lang: 'python' },
]

/** Strip leading/trailing emojis, symbols, and variation selectors from labels like "⏳ Pending" or "✅ Solved". */
export function stripDecorativeChars(raw: string): string {
  return raw
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D\u25A0-\u25FF\u2600-\u27BF]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function normalizeStatus(raw: unknown, attemptsCount = 0): RoadmapStatus {
  if (typeof raw === 'string') {
    const cleaned = stripDecorativeChars(raw).toLowerCase().replace(/[\s_]+/g, '-')
    if (!cleaned) return attemptsCount > 0 ? 'solved' : 'not-started'
    if (/^(solved|done|completed|complete|mastered|accepted|ac|yes|true|passed)$/.test(cleaned)) return 'solved'
    if (/^(in-progress|inprogress|doing|wip|started|attempted|attempting|solving|partial)$/.test(cleaned)) return 'in-progress'
    if (/^(revisit|review|redo|hard|retry|flagged|bookmark|needs-review|to-review|revise)$/.test(cleaned)) return 'revisit'
    if (/^(not-started|notstarted|todo|to-do|new|pending|unsolved|no|false|unattempted|open)$/.test(cleaned)) return 'not-started'
    if (cleaned.includes('solved') || cleaned.includes('done') || cleaned.includes('complete')) return 'solved'
    if (cleaned.includes('progress') || cleaned.includes('attempt')) return 'in-progress'
    if (cleaned.includes('revisit') || cleaned.includes('review') || cleaned.includes('redo')) return 'revisit'
    if (cleaned.includes('pending') || cleaned.includes('todo') || cleaned.includes('new')) return 'not-started'
  }
  return attemptsCount > 0 ? 'solved' : 'not-started'
}

export function normalizeLang(raw: unknown): SolutionLang | null {
  if (typeof raw !== 'string') return null
  const v = stripDecorativeChars(raw).toLowerCase()
  if (v === 'java') return 'java'
  if (v === 'javascript' || v === 'js' || v === 'node' || v === 'ecmascript' || v === 'ts' || v === 'typescript') return 'javascript'
  if (v === 'cpp' || v === 'c++' || v === 'cc' || v === 'cxx' || v === 'c') return 'cpp'
  if (v === 'python' || v === 'python3' || v === 'py' || v === 'py3') return 'python'
  return null
}

/**
 * Cleanly parses comma/semicolon/pipe/newline lists AND Python/JSON array strings
 * like `['Hash Table', 'Linked List', 'Design', 'Doubly-Linked List']`.
 */
export function parseListValue(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return [...new Set(raw.flatMap(item => parseListValue(String(item ?? ''))))]
  }
  if (typeof raw !== 'string') return []
  let text = raw.trim()
  if (!text) return []

  // Handle JSON/Python list syntax: ['Array', 'Sorting'] or ["Array", "Sorting"]
  if (/^\[[\s\S]*\]$/.test(text)) {
    text = text.slice(1, -1).trim()
    if (!text) return []
  }

  return [
    ...new Set(
      text
        .split(/[,;|\n]+/)
        .map(part =>
          part
            .trim()
            .replace(/^['"`\u2018\u2019\u201C\u201D]+|['"`\u2018\u2019\u201C\u201D]+$/g, '')
            .replace(/\s+/g, ' ')
            .trim(),
        )
        .filter(Boolean),
    ),
  ]
}

export function formatAcceptance(raw: unknown): string {
  if (raw === null || raw === undefined) return ''
  const str = String(raw).trim()
  if (!str) return ''
  const cleaned = str.replace(/%/g, '').trim()
  const num = Number(cleaned)
  if (!Number.isFinite(num) || num < 0) return str
  // Convert 0..1 decimal ratios like 0.44703 -> 44.7%
  const pct = num > 0 && num <= 1 && !str.includes('%') ? num * 100 : num
  return `${pct.toFixed(1)}%`
}

export function parseAcceptanceNumber(acceptance: string): number {
  const num = Number(acceptance.replace(/%/g, '').trim())
  return Number.isFinite(num) ? num : -1
}

export function parseCountValue(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) return Math.round(raw)
  const str = String(raw).replace(/[^0-9.]/g, '').trim()
  if (!str) return null
  const num = Number(str)
  return Number.isFinite(num) && num >= 0 ? Math.round(num) : null
}

export function safeExternalUrl(url: string | null | undefined): string | null {
  if (!url) return null
  try {
    const parsed = new URL(url.trim())
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : null
  } catch {
    return null
  }
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'problem'
}

export function titleFromUrl(url: string): string {
  try {
    const parsed = new URL(url)
    const slug = /\/problems\/([^/?#]+)/i.exec(parsed.pathname)?.[1]
    if (!slug) return ''
    return slug
      .replace(/[-_]+/g, ' ')
      .replace(/\b\w/g, c => c.toUpperCase())
      .trim()
  } catch {
    return ''
  }
}

export function splitFrontmatter(markdown: string): { fm: Record<string, unknown>; body: string; hasFm: boolean } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(markdown)
  if (!match) return { fm: {}, body: markdown, hasFm: false }
  let parsed: unknown = null
  try { parsed = parseYamlLib(match[1]) } catch { parsed = null }
  const fm = parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    ? (parsed as Record<string, unknown>)
    : {}
  return { fm, body: markdown.slice(match[0].length), hasFm: true }
}

/** Extract fenced code blocks stored under `### Solution (Lang)` headings. */
function extractSolutionsFromBody(body: string): SolutionsMap {
  const out = emptySolutions()
  const lines = body.split(/\r?\n/)
  let activeLang: SolutionLang | null = null
  let inFence = false
  let fenceChar = ''
  let fenceLen = 0
  let buf: string[] = []

  for (const line of lines) {
    if (!inFence) {
      if (activeLang) {
        const open = /^ {0,3}(`{3,}|~{3,})/.exec(line)
        if (open) {
          inFence = true
          fenceChar = open[1][0]
          fenceLen = open[1].length
          buf = []
          continue
        }
        if (/^#{1,3}\s+/.test(line)) {
          activeLang = null
        }
      }
      if (!activeLang) {
        const matched = HEADING_TO_LANG.find(h => h.pattern.test(line.trim()))
        if (matched) activeLang = matched.lang
      }
    } else {
      const close = new RegExp(`^ {0,3}${fenceChar}{${fenceLen},}\\s*$`)
      if (close.test(line)) {
        out[activeLang!] = buf.join('\n')
        inFence = false
        activeLang = null
        buf = []
      } else {
        buf.push(line)
      }
    }
  }
  return out
}

/** Replace or insert `### Solution (Lang)` blocks inside the `# Code` section, keeping `# History` intact. */
function mergeSolutionsIntoBody(body: string, solutions: SolutionsMap): string {
  const lines = body.split(/\r?\n/)
  const kept: string[] = []
  let i = 0
  let skippingLang = false
  let inFence = false
  let fenceChar = ''
  let fenceLen = 0

  while (i < lines.length) {
    const line = lines[i]
    if (skippingLang) {
      if (!inFence) {
        const open = /^ {0,3}(`{3,}|~{3,})/.exec(line)
        if (open) {
          inFence = true
          fenceChar = open[1][0]
          fenceLen = open[1].length
          i++
          continue
        }
        if (/^#{1,3}\s+/.test(line)) {
          skippingLang = false
          continue
        }
      } else {
        const close = new RegExp(`^ {0,3}${fenceChar}{${fenceLen},}\\s*$`)
        if (close.test(line)) {
          inFence = false
          skippingLang = false
        }
        i++
        continue
      }
      i++
      continue
    }

    if (HEADING_TO_LANG.some(h => h.pattern.test(line.trim()))) {
      skippingLang = true
      i++
      continue
    }
    kept.push(line)
    i++
  }

  const blocks: string[] = []
  for (const lang of SOLUTION_LANGS) {
    const code = solutions[lang]
    if (!code || !code.trim()) continue
    const fence = code.includes('```') ? '~~~~' : '```'
    blocks.push(
      `### ${SECTION_HEADINGS[lang]}\n${fence}${LANG_META[lang].fence}\n${code.replace(/\r?\n$/, '')}\n${fence}`,
    )
  }

  const historyIdx = kept.findIndex(l => /^#\s+History\b/i.test(l.trim()))
  const codeIdx = kept.findIndex(l => /^#\s+Code\b/i.test(l.trim()))

  if (!blocks.length) {
    return kept.join('\n').replace(/\n{3,}/g, '\n\n')
  }

  const rendered = blocks.join('\n\n')

  if (historyIdx >= 0) {
    const before = kept.slice(0, historyIdx).join('\n').trimEnd()
    const after = kept.slice(historyIdx).join('\n')
    const header = before ? before + '\n\n' : '# Code\n\n'
    return `${header}${rendered}\n\n${after}`
  }

  if (codeIdx >= 0) {
    const before = kept.slice(0, codeIdx + 1).join('\n')
    const after = kept.slice(codeIdx + 1).join('\n').trim()
    return [before, rendered, after].filter(Boolean).join('\n\n') + '\n'
  }

  const base = kept.join('\n').trimEnd()
  return `${base ? base + '\n\n' : ''}# Code\n\n${rendered}\n\n# History\n`
}

export function parseNoteExtras(markdown: string, attemptsCount = 0): NoteExtras {
  const { fm, body } = splitFrontmatter(markdown)
  const solutions = extractSolutionsFromBody(body)
  return {
    status: normalizeStatus(fm.roadmap_status, attemptsCount),
    notes: typeof fm.notes === 'string' ? fm.notes : '',
    bruteForce: typeof fm.brute_force === 'string' ? fm.brute_force : '',
    bruteTime: typeof fm.brute_time === 'string' ? fm.brute_time : '',
    bruteSpace: typeof fm.brute_space === 'string' ? fm.brute_space : '',
    optimalApproach: typeof fm.optimal_approach === 'string' ? fm.optimal_approach : '',
    timeComplexity: typeof fm.time_complexity === 'string' ? fm.time_complexity : '',
    spaceComplexity: typeof fm.space_complexity === 'string' ? fm.space_complexity : '',
    companyCount: parseCountValue(fm.company_count),
    acceptance: typeof fm.acceptance === 'string' ? fm.acceptance : formatAcceptance(fm.acceptance),
    customExcel: fm.custom_excel === true,
    solutions,
  }
}

export interface NotePatch {
  status?: RoadmapStatus
  notes?: string
  bruteForce?: string
  bruteTime?: string
  bruteSpace?: string
  optimalApproach?: string
  timeComplexity?: string
  spaceComplexity?: string
  companyCount?: number | null
  acceptance?: string
  customExcel?: boolean
  solutions?: Partial<SolutionsMap>
  companies?: string[]
  patterns?: string[]
  subpatterns?: string[]
  problemSets?: string[]
  difficulty?: string
}

export function applyNotePatch(markdown: string, patch: NotePatch, attemptsCount = 0): string {
  const { fm, body } = splitFrontmatter(markdown)
  const existingSolutions = extractSolutionsFromBody(body)
  const nextSolutions: SolutionsMap = {
    ...existingSolutions,
    ...(patch.solutions ?? {}),
  }

  if (patch.status !== undefined) fm.roadmap_status = patch.status
  else if (!fm.roadmap_status && attemptsCount > 0) fm.roadmap_status = 'solved'

  const setOptionalText = (key: string, val: string | undefined) => {
    if (val === undefined) return
    if (val.trim()) fm[key] = val.trim()
    else delete fm[key]
  }

  setOptionalText('notes', patch.notes)
  setOptionalText('brute_force', patch.bruteForce)
  setOptionalText('brute_time', patch.bruteTime)
  setOptionalText('brute_space', patch.bruteSpace)
  setOptionalText('optimal_approach', patch.optimalApproach)
  setOptionalText('time_complexity', patch.timeComplexity)
  setOptionalText('space_complexity', patch.spaceComplexity)
  setOptionalText('acceptance', patch.acceptance)

  if (patch.companyCount !== undefined) {
    if (patch.companyCount !== null && patch.companyCount >= 0) fm.company_count = patch.companyCount
    else delete fm.company_count
  }

  if (patch.customExcel !== undefined) {
    if (patch.customExcel) fm.custom_excel = true
    else delete fm.custom_excel
  }

  if (patch.companies !== undefined) fm.companies = patch.companies
  if (patch.patterns !== undefined) fm.patterns = patch.patterns
  if (patch.subpatterns !== undefined) fm.subpatterns = patch.subpatterns
  if (patch.problemSets !== undefined) fm.problem_sets = patch.problemSets
  if (patch.difficulty !== undefined) fm.difficulty = patch.difficulty

  const savedLangs = SOLUTION_LANGS.filter(l => nextSolutions[l]?.trim())
  if (savedLangs.length) fm.solution_langs = savedLangs
  else delete fm.solution_langs

  const nextBody = patch.solutions !== undefined ? mergeSolutionsIntoBody(body, nextSolutions) : body
  const yamlText = stringifyYamlLib(fm).trimEnd()
  return `---\n${yamlText}\n---\n${nextBody}`
}

export function savedLanguages(extras: NoteExtras): SolutionLang[] {
  return SOLUTION_LANGS.filter(l => extras.solutions[l]?.trim().length > 0)
}

export function inferProblemRowIdentity(input: {
  title: string
  url: string
  numberRaw: string
}): { id: string; source: 'leetcode' | 'fastprep' | 'custom'; number: number | null; url: string | null } {
  const rawUrl = input.url.trim()
  const safe = safeExternalUrl(rawUrl)
  const numParsed = Number(input.numberRaw.replace(/[^0-9]/g, ''))
  const explicitNumber = Number.isInteger(numParsed) && numParsed > 0 ? numParsed : null

  if (safe) {
    try {
      const parsed = new URL(safe)
      const host = parsed.hostname.toLowerCase().replace(/^www\./, '')
      if (host === 'leetcode.com' || host === 'leetcode.cn') {
        const slug = /^\/problems\/([a-z0-9]+(?:-[a-z0-9]+)*)(?:\/|$)/i.exec(parsed.pathname)?.[1]?.toLowerCase()
        if (slug) {
          return {
            id: explicitNumber ? `leetcode:${explicitNumber}` : `custom:lc-${slug}`,
            source: 'leetcode',
            number: explicitNumber,
            url: `https://leetcode.com/problems/${slug}/`,
          }
        }
      }
      if (host === 'fastprep.io') {
        const slug = /^\/problems\/([a-z0-9]+(?:[.-][a-z0-9]+)*)\/?$/i.exec(parsed.pathname)?.[1]?.toLowerCase()
        if (slug) {
          return {
            id: `fastprep:${slug}`,
            source: 'fastprep',
            number: explicitNumber,
            url: `https://www.fastprep.io/problems/${slug}`,
          }
        }
      }
    } catch { /* fall through */ }
  }

  return {
    id: `custom:${slugify(input.title)}`,
    source: 'custom',
    number: explicitNumber,
    url: safe,
  }
}

export interface RoadmapEntry {
  problem: Problem
  extras: NoteExtras
  langs: SolutionLang[]
}
