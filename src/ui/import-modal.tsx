import { useRef, useState } from 'react'
import * as XLSX from 'xlsx'
import { AlertTriangle, Download, FileSpreadsheet, Link2, Upload, X } from 'lucide-react'
import { Notice } from '../obsidian-shim'
import type CodingPlugin from '../plugin-main'
import {
  autoMapColumns,
  downloadTemplate,
  IMPORT_FIELDS,
  importSpreadsheetRows,
  parseSpreadsheetFile,
  readSheetFromWorkbook,
  type ColumnMapping,
  type ImportFieldKey,
  type ImportResult,
  type ParsedSpreadsheet,
} from '../sheet-io'
import {
  formatAcceptance,
  LANG_META,
  normalizeStatus,
  parseListValue,
  SOLUTION_LANGS,
  STATUS_LABEL,
  type SolutionLang,
} from '../solutions'

function formatPreviewCell(key: ImportFieldKey, raw: string): string {
  if (!raw) return ''
  if (key === 'pattern' || key === 'subpattern' || key === 'companies' || key === 'problem_sets') {
    const list = parseListValue(raw)
    if (list.length > 4) return `${list.slice(0, 4).join(', ')} (+${list.length - 4})`
    return list.join(', ')
  }
  if (key === 'acceptance') return formatAcceptance(raw)
  if (key === 'status') return STATUS_LABEL[normalizeStatus(raw)]
  return raw.length > 48 ? raw.slice(0, 48) + '…' : raw
}

export function ImportSheetModal({
  plugin,
  onClose,
  onImported,
}: {
  plugin: CodingPlugin
  onClose: () => void
  onImported: () => void
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [workbook, setWorkbook] = useState<XLSX.WorkBook | null>(null)
  const [sheet, setSheet] = useState<ParsedSpreadsheet | null>(null)
  const [mapping, setMapping] = useState<ColumnMapping>({})
  const [defaultRoadmap, setDefaultRoadmap] = useState('')
  const [defaultLanguage, setDefaultLanguage] = useState<SolutionLang>('java')
  const [updateExisting, setUpdateExisting] = useState(true)
  const [dragOver, setDragOver] = useState(false)
  const [importing, setImporting] = useState(false)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [result, setResult] = useState<ImportResult | null>(null)

  async function loadFile(file: File) {
    try {
      const parsed = await parseSpreadsheetFile(file)
      setWorkbook(parsed.workbook)
      setSheet(parsed.sheet)
      setMapping(autoMapColumns(parsed.sheet.headers, parsed.sheet.hyperlinkHeaders))
      const cleanName = file.name.replace(/\.(xlsx|xls|csv)$/i, '').replace(/[_-]+/g, ' ').trim()
      if (!defaultRoadmap && cleanName) setDefaultRoadmap(cleanName)
      setResult(null)
    } catch (err) {
      new Notice(`Could not read spreadsheet: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  function switchSheet(sheetName: string) {
    if (!workbook || !sheet) return
    const next = readSheetFromWorkbook(workbook, sheet.fileName, sheetName)
    setSheet(next)
    setMapping(autoMapColumns(next.headers, next.hyperlinkHeaders))
    setResult(null)
  }

  function setField(key: ImportFieldKey, header: string) {
    setMapping(prev => {
      const next = { ...prev }
      if (!header) delete next[key]
      else next[key] = header
      return next
    })
  }

  async function runImport() {
    if (!sheet || (!mapping.title && !mapping.url)) {
      new Notice('Map at least Problem/Title or URL before importing.')
      return
    }
    setImporting(true)
    setProgress({ done: 0, total: sheet.rows.length })
    try {
      const res = await importSpreadsheetRows(plugin, sheet.rows, {
        mapping,
        defaultRoadmap,
        defaultLanguage,
        updateExisting,
        onProgress: (done, total) => setProgress({ done, total }),
      })
      setResult(res)
      onImported()
      if (res.quotaExceeded) {
        new Notice('Imported in memory, but browser localStorage limit was hit. Export your sheet to back it up.')
      } else {
        new Notice(`Imported: ${res.created} new · ${res.updated} updated · ${res.skipped} skipped`)
      }
    } catch (err) {
      new Notice(`Import error: ${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setImporting(false)
    }
  }

  const previewRows = sheet ? sheet.rows.slice(0, 6) : []
  const mappedFields = IMPORT_FIELDS.filter(f => mapping[f.key])

  return (
    <div className="modal-container" role="dialog" aria-modal="true" aria-label="Import Excel or CSV roadmap">
      <div className="modal-bg" onClick={() => !importing && onClose()} />
      <div className="modal rm-import-modal">
        <div className="obs-settings-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <FileSpreadsheet size={18} />
            <h2>Bulk Import Roadmap (Excel / CSV)</h2>
          </div>
          <button
            type="button"
            className="rm-icon-btn"
            aria-label="Close import dialog"
            disabled={importing}
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>

        <div className="rm-import-body">
          <div className="rm-import-top">
            <div
              className={`rm-dropzone${dragOver ? ' is-over' : ''}`}
              onDragOver={e => { e.preventDefault(); setDragOver(true) }}
              onDragLeave={() => setDragOver(false)}
              onDrop={e => {
                e.preventDefault()
                setDragOver(false)
                const file = e.dataTransfer.files?.[0]
                if (file) void loadFile(file)
              }}
              onClick={() => fileRef.current?.click()}
            >
              <Upload size={20} />
              <div>
                <strong>{sheet ? sheet.fileName : 'Drop .xlsx, .xls, or .csv here — or click to browse'}</strong>
                <p>
                  {sheet
                    ? `${sheet.rows.length} rows · ${sheet.headers.length} columns detected`
                    : 'Auto-extracts Excel hyperlinks, cleans Python-list patterns like [\'Array\', \'Sorting\'], strips status emojis, and supports brute force / optimal / solutions.'}
                </p>
                {sheet && sheet.hyperlinkCount > 0 && (
                  <div className="rm-link-detected">
                    <Link2 size={12} /> {sheet.hyperlinkCount} hyperlinks automatically extracted from cells
                  </div>
                )}
              </div>
              <input
                ref={fileRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                hidden
                onChange={e => {
                  const file = e.target.files?.[0]
                  if (file) void loadFile(file)
                  e.target.value = ''
                }}
              />
            </div>

            <div className="rm-template-bar">
              <span>Need a clean starting sheet?</span>
              <button type="button" className="rm-icon-text-btn" onClick={() => downloadTemplate('xlsx')}>
                <Download size={13} /> Template (.xlsx)
              </button>
              <button type="button" className="rm-icon-text-btn" onClick={() => downloadTemplate('csv')}>
                <Download size={13} /> Template (.csv)
              </button>
            </div>
          </div>

          {sheet && (
            <>
              <div className="rm-import-options">
                {sheet.sheetNames.length > 1 && (
                  <label className="rm-field">
                    <span>Worksheet ({sheet.sheetNames.length} tabs)</span>
                    <select value={sheet.selectedSheet} onChange={e => switchSheet(e.target.value)}>
                      {sheet.sheetNames.map(name => (
                        <option key={name} value={name}>
                          {name} ({sheet.sheetCounts[name] ?? 0} rows)
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="rm-field">
                  <span>Tag as Roadmap / Sheet</span>
                  <input
                    type="text"
                    placeholder="e.g. Google Prep, Company Sheet"
                    value={defaultRoadmap}
                    onChange={e => setDefaultRoadmap(e.target.value)}
                  />
                </label>
                <label className="rm-field">
                  <span>Default Language (single Solution col)</span>
                  <select value={defaultLanguage} onChange={e => setDefaultLanguage(e.target.value as SolutionLang)}>
                    {SOLUTION_LANGS.map(l => <option key={l} value={l}>{LANG_META[l].label}</option>)}
                  </select>
                </label>
                <label className="rm-check-label">
                  <input
                    type="checkbox"
                    checked={updateExisting}
                    onChange={e => setUpdateExisting(e.target.checked)}
                  />
                  <span>Update & merge existing problems (keeps practice history)</span>
                </label>
              </div>

              <div className="rm-map-section">
                <h3>Column Mapping</h3>
                <div className="rm-map-grid">
                  {IMPORT_FIELDS.map(field => (
                    <label key={field.key} className="rm-field">
                      <span>
                        {field.label}
                        {field.required && <em className="rm-req"> *</em>}
                      </span>
                      <select
                        value={mapping[field.key] ?? ''}
                        onChange={e => setField(field.key, e.target.value)}
                      >
                        <option value="">— Skip —</option>
                        {sheet.headers.map(h => (
                          <option key={h} value={h}>{h}</option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              </div>

              {previewRows.length > 0 && mappedFields.length > 0 && (
                <div className="rm-preview-section">
                  <h3>Cleaned Preview ({previewRows.length} of {sheet.rows.length} rows)</h3>
                  <div className="rm-preview-scroll">
                    <table className="rm-preview-table">
                      <thead>
                        <tr>
                          {mappedFields.slice(0, 9).map(f => <th key={f.key}>{f.label}</th>)}
                        </tr>
                      </thead>
                      <tbody>
                        {previewRows.map((row, idx) => (
                          <tr key={idx}>
                            {mappedFields.slice(0, 9).map(f => {
                              const raw = mapping[f.key] ? row[mapping[f.key]!] ?? '' : ''
                              const val = formatPreviewCell(f.key, raw)
                              return <td key={f.key} title={raw}>{val}</td>
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {progress && importing && (
                <div className="rm-progress-box">
                  <div className="rm-progress-track">
                    <div
                      className="rm-progress-fill"
                      style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }}
                    />
                  </div>
                  <span>Importing {progress.done} / {progress.total} rows…</span>
                </div>
              )}

              {result && (
                <div className={`rm-import-result${result.quotaExceeded ? ' is-warn' : ''}`}>
                  <strong>Import complete:</strong> {result.created} created · {result.updated} updated · {result.skipped} skipped
                  {result.quotaExceeded && (
                    <div className="rm-quota-warn">
                      <AlertTriangle size={14} />
                      <span>
                        Browser <code>localStorage</code> (~5 MB cap) filled up — problems are loaded for this session,
                        but won’t all persist after a refresh unless you trim company lists or export to Excel.
                      </span>
                    </div>
                  )}
                  {result.errors.length > 0 && (
                    <details>
                      <summary>{result.errors.length} error(s)</summary>
                      <ul>
                        {result.errors.slice(0, 10).map((e, i) => <li key={i}>{e}</li>)}
                      </ul>
                    </details>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        <div className="rm-import-footer">
          <button type="button" onClick={onClose} disabled={importing}>
            {result ? 'Done' : 'Cancel'}
          </button>
          <button
            type="button"
            className="mod-cta"
            disabled={!sheet || importing || (!mapping.title && !mapping.url)}
            onClick={() => void runImport()}
          >
            {importing ? 'Importing…' : `Import ${sheet ? sheet.rows.length : 0} Rows`}
          </button>
        </div>
      </div>
    </div>
  )
}
