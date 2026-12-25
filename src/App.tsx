/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  FileSpreadsheet,
  FileText,
  Map as MapIcon,
  Moon,
  Plus,
  RotateCcw,
  Save,
  Sun,
  X,
} from 'lucide-react'
import manifest from '../manifest.json'
import { App as ObsidianApp, Notice, type TFile } from './obsidian-shim'
import CodingPlugin from './plugin-main'
import { AddProblemModal } from './add'
import type { Problem } from './model'
import { RoadmapView, type ListTab } from './ui/roadmap-view'
import { ImportSheetModal } from './ui/import-modal'
import { SolutionDrawer } from './ui/solution-drawer'
import { loadCatalogListsToVault, readVaultRoadmapEntries } from './catalog-loader'
import { ensureVaultNoteForProblem } from './all-catalog'
import { hasSet } from './solutions'

const THEME_KEY = 'obsidian-coding-practice:theme'
const TAB_KEY = 'obsidian-coding-practice:active-tab'

function getInitialTheme(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem(THEME_KEY)
    if (saved === 'light' || saved === 'dark') return saved
  } catch { /* ignore */ }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function getInitialTab(): ListTab {
  try {
    const saved = localStorage.getItem(TAB_KEY)
    if (saved === 'blind75' || saved === 'neetcode150' || saved === 'neetcode250' || saved === 'custom' || saved === 'all') {
      return saved
    }
  } catch { /* ignore */ }
  return 'blind75'
}

export default function App() {
  const statusBarRef = useRef<HTMLDivElement>(null)
  const pluginRef = useRef<CodingPlugin | null>(null)
  const appRef = useRef<ObsidianApp | null>(null)

  const [theme, setTheme] = useState<'light' | 'dark'>(getInitialTheme)
  const [activeTab, setActiveTab] = useState<ListTab>(getInitialTab)
  const [importOpen, setImportOpen] = useState(false)
  const [resetOpen, setResetOpen] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [solutionProblem, setSolutionProblem] = useState<Problem | null>(null)
  const [openFile, setOpenFile] = useState<TFile | null>(null)
  const [noteContent, setNoteContent] = useState('')
  const [noteDirty, setNoteDirty] = useState(false)
  const [vaultNoteCount, setVaultNoteCount] = useState(0)
  const [revision, setRevision] = useState(0)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    document.documentElement.classList.toggle('theme-dark', theme === 'dark')
    document.documentElement.classList.toggle('theme-light', theme === 'light')
    try { localStorage.setItem(THEME_KEY, theme) } catch { /* ignore */ }
  }, [theme])

  useEffect(() => {
    try { localStorage.setItem(TAB_KEY, activeTab) } catch { /* ignore */ }
  }, [activeTab])

  useEffect(() => {
    const statusHost = statusBarRef.current
    if (!statusHost) return

    const obsApp = new ObsidianApp()
    appRef.current = obsApp

    const plugin = new CodingPlugin(obsApp, manifest)
    pluginRef.current = plugin
    plugin.setUiHooks(statusHost, () => {})

    obsApp.workspace.setNoteDrawerHandler(async file => {
      if (!file) {
        setOpenFile(null)
        return
      }
      const text = await obsApp.vault.read(file)
      setSolutionProblem(null)
      setOpenFile(file)
      setNoteContent(text)
      setNoteDirty(false)
    })

    let bumpTimer: number | undefined
    const scheduleBump = () => {
      setVaultNoteCount(obsApp.vault.getMarkdownFiles().length)
      if (bumpTimer !== undefined) return
      bumpTimer = window.setTimeout(() => {
        bumpTimer = undefined
        setRevision(r => r + 1)
      }, 90)
    }

    const refCreate = obsApp.vault.on('create', scheduleBump)
    const refDelete = obsApp.vault.on('delete', scheduleBump)
    const refModify = obsApp.vault.on('modify', scheduleBump)
    const refBulk = obsApp.vault.on('bulk-updated', scheduleBump)
    const unsubQueue = plugin.subscribeQueue(scheduleBump)

    let cancelled = false
    ;(async () => {
      await plugin.onload()
      if (cancelled) return
      // Auto-repair stale partial built-in imports (e.g. 36/78/161 left over from older async loads)
      // while leaving clean empty vaults untouched after Reset to Clean Mode.
      const existing = readVaultRoadmapEntries(obsApp.vault)
      let b75 = 0
      let nc150 = 0
      let nc250 = 0
      let hasBuiltInNote = false
      for (const e of existing) {
        if (hasSet(e.problem.problemSets, 'Blind75')) b75++
        if (hasSet(e.problem.problemSets, 'NeetCode150')) nc150++
        if (hasSet(e.problem.problemSets, 'NeetCode250')) {
          nc250++
          if (!e.extras.customExcel) hasBuiltInNote = true
        }
      }
      if (hasBuiltInNote && (b75 < 75 || nc150 < 150 || nc250 < 250)) {
        const healed = await loadCatalogListsToVault(obsApp.vault, plugin.folder, plugin.config.fields)
        if (!cancelled && !healed.savedOk) {
          new Notice('Synced missing built-in problems in session, but browser storage quota is full. Export .xlsx to back up.')
        }
      }
      if (cancelled) return
      obsApp.workspace.markLayoutReady()
      setVaultNoteCount(obsApp.vault.getMarkdownFiles().length)
      if (!cancelled) {
        setReady(true)
        setRevision(r => r + 1)
      }
    })()

    return () => {
      cancelled = true
      if (bumpTimer !== undefined) window.clearTimeout(bumpTimer)
      obsApp.vault.offref(refCreate)
      obsApp.vault.offref(refDelete)
      obsApp.vault.offref(refModify)
      obsApp.vault.offref(refBulk)
      unsubQueue()
      plugin.onunload()
      statusHost.innerHTML = ''
      pluginRef.current = null
      appRef.current = null
    }
  }, [])

  async function saveNote() {
    if (!openFile || !appRef.current) return
    await appRef.current.vault.modify(openFile, noteContent)
    const ok = appRef.current.vault.flushStorage()
    setNoteDirty(false)
    setRevision(r => r + 1)
    new Notice(ok ? 'Note saved' : 'Saved in session, but browser storage quota is full.')
  }

  async function openMarkdownForProblem(problem: Problem) {
    const p = pluginRef.current
    const obsApp = appRef.current
    if (!p || !obsApp) return
    try {
      const file = await ensureVaultNoteForProblem(obsApp.vault, problem, p.folder, p.config.fields)
      await p.openNote({ path: file.path })
    } catch (err) {
      new Notice(`Could not open note: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  async function loadBuiltIn() {
    const obsApp = appRef.current
    const p = pluginRef.current
    if (!obsApp || !p) return
    try {
      const res = await loadCatalogListsToVault(obsApp.vault, p.folder, p.config.fields)
      setVaultNoteCount(obsApp.vault.getMarkdownFiles().length)
      setRevision(r => r + 1)
      if (!res.savedOk) {
        new Notice(`Loaded Blind 75 (${res.blind75}) · NeetCode 150 (${res.neetcode150}) · NeetCode 250 (${res.neetcode250}) in session, but browser storage quota is full.`)
      } else if (res.errors.length > 0) {
        new Notice(`Lists synced with ${res.errors.length} warning(s) · Blind 75 (${res.blind75}) · NeetCode 150 (${res.neetcode150}) · NeetCode 250 (${res.neetcode250})`)
      } else {
        new Notice(`Lists synced · Blind 75 (${res.blind75}) · NeetCode 150 (${res.neetcode150}) · NeetCode 250 (${res.neetcode250}) — ${res.created} added, ${res.updated} updated`)
      }
    } catch (err) {
      new Notice(`Could not sync lists: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  async function performReset(reloadBuiltIn: boolean) {
    const obsApp = appRef.current
    const p = pluginRef.current
    if (!obsApp || !p) return
    setResetting(true)
    try {
      setSolutionProblem(null)
      setOpenFile(null)
      setNoteDirty(false)
      obsApp.vault.clearAll()
      if (reloadBuiltIn) {
        await loadCatalogListsToVault(obsApp.vault, p.folder, p.config.fields)
        setActiveTab('blind75')
        new Notice('Reset complete · Loaded Blind 75 (75), NeetCode 150 (150), and NeetCode 250 (250)')
      } else {
        setActiveTab('blind75')
        new Notice('Clean reset complete · All saved data cleared')
      }
      setVaultNoteCount(obsApp.vault.getMarkdownFiles().length)
      setRevision(r => r + 1)
      setResetOpen(false)
    } finally {
      setResetting(false)
    }
  }

  const noteName = openFile?.basename ?? ''

  return (
    <div className="obs-app">
      <aside className="obs-ribbon" aria-label="Workspace navigation">
        <button
          type="button"
          className="obs-ribbon-btn is-active"
          title="Roadmap & Lists"
          aria-label="Roadmap and Lists"
          onClick={() => {
            setImportOpen(false)
            setResetOpen(false)
          }}
        >
          <MapIcon size={18} />
        </button>
        <button
          type="button"
          className="obs-ribbon-btn"
          title="Import Excel / CSV Sheet"
          aria-label="Import Excel or CSV Sheet"
          onClick={() => setImportOpen(true)}
        >
          <FileSpreadsheet size={18} />
        </button>
        <button
          type="button"
          className="obs-ribbon-btn"
          title="Add a problem by link"
          aria-label="Add a problem by link"
          onClick={() => {
            const p = pluginRef.current
            if (p?.ready) new AddProblemModal(p).open()
          }}
        >
          <Plus size={18} />
        </button>
        <div className="obs-ribbon-spacer" />
        <button
          type="button"
          className="obs-ribbon-btn"
          title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          onClick={() => setTheme(t => (t === 'dark' ? 'light' : 'dark'))}
        >
          {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
        </button>
        <button
          type="button"
          className="obs-ribbon-btn"
          title="Reset All Data"
          aria-label="Reset All Data"
          onClick={() => setResetOpen(true)}
        >
          <RotateCcw size={17} />
        </button>
      </aside>

      <main className="obs-workspace">
        {ready && pluginRef.current && appRef.current ? (
          <div className="obs-roadmap-host cp-ui">
            <RoadmapView
              plugin={pluginRef.current}
              vault={appRef.current.vault}
              revision={revision}
              activeTab={activeTab}
              onTabChange={setActiveTab}
              onMutated={() => setRevision(r => r + 1)}
              onOpenImport={() => setImportOpen(true)}
              onOpenReset={() => setResetOpen(true)}
              onLoadBuiltIn={loadBuiltIn}
              onOpenSolution={problem => {
                setOpenFile(null)
                setSolutionProblem(problem)
              }}
              onOpenNote={problem => void openMarkdownForProblem(problem)}
            />
          </div>
        ) : (
          <div className="obs-loading">Loading workspace…</div>
        )}

        {solutionProblem && appRef.current && pluginRef.current && (
          <SolutionDrawer
            problem={solutionProblem}
            vault={appRef.current.vault}
            folder={pluginRef.current.folder}
            fields={pluginRef.current.config.fields}
            onClose={() => setSolutionProblem(null)}
            onSaved={() => setRevision(r => r + 1)}
            onOpenNote={problem => void openMarkdownForProblem(problem)}
          />
        )}

        {openFile && (
          <section className="obs-note-drawer" aria-label="Markdown note editor">
            <header className="obs-note-header">
              <div className="obs-note-title">
                <FileText size={15} />
                <span>{noteName}</span>
                {noteDirty && <span style={{ color: 'var(--text-accent)' }}>•</span>}
              </div>
              <div className="obs-note-actions">
                <button
                  type="button"
                  className="mod-cta"
                  disabled={!noteDirty}
                  onClick={() => void saveNote()}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 10px' }}
                >
                  <Save size={13} />
                  Save
                </button>
                <button
                  type="button"
                  aria-label="Close note"
                  onClick={() => setOpenFile(null)}
                  style={{ padding: '4px 6px', display: 'grid', placeItems: 'center' }}
                >
                  <X size={14} />
                </button>
              </div>
            </header>
            <div className="obs-note-path" title={openFile.path}>{openFile.path}</div>
            <textarea
              className="obs-note-editor"
              value={noteContent}
              spellCheck={false}
              onChange={e => {
                setNoteContent(e.target.value)
                setNoteDirty(true)
              }}
              onKeyDown={e => {
                if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
                  e.preventDefault()
                  void saveNote()
                }
              }}
            />
          </section>
        )}
      </main>

      <footer className="obs-status-bar">
        <span className="obs-status-meta">{vaultNoteCount} saved problems</span>
        {/* Hidden mount host kept for headless plugin status updates */}
        <div ref={statusBarRef} style={{ display: 'none' }} aria-hidden="true" />
      </footer>

      {importOpen && pluginRef.current && (
        <ImportSheetModal
          plugin={pluginRef.current}
          onClose={() => setImportOpen(false)}
          onImported={() => {
            setRevision(r => r + 1)
            setActiveTab('custom')
          }}
        />
      )}

      {resetOpen && (
        <div className="modal-container" role="dialog" aria-modal="true" aria-label="Reset all data">
          <div className="modal-bg" onClick={() => !resetting && setResetOpen(false)} />
          <div className="modal rm-reset-modal">
            <div className="rm-reset-head">
              <AlertTriangle size={18} />
              <h2>Reset All Data?</h2>
            </div>
            <p>
              This permanently clears all <strong>{vaultNoteCount}</strong> saved problems, custom Excel imports,
              statuses, Brute Force / Optimal notes, and Java / JS / C++ / Python solutions from browser storage.
              Export to <strong>.xlsx</strong> first if you want a backup.
            </p>
            <div className="rm-reset-actions">
              <button type="button" disabled={resetting} onClick={() => setResetOpen(false)}>
                Cancel
              </button>
              <button
                type="button"
                disabled={resetting}
                onClick={() => void performReset(true)}
              >
                Reset &amp; Reload 250
              </button>
              <button
                type="button"
                className="rm-danger-cta"
                disabled={resetting}
                onClick={() => void performReset(false)}
              >
                {resetting ? 'Resetting…' : 'Reset to Clean Mode'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
