import catalogEntries from '../catalog/problems.json'
import { defaultFields, type Fields } from './config'
import { DIFFICULTIES, libraryOrder, type Attempt, type Difficulty, type Problem, type Rating, type Source } from './model'
import { FOLDERS, notePath, noteText } from './notes'
import type { Vault } from './obsidian-shim'
import {
  applyNotePatch,
  hasSet,
  parseListValue,
  parseNoteExtras,
  savedLanguages,
  splitFrontmatter,
  type RoadmapEntry,
} from './solutions'

function parseSource(id: string, url: string | null): Source {
  if (id.startsWith('leetcode:')) return 'leetcode'
  if (id.startsWith('fastprep:')) return 'fastprep'
  if (url && /leetcode\.(com|cn)/i.test(url)) return 'leetcode'
  if (url && /fastprep\.io/i.test(url)) return 'fastprep'
  return 'custom'
}

function parseNumber(id: string, url: string | null): number | null {
  if (id.startsWith('leetcode:')) {
    const n = Number(id.slice('leetcode:'.length))
    if (Number.isInteger(n) && n > 0) return n
  }
  if (url) {
    const m = /leetcode\.(?:com|cn)\/problems\/[^/]+/i.exec(url)
    if (m) return null
  }
  return null
}

function parseDifficulty(raw: unknown): Difficulty {
  if (typeof raw === 'string') {
    const found = DIFFICULTIES.find(d => d.toLowerCase() === raw.trim().toLowerCase())
    if (found) return found
  }
  return 'Unknown'
}

function parseAttempts(raw: unknown): Attempt[] {
  if (!Array.isArray(raw)) return []
  const out: Attempt[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const rec = item as Record<string, unknown>
    const date = typeof rec.date === 'string' ? rec.date : ''
    const rating = typeof rec.rating === 'string' ? rec.rating.toLowerCase() : ''
    if (!date || !['again', 'hard', 'good', 'easy'].includes(rating)) continue
    out.push({
      date,
      rating: rating as Rating,
      scheduled: Boolean(rec.scheduled),
    })
  }
  return out
}

/**
 * Synchronously read all problem Markdown notes directly from the Vault.
 * Avoids any async indexing race so tab counts (75 / 150 / 250 / Custom / All)
 * are always 100% accurate immediately after import or reset.
 */
export function readVaultRoadmapEntries(vault: Vault): RoadmapEntry[] {
  const files = vault.getMarkdownFiles()
  const entries: RoadmapEntry[] = []

  for (const file of files) {
    const raw = vault.readSync(file.path)
    if (!raw) continue
    const { fm } = splitFrontmatter(raw)
    const id = typeof fm.problem_id === 'string' && fm.problem_id.trim()
      ? fm.problem_id.trim()
      : `custom:${file.basename.toLowerCase()}`
    const title = typeof fm.title === 'string' && fm.title.trim()
      ? fm.title.trim()
      : file.basename.replace(/_/g, ' ')
    const url = typeof fm.source === 'string' && fm.source.trim() ? fm.source.trim() : null
    const attempts = parseAttempts(fm.practice_log)
    const problem: Problem = {
      id,
      path: file.path,
      title,
      number: parseNumber(id, url),
      source: parseSource(id, url),
      url,
      difficulty: parseDifficulty(fm.difficulty),
      problemSets: parseListValue(fm.problem_sets),
      patterns: parseListValue(fm.patterns),
      subpatterns: parseListValue(fm.subpatterns),
      companies: parseListValue(fm.companies),
      goals: [],
      attempts,
      suspended: fm.suspended === true,
    }
    const extras = parseNoteExtras(raw, attempts.length)
    entries.push({ problem, extras, langs: savedLanguages(extras) })
  }

  entries.sort((a, b) => libraryOrder(a.problem, b.problem))
  return entries
}

function canonicalUrlKey(url: string | null | undefined): string {
  if (!url) return ''
  const trimmed = url.trim()
  if (!trimmed) return ''
  try {
    const parsed = new URL(trimmed)
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '')
    if (host === 'leetcode.com' || host === 'leetcode.cn') {
      const slug = /^\/problems\/([a-z0-9]+(?:-[a-z0-9]+)*)(?:\/|$)/i.exec(parsed.pathname)?.[1]?.toLowerCase()
      if (slug) return `https://leetcode.com/problems/${slug}`
    }
    return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '').toLowerCase()
  } catch {
    return trimmed.replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase()
  }
}

export interface CatalogLoadResult {
  created: number
  updated: number
  total: number
  blind75: number
  neetcode150: number
  neetcode250: number
  errors: string[]
  savedOk: boolean
  storageError: string | null
}

/**
 * Load all 250 problems across Blind 75 (75), NeetCode 150 (150), and NeetCode 250 (250)
 * as shared Markdown notes in a single fast batched pass.
 *
 * Overlapping problems share ONE note keyed by `problem_id` (e.g. `leetcode:1`),
 * so solving a problem in Blind 75 automatically shows it solved in NeetCode 150 & 250.
 * Existing solved statuses, notes, Brute Force/Optimal approaches, companies, and code
 * solutions are always preserved.
 */
export async function loadCatalogListsToVault(
  vault: Vault,
  folder = 'Coding/Problems',
  fields: Fields = defaultFields,
): Promise<CatalogLoadResult> {
  const destination = `${folder}/${FOLDERS.leetcode}`
  if (!vault.getFolderByPath(destination)) {
    await vault.createFolder(destination)
  }

  // Index existing notes by ID, canonical URL slug, and lowercase title
  const existingEntries = readVaultRoadmapEntries(vault)
  const byId = new Map<string, RoadmapEntry>()
  const byUrl = new Map<string, RoadmapEntry>()
  const byTitle = new Map<string, RoadmapEntry>()

  for (const entry of existingEntries) {
    byId.set(entry.problem.id.toLowerCase(), entry)
    const uKey = canonicalUrlKey(entry.problem.url)
    if (uKey) byUrl.set(uKey, entry)
    byTitle.set(entry.problem.title.trim().toLowerCase(), entry)
  }

  let created = 0
  let updated = 0
  const errors: string[] = []

  vault.suspendSave()
  let savedOk = true
  try {
    for (const item of catalogEntries) {
      try {
        const id = item.problem_id
        const urlKey = canonicalUrlKey(item.source)
        const titleKey = item.title.trim().toLowerCase()
        const number = Number(id.slice('leetcode:'.length))
        const difficulty = parseDifficulty(item.difficulty)

        const existing =
          byId.get(id.toLowerCase()) ??
          (urlKey ? byUrl.get(urlKey) : undefined) ??
          byTitle.get(titleKey)

        if (existing) {
          const mergedSets = [...new Set([...existing.problem.problemSets, ...item.problem_sets])]
          const mergedPatterns = [...new Set([...existing.problem.patterns, ...item.patterns])]
          const mergedSubpatterns = [...new Set([...existing.problem.subpatterns, ...item.subpatterns])]
          const needsUpdate =
            mergedSets.length !== existing.problem.problemSets.length ||
            mergedPatterns.length !== existing.problem.patterns.length ||
            mergedSubpatterns.length !== existing.problem.subpatterns.length ||
            (existing.problem.difficulty === 'Unknown' && difficulty !== 'Unknown')

          if (needsUpdate) {
            const file = vault.getFileByPath(existing.problem.path)
            if (file) {
              const current = await vault.read(file)
              const next = applyNotePatch(current, {
                problemSets: mergedSets,
                patterns: mergedPatterns,
                subpatterns: mergedSubpatterns,
                ...(existing.problem.difficulty === 'Unknown' && difficulty !== 'Unknown' ? { difficulty } : {}),
              }, existing.problem.attempts.length)
              if (next !== current) {
                await vault.modify(file, next)
                updated++
              }
            }
          }
          continue
        }

        const basePath = notePath(folder, { id, source: 'leetcode', number, title: item.title })
        let path = basePath
        let suffix = 2
        while (vault.getAbstractFileByPath(path)) {
          path = basePath.replace(/\.md$/, `_${suffix++}.md`)
        }

        const text = noteText({
          id,
          source: 'leetcode',
          number,
          title: item.title,
          url: item.source,
          difficulty,
          companies: [],
          problemSets: item.problem_sets,
          patterns: item.patterns,
          subpatterns: item.subpatterns,
        }, fields)

        await vault.create(path, text)
        created++
      } catch (err) {
        errors.push(`${item.problem_id} (${item.title}): ${err instanceof Error ? err.message : String(err)}`)
      }
    }
  } finally {
    savedOk = vault.resumeAndFlush()
  }

  // Verify real post-load list counts directly from the vault
  const afterEntries = readVaultRoadmapEntries(vault)
  let blind75 = 0
  let neetcode150 = 0
  let neetcode250 = 0
  for (const e of afterEntries) {
    if (hasSet(e.problem.problemSets, 'Blind75')) blind75++
    if (hasSet(e.problem.problemSets, 'NeetCode150')) neetcode150++
    if (hasSet(e.problem.problemSets, 'NeetCode250')) neetcode250++
  }

  return {
    created,
    updated,
    total: catalogEntries.length,
    blind75,
    neetcode150,
    neetcode250,
    errors,
    savedOk,
    storageError: savedOk ? null : vault.lastSaveError,
  }
}
