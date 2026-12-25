import { useEffect, useState } from 'react'
import { ArrowUpRight, Check, Copy, FileText, Save, Trash2, X } from 'lucide-react'
import { Notice, type Vault } from '../obsidian-shim'
import { displayTitle, type Problem } from '../model'
import type { Fields } from '../config'
import { ensureVaultNoteForProblem, findCatalogRecordForProblem, getRecordCompanies } from '../all-catalog'
import {
  applyNotePatch,
  emptySolutions,
  formatAcceptance,
  LANG_META,
  parseCountValue,
  parseListValue,
  parseNoteExtras,
  ROADMAP_STATUSES,
  safeExternalUrl,
  SOLUTION_LANGS,
  STATUS_LABEL,
  type RoadmapStatus,
  type SolutionLang,
  type SolutionsMap,
} from '../solutions'

const PREFERRED_LANG_KEY = 'obsidian-coding-practice:preferred-lang'

function getInitialLang(): SolutionLang {
  try {
    const saved = localStorage.getItem(PREFERRED_LANG_KEY)
    if (saved && (SOLUTION_LANGS as readonly string[]).includes(saved)) return saved as SolutionLang
  } catch { /* ignore */ }
  return 'java'
}

export function SolutionDrawer({
  problem,
  vault,
  folder,
  fields,
  onClose,
  onSaved,
  onOpenNote,
}: {
  problem: Problem
  vault: Vault
  folder: string
  fields: Fields
  onClose: () => void
  onSaved: () => void
  onOpenNote: (problem: Problem) => void
}) {
  const [lang, setLang] = useState<SolutionLang>(getInitialLang)
  const [status, setStatus] = useState<RoadmapStatus>('not-started')
  const [notes, setNotes] = useState('')
  const [bruteForce, setBruteForce] = useState('')
  const [bruteTime, setBruteTime] = useState('')
  const [bruteSpace, setBruteSpace] = useState('')
  const [optimalApproach, setOptimalApproach] = useState('')
  const [timeComplexity, setTimeComplexity] = useState('')
  const [spaceComplexity, setSpaceComplexity] = useState('')
  const [companyCountText, setCompanyCountText] = useState('')
  const [acceptanceText, setAcceptanceText] = useState('')
  const [companiesText, setCompaniesText] = useState('')
  const [companiesEdited, setCompaniesEdited] = useState(false)
  const [companyFilter, setCompanyFilter] = useState('')
  const [showAllCompanies, setShowAllCompanies] = useState(false)
  const [solutions, setSolutions] = useState<SolutionsMap>(emptySolutions)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    const raw = vault.readSync(problem.path)
    const extras = parseNoteExtras(raw, problem.attempts.length)
    const cat = findCatalogRecordForProblem(problem)
    const effectiveCompanies = problem.companies.length > 0
      ? problem.companies
      : cat
        ? getRecordCompanies(cat)
        : []
    const effectiveCount = extras.companyCount ?? (cat ? cat.companyCount : (effectiveCompanies.length || null))
    const effectiveAcc = extras.acceptance || (cat ? cat.acceptance : '')

    setStatus(extras.status)
    setNotes(extras.notes)
    setBruteForce(extras.bruteForce)
    setBruteTime(extras.bruteTime)
    setBruteSpace(extras.bruteSpace)
    setOptimalApproach(extras.optimalApproach)
    setTimeComplexity(extras.timeComplexity)
    setSpaceComplexity(extras.spaceComplexity)
    setCompanyCountText(effectiveCount !== null ? String(effectiveCount) : '')
    setAcceptanceText(effectiveAcc)
    setCompaniesText(effectiveCompanies.join(', '))
    setCompaniesEdited(false)
    setCompanyFilter('')
    setShowAllCompanies(false)
    setSolutions(extras.solutions)
    setDirty(false)
  }, [problem.id, problem.path, problem.attempts.length, problem.companies, vault])

  useEffect(() => {
    try { localStorage.setItem(PREFERRED_LANG_KEY, lang) } catch { /* ignore */ }
  }, [lang])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        if (dirty) void save()
      } else if (e.key === 'Escape') {
        onClose()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })

  async function save() {
    setSaving(true)
    try {
      // Lazily create a Vault note for untouched problems from the 3,511-row All LeetCode tab
      const file = await ensureVaultNoteForProblem(vault, problem, folder, fields)
      const current = await vault.read(file)
      const patch = {
        status,
        notes,
        bruteForce,
        bruteTime,
        bruteSpace,
        optimalApproach,
        timeComplexity,
        spaceComplexity,
        companyCount: parseCountValue(companyCountText),
        acceptance: formatAcceptance(acceptanceText),
        // Only write huge company arrays into localStorage if the user explicitly edited them
        ...(companiesEdited ? { companies: parseListValue(companiesText) } : {}),
        solutions,
      }
      const next = applyNotePatch(current, patch, problem.attempts.length)
      await vault.modify(file, next)
      const ok = vault.flushStorage()
      setDirty(false)
      setCompaniesEdited(false)
      onSaved()
      if (!ok) new Notice('Saved in session, but browser storage quota is full.')
      else new Notice(`Saved ${displayTitle(problem)}`)
    } catch (err) {
      new Notice(`Save failed: ${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setSaving(false)
    }
  }

  async function copyCode() {
    const code = solutions[lang]
    if (!code.trim()) return
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      new Notice('Could not copy code to clipboard.')
    }
  }

  function handleTabIndent(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key !== 'Tab') return
    e.preventDefault()
    const el = e.currentTarget
    const indent = lang === 'javascript' ? '  ' : '    '
    const start = el.selectionStart
    const end = el.selectionEnd
    const value = solutions[lang]
    const next = value.slice(0, start) + indent + value.slice(end)
    setSolutions(prev => ({ ...prev, [lang]: next }))
    setDirty(true)
    requestAnimationFrame(() => {
      el.selectionStart = el.selectionEnd = start + indent.length
    })
  }

  const extUrl = safeExternalUrl(problem.url)
  const meta = LANG_META[lang]
  const cat = findCatalogRecordForProblem(problem)
  const allTopics = cat?.topics.length ? cat.topics : problem.patterns
  const parsedCompanies = parseListValue(companiesText)
  const visibleCompanies = companyFilter.trim()
    ? parsedCompanies.filter(c => c.toLowerCase().includes(companyFilter.trim().toLowerCase()))
    : (showAllCompanies ? parsedCompanies : parsedCompanies.slice(0, 18))

  return (
    <aside className="rm-drawer" aria-label="Problem solution workspace">
      <header className="rm-drawer-header">
        <div className="rm-drawer-title-group">
          <div className="rm-drawer-title-row">
            <h3 title={displayTitle(problem)}>{displayTitle(problem)}</h3>
            {problem.difficulty !== 'Unknown' && (
              <span className={`cp-badge cp-difficulty cp-difficulty-${problem.difficulty.toLowerCase()}`}>
                {problem.difficulty}
              </span>
            )}
          </div>
          <div className="rm-drawer-sub">
            {allTopics.length > 0 && <span>{allTopics.slice(0, 4).join(' · ')}{allTopics.length > 4 ? ` +${allTopics.length - 4}` : ''}</span>}
            {companyCountText && <span className="rm-metric-pill">{companyCountText} companies</span>}
            {acceptanceText && <span className="rm-metric-pill">AC {formatAcceptance(acceptanceText)}</span>}
            {extUrl && (
              <a href={extUrl} target="_blank" rel="noopener noreferrer" className="rm-ext-link">
                Open Problem <ArrowUpRight size={12} />
              </a>
            )}
            <button type="button" className="rm-link-btn" onClick={() => onOpenNote(problem)}>
              <FileText size={12} /> Markdown
            </button>
          </div>
        </div>
        <div className="rm-drawer-actions">
          <button
            type="button"
            className="mod-cta rm-icon-text-btn"
            disabled={!dirty || saving}
            onClick={() => void save()}
          >
            <Save size={13} /> {saving ? 'Saving…' : dirty ? 'Save' : 'Saved'}
          </button>
          <button type="button" className="rm-icon-btn" aria-label="Close workspace" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
      </header>

      <div className="rm-drawer-body">
        <div className="rm-meta-grid">
          <label className="rm-field">
            <span>Status</span>
            <select
              value={status}
              onChange={e => { setStatus(e.target.value as RoadmapStatus); setDirty(true) }}
            >
              {ROADMAP_STATUSES.map(s => (
                <option key={s} value={s}>{STATUS_LABEL[s]}</option>
              ))}
            </select>
          </label>
          <label className="rm-field">
            <span>Frequency (# Cos)</span>
            <input
              type="text"
              inputMode="numeric"
              placeholder="e.g. 125"
              value={companyCountText}
              onChange={e => { setCompanyCountText(e.target.value); setDirty(true) }}
            />
          </label>
          <label className="rm-field">
            <span>Acceptance %</span>
            <input
              type="text"
              placeholder="e.g. 44.7%"
              value={acceptanceText}
              onChange={e => { setAcceptanceText(e.target.value); setDirty(true) }}
            />
          </label>
        </div>

        {/* Brute Force & Optimal cards */}
        <div className="rm-approach-grid">
          <div className="rm-approach-card is-brute">
            <div className="rm-approach-head">Brute Force</div>
            <div className="rm-approach-tcsc">
              <label className="rm-field">
                <span>Time</span>
                <input
                  type="text"
                  placeholder="O(n²)"
                  value={bruteTime}
                  onChange={e => { setBruteTime(e.target.value); setDirty(true) }}
                />
              </label>
              <label className="rm-field">
                <span>Space</span>
                <input
                  type="text"
                  placeholder="O(1)"
                  value={bruteSpace}
                  onChange={e => { setBruteSpace(e.target.value); setDirty(true) }}
                />
              </label>
            </div>
            <textarea
              className="rm-notes-input"
              rows={2}
              placeholder="Naive idea, nested loops, recursion…"
              value={bruteForce}
              onChange={e => { setBruteForce(e.target.value); setDirty(true) }}
            />
          </div>

          <div className="rm-approach-card is-optimal">
            <div className="rm-approach-head">Optimal</div>
            <div className="rm-approach-tcsc">
              <label className="rm-field">
                <span>Time</span>
                <input
                  type="text"
                  placeholder="O(n)"
                  value={timeComplexity}
                  onChange={e => { setTimeComplexity(e.target.value); setDirty(true) }}
                />
              </label>
              <label className="rm-field">
                <span>Space</span>
                <input
                  type="text"
                  placeholder="O(n)"
                  value={spaceComplexity}
                  onChange={e => { setSpaceComplexity(e.target.value); setDirty(true) }}
                />
              </label>
            </div>
            <textarea
              className="rm-notes-input"
              rows={2}
              placeholder="HashMap, Two Pointers, Sliding Window, DP…"
              value={optimalApproach}
              onChange={e => { setOptimalApproach(e.target.value); setDirty(true) }}
            />
          </div>
        </div>

        <label className="rm-field">
          <span>Short Notes / Key Takeaway</span>
          <textarea
            className="rm-notes-input"
            rows={2}
            placeholder="Edge cases, pattern triggers, mistakes to avoid…"
            value={notes}
            onChange={e => { setNotes(e.target.value); setDirty(true) }}
          />
        </label>

        {/* Clean searchable company viewer + optional edit */}
        <div className="rm-companies-box">
          <div className="rm-companies-head">
            <span>Companies ({parsedCompanies.length})</span>
            {parsedCompanies.length > 10 && (
              <input
                type="search"
                className="rm-companies-filter"
                placeholder="Filter companies…"
                value={companyFilter}
                onChange={e => setCompanyFilter(e.target.value)}
              />
            )}
          </div>
          {parsedCompanies.length > 0 && (
            <div className="rm-chips">
              {visibleCompanies.map(c => (
                <span key={c} className="rm-chip">{c}</span>
              ))}
              {!companyFilter && parsedCompanies.length > 18 && (
                <button
                  type="button"
                  className="rm-chip-toggle"
                  onClick={() => setShowAllCompanies(prev => !prev)}
                >
                  {showAllCompanies ? 'Show less' : `+${parsedCompanies.length - 18} more`}
                </button>
              )}
            </div>
          )}
          <input
            type="text"
            placeholder="Edit comma-separated companies (google, amazon, meta…)"
            value={companiesText}
            onChange={e => {
              setCompaniesText(e.target.value)
              setCompaniesEdited(true)
              setDirty(true)
            }}
          />
        </div>

        <div className="rm-code-section">
          <div className="rm-lang-bar">
            <div className="rm-lang-tabs" role="tablist" aria-label="Solution language">
              {SOLUTION_LANGS.map(l => {
                const hasCode = solutions[l].trim().length > 0
                return (
                  <button
                    key={l}
                    type="button"
                    role="tab"
                    aria-selected={lang === l}
                    className={`rm-lang-tab${lang === l ? ' is-active' : ''}${hasCode ? ' has-code' : ''}`}
                    onClick={() => setLang(l)}
                  >
                    {LANG_META[l].label}
                    {hasCode && <i className="rm-code-dot" aria-label="Has saved solution" />}
                  </button>
                )
              })}
            </div>
            <div className="rm-code-tools">
              <button
                type="button"
                className="rm-icon-text-btn"
                disabled={!solutions[lang].trim()}
                onClick={() => void copyCode()}
              >
                {copied ? <Check size={12} /> : <Copy size={12} />}
                {copied ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                className="rm-icon-btn"
                title={`Clear ${meta.label} solution`}
                aria-label={`Clear ${meta.label} solution`}
                disabled={!solutions[lang]}
                onClick={() => {
                  setSolutions(prev => ({ ...prev, [lang]: '' }))
                  setDirty(true)
                }}
              >
                <Trash2 size={13} />
              </button>
            </div>
          </div>

          <textarea
            className="rm-code-editor"
            spellCheck={false}
            placeholder={meta.placeholder}
            value={solutions[lang]}
            onKeyDown={handleTabIndent}
            onChange={e => {
              const val = e.target.value
              setSolutions(prev => ({ ...prev, [lang]: val }))
              setDirty(true)
            }}
          />
          <div className="rm-code-footer">
            <span>Saved under <code>### Solution ({meta.label})</code></span>
            <span>Ctrl/Cmd + S to save</span>
          </div>
        </div>
      </div>
    </aside>
  )
}
