import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import { Button, Checkbox, Input } from './controls'
import { findProblemByUrl } from '../identity'
import { parseLink } from '../notes'
import type CodingPlugin from '../plugin-main'
import { displayTitle } from '../model'
import { errorText, queueStatusLabel, type Translate } from '../strings'

export type AddValues = { url: string; title: string; difficulty: string; companies: string[]; queue: boolean }

export function AddForm({ t, plugin, save, close }: {
  t: Translate; plugin: CodingPlugin; save: (values: AddValues) => Promise<void>; close: () => void
}) {
  useSyncExternalStore(plugin.subscribeQueue, () => plugin.today())
  const problems = plugin.problems()
  const [url, setUrl] = useState('')
  const [title, setTitle] = useState('')
  const [difficulty, setDifficulty] = useState('')
  const [companies, setCompanies] = useState('')
  const [queue, setQueue] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ field: 'url' | 'title' | 'form'; message: string }>()
  const submitting = useRef(false)
  const linkField = useRef<HTMLInputElement>(null)
  const titleField = useRef<HTMLInputElement>(null)
  const uid = useId()
  const link = (() => {
    try { return parseLink(url) } catch { return undefined }
  })()
  const existing = link && (findProblemByUrl(problems, link)
    ?? (link.source === 'fastprep' ? problems.find(p => p.id === 'fastprep:' + link.slug) : undefined))
  const status = existing && plugin.queueStatus(existing)
  const [draftUrl, setDraftUrl] = useState('')
  const hasDetails = !!(title || difficulty || companies)
  const changedProblem = !!link && !existing && hasDetails && !!draftUrl && draftUrl !== link.url
  function adoptDraft(clear: boolean) {
    if (clear) { setTitle(''); setCompanies(''); setDifficulty('') }
    setDraftUrl(link?.url ?? '')
  }
  const needTitle = link?.source === 'fastprep' && !existing
  useEffect(() => { linkField.current?.focus() }, [])
  const message = (field: 'url' | 'title' | 'form') => error?.field === field && <small id={uid + field} role="alert" className="cp-field-error">{error.message}</small>
  async function submit() {
    if (submitting.current || changedProblem) return
    if (!link) {
      setError({ field: 'url', message: t('Enter a supported problem URL.', 'Enter a supported problem URL.') })
      linkField.current?.focus()
      return
    }
    if (needTitle && !title.trim()) {
      setError({ field: 'title', message: t('Enter a title for this FastPrep problem.', 'Enter a title for this FastPrep problem.') })
      titleField.current?.focus()
      return
    }
    submitting.current = true
    setBusy(true)
    setError(undefined)
    try { await save({ url, title, difficulty, companies: [...new Set(companies.split(',').map(v => v.trim()).filter(Boolean))], queue }) }
    catch (e) { setError({ field: 'form', message: errorText(e, t) }) }
    finally { setBusy(false); submitting.current = false }
  }
  return <form className="cp-add-form" noValidate onSubmit={e => { e.preventDefault(); void submit() }}>
    <label>{t('Problem URL', 'Problem URL')}<Input type="url" placeholder="https://leetcode.com/problems/..." ref={linkField}
      value={url} disabled={busy} aria-invalid={error?.field === 'url'} aria-describedby={uid + 'hint' + (error?.field === 'url' ? ' ' + uid + 'url' : '')}
      onBlur={() => { if (url.trim() && !link) setError({ field: 'url', message: t('Enter a supported problem URL.', 'Enter a supported problem URL.') }) }}
      onChange={e => { setUrl(e.target.value); setError(undefined) }}/></label>
    <small id={uid + 'hint'}>LeetCode · leetcode.cn · FastPrep · https://leetcode.com/problems/two-sum/</small>
    {message('url')}
    {changedProblem && <div role="group" className="cp-draft-choice" aria-label={t('Details from the previous URL', 'Details from the previous URL')}>
      <p>{t('The title, difficulty and tags belong to the previous URL.', 'The title, difficulty and tags belong to the previous URL.')}</p>
      <Button onClick={() => adoptDraft(true)}>{t('Clear previous details', 'Clear previous details')}</Button>
      <Button onClick={() => adoptDraft(false)}>{t('Use these details', 'Use these details')}</Button>
    </div>}
    {existing ? <p className="cp-muted">{t('Already in library', 'Already in library')} · {displayTitle(existing)}</p> : link && !changedProblem && <>
      <label>{needTitle ? t('Title (required)', 'Title (required)') : t('Title override', 'Title override')}
        <Input value={title} ref={titleField} required={needTitle} disabled={busy} aria-invalid={error?.field === 'title'} aria-describedby={error?.field === 'title' ? uid + 'title' : undefined}
          placeholder={needTitle ? undefined : t('Look up on LeetCode', 'Look up on LeetCode')} onChange={e => { setDraftUrl(link.url); setTitle(e.target.value); setError(undefined) }}/></label>
      {message('title')}
      <details className="cp-extra-fields"><summary>{t('Difficulty and company tags', 'Difficulty and company tags')}</summary>
        <label>{t('Difficulty', 'Difficulty')}<select value={difficulty} disabled={busy} onChange={e => { setDraftUrl(link.url); setDifficulty(e.target.value) }}>
          <option value="">{t('Automatic or unknown', 'Automatic or unknown')}</option>
          <option value="Easy">{t('Easy', 'Easy')}</option><option value="Medium">{t('Medium', 'Medium')}</option><option value="Hard">{t('Hard', 'Hard')}</option>
        </select></label>
        <label>{t('Company tags', 'Company tags')}<Input value={companies} disabled={busy} placeholder={t('Separate with commas', 'Separate with commas')} onChange={e => { setDraftUrl(link.url); setCompanies(e.target.value) }}/></label>
      </details>
    </>}
    {status ? <p role="status">{queueStatusLabel(status,t)}</p> : <div className="cp-add-to-queue"><Checkbox id={uid} checked={queue} disabled={busy} onCheckedChange={v => setQueue(v === true)}/><label htmlFor={uid}>{t('Add to today', 'Add to today')}</label></div>}
    {message('form')}
    <div className="cp-form-actions"><Button variant="ghost" type="button" disabled={busy} onClick={close}>{t('Cancel', 'Cancel')}</Button>
      <Button type="submit" variant="default" disabled={busy || changedProblem}>{busy ? (link?.source === 'leetcode' && !existing ? t('Looking up LeetCode...', 'Looking up LeetCode...') : t('Saving...', 'Saving...')) : existing ? queue && !status ? t('Add to today', 'Add to today') : t('Done', 'Done') : t('Create note', 'Create note')}</Button></div>
  </form>
}
