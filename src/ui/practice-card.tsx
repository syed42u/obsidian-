import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type MouseEvent } from 'react'
import { ArrowUpRight, Check, Copy, FileText, Sparkles } from 'lucide-react'
import { Keymap, Notice, setTooltip } from 'obsidian'
import type CodingPlugin from '../plugin-main'
import { displayTitle, RATINGS, reviewAfter, type Problem, type Rating } from '../model'
import { ratingDescription, ratingLabel, relativeDay, type Translate } from '../strings'
import { Badge, Button } from './controls'

function ProblemLink({ platform, url, label }: { platform: string; url: string; label: string }) {
  const press = useRef({ x: 0, y: 0, dragged: false, controlMenu: false })
  function open(link: HTMLAnchorElement) {
    link.ownerDocument.defaultView?.open(url, '_blank', 'noopener,noreferrer')
  }
  function activate(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 && event.button !== 1) return
    event.preventDefault()
    if (event.detail > 1 || (event.detail > 0 && (press.current.dragged || press.current.controlMenu))) return
    open(event.currentTarget)
  }
  return <a href={url} target="_blank" rel="noopener noreferrer" aria-label={label} className="cp-platform-link"
    onPointerDown={e => { press.current = { x: e.clientX, y: e.clientY, dragged: false, controlMenu: false } }}
    onPointerMove={e => {
      if (e.buttons && Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) >= 4) press.current.dragged = true
    }}
    onDragStart={e => { press.current.dragged = true; e.preventDefault() }}
    onContextMenu={e => {
      // On macOS a Control-click produces a context menu instead of a click.
      if (e.ctrlKey && e.button === 0) {
        e.preventDefault()
        press.current.controlMenu = true
      }
    }}
    onMouseUp={e => {
      if (e.button === 0 && press.current.controlMenu && !press.current.dragged && e.detail <= 1) open(e.currentTarget)
    }}
    onClick={activate} onAuxClick={activate}>{platform}<ArrowUpRight size={13} aria-hidden="true"/></a>
}

function CopyTitleButton({ title, t }: { title: string; t: Translate }) {
  const button = useRef<HTMLButtonElement>(null)
  const timer = useRef<number | undefined>(undefined)
  const [successCount, setSuccessCount] = useState(0)
  const labelId = useId()
  const label = t('Copy title', 'Copy title')
  const copied = t('Title copied', 'Title copied')
  const tooltip = successCount ? copied : label
  useLayoutEffect(() => {
    if (button.current) setTooltip(button.current, tooltip)
  }, [tooltip])
  useLayoutEffect(() => () => window.clearTimeout(timer.current), [])

  async function copy() {
    try {
      await navigator.clipboard.writeText(title)
    } catch {
      if (button.current) {
        window.clearTimeout(timer.current)
        setSuccessCount(0)
        new Notice(t('Could not copy title. Try again.', 'Could not copy title. Try again.'))
      }
      return
    }
    // The keyed card may have been replaced while the clipboard write was pending.
    if (!button.current) return
    window.clearTimeout(timer.current)
    setSuccessCount(count => count + 1)
    timer.current = window.setTimeout(() => setSuccessCount(0), 1500)
  }

  return <>
    <Button variant="ghost" className="cp-card-copy" ref={button} aria-labelledby={labelId} onClick={() => void copy()}>
      <span className="cp-sr-only" id={labelId}>{label}</span>
      {successCount ? <Check aria-hidden="true"/> : <Copy aria-hidden="true"/>}
    </Button>
    <span className="cp-sr-only" role="status">{successCount > 0 && <span key={successCount}>{copied}</span>}</span>
  </>
}

export function PracticeCard({ plugin, problem, openNote, rate }: {
  plugin: CodingPlugin; problem: Problem; openNote: (newTab: boolean) => void; rate: (rating: Rating) => void
}) {
  const { t, locks } = plugin
  const ratingLabelId = useId()
  const busy = useSyncExternalStore(locks.subscribe, () => locks.busy(problem.id))
  const day = plugin.day()
  const last = problem.attempts.filter(attempt => attempt.scheduled && attempt.date === day).at(-1)
  const platform = { leetcode: 'LeetCode', fastprep: 'FastPrep', custom: t('Custom problem', 'Custom problem') }[problem.source]
  const copyPrompt = t('Copy practice prompt', 'Copy practice prompt')
  const openNoteLabel = t('Open note', 'Open note')
  return <>
    <div className="cp-card-face">
      <div className="cp-card-heading">
        <div className="cp-card-title-group">
          <h2 className="cp-title">{displayTitle(problem)}</h2>
          {problem.url && <CopyTitleButton title={problem.title} t={t}/>}
        </div>
        {problem.difficulty !== 'Unknown' && <Badge className={'cp-difficulty cp-difficulty-' + problem.difficulty.toLowerCase()}>{problem.difficulty}</Badge>}
      </div>
      <div className="cp-card-tags">
        {problem.url
          ? <ProblemLink platform={platform} url={problem.url}
            label={platform + ' · ' + problem.title + t(', open problem externally', ', open problem externally')}/>
          : <Badge>{platform}</Badge>}
        <div className="cp-title-actions">
          <Button variant="ghost" className="cp-card-icon" aria-label={openNoteLabel}
            ref={el => { if (el) setTooltip(el, openNoteLabel) }}
            onClick={e => openNote(Keymap.isModEvent(e.nativeEvent) === 'tab')}><FileText aria-hidden="true"/></Button>
          <Button variant="ghost" className="cp-card-icon cp-card-ai" aria-label={copyPrompt} aria-keyshortcuts="C"
            ref={el => { if (el) setTooltip(el, copyPrompt) }} onClick={() => plugin.run(() => plugin.copy(problem))}>
            <Sparkles aria-hidden="true"/>
          </Button>
        </div>
      </div>
    </div>
    <div className="cp-rating-bar" aria-busy={busy}>
      {last && <p className="cp-rated-today">{t('Rated today', 'Rated today')} · {ratingLabel(last.rating,t)} · {t('Rating again adds a record.', 'Rating again adds a record.')}</p>}
      <div className="cp-ratings" role="group" aria-label={t('Practice rating', 'Practice rating')}>{RATINGS.map((rating, i) => {
        const description = ratingDescription(rating, t)
        const labelId = ratingLabelId + '-' + rating
        // When this rating would bring the problem back, e.g. tomorrow or in 4 days.
        const due = reviewAfter(problem.attempts, day, rating).nextReview
        const next = due ? relativeDay(due, day, t) : ''
        return <Button key={rating} data-rating={rating} ref={el => { if (el) setTooltip(el, description) }}
          aria-labelledby={labelId} aria-description={description} disabled={busy} className="cp-rate" aria-keyshortcuts={String(i + 1)}
          onClick={e => { if (e.detail <= 1) rate(rating) }}>
          <span id={labelId} className="cp-rate-label">{ratingLabel(rating, t)}</span>
          {next && <span className="cp-rate-next">{next}</span>}
        </Button>
      })}</div>
    </div>
  </>
}
