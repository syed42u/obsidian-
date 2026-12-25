import * as XLSX from 'xlsx'
import type CodingPlugin from './plugin-main'
import { DIFFICULTIES, lastPracticed, review, type Difficulty, type Problem } from './model'
import { FOLDERS, notePath, noteText } from './notes'
import type { Vault } from './obsidian-shim'
import { readVaultRoadmapEntries } from './catalog-loader'
import { findCatalogRecordForProblem } from './all-catalog'
import {
  applyNotePatch,
  formatAcceptance,
  inferProblemRowIdentity,
  normalizeLang,
  normalizeStatus,
  parseCountValue,
  parseListValue,
  parseNoteExtras,
  safeExternalUrl,
  STATUS_LABEL,
  stripDecorativeChars,
  titleFromUrl,
  type SolutionLang,
  type SolutionsMap,
} from './solutions'

export type ImportFieldKey =
  | 'title'
  | 'url'
  | 'number'
  | 'difficulty'
  | 'pattern'
  | 'subpattern'
  | 'companies'
  | 'company_count'
  | 'acceptance'
  | 'problem_sets'
  | 'status'
  | 'notes'
  | 'brute_force'
  | 'brute_time'
  | 'brute_space'
  | 'optimal_approach'
  | 'time_complexity'
  | 'space_complexity'
  | 'language'
  | 'solution'
  | 'solution_java'
  | 'solution_javascript'
  | 'solution_cpp'
  | 'solution_python'

export interface FieldSpec {
  key: ImportFieldKey
  label: string
  required?: boolean
  core?: boolean
}

export const IMPORT_FIELDS: FieldSpec[] = [
  { key: 'title', label: 'Problem / Title', required: true, core: true },
  { key: 'url', label: 'URL (LeetCode / Hyperlink)', core: true },
  { key: 'number', label: 'ID / #', core: true },
  { key: 'difficulty', label: 'Difficulty', core: true },
  { key: 'pattern', label: 'Pattern / Topics', core: true },
  { key: 'subpattern', label: 'Subpattern', core: true },
  { key: 'companies', label: 'Companies', core: true },
  { key: 'company_count', label: 'Frequency / # Companies' },
  { key: 'acceptance', label: 'Acceptance %' },
  { key: 'problem_sets', label: 'Roadmap / Sheet', core: true },
  { key: 'status', label: 'Status', core: true },
  { key: 'notes', label: 'Short Notes', core: true },
  { key: 'brute_force', label: 'Brute Force Approach' },
  { key: 'brute_time', label: 'Brute Force Time' },
  { key: 'brute_space', label: 'Brute Force Space' },
  { key: 'optimal_approach', label: 'Optimal Approach' },
  { key: 'time_complexity', label: 'Optimal Time' },
  { key: 'space_complexity', label: 'Optimal Space' },
  { key: 'language', label: 'Language', core: true },
  { key: 'solution', label: 'Solution (Single Col)', core: true },
  { key: 'solution_java', label: 'Solution · Java' },
  { key: 'solution_javascript', label: 'Solution · JavaScript' },
  { key: 'solution_cpp', label: 'Solution · C++' },
  { key: 'solution_python', label: 'Solution · Python' },
]

export type ColumnMapping = Partial<Record<ImportFieldKey, string>>

export interface ParsedSpreadsheet {
  fileName: string
  sheetNames: string[]
  sheetCounts: Record<string, number>
  selectedSheet: string
  headers: string[]
  hyperlinkHeaders: string[]
  hyperlinkCount: number
  rows: Record<string, string>[]
}

/** Extract real URL from either an Excel hyperlink (`cell.l.Target`) or a `HYPERLINK("url", "label")` formula. */
function extractCellUrl(cell: XLSX.CellObject | undefined): string {
  if (!cell) return ''
  const target = cell.l?.Target
  if (typeof target === 'string' && /^https?:\/\//i.test(target.trim())) {
    return target.trim()
  }
  if (typeof cell.f === 'string') {
    const m = /HYPERLINK\s*\(\s*["']([^"']+)["']/i.exec(cell.f)
    if (m && /^https?:\/\//i.test(m[1].trim())) {
      return m[1].trim()
    }
  }
  if (typeof cell.v === 'string' && /^https?:\/\//i.test(cell.v.trim())) {
    return cell.v.trim()
  }
  return ''
}

function formatCellText(cell: XLSX.CellObject | undefined): string {
  if (!cell) return ''
  if (cell.v === undefined || cell.v === null) return ''
  if (typeof cell.v === 'number') return String(cell.v)
  if (typeof cell.v === 'boolean') return cell.v ? 'true' : 'false'
  return String(cell.w ?? cell.v).trim()
}

/** Compute the true bounding box of populated cells so truncated or missing `!ref` metadata never drops rows. */
function computeSheetRange(sheet: XLSX.WorkSheet | undefined): XLSX.Range | null {
  if (!sheet) return null
  let range: XLSX.Range | null = null
  if (sheet['!ref']) {
    try { range = XLSX.utils.decode_range(sheet['!ref']) } catch { range = null }
  }
  for (const key of Object.keys(sheet)) {
    if (key.startsWith('!')) continue
    if (!/^[A-Z]+[0-9]+$/i.test(key)) continue
    let addr: XLSX.CellAddress
    try { addr = XLSX.utils.decode_cell(key) } catch { continue }
    if (!range) {
      range = { s: { r: addr.r, c: addr.c }, e: { r: addr.r, c: addr.c } }
    } else {
      if (addr.r < range.s.r) range.s.r = addr.r
      if (addr.c < range.s.c) range.s.c = addr.c
      if (addr.r > range.e.r) range.e.r = addr.r
      if (addr.c > range.e.c) range.e.c = addr.c
    }
  }
  return range
}

function estimateSheetRows(sheet: XLSX.WorkSheet | undefined): number {
  const r = computeSheetRange(sheet)
  if (!r) return 0
  return Math.max(0, r.e.r - r.s.r)
}

export function readSheetFromWorkbook(workbook: XLSX.WorkBook, fileName: string, sheetName?: string): ParsedSpreadsheet {
  const sheetNames = workbook.SheetNames
  const sheetCounts: Record<string, number> = {}
  for (const name of sheetNames) {
    sheetCounts[name] = estimateSheetRows(workbook.Sheets[name])
  }

  // If no sheet was explicitly chosen, automatically pick the worksheet with the most rows
  let selectedSheet = sheetName && sheetNames.includes(sheetName) ? sheetName : sheetNames[0] ?? ''
  if (!sheetName && sheetNames.length > 1) {
    selectedSheet = [...sheetNames].sort((a, b) => (sheetCounts[b] ?? 0) - (sheetCounts[a] ?? 0))[0]
  }

  const sheet = workbook.Sheets[selectedSheet]
  const range = computeSheetRange(sheet)
  if (!sheet || !range) {
    return { fileName, sheetNames, sheetCounts, selectedSheet, headers: [], hyperlinkHeaders: [], hyperlinkCount: 0, rows: [] }
  }

  const colCount = range.e.c - range.s.c + 1
  if (colCount <= 0 || range.e.r < range.s.r) {
    return { fileName, sheetNames, sheetCounts, selectedSheet, headers: [], hyperlinkHeaders: [], hyperlinkCount: 0, rows: [] }
  }

  // Read header row
  const rawHeaders: string[] = []
  for (let c = range.s.c; c <= range.e.c; c++) {
    const cell = sheet[XLSX.utils.encode_cell({ r: range.s.r, c })] as XLSX.CellObject | undefined
    const label = formatCellText(cell)
    rawHeaders.push(label || `Column ${c - range.s.c + 1}`)
  }

  // Deduplicate header names
  const seen = new Map<string, number>()
  const baseHeaders = rawHeaders.map(h => {
    const count = seen.get(h) ?? 0
    seen.set(h, count + 1)
    return count === 0 ? h : `${h} (${count + 1})`
  })

  // First pass: detect columns that contain Excel hyperlinks behind display text like "▶ Solve Problem"
  const colHasHiddenHyperlink = new Array<boolean>(colCount).fill(false)
  let hyperlinkCount = 0

  const rows: Record<string, string>[] = []
  const rowLinks: Array<Record<number, string>> = []

  for (let r = range.s.r + 1; r <= range.e.r; r++) {
    const obj: Record<string, string> = {}
    const links: Record<number, string> = {}
    let hasValue = false

    for (let offset = 0; offset < colCount; offset++) {
      const c = range.s.c + offset
      const cell = sheet[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined
      const text = formatCellText(cell)
      const url = extractCellUrl(cell)

      if (text || url) hasValue = true
      obj[baseHeaders[offset]] = text

      if (url) {
        links[offset] = url
        hyperlinkCount++
        if (text !== url) {
          colHasHiddenHyperlink[offset] = true
        }
      }
    }

    if (hasValue) {
      rows.push(obj)
      rowLinks.push(links)
    }
  }

  // Expose extracted hidden hyperlinks as clean virtual columns and remember them for auto-mapping
  const headers = [...baseHeaders]
  const hyperlinkHeaders: string[] = []

  for (let offset = 0; offset < colCount; offset++) {
    if (!colHasHiddenHyperlink[offset]) continue
    const linkHeader = `${baseHeaders[offset]} [URL]`
    headers.push(linkHeader)
    hyperlinkHeaders.push(linkHeader)
    for (let i = 0; i < rows.length; i++) {
      rows[i][linkHeader] = rowLinks[i][offset] ?? ''
    }
  }

  sheetCounts[selectedSheet] = rows.length
  return { fileName, sheetNames, sheetCounts, selectedSheet, headers, hyperlinkHeaders, hyperlinkCount, rows }
}

export async function parseSpreadsheetFile(file: File): Promise<{ workbook: XLSX.WorkBook; sheet: ParsedSpreadsheet }> {
  const buffer = await file.arrayBuffer()
  const workbook = XLSX.read(buffer, { type: 'array', cellFormula: true, cellStyles: false })
  return { workbook, sheet: readSheetFromWorkbook(workbook, file.name) }
}

const MATCHERS: Array<{ key: ImportFieldKey; exact: string[]; includes: string[] }> = [
  { key: 'title', exact: ['problem', 'title', 'name', 'question', 'problem name', 'problem title'], includes: ['title', 'problem name', 'question'] },
  { key: 'url', exact: ['url', 'link', 'leetcode', 'leetcode url', 'leetcode link', 'problem url', 'source', 'solve problem', 'solve'], includes: ['[url]', 'url', 'link', 'href', 'leetcode', 'solve'] },
  { key: 'number', exact: ['id', '#', 'no', 'number', 'lc id', 'lc #', 'problem id', 'problem_id', 'question id'], includes: ['number', 'lc#', 'lc id', 'problem id'] },
  { key: 'difficulty', exact: ['difficulty', 'level', 'diff'], includes: ['difficult', 'level'] },
  { key: 'subpattern', exact: ['subpattern', 'sub-pattern', 'sub pattern', 'subtopic', 'sub-topic', 'technique'], includes: ['subpattern', 'sub-pattern', 'subtopic', 'technique'] },
  { key: 'pattern', exact: ['pattern', 'patterns', 'topic', 'topics', 'category', 'tag', 'tags', 'concept', 'dsa topic', 'related topics'], includes: ['pattern', 'topic', 'category', 'tag'] },
  { key: 'company_count', exact: ['frequency', 'freq', 'count', 'company count', 'companies count', 'num companies', 'asked count', '# companies'], includes: ['freq', 'company count', 'companies count', 'asked count'] },
  { key: 'companies', exact: ['company', 'companies', 'company name', 'company list', 'asked by', 'firms', 'org'], includes: ['compan', 'asked'] },
  { key: 'acceptance', exact: ['acceptance', 'acceptance rate', 'ac rate', 'acc', 'acc %', 'acceptance %'], includes: ['accept', 'ac rate'] },
  { key: 'problem_sets', exact: ['roadmap', 'list', 'lists', 'sheet', 'problem set', 'problem_sets', 'group', 'track', 'collection'], includes: ['roadmap', 'sheet', 'set', 'track', 'list'] },
  { key: 'status', exact: ['status', 'state', 'progress', 'done', 'solved', 'completed'], includes: ['status', 'progress', 'solved'] },
  { key: 'brute_force', exact: ['brute force', 'bruteforce', 'brute', 'bf', 'bf approach', 'brute force approach', 'naive approach'], includes: ['brute force', 'bruteforce', 'bf approach', 'naive'] },
  { key: 'brute_time', exact: ['brute time', 'bf time', 'brute force time', 'brute tc', 'bf tc', 'naive time'], includes: ['brute time', 'bf time', 'brute tc', 'bf tc'] },
  { key: 'brute_space', exact: ['brute space', 'bf space', 'brute force space', 'brute sc', 'bf sc', 'naive space'], includes: ['brute space', 'bf space', 'brute sc', 'bf sc'] },
  { key: 'optimal_approach', exact: ['optimal', 'optimal approach', 'best approach', 'optimized', 'optimized approach', 'better approach'], includes: ['optimal approach', 'best approach', 'optimized'] },
  { key: 'time_complexity', exact: ['time', 'time complexity', 'tc', 'optimal time', 'opt time'], includes: ['time complexity', 'optimal time', 'opt time'] },
  { key: 'space_complexity', exact: ['space', 'space complexity', 'sc', 'optimal space', 'opt space'], includes: ['space complexity', 'optimal space', 'opt space'] },
  { key: 'notes', exact: ['notes', 'note', 'short notes', 'approach', 'intuition', 'summary', 'key idea', 'remarks', 'comments'], includes: ['note', 'approach', 'intuit', 'remark', 'comment'] },
  { key: 'language', exact: ['language', 'lang', 'solution language', 'prog lang'], includes: ['language', 'lang'] },
  { key: 'solution_java', exact: ['java', 'java solution', 'solution java', 'solution (java)', 'java code'], includes: ['java solution', 'solution (java)', 'java code'] },
  { key: 'solution_javascript', exact: ['javascript', 'js', 'javascript solution', 'js solution', 'solution (javascript)', 'solution (js)', 'js code'], includes: ['javascript solution', 'js solution', 'solution (js)', 'solution (javascript)', 'js code'] },
  { key: 'solution_cpp', exact: ['c++', 'cpp', 'c++ solution', 'cpp solution', 'solution (c++)', 'solution (cpp)', 'cpp code', 'c++ code'], includes: ['c++ solution', 'cpp solution', 'solution (c++)', 'solution (cpp)', 'cpp code'] },
  { key: 'solution_python', exact: ['python', 'py', 'python solution', 'py solution', 'solution (python)', 'solution (py)', 'python code'], includes: ['python solution', 'py solution', 'solution (python)', 'python code'] },
  { key: 'solution', exact: ['solution', 'code', 'answer', 'my solution', 'implementation'], includes: ['solution', 'answer', 'code'] },
]

export function autoMapColumns(headers: string[], hyperlinkHeaders: string[] = []): ColumnMapping {
  const mapping: ColumnMapping = {}
  const used = new Set<string>()
  const norm = (s: string) => stripDecorativeChars(s).toLowerCase().replace(/[_-]+/g, ' ').trim()

  // Prefer extracted hyperlink columns directly for URL when present (e.g. "Solve Problem [URL]")
  if (hyperlinkHeaders.length > 0) {
    const preferred =
      hyperlinkHeaders.find(h => /solve|leetcode|problem|link|url/i.test(h)) ?? hyperlinkHeaders[0]
    mapping.url = preferred
    used.add(preferred)
  }

  // Pass 1: exact matches
  for (const matcher of MATCHERS) {
    if (mapping[matcher.key]) continue
    const hit = headers.find(h => !used.has(h) && matcher.exact.includes(norm(h)))
    if (hit) {
      mapping[matcher.key] = hit
      used.add(hit)
    }
  }

  // Pass 2: substring matches
  for (const matcher of MATCHERS) {
    if (mapping[matcher.key]) continue
    const hit = headers.find(h => {
      if (used.has(h)) return false
      const nh = norm(h)
      if (matcher.key === 'pattern' && nh.includes('sub')) return false
      if (matcher.key === 'companies' && (nh.includes('count') || nh.includes('num') || nh.includes('freq'))) return false
      if (matcher.key === 'title' && (nh.includes('url') || nh.includes('link') || nh.includes('solve'))) return false
      if (matcher.key === 'brute_force' && (nh.includes('time') || nh.includes('space') || nh.includes('tc') || nh.includes('sc'))) return false
      if (matcher.key === 'optimal_approach' && (nh.includes('time') || nh.includes('space') || nh.includes('tc') || nh.includes('sc'))) return false
      if (matcher.key === 'notes' && (nh.includes('brute') || nh.includes('optimal'))) return false
      if (matcher.key === 'language' && nh.includes('saved')) return false
      return matcher.includes.some(kw => nh.includes(kw))
    })
    if (hit) {
      mapping[matcher.key] = hit
      used.add(hit)
    }
  }

  return mapping
}

function normalizeDifficulty(raw: string): Difficulty {
  const v = stripDecorativeChars(raw).toLowerCase()
  if (v === 'easy' || v === 'e' || v === '1') return 'Easy'
  if (v === 'medium' || v === 'med' || v === 'm' || v === '2') return 'Medium'
  if (v === 'hard' || v === 'h' || v === '3') return 'Hard'
  const exact = DIFFICULTIES.find(d => d.toLowerCase() === v)
  return exact ?? 'Unknown'
}

export interface ImportOptions {
  mapping: ColumnMapping
  defaultRoadmap: string
  defaultLanguage: SolutionLang
  updateExisting: boolean
  onProgress?: (done: number, total: number) => void
}

export interface ImportResult {
  created: number
  updated: number
  skipped: number
  quotaExceeded: boolean
  storageError: string | null
  errors: string[]
}

const pause = () => new Promise<void>(resolve => window.setTimeout(resolve, 0))

export async function importSpreadsheetRows(
  plugin: CodingPlugin,
  rows: Record<string, string>[],
  options: ImportOptions,
): Promise<ImportResult> {
  const vault = plugin.app.vault as unknown as Vault
  const { mapping, defaultRoadmap, defaultLanguage, updateExisting, onProgress } = options

  let created = 0
  let updated = 0
  let skipped = 0
  const errors: string[] = []

  const byId = new Map<string, Problem>()
  const byUrl = new Map<string, Problem>()
  const byTitle = new Map<string, Problem>()

  for (const entry of readVaultRoadmapEntries(vault)) {
    const p = entry.problem
    byId.set(p.id.toLowerCase(), p)
    if (p.url) byUrl.set(p.url.replace(/\/+$/, '').toLowerCase(), p)
    byTitle.set(p.title.trim().toLowerCase(), p)
  }

  const baseFolder = plugin.folder
  for (const sub of Object.values(FOLDERS)) {
    const dir = `${baseFolder}/${sub}`
    if (!vault.getFolderByPath(dir)) await vault.createFolder(dir)
  }

  const getVal = (row: Record<string, string>, key: ImportFieldKey) => {
    const col = mapping[key]
    return col ? (row[col] ?? '').trim() : ''
  }

  vault.suspendSave()
  let savedOk = true
  try {
    const total = rows.length
    for (let i = 0; i < total; i++) {
      if (i > 0 && i % 25 === 0) {
        onProgress?.(i, total)
        await pause()
      }

      const row = rows[i]
      const rawTitle = getVal(row, 'title')
      const rawUrl = safeExternalUrl(getVal(row, 'url')) ?? ''
      if (!rawTitle && !rawUrl) { skipped++; continue }

      const inferredTitle =
        rawTitle ||
        (rawUrl ? titleFromUrl(rawUrl) : '') ||
        `Problem ${i + 1}`

      const numberRaw = getVal(row, 'number')
      const identity = inferProblemRowIdentity({ title: inferredTitle, url: rawUrl, numberRaw })

      const difficulty = normalizeDifficulty(getVal(row, 'difficulty'))
      const patterns = parseListValue(getVal(row, 'pattern'))
      const subpatterns = parseListValue(getVal(row, 'subpattern'))
      const companies = parseListValue(getVal(row, 'companies'))
      const companyCount = parseCountValue(getVal(row, 'company_count')) ?? (companies.length > 0 ? companies.length : null)
      const acceptance = formatAcceptance(getVal(row, 'acceptance'))
      const rowSets = parseListValue(getVal(row, 'problem_sets'))
      const problemSets = [...new Set([...(defaultRoadmap.trim() ? [defaultRoadmap.trim()] : []), ...rowSets])]
      const rawStatus = getVal(row, 'status')
      const notes = getVal(row, 'notes')
      const bruteForce = getVal(row, 'brute_force')
      const bruteTime = getVal(row, 'brute_time')
      const bruteSpace = getVal(row, 'brute_space')
      const optimalApproach = getVal(row, 'optimal_approach')
      const timeComplexity = getVal(row, 'time_complexity')
      const spaceComplexity = getVal(row, 'space_complexity')

      const solutions: Partial<SolutionsMap> = {}
      const singleSolution = getVal(row, 'solution')
      if (singleSolution) {
        const lang = normalizeLang(getVal(row, 'language')) ?? defaultLanguage
        solutions[lang] = singleSolution
      }
      const javaSol = getVal(row, 'solution_java')
      const jsSol = getVal(row, 'solution_javascript')
      const cppSol = getVal(row, 'solution_cpp')
      const pySol = getVal(row, 'solution_python')
      if (javaSol) solutions.java = javaSol
      if (jsSol) solutions.javascript = jsSol
      if (cppSol) solutions.cpp = cppSol
      if (pySol) solutions.python = pySol

      try {
        const canonicalUrlKey = identity.url ? identity.url.replace(/\/+$/, '').toLowerCase() : ''
        const existing =
          byId.get(identity.id.toLowerCase()) ??
          (canonicalUrlKey ? byUrl.get(canonicalUrlKey) : undefined) ??
          byTitle.get(inferredTitle.toLowerCase())

        if (existing) {
          if (!updateExisting) { skipped++; continue }
          const file = vault.getFileByPath(existing.path)
          if (!file) { skipped++; continue }

          const currentText = await vault.read(file)
          const mergedCompanies = [...new Set([...existing.companies, ...companies])]
          const mergedPatterns = [...new Set([...existing.patterns, ...patterns])]
          const mergedSubpatterns = [...new Set([...existing.subpatterns, ...subpatterns])]
          const mergedSets = [...new Set([...existing.problemSets, ...problemSets])]

          const nextText = applyNotePatch(currentText, {
            customExcel: true,
            companies: mergedCompanies,
            patterns: mergedPatterns,
            subpatterns: mergedSubpatterns,
            problemSets: mergedSets,
            ...(difficulty !== 'Unknown' && existing.difficulty === 'Unknown' ? { difficulty } : {}),
            ...(rawStatus ? { status: normalizeStatus(rawStatus, existing.attempts.length) } : {}),
            ...(notes ? { notes } : {}),
            ...(bruteForce ? { bruteForce } : {}),
            ...(bruteTime ? { bruteTime } : {}),
            ...(bruteSpace ? { bruteSpace } : {}),
            ...(optimalApproach ? { optimalApproach } : {}),
            ...(timeComplexity ? { timeComplexity } : {}),
            ...(spaceComplexity ? { spaceComplexity } : {}),
            ...(companyCount !== null ? { companyCount: Math.max(companyCount, mergedCompanies.length) } : {}),
            ...(acceptance ? { acceptance } : {}),
            ...(Object.keys(solutions).length ? { solutions } : {}),
          }, existing.attempts.length)

          if (nextText !== currentText) {
            await vault.modify(file, nextText)
            updated++
          } else {
            skipped++
          }
        } else {
          let targetPath = notePath(baseFolder, {
            id: identity.id,
            source: identity.source,
            number: identity.number,
            title: inferredTitle,
          })
          let suffix = 2
          while (vault.getAbstractFileByPath(targetPath)) {
            targetPath = targetPath.replace(/\.md$/, `_${suffix++}.md`)
          }

          let body = noteText({
            id: identity.id,
            source: identity.source,
            number: identity.number,
            title: inferredTitle,
            url: identity.url ?? '',
            difficulty,
            companies,
            problemSets,
            patterns,
            subpatterns,
          }, plugin.config.fields)

          body = applyNotePatch(body, {
            customExcel: true,
            status: normalizeStatus(rawStatus, 0),
            ...(notes ? { notes } : {}),
            ...(bruteForce ? { bruteForce } : {}),
            ...(bruteTime ? { bruteTime } : {}),
            ...(bruteSpace ? { bruteSpace } : {}),
            ...(optimalApproach ? { optimalApproach } : {}),
            ...(timeComplexity ? { timeComplexity } : {}),
            ...(spaceComplexity ? { spaceComplexity } : {}),
            ...(companyCount !== null ? { companyCount } : {}),
            ...(acceptance ? { acceptance } : {}),
            ...(Object.keys(solutions).length ? { solutions } : {}),
          }, 0)

          await vault.create(targetPath, body)
          const stub: Problem = {
            id: identity.id,
            path: targetPath,
            title: inferredTitle,
            number: identity.number,
            source: identity.source,
            url: identity.url,
            difficulty,
            problemSets,
            patterns,
            subpatterns,
            companies,
            goals: [],
            attempts: [],
            suspended: false,
          }
          byId.set(stub.id.toLowerCase(), stub)
          if (stub.url) byUrl.set(stub.url.replace(/\/+$/, '').toLowerCase(), stub)
          byTitle.set(stub.title.trim().toLowerCase(), stub)
          created++
        }
      } catch (err) {
        errors.push(`Row ${i + 2} (${inferredTitle}): ${err instanceof Error ? err.message : String(err)}`)
      }
    }
    onProgress?.(total, total)
  } finally {
    savedOk = vault.resumeAndFlush()
  }

  return {
    created,
    updated,
    skipped,
    quotaExceeded: !savedOk,
    storageError: savedOk ? null : vault.lastSaveError,
    errors,
  }
}

const TEMPLATE_HEADERS = [
  'Problem',
  'URL',
  'ID',
  'Difficulty',
  'Pattern',
  'Subpattern',
  'Company',
  'Frequency',
  'Acceptance %',
  'Roadmap',
  'Status',
  'Short Notes',
  'Brute Force',
  'Brute Time',
  'Brute Space',
  'Optimal Approach',
  'Optimal Time',
  'Optimal Space',
  'Language',
  'Solution',
  'Java Solution',
  'JavaScript Solution',
  'C++ Solution',
  'Python Solution',
]

export function downloadTemplate(format: 'xlsx' | 'csv') {
  const sampleRows = [
    [
      'Two Sum',
      'https://leetcode.com/problems/two-sum/',
      '1',
      'Easy',
      'Arrays & Hashing',
      'Hash Map',
      'Google, Amazon, Meta',
      '125',
      '52.4%',
      'Blind 75',
      'Solved',
      'Store value -> index; look up target - num as you iterate.',
      'Check every pair (i, j) with two nested loops.',
      'O(n^2)',
      'O(1)',
      'One-pass HashMap storing seen numbers and indices.',
      'O(n)',
      'O(n)',
      'Python',
      '',
      'class Solution {\n    public int[] twoSum(int[] nums, int target) {\n        Map<Integer, Integer> map = new HashMap<>();\n        for (int i = 0; i < nums.length; i++) {\n            int need = target - nums[i];\n            if (map.containsKey(need)) return new int[]{map.get(need), i};\n            map.put(nums[i], i);\n        }\n        return new int[]{};\n    }\n}',
      'function twoSum(nums, target) {\n  const map = new Map();\n  for (let i = 0; i < nums.length; i++) {\n    const need = target - nums[i];\n    if (map.has(need)) return [map.get(need), i];\n    map.set(nums[i], i);\n  }\n  return [];\n}',
      '',
      'class Solution:\n    def twoSum(self, nums: list[int], target: int) -> list[int]:\n        seen = {}\n        for i, n in enumerate(nums):\n            if target - n in seen:\n                return [seen[target - n], i]\n            seen[n] = i\n        return []',
    ],
    [
      'LRU Cache',
      'https://leetcode.com/problems/lru-cache/',
      '146',
      'Medium',
      'Linked List, Design',
      'HashMap + Doubly Linked List',
      'adobe, amazon, apple, atlassian, bloomberg',
      '125',
      '44.7%',
      'Company Sheet',
      'Pending',
      'Combine HashMap for O(1) lookup with doubly linked list for O(1) eviction.',
      'Maintain array/list of entries; scan linearly on get/put.',
      'O(n)',
      'O(capacity)',
      'HashMap mapping key -> node in a doubly linked list with sentinel head/tail.',
      'O(1)',
      'O(capacity)',
      'Java',
      '',
      '',
      '',
      '',
      '',
    ],
  ]

  const ws = XLSX.utils.aoa_to_sheet([TEMPLATE_HEADERS, ...sampleRows])
  ws['!cols'] = TEMPLATE_HEADERS.map(h => ({ wch: h.includes('Solution') ? 32 : /URL|Notes|Brute Force|Optimal Approach|Company/.test(h) ? 28 : 15 }))
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Roadmap')

  if (format === 'csv') {
    XLSX.writeFile(wb, 'coding-practice-roadmap-template.csv', { bookType: 'csv' })
  } else {
    XLSX.writeFile(wb, 'coding-practice-roadmap-template.xlsx', { bookType: 'xlsx' })
  }
}

export function exportRoadmapSheet(problems: Problem[], vault: Vault, format: 'xlsx' | 'csv') {
  const headers = [
    'Problem',
    'URL',
    'ID',
    'Difficulty',
    'Pattern',
    'Subpattern',
    'Company',
    'Frequency',
    'Acceptance %',
    'Roadmap',
    'Status',
    'Short Notes',
    'Brute Force',
    'Brute Time',
    'Brute Space',
    'Optimal Approach',
    'Optimal Time',
    'Optimal Space',
    'Saved Languages',
    'Java Solution',
    'JavaScript Solution',
    'C++ Solution',
    'Python Solution',
    'Attempts',
    'Last Practiced',
    'Next Review',
  ]

  const data = problems.map(p => {
    const raw = vault.readSync(p.path)
    const extras = parseNoteExtras(raw, p.attempts.length)
    const cat = findCatalogRecordForProblem(p)
    const rev = review(p.attempts)
    const langs = (['java', 'javascript', 'cpp', 'python'] as const)
      .filter(l => extras.solutions[l].trim().length > 0)
      .join(', ')
    const freq = extras.companyCount ?? (cat ? cat.companyCount : (p.companies.length || ''))
    const acc = extras.acceptance || (cat ? cat.acceptance : '')
    return [
      p.title,
      p.url ?? '',
      p.number ?? '',
      p.difficulty,
      p.patterns.join(', '),
      p.subpatterns.join(', '),
      p.companies.join(', '),
      freq,
      acc,
      p.problemSets.join(', '),
      STATUS_LABEL[extras.status],
      extras.notes,
      extras.bruteForce,
      extras.bruteTime,
      extras.bruteSpace,
      extras.optimalApproach,
      extras.timeComplexity,
      extras.spaceComplexity,
      langs,
      extras.solutions.java,
      extras.solutions.javascript,
      extras.solutions.cpp,
      extras.solutions.python,
      p.attempts.length,
      lastPracticed(p),
      rev.nextReview ?? '',
    ]
  })

  const ws = XLSX.utils.aoa_to_sheet([headers, ...data])
  ws['!cols'] = headers.map(h => ({ wch: h.includes('Solution') ? 32 : /URL|Notes|Brute Force|Optimal Approach|Company/.test(h) ? 28 : 15 }))
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Roadmap')

  const stamp = new Date().toISOString().slice(0, 10)
  if (format === 'csv') {
    XLSX.writeFile(wb, `coding-practice-roadmap-${stamp}.csv`, { bookType: 'csv' })
  } else {
    XLSX.writeFile(wb, `coding-practice-roadmap-${stamp}.xlsx`, { bookType: 'xlsx' })
  }
}
