import { useDeferredValue, useMemo, useState } from 'react'
import {
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Code2,
  Download,
  FileSpreadsheet,
  FileText,
  Layers,
  List,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Upload,
} from 'lucide-react'
import type { Vault } from '../obsidian-shim'
import type CodingPlugin from '../plugin-main'
import { displayTitle, type Problem } from '../model'
import { AddProblemModal } from '../add'
import { downloadTemplate, exportRoadmapSheet } from '../sheet-io'
import { readVaultRoadmapEntries } from '../catalog-loader'
import {
  ALL_COMPANIES,
  buildAllUnifiedItems,
  ensureVaultNoteForProblem,
  getCompanyIndex,
  type UnifiedRowItem,
} from '../all-catalog'
import {
  applyNotePatch,
  hasSet,
  isBuiltInSetName,
  isCustomExcelEntry,
  LANG_META,
  ROADMAP_STATUSES,
  safeExternalUrl,
  SOLUTION_LANGS,
  STATUS_LABEL,
  type RoadmapStatus,
  type SolutionLang,
} from '../solutions'

const PAGE_SIZE = 50
const GROUP_PAGE_SIZE = 30

export type ListTab = 'blind75' | 'neetcode150' | 'neetcode250' | 'custom' | 'all'

const LIST_TABS: Array<{ id: ListTab; label: string }> = [
  { id: 'blind75', label: 'Blind 75' },
  { id: 'neetcode150', label: 'NeetCode 150' },
  { id: 'neetcode250', label: 'NeetCode 250' },
  { id: 'custom', label: 'Custom Excel' },
  { id: 'all', label: 'All LeetCode' },
]

type SortKey = 'default' | 'freq-desc' | 'acc-desc' | 'acc-asc' | 'difficulty' | 'title'

const DIFF_RANK: Record<string, number> = { Easy: 1, Medium: 2, Hard: 3, Unknown: 4 }

export function RoadmapView({
  plugin,
  vault,
  revision,
  activeTab,
  onTabChange,
  onMutated,
  onOpenImport,
  onOpenReset,
  onLoadBuiltIn,
  onOpenSolution,
  onOpenNote,
}: {
  plugin: CodingPlugin
  vault: Vault
  revision: number
  activeTab: ListTab
  onTabChange: (tab: ListTab) => void
  onMutated: () => void
  onOpenImport: () => void
  onOpenReset: () => void
  onLoadBuiltIn: () => void
  onOpenSolution: (problem: Problem) => void
  onOpenNote: (problem: Problem) => void
}) {
  const [search, setSearch] = useState('')
  const deferredSearch = useDeferredValue(search)
  const [companyFilter, setCompanyFilter] = useState('')
  const [sheetFilter, setSheetFilter] = useState('')
  const [topicFilter, setTopicFilter] = useState('')
  const [difficultyFilter, setDifficultyFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [langFilter, setLangFilter] = useState('')
  const [sortBy, setSortBy] = useState<SortKey>(activeTab === 'all' ? 'freq-desc' : 'default')
  const [viewMode, setViewMode] = useState<'pattern' | 'table'>(activeTab === 'all' ? 'table' : 'pattern')
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set())
  const [groupLimits, setGroupLimits] = useState<Record<string, number>>({})
  const [limit, setLimit] = useState(PAGE_SIZE)

  // Read vault notes synchronously, then merge compactly with all 3,511 tableconvert.md problems
  // so Blind 75, NeetCode 150, NeetCode 250, Custom Excel, and All LeetCode share live progress
  // AND every problem has full company names, frequency count, acceptance %, and topics with zero lag.
  const { enrichedVault, allItems } = useMemo(() => {
    void revision
    const vaultEntries = readVaultRoadmapEntries(vault)
    return buildAllUnifiedItems(vaultEntries, plugin.folder)
  }, [vault, revision, plugin.folder])

  const tabBuckets = useMemo(() => {
    const blind75: UnifiedRowItem[] = []
    const neetcode150: UnifiedRowItem[] = []
    const neetcode250: UnifiedRowItem[] = []
    const custom: UnifiedRowItem[] = []

    for (const item of enrichedVault) {
      if (hasSet(item.problem.problemSets, 'Blind75')) blind75.push(item)
      if (hasSet(item.problem.problemSets, 'NeetCode150')) neetcode150.push(item)
      if (hasSet(item.problem.problemSets, 'NeetCode250')) neetcode250.push(item)
      if (item.entry && isCustomExcelEntry(item.entry)) custom.push(item)
    }

    return {
      blind75,
      neetcode150,
      neetcode250,
      custom,
      all: allItems,
    }
  }, [enrichedVault, allItems])

  const builtInComplete =
    tabBuckets.blind75.length >= 75 &&
    tabBuckets.neetcode150.length >= 150 &&
    tabBuckets.neetcode250.length >= 250

  const tabEntries = tabBuckets[activeTab]

  const facets = useMemo(() => {
    if (activeTab === 'all') {
      // Reuse pre-sorted master tables so switching to All LeetCode is instant (< 0.1ms)
      const topics = new Set<string>()
      const sheets = new Set<string>()
      for (const e of enrichedVault) {
        for (const r of e.problem.problemSets) if (r) sheets.add(r)
      }
      for (const item of allItems) {
        for (const t of item.topics) if (t) topics.add(t)
      }
      return {
        companies: ALL_COMPANIES,
        topics: [...topics].sort((a, b) => a.localeCompare(b)),
        sheets: [...sheets].sort((a, b) => a.localeCompare(b)),
      }
    }

    const companies = new Set<string>()
    const topics = new Set<string>()
    const sheets = new Set<string>()
    for (const item of tabEntries) {
      for (const c of item.problem.companies) if (c) companies.add(c)
      for (const t of item.topics) if (t) topics.add(t)
      for (const r of item.problem.problemSets) {
        if (!r) continue
        if (activeTab === 'custom' && isBuiltInSetName(r)) continue
        sheets.add(r)
      }
    }
    return {
      companies: [...companies].sort((a, b) => a.localeCompare(b)),
      topics: [...topics].sort((a, b) => a.localeCompare(b)),
      sheets: [...sheets].sort((a, b) => a.localeCompare(b)),
    }
  }, [tabEntries, activeTab, enrichedVault, allItems])

  const companyIdx = useMemo(
    () => (companyFilter ? getCompanyIndex(companyFilter) : undefined),
    [companyFilter],
  )

  const filtered = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase()
    const list = tabEntries.filter(item => {
      const p = item.problem
      if (companyFilter && !item.hasCompany(companyFilter, companyIdx)) return false
      if (sheetFilter && !p.problemSets.includes(sheetFilter)) return false
      if (topicFilter && !item.topics.includes(topicFilter)) return false
      if (difficultyFilter && p.difficulty !== difficultyFilter) return false
      if (statusFilter && item.extras.status !== statusFilter) return false
      if (langFilter === '__none__' && item.langs.length > 0) return false
      if (langFilter && langFilter !== '__none__' && !item.langs.includes(langFilter as SolutionLang)) return false
      if (q) {
        if (item.searchKey.includes(q)) return true
        // Fallback: allow searching company names directly
        if (p.companies.some(c => c.toLowerCase().includes(q))) return true
        return false
      }
      return true
    })

    if (sortBy === 'default') return list
    const sorted = [...list]
    sorted.sort((a, b) => {
      if (sortBy === 'freq-desc') {
        return (b.companyCount ?? 0) - (a.companyCount ?? 0)
      }
      if (sortBy === 'acc-desc') {
        return b.accNum - a.accNum
      }
      if (sortBy === 'acc-asc') {
        if (a.accNum < 0 && b.accNum >= 0) return 1
        if (b.accNum < 0 && a.accNum >= 0) return -1
        return a.accNum - b.accNum
      }
      if (sortBy === 'difficulty') {
        return (DIFF_RANK[a.problem.difficulty] ?? 9) - (DIFF_RANK[b.problem.difficulty] ?? 9)
      }
      return a.problem.title.localeCompare(b.problem.title)
    })
    return sorted
  }, [tabEntries, deferredSearch, companyFilter, companyIdx, sheetFilter, topicFilter, difficultyFilter, statusFilter, langFilter, sortBy])

  const stats = useMemo(() => {
    const total = filtered.length
    let solved = 0
    let inProgress = 0
    let revisit = 0
    const diff = {
      Easy: { total: 0, solved: 0 },
      Medium: { total: 0, solved: 0 },
      Hard: { total: 0, solved: 0 },
    }
    const langCounts: Record<SolutionLang, number> = { java: 0, javascript: 0, cpp: 0, python: 0 }
    let withSolutions = 0

    for (const item of filtered) {
      const st = item.extras.status
      if (st === 'solved') solved++
      else if (st === 'in-progress') inProgress++
      else if (st === 'revisit') revisit++

      const d = item.problem.difficulty
      if (d === 'Easy' || d === 'Medium' || d === 'Hard') {
        diff[d].total++
        if (st === 'solved') diff[d].solved++
      }
      if (item.langs.length > 0) withSolutions++
      for (const l of item.langs) langCounts[l]++
    }

    return {
      total,
      solved,
      inProgress,
      revisit,
      pct: total ? Math.round((solved / total) * 100) : 0,
      diff,
      withSolutions,
      langCounts,
    }
  }, [filtered])

  const groups = useMemo(() => {
    if (viewMode !== 'pattern') return []
    const map = new Map<string, UnifiedRowItem[]>()
    for (const item of filtered) {
      const key = item.problem.patterns[0] || item.topics[0] || 'Uncategorized'
      let arr = map.get(key)
      if (!arr) { arr = []; map.set(key, arr) }
      arr.push(item)
    }
    return [...map.entries()].map(([name, items]) => {
      let solved = 0
      for (const i of items) if (i.extras.status === 'solved') solved++
      return { name, items, solved, total: items.length, pct: items.length ? Math.round((solved / items.length) * 100) : 0 }
    })
  }, [filtered, viewMode])

  const hasFilters = Boolean(search || companyFilter || sheetFilter || topicFilter || difficultyFilter || statusFilter || langFilter || (activeTab === 'all' ? sortBy !== 'freq-desc' : sortBy !== 'default'))

  function clearFilters() {
    setSearch('')
    setCompanyFilter('')
    setSheetFilter('')
    setTopicFilter('')
    setDifficultyFilter('')
    setStatusFilter('')
    setLangFilter('')
    setSortBy(activeTab === 'all' ? 'freq-desc' : 'default')
    setLimit(PAGE_SIZE)
    setGroupLimits({})
  }

  function switchTab(next: ListTab) {
    onTabChange(next)
    setSheetFilter('')
    setCompanyFilter('')
    setTopicFilter('')
    setLimit(PAGE_SIZE)
    setGroupLimits({})
    if (next === 'all') {
      setViewMode('table')
      setSortBy('freq-desc')
    } else if (activeTab === 'all') {
      setViewMode('pattern')
      setSortBy('default')
    }
  }

  async function updateStatus(item: UnifiedRowItem, nextStatus: RoadmapStatus) {
    // Lazily create a Vault note when updating status on a virtual row from All LeetCode
    const file = await ensureVaultNoteForProblem(vault, item.problem, plugin.folder, plugin.config.fields)
    const current = await vault.read(file)
    const next = applyNotePatch(current, { status: nextStatus }, item.problem.attempts.length)
    await vault.modify(file, next)
    vault.flushStorage()
    onMutated()
  }

  function toggleGroup(name: string) {
    setCollapsed(prev => {
      const next = new Set(prev)
      if (next.has(name)) next.delete(name)
      else next.add(name)
      return next
    })
  }

  function renderRow(item: UnifiedRowItem) {
    const { problem: p, extras, langs, topics, companyCount } = item
    const url = safeExternalUrl(p.url)
    const hasBrute = Boolean(extras.bruteTime || extras.bruteSpace || extras.bruteForce)
    const hasOpt = Boolean(extras.timeComplexity || extras.spaceComplexity || extras.optimalApproach)
    const listBadges: string[] = []
    if (hasSet(p.problemSets, 'Blind75')) listBadges.push('B75')
    if (hasSet(p.problemSets, 'NeetCode150')) listBadges.push('NC150')
    else if (hasSet(p.problemSets, 'NeetCode250')) listBadges.push('NC250')

    return (
      <tr key={item.key} className={`rm-row is-${extras.status}`}>
        <td className="rm-col-status">
          <select
            aria-label={`Status for ${p.title}`}
            className={`rm-status-select is-${extras.status}`}
            value={extras.status}
            onChange={e => void updateStatus(item, e.target.value as RoadmapStatus)}
          >
            {ROADMAP_STATUSES.map(s => (
              <option key={s} value={s}>{STATUS_LABEL[s]}</option>
            ))}
          </select>
        </td>
        <td className="rm-col-problem">
          <div className="rm-problem-cell">
            <button type="button" className="rm-title-btn" onClick={() => onOpenSolution(p)}>
              {displayTitle(p)}
            </button>
            {url && (
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="rm-url-chip"
                title="Open LeetCode problem"
                aria-label={`Open ${p.title} URL`}
              >
                <ArrowUpRight size={13} />
              </a>
            )}
            {activeTab === 'all' && listBadges.map(b => (
              <span key={b} className="rm-list-tag">{b}</span>
            ))}
          </div>
          {extras.notes && (
            <button
              type="button"
              className="rm-note-preview"
              title={extras.notes}
              onClick={() => onOpenSolution(p)}
            >
              {extras.notes}
            </button>
          )}
        </td>
        <td className="rm-col-diff">
          {p.difficulty !== 'Unknown' && (
            <span className={`cp-badge cp-difficulty cp-difficulty-${p.difficulty.toLowerCase()}`}>
              {p.difficulty}
            </span>
          )}
          {extras.acceptance && <div className="rm-sub-stat">{extras.acceptance} AC</div>}
        </td>
        <td className="rm-col-topics">
          <div className="rm-chips">
            {topics.slice(0, 2).map(t => (
              <button
                key={t}
                type="button"
                className="rm-topic-chip"
                onClick={() => { setTopicFilter(t); setLimit(PAGE_SIZE) }}
              >
                {t}
              </button>
            ))}
            {topics.length > 2 && (
              <span className="rm-chip-more" title={topics.join(', ')}>
                +{topics.length - 2}
              </span>
            )}
          </div>
        </td>
        <td className="rm-col-companies">
          <div className="rm-chips">
            {companyCount !== null && <span className="rm-freq-badge" title="Company count / frequency">{companyCount}</span>}
            {p.companies.slice(0, 2).map(c => (
              <button
                key={c}
                type="button"
                className="rm-chip"
                onClick={() => { setCompanyFilter(c); setLimit(PAGE_SIZE) }}
              >
                {c}
              </button>
            ))}
            {p.companies.length > 2 && (
              <button
                type="button"
                className="rm-chip-more-btn"
                title={p.companies.join(', ')}
                onClick={() => onOpenSolution(p)}
              >
                +{p.companies.length - 2}
              </button>
            )}
          </div>
        </td>
        <td className="rm-col-approach">
          {hasBrute || hasOpt ? (
            <button type="button" className="rm-approach-summary" onClick={() => onOpenSolution(p)}>
              {hasBrute && (
                <span className="rm-tc-chip is-brute" title={extras.bruteForce || 'Brute Force'}>
                  BF {extras.bruteTime || '—'}{extras.bruteSpace ? ` / ${extras.bruteSpace}` : ''}
                </span>
              )}
              {hasOpt && (
                <span className="rm-tc-chip is-opt" title={extras.optimalApproach || 'Optimal'}>
                  Opt {extras.timeComplexity || '—'}{extras.spaceComplexity ? ` / ${extras.spaceComplexity}` : ''}
                </span>
              )}
            </button>
          ) : (
            <button type="button" className="rm-add-sol-btn" onClick={() => onOpenSolution(p)}>
              + BF / Opt
            </button>
          )}
        </td>
        <td className="rm-col-langs">
          <div className="rm-lang-pills">
            {langs.map(l => (
              <button
                key={l}
                type="button"
                className="rm-lang-pill"
                title={`View ${LANG_META[l].label} solution`}
                onClick={() => onOpenSolution(p)}
              >
                {LANG_META[l].short}
              </button>
            ))}
            {!langs.length && (
              <button type="button" className="rm-add-sol-btn" onClick={() => onOpenSolution(p)}>
                + Code
              </button>
            )}
          </div>
        </td>
        <td className="rm-col-actions">
          <div className="rm-row-actions">
            <button
              type="button"
              className="rm-icon-btn"
              title="Open solution, companies & approaches"
              aria-label={`Solution for ${p.title}`}
              onClick={() => onOpenSolution(p)}
            >
              <Code2 size={14} />
            </button>
            <button
              type="button"
              className="rm-icon-btn"
              title="Open Markdown note"
              aria-label={`Open note for ${p.title}`}
              onClick={() => onOpenNote(p)}
            >
              <FileText size={14} />
            </button>
          </div>
        </td>
      </tr>
    )
  }

  const isBuiltInTab = activeTab === 'blind75' || activeTab === 'neetcode150' || activeTab === 'neetcode250'
  const exportScope = filtered.map(e => e.problem)

  return (
    <section className="rm-page" aria-label="Coding Practice Roadmap">
      <header className="rm-header">
        <div>
          <h1>Coding Practice Roadmap</h1>
          <p className="rm-subtitle">
            Track Blind 75, NeetCode 150, NeetCode 250, Custom Excel sheets, and all {allItems.length.toLocaleString()} LeetCode problems with company tags, frequency, AC%, Brute Force / Optimal notes, and multi-language code.
          </p>
        </div>
        <div className="rm-header-actions">
          <button type="button" className="mod-cta rm-icon-text-btn" onClick={onOpenImport}>
            <Upload size={14} /> Import Excel / CSV
          </button>
          {!builtInComplete && (
            <button type="button" className="rm-icon-text-btn" onClick={onLoadBuiltIn}>
              <Sparkles size={14} /> {tabBuckets.neetcode250.length > 0 ? 'Sync Full 250 Lists' : 'Load 250 Lists'}
            </button>
          )}
          <button
            type="button"
            className="rm-icon-text-btn"
            disabled={!exportScope.length}
            onClick={() => exportRoadmapSheet(exportScope, vault, 'xlsx')}
          >
            <Download size={14} /> Export .xlsx
          </button>
          <button
            type="button"
            className="rm-icon-text-btn"
            disabled={!exportScope.length}
            onClick={() => exportRoadmapSheet(exportScope, vault, 'csv')}
          >
            <FileSpreadsheet size={14} /> CSV
          </button>
          <button type="button" className="rm-icon-text-btn" onClick={() => downloadTemplate('xlsx')}>
            Template
          </button>
          <button
            type="button"
            className="rm-icon-text-btn"
            onClick={() => { if (plugin.ready) new AddProblemModal(plugin).open() }}
          >
            <Plus size={14} /> Add Link
          </button>
          <button
            type="button"
            className="rm-icon-text-btn rm-reset-btn"
            title="Clear all saved data back to clean mode"
            onClick={onOpenReset}
          >
            <RotateCcw size={13} /> Reset All
          </button>
        </div>
      </header>

      {/* Dedicated List Tabs */}
      <nav className="rm-tabs" role="tablist" aria-label="Problem lists">
        {LIST_TABS.map(tab => {
          const count = tabBuckets[tab.id].length
          const isActive = activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`rm-tab${isActive ? ' is-active' : ''}`}
              onClick={() => switchTab(tab.id)}
            >
              <span>{tab.label}</span>
              <span className="rm-tab-count">{count.toLocaleString()}</span>
            </button>
          )
        })}
      </nav>

      {!builtInComplete && (tabBuckets.blind75.length > 0 || tabBuckets.neetcode150.length > 0 || tabBuckets.neetcode250.length > 0) && (
        <div className="rm-incomplete-banner" role="status">
          <span>
            Partial built-in lists detected — Blind 75: <strong>{tabBuckets.blind75.length}/75</strong> · NeetCode 150: <strong>{tabBuckets.neetcode150.length}/150</strong> · NeetCode 250: <strong>{tabBuckets.neetcode250.length}/250</strong>. Missing problems can be added without losing saved progress.
          </span>
          <button type="button" className="mod-cta rm-icon-text-btn" onClick={onLoadBuiltIn}>
            <Sparkles size={13} /> Sync Full 250 Lists
          </button>
        </div>
      )}

      {/* Analytics strip */}
      <div className="rm-analytics">
        <div className="rm-stat-card rm-stat-main">
          <div className="rm-stat-label">
            {LIST_TABS.find(t => t.id === activeTab)?.label} Progress
          </div>
          <div className="rm-stat-value">
            <strong>{stats.solved.toLocaleString()}</strong>
            <span>/ {stats.total.toLocaleString()}</span>
            <em>{stats.pct}%</em>
          </div>
          <div className="rm-bar-track">
            <div className="rm-bar-fill" style={{ width: `${stats.pct}%` }} />
          </div>
          <div className="rm-stat-foot">
            <span>{stats.inProgress} in progress</span>
            <span>·</span>
            <span>{stats.revisit} revisit</span>
          </div>
        </div>

        <div className="rm-stat-card">
          <div className="rm-stat-label">By Difficulty</div>
          <div className="rm-diff-bars">
            {(['Easy', 'Medium', 'Hard'] as const).map(d => {
              const info = stats.diff[d]
              const pct = info.total ? Math.round((info.solved / info.total) * 100) : 0
              return (
                <div key={d} className="rm-diff-row">
                  <span className={`rm-diff-name is-${d.toLowerCase()}`}>{d}</span>
                  <div className="rm-bar-track is-thin">
                    <div className={`rm-bar-fill is-${d.toLowerCase()}`} style={{ width: `${pct}%` }} />
                  </div>
                  <span className="rm-diff-count">{info.solved}/{info.total}</span>
                </div>
              )
            })}
          </div>
        </div>

        <div className="rm-stat-card">
          <div className="rm-stat-label">Saved Solutions ({stats.withSolutions})</div>
          <div className="rm-lang-stats">
            {SOLUTION_LANGS.map(l => (
              <button
                key={l}
                type="button"
                className={`rm-lang-stat${langFilter === l ? ' is-active' : ''}`}
                onClick={() => { setLangFilter(prev => prev === l ? '' : l); setLimit(PAGE_SIZE) }}
              >
                <span>{LANG_META[l].short}</span>
                <strong>{stats.langCounts[l]}</strong>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Filters toolbar */}
      <div className="rm-toolbar">
        <div className="rm-search-wrap">
          <Search size={14} />
          <input
            type="search"
            placeholder="Search problem, #id, topic, company, notes…"
            value={search}
            onChange={e => { setSearch(e.target.value); setLimit(PAGE_SIZE) }}
          />
        </div>
        {(activeTab === 'custom' || activeTab === 'all') && facets.sheets.length > 0 && (
          <select value={sheetFilter} onChange={e => { setSheetFilter(e.target.value); setLimit(PAGE_SIZE) }} aria-label="Filter by sheet">
            <option value="">{activeTab === 'custom' ? 'All Imported Sheets' : 'All Lists / Sheets'}</option>
            {facets.sheets.map(r => <option key={r} value={r}>{r}</option>)}
          </select>
        )}
        <select value={companyFilter} onChange={e => { setCompanyFilter(e.target.value); setLimit(PAGE_SIZE) }} aria-label="Filter by company">
          <option value="">All Companies ({facets.companies.length})</option>
          {facets.companies.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
        <select value={topicFilter} onChange={e => { setTopicFilter(e.target.value); setLimit(PAGE_SIZE) }} aria-label="Filter by topic">
          <option value="">All Topics</option>
          {facets.topics.map(t => <option key={t} value={t}>{t}</option>)}
        </select>
        <select value={difficultyFilter} onChange={e => { setDifficultyFilter(e.target.value); setLimit(PAGE_SIZE) }} aria-label="Filter by difficulty">
          <option value="">All Difficulties</option>
          <option value="Easy">Easy</option>
          <option value="Medium">Medium</option>
          <option value="Hard">Hard</option>
          <option value="Unknown">Unknown</option>
        </select>
        <select value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setLimit(PAGE_SIZE) }} aria-label="Filter by status">
          <option value="">All Statuses</option>
          {ROADMAP_STATUSES.map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
        </select>
        <select value={langFilter} onChange={e => { setLangFilter(e.target.value); setLimit(PAGE_SIZE) }} aria-label="Filter by saved solution language">
          <option value="">Any Solution</option>
          {SOLUTION_LANGS.map(l => <option key={l} value={l}>Has {LANG_META[l].label}</option>)}
          <option value="__none__">No Solution Yet</option>
        </select>
        <select value={sortBy} onChange={e => setSortBy(e.target.value as SortKey)} aria-label="Sort problems">
          <option value="default">Sort: Default</option>
          <option value="freq-desc">Most Asked (Freq)</option>
          <option value="acc-asc">Acceptance: Low → High</option>
          <option value="acc-desc">Acceptance: High → Low</option>
          <option value="difficulty">Difficulty</option>
          <option value="title">Title (A–Z)</option>
        </select>
        <div className="rm-view-toggle" role="group" aria-label="View layout">
          <button
            type="button"
            className={viewMode === 'pattern' ? 'is-active' : ''}
            onClick={() => setViewMode('pattern')}
            title="Group by pattern"
          >
            <Layers size={14} /> Pattern
          </button>
          <button
            type="button"
            className={viewMode === 'table' ? 'is-active' : ''}
            onClick={() => setViewMode('table')}
            title="Flat table"
          >
            <List size={14} /> Table
          </button>
        </div>
        {hasFilters && (
          <button type="button" className="rm-clear-btn" onClick={clearFilters}>
            Reset Filters
          </button>
        )}
      </div>

      {/* Empty states */}
      {!tabEntries.length ? (
        <div className="rm-empty">
          <h3>
            {isBuiltInTab
              ? `${LIST_TABS.find(t => t.id === activeTab)?.label} isn't loaded yet`
              : 'No custom Excel sheets imported yet'}
          </h3>
          <p>
            {isBuiltInTab
              ? 'Load the built-in Blind 75, NeetCode 150, and NeetCode 250 problem lists in one click — all 3 share notes, solutions, and automatically show company tags & frequency from All LeetCode.'
              : 'Import your own Excel/CSV sheet with hyperlinks, companies, brute force/optimal notes, and Java/JS/C++/Python solutions.'}
          </p>
          <div className="rm-empty-actions">
            {isBuiltInTab ? (
              <button type="button" className="mod-cta rm-icon-text-btn" onClick={onLoadBuiltIn}>
                <Sparkles size={14} /> Load Blind 75 / 150 / 250
              </button>
            ) : (
              <button type="button" className="mod-cta rm-icon-text-btn" onClick={onOpenImport}>
                <Upload size={14} /> Import Excel / CSV
              </button>
            )}
            <button type="button" className="rm-icon-text-btn" onClick={() => downloadTemplate('xlsx')}>
              <Download size={14} /> Download Template
            </button>
          </div>
        </div>
      ) : !filtered.length ? (
        <div className="rm-empty">
          <h3>No matching problems</h3>
          <p>Try clearing one of your active filters.</p>
          <button type="button" onClick={clearFilters}>Reset filters</button>
        </div>
      ) : viewMode === 'pattern' ? (
        <div className="rm-groups">
          {groups.map(group => {
            const isOpen = !collapsed.has(group.name)
            const gLimit = groupLimits[group.name] ?? GROUP_PAGE_SIZE
            const visibleItems = group.items.slice(0, gLimit)
            return (
              <div key={group.name} className="rm-group">
                <button
                  type="button"
                  className="rm-group-head"
                  aria-expanded={isOpen}
                  onClick={() => toggleGroup(group.name)}
                >
                  {isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                  <span className="rm-group-name">{group.name}</span>
                  <div className="rm-group-progress">
                    <div className="rm-bar-track is-thin">
                      <div className="rm-bar-fill" style={{ width: `${group.pct}%` }} />
                    </div>
                    <span>{group.solved} / {group.total} ({group.pct}%)</span>
                  </div>
                </button>
                {isOpen && (
                  <>
                    <div className="rm-table-wrap">
                      <table className="rm-table">
                        <thead>
                          <tr>
                            <th>Status</th>
                            <th>Problem &amp; Short Notes</th>
                            <th>Diff / AC</th>
                            <th>Topics</th>
                            <th>Companies</th>
                            <th>Brute / Optimal</th>
                            <th>Solutions</th>
                            <th />
                          </tr>
                        </thead>
                        <tbody>{visibleItems.map(renderRow)}</tbody>
                      </table>
                    </div>
                    {group.items.length > gLimit && (
                      <div className="rm-more-row">
                        <button
                          type="button"
                          onClick={() => setGroupLimits(prev => ({ ...prev, [group.name]: gLimit + GROUP_PAGE_SIZE }))}
                        >
                          Show {Math.min(GROUP_PAGE_SIZE, group.items.length - gLimit)} more ({group.items.length - gLimit} remaining)
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            )
          })}
        </div>
      ) : (
        <div className="rm-group">
          <div className="rm-table-wrap">
            <table className="rm-table">
              <thead>
                <tr>
                  <th>Status</th>
                  <th>Problem &amp; Short Notes</th>
                  <th>Diff / AC</th>
                  <th>Topics</th>
                  <th>Companies</th>
                  <th>Brute / Optimal</th>
                  <th>Solutions</th>
                  <th />
                </tr>
              </thead>
              <tbody>{filtered.slice(0, limit).map(renderRow)}</tbody>
            </table>
          </div>
          {filtered.length > limit && (
            <div className="rm-more-row">
              <button type="button" onClick={() => setLimit(prev => prev + PAGE_SIZE)}>
                Show {Math.min(PAGE_SIZE, filtered.length - limit)} more ({Math.min(limit, filtered.length).toLocaleString()} of {filtered.length.toLocaleString()} shown)
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
