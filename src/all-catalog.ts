import allCatalogRaw from '../catalog/all-leetcode.json'
import builtInRaw from '../catalog/problems.json'
import { defaultFields, type Fields } from './config'
import type { Difficulty, Problem } from './model'
import { FOLDERS, notePath, noteText } from './notes'
import type { TFile, Vault } from './obsidian-shim'
import { emptySolutions, type NoteExtras, type RoadmapEntry } from './solutions'

type RawCatalogTuple = [
  id: number,
  title: string,
  diffCode: number,
  accTenths: number,
  companyCount: number,
  companyIndices: number[],
  topicIndices: number[],
  urlSlug?: string,
]

interface RawAllCatalog {
  companies: string[]
  topics: string[]
  rows: RawCatalogTuple[]
}

const RAW = allCatalogRaw as RawAllCatalog

const DIFF_BY_CODE: readonly Difficulty[] = ['Easy', 'Medium', 'Hard', 'Unknown']

export const ALL_COMPANIES: readonly string[] = RAW.companies
export const ALL_TOPICS: readonly string[] = RAW.topics

const COMPANY_TO_IDX = new Map<string, number>()
ALL_COMPANIES.forEach((c, i) => COMPANY_TO_IDX.set(c.toLowerCase(), i))

const BUILT_IN_SETS_BY_ID = new Map<number, string[]>()
const BUILT_IN_PATTERNS_BY_ID = new Map<number, string[]>()
const BUILT_IN_SUBPATTERNS_BY_ID = new Map<number, string[]>()
const BUILT_IN_URL_BY_ID = new Map<number, string>()

for (const b of builtInRaw) {
  const num = Number(b.problem_id.slice('leetcode:'.length))
  if (Number.isInteger(num) && num > 0) {
    BUILT_IN_SETS_BY_ID.set(num, b.problem_sets)
    BUILT_IN_PATTERNS_BY_ID.set(num, b.patterns)
    BUILT_IN_SUBPATTERNS_BY_ID.set(num, b.subpatterns)
    BUILT_IN_URL_BY_ID.set(num, b.source)
  }
}

export function slugFromTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export interface CompactCatalogRecord {
  id: number
  problemId: string
  title: string
  difficulty: Difficulty
  url: string
  accTenths: number
  acceptance: string
  companyCount: number
  companyIndices: number[]
  topicIndices: number[]
  topics: string[]
  problemSets: string[]
  builtInPatterns: string[]
  builtInSubpatterns: string[]
  searchKey: string
  // Cached decoded company array (populated lazily on first access for a row)
  _companies?: string[]
  _companyIdxSet?: Set<number>
}

const ALL_RECORDS: CompactCatalogRecord[] = []
const RECORD_BY_ID = new Map<number, CompactCatalogRecord>()
const RECORD_BY_SLUG = new Map<string, CompactCatalogRecord>()

for (const tuple of RAW.rows) {
  const [id, title, diffCode, accTenths, companyCount, companyIndices, topicIndices, urlSlug] = tuple
  const slug = urlSlug || slugFromTitle(title)
  const builtInUrl = BUILT_IN_URL_BY_ID.get(id)
  const url = builtInUrl ?? `https://leetcode.com/problems/${slug}/`
  const topics = topicIndices.map(i => ALL_TOPICS[i] ?? '').filter(Boolean)
  const problemSets = BUILT_IN_SETS_BY_ID.get(id) ?? []
  const builtInPatterns = BUILT_IN_PATTERNS_BY_ID.get(id) ?? []
  const builtInSubpatterns = BUILT_IN_SUBPATTERNS_BY_ID.get(id) ?? []
  const acceptance = accTenths >= 0 ? `${(accTenths / 10).toFixed(1)}%` : ''

  const rec: CompactCatalogRecord = {
    id,
    problemId: `leetcode:${id}`,
    title,
    difficulty: DIFF_BY_CODE[diffCode] ?? 'Unknown',
    url,
    accTenths,
    acceptance,
    companyCount,
    companyIndices,
    topicIndices,
    topics,
    problemSets,
    builtInPatterns,
    builtInSubpatterns,
    // Keep searchKey compact: title + id + topics + problem sets (company matched via integer index!)
    searchKey: `${id} ${title} ${topics.join(' ')} ${builtInPatterns.join(' ')} ${builtInSubpatterns.join(' ')} ${problemSets.join(' ')}`.toLowerCase(),
  }
  ALL_RECORDS.push(rec)
  RECORD_BY_ID.set(id, rec)
  RECORD_BY_SLUG.set(slug, rec)
}

export const ALL_CATALOG_COUNT = ALL_RECORDS.length
export const ALL_CATALOG_RECORDS: readonly CompactCatalogRecord[] = ALL_RECORDS

export function getRecordCompanies(rec: CompactCatalogRecord): string[] {
  if (!rec._companies) {
    rec._companies = rec.companyIndices.map(i => ALL_COMPANIES[i] ?? '').filter(Boolean)
  }
  return rec._companies
}

export function recordHasCompanyIndex(rec: CompactCatalogRecord, compIdx: number): boolean {
  if (!rec._companyIdxSet) {
    rec._companyIdxSet = new Set(rec.companyIndices)
  }
  return rec._companyIdxSet.has(compIdx)
}

export function getCompanyIndex(name: string): number | undefined {
  return COMPANY_TO_IDX.get(name.trim().toLowerCase())
}

function slugFromUrl(url: string | null | undefined): string {
  if (!url) return ''
  const m = /leetcode\.(?:com|cn)\/problems\/([a-z0-9]+(?:-[a-z0-9]+)*)/i.exec(url)
  return m ? m[1].toLowerCase() : ''
}

export function findCatalogRecordForProblem(problem: Pick<Problem, 'id' | 'number' | 'url'>): CompactCatalogRecord | undefined {
  if (problem.number && RECORD_BY_ID.has(problem.number)) {
    return RECORD_BY_ID.get(problem.number)
  }
  if (problem.id.startsWith('leetcode:')) {
    const n = Number(problem.id.slice('leetcode:'.length))
    if (Number.isInteger(n) && RECORD_BY_ID.has(n)) return RECORD_BY_ID.get(n)
  }
  const slug = slugFromUrl(problem.url)
  if (slug && RECORD_BY_SLUG.has(slug)) return RECORD_BY_SLUG.get(slug)
  return undefined
}

export interface UnifiedRowItem {
  /** Stable React key */
  key: string
  /** Underlying Vault entry if a Markdown note exists on disk/localStorage */
  entry: RoadmapEntry | null
  /** Underlying compact catalog record from tableconvert.md if present */
  catalog: CompactCatalogRecord | null
  /** Display problem object (lazy-compatible with SolutionDrawer & Note export) */
  problem: Problem
  /** Effective extras (live vault extras if tracked, otherwise compact defaults) */
  extras: NoteExtras
  langs: RoadmapEntry['langs']
  /** Effective LeetCode topics (always populated for catalog problems) */
  topics: string[]
  /** Effective company count */
  companyCount: number | null
  /** Effective acceptance number (0..100 or -1) */
  accNum: number
  /** Pre-lowercased search string for fast 3,511-row filtering */
  searchKey: string
  /** Integer index lookup for instant company filtering */
  hasCompany: (name: string, compIdx: number | undefined) => boolean
  /** True when the row has NOT been edited/saved to localStorage yet */
  isVirtual: boolean
}

const DEFAULT_EXTRAS_CACHE = new Map<string, NoteExtras>()

function getVirtualExtras(acceptance: string, companyCount: number): NoteExtras {
  const k = `${acceptance}|${companyCount}`
  let ex = DEFAULT_EXTRAS_CACHE.get(k)
  if (!ex) {
    ex = {
      status: 'not-started',
      notes: '',
      bruteForce: '',
      bruteTime: '',
      bruteSpace: '',
      optimalApproach: '',
      timeComplexity: '',
      spaceComplexity: '',
      companyCount,
      acceptance,
      customExcel: false,
      solutions: emptySolutions(),
    }
    DEFAULT_EXTRAS_CACHE.set(k, ex)
  }
  return ex
}

/**
 * Convert a saved Vault RoadmapEntry into a UnifiedRowItem enriched with
 * companies, frequency count, acceptance %, and LeetCode topics from tableconvert.md
 * WITHOUT bloating localStorage with duplicated company strings.
 */
export function buildUnifiedFromVaultEntry(entry: RoadmapEntry): UnifiedRowItem {
  const cat = findCatalogRecordForProblem(entry.problem)
  const effectiveCompanies = entry.problem.companies.length > 0
    ? entry.problem.companies
    : cat
      ? getRecordCompanies(cat)
      : []
  const effectiveCompanyCount = entry.extras.companyCount ?? (cat ? cat.companyCount : (effectiveCompanies.length > 0 ? effectiveCompanies.length : null))
  const effectiveAcceptance = entry.extras.acceptance || (cat ? cat.acceptance : '')
  const topics = cat ? cat.topics : entry.problem.patterns
  const effectivePatterns = entry.problem.patterns.length > 0
    ? entry.problem.patterns
    : cat?.builtInPatterns.length
      ? cat.builtInPatterns
      : topics

  const mergedProblem: Problem =
    effectiveCompanies === entry.problem.companies && effectivePatterns === entry.problem.patterns
      ? entry.problem
      : {
          ...entry.problem,
          companies: effectiveCompanies,
          patterns: effectivePatterns,
        }

  const mergedExtras: NoteExtras =
    effectiveCompanyCount === entry.extras.companyCount && effectiveAcceptance === entry.extras.acceptance
      ? entry.extras
      : {
          ...entry.extras,
          companyCount: effectiveCompanyCount,
          acceptance: effectiveAcceptance,
        }

  const hasCustomCompanies = entry.problem.companies.length > 0
  const customCompanySet = hasCustomCompanies
    ? new Set(entry.problem.companies.map(c => c.toLowerCase()))
    : null

  const accNum = cat ? (cat.accTenths >= 0 ? cat.accTenths / 10 : -1) : (parseFloat(effectiveAcceptance) || -1)

  const searchKey = [
    mergedProblem.number ?? '',
    mergedProblem.title,
    mergedProblem.patterns.join(' '),
    mergedProblem.subpatterns.join(' '),
    topics.join(' '),
    mergedProblem.problemSets.join(' '),
    entry.extras.notes,
    entry.extras.bruteForce,
    entry.extras.optimalApproach,
  ].join(' ').toLowerCase()

  return {
    key: entry.problem.path,
    entry,
    catalog: cat ?? null,
    problem: mergedProblem,
    extras: mergedExtras,
    langs: entry.langs,
    topics,
    companyCount: effectiveCompanyCount,
    accNum,
    searchKey,
    hasCompany: (name, compIdx) => {
      if (customCompanySet) return customCompanySet.has(name.toLowerCase())
      if (cat && compIdx !== undefined) return recordHasCompanyIndex(cat, compIdx)
      return false
    },
    isVirtual: false,
  }
}

/** Build a lightweight virtual UnifiedRowItem for an unsaved catalog problem. */
function buildUnifiedFromCatalog(rec: CompactCatalogRecord, folder = 'Coding/Problems'): UnifiedRowItem {
  const path = notePath(folder, { id: rec.problemId, source: 'leetcode', number: rec.id, title: rec.title })
  const companies = getRecordCompanies(rec)
  const problem: Problem = {
    id: rec.problemId,
    path,
    title: rec.title,
    number: rec.id,
    source: 'leetcode',
    url: rec.url,
    difficulty: rec.difficulty,
    problemSets: rec.problemSets,
    patterns: rec.builtInPatterns.length ? rec.builtInPatterns : rec.topics,
    subpatterns: rec.builtInSubpatterns,
    companies,
    goals: [],
    attempts: [],
    suspended: false,
  }
  return {
    key: `cat:${rec.id}`,
    entry: null,
    catalog: rec,
    problem,
    extras: getVirtualExtras(rec.acceptance, rec.companyCount),
    langs: [],
    topics: rec.topics,
    companyCount: rec.companyCount,
    accNum: rec.accTenths >= 0 ? rec.accTenths / 10 : -1,
    searchKey: rec.searchKey,
    hasCompany: (_name, compIdx) => compIdx !== undefined && recordHasCompanyIndex(rec, compIdx),
    isVirtual: true,
  }
}

/**
 * Build the fast unified list of ALL LeetCode problems (3,511+ from tableconvert.md
 * plus any custom Excel/link problems not in the catalog).
 * Every solved status, note, approach, and code solution from Vault is overlaid in O(1).
 */
export function buildAllUnifiedItems(vaultEntries: RoadmapEntry[], folder = 'Coding/Problems'): {
  enrichedVault: UnifiedRowItem[]
  allItems: UnifiedRowItem[]
} {
  const enrichedVault = vaultEntries.map(buildUnifiedFromVaultEntry)

  const vaultById = new Map<number, UnifiedRowItem>()
  const vaultBySlug = new Map<string, UnifiedRowItem>()
  const matchedVaultKeys = new Set<string>()

  for (const item of enrichedVault) {
    if (item.problem.number && !vaultById.has(item.problem.number)) {
      vaultById.set(item.problem.number, item)
    } else if (item.problem.id.startsWith('leetcode:')) {
      const n = Number(item.problem.id.slice('leetcode:'.length))
      if (Number.isInteger(n) && !vaultById.has(n)) vaultById.set(n, item)
    }
    const slug = slugFromUrl(item.problem.url)
    if (slug && !vaultBySlug.has(slug)) vaultBySlug.set(slug, item)
  }

  const allItems: UnifiedRowItem[] = new Array(ALL_RECORDS.length)
  for (let i = 0; i < ALL_RECORDS.length; i++) {
    const rec = ALL_RECORDS[i]
    const hit = vaultById.get(rec.id) ?? vaultBySlug.get(slugFromUrl(rec.url))
    if (hit) {
      allItems[i] = hit
      matchedVaultKeys.add(hit.key)
    } else {
      allItems[i] = buildUnifiedFromCatalog(rec, folder)
    }
  }

  // Append any custom problems not present in tableconvert.md
  for (const item of enrichedVault) {
    if (!matchedVaultKeys.has(item.key)) {
      allItems.push(item)
    }
  }

  return { enrichedVault, allItems }
}

/**
 * Lazily ensure a Vault Markdown note exists for a problem when the user edits it
 * (e.g., changes status or saves a solution from the 3,511-row All LeetCode tab).
 * Keeps localStorage tiny because untouched catalog rows are never duplicated to disk!
 */
export async function ensureVaultNoteForProblem(
  vault: Vault,
  problem: Problem,
  folder = 'Coding/Problems',
  fields: Fields = defaultFields,
): Promise<TFile> {
  const existing = vault.getFileByPath(problem.path)
  if (existing) return existing

  const destination = `${folder}/${FOLDERS[problem.source] ?? FOLDERS.leetcode}`
  if (!vault.getFolderByPath(destination)) {
    await vault.createFolder(destination)
  }

  const basePath = notePath(folder, {
    id: problem.id,
    source: problem.source,
    number: problem.number,
    title: problem.title,
  })
  const already = vault.getFileByPath(basePath)
  if (already) return already

  let targetPath = basePath
  let suffix = 2
  while (vault.getAbstractFileByPath(targetPath)) {
    targetPath = basePath.replace(/\.md$/, `_${suffix++}.md`)
  }

  const cat = findCatalogRecordForProblem(problem)
  const problemSets = [...new Set([...(cat?.problemSets ?? []), ...problem.problemSets])]
  const patterns = problem.patterns.length ? problem.patterns : (cat?.builtInPatterns ?? cat?.topics ?? [])
  const subpatterns = problem.subpatterns.length ? problem.subpatterns : (cat?.builtInSubpatterns ?? [])

  // Intentionally leave `companies` empty in frontmatter unless the user edits companies,
  // because all 638 company lists are served compactly from catalog/all-leetcode.json!
  const text = noteText({
    id: problem.id,
    source: problem.source,
    number: problem.number,
    title: problem.title,
    url: problem.url ?? cat?.url ?? '',
    difficulty: problem.difficulty !== 'Unknown' ? problem.difficulty : (cat?.difficulty ?? 'Unknown'),
    companies: [],
    problemSets,
    patterns,
    subpatterns,
  }, fields)

  return vault.create(targetPath, text)
}
