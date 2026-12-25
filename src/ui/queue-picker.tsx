import { useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type CodingPlugin from '../plugin-main'
import { LISTS } from '../problem-lists'
import { displayTitle } from '../model'
import { Button, Input } from './controls'

export function PickProblems({ plugin, close, save }: {
  plugin: CodingPlugin; close: () => void; save: (count: number, day: string, ids: string[]) => Promise<void>
}) {
  const { t } = plugin
  const snapshot = useSyncExternalStore(plugin.subscribeQueue, () => plugin.today())
  const [quantity, setQuantity] = useState('1')
  const count = Number(quantity)
  const valid = Number.isSafeInteger(count) && count > 0
  const picks = useMemo(() => plugin.extraProblems(count), [plugin, snapshot, count])
  const [saving, setSaving] = useState(false)
  const busy = useRef(false)
  const scope = plugin.config.practiceScope
  const fresh = picks.filter(p => !p.attempts.some(a => a.scheduled)).length
  const status = !valid ? t('Enter a positive whole number.', 'Enter a positive whole number.')
    : plugin.pending().length ? t('Finish the current queue first.', 'Finish the current queue first.')
    : !plugin.config.newLimit && !plugin.config.reviewLimit ? t('Both problem types are disabled in daily rules.', 'Both problem types are disabled in daily rules.')
    : !picks.length ? t('No eligible problems in this scope today.', 'No eligible problems in this scope today.')
    : t(`Available: ${picks.length} · ${fresh} new · ${picks.length - fresh} reviews`,
      `Available: ${picks.length} · ${fresh} new · ${picks.length - fresh} reviews`)
  async function submit() {
    if (!valid || !picks.length || busy.current) return
    busy.current = true
    setSaving(true)
    try { await save(count, snapshot.day, picks.map(p => p.id)) }
    finally { busy.current = false; setSaving(false) }
  }
  return <form className="cp-add-form" onSubmit={e => { e.preventDefault(); plugin.run(submit) }}>
    <p className="cp-muted">{t('Active practice scope', 'Active practice scope')} · {scope === 'all' ? t('All', 'All') : LISTS[scope]}</p>
    <label>{t('Number of problems', 'Number of problems')}<Input autoFocus type="number" min="1" step="1" value={quantity}
      onChange={e => setQuantity(e.target.value)} aria-invalid={!valid}/></label>
    <span role="status">{status}</span>
    {picks.length > 0 && <details className="cp-pick-preview"><summary>{t('Preview problems', 'Preview problems')}</summary>
      <ol>{picks.map(p => <li key={p.id}>{displayTitle(p)}</li>)}</ol></details>}
    <div className="cp-form-actions"><Button variant="ghost" onClick={close}>{t('Cancel', 'Cancel')}</Button>
      <Button variant="default" type="submit" disabled={!picks.length || saving}>{t('Add ' + picks.length + ' to today', 'Add ' + picks.length + ' to today')}</Button></div>
  </form>
}
