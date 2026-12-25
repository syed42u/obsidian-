import { BookOpenCheck, Check, CircleCheck, Plus } from 'lucide-react'
import { Button, Progress } from './controls'
import type { Translate } from '../strings'

export function QueueHeading({ t, pending, done, skipped, queueId, pick }: {
  t: Translate; pending: number; done: number; skipped: number; queueId: string; pick: () => void
}) {
  const total = done + pending + skipped
  return <>
    <div className="cp-rail-head">
      <h2 id={queueId + '-heading'}>{t("Today's practice", "Today's practice")}</h2>
      <span className="cp-count" aria-live="polite">{t('Done ', 'Done ')}{done} / {total}{skipped > 0 && t(' · Skipped ' + skipped, ' · Skipped ' + skipped)}</span>
      <Button variant="ghost" className="cp-queue-add" aria-haspopup="dialog" onClick={pick}><Plus aria-hidden="true"/>{t('Add', 'Add')}</Button>
    </div>
    <Progress value={total ? done * 100 / total : 0} aria-label={t('Daily progress', 'Daily progress')} aria-valuetext={t(done + ' of ' + total + ' done', done + ' of ' + total + ' done')}/>
  </>
}

export function StarterLibrary({ t, folder, add, settings }: { t: Translate; folder: string; add: () => void; settings: () => void }) {
  return <>
    <dl className="cp-starter-lists">
      <div><dt><a href="https://www.techinterviewhandbook.org/best-practice-questions/" target="_blank" rel="noopener noreferrer">Blind 75</a></dt><dd>Yangshun Tay</dd></div>
      {[150, 250].map(size => <div key={size}><dt><a href={'https://neetcode.io/practice/practice/neetcode' + size} target="_blank" rel="noopener noreferrer">NeetCode {size}</a></dt><dd>NeetCode</dd></div>)}
    </dl>
    <p className="cp-starter-folder">{t('Problem folder', 'Problem folder')}<code>{folder}</code></p>
    <div className="cp-toolbar"><Button variant="default" onClick={add}><Plus/>{t('Import 250 problems', 'Import 250 problems')}</Button>
      <Button onClick={settings}>{t('Choose problem folder', 'Choose problem folder')}</Button></div>
  </>
}

export function SessionEnd({ t, done, skipped, showSkipped, activity, pick, emptyLibrary, folder, add, settings }: {
  t: Translate; done: number; skipped: number; showSkipped: () => void; emptyLibrary: boolean; folder: string; add: () => void; settings: () => void; activity: () => void; pick: () => void
}) {
  if (emptyLibrary) return <section className="cp-session-end">
    <BookOpenCheck aria-hidden="true"/><h2>{t('Your problem library is empty', 'Your problem library is empty')}</h2>
    <StarterLibrary t={t} folder={folder} add={add} settings={settings}/>
  </section>
  if (done > 0 && skipped === 0) return <section className="cp-session-end cp-session-complete">
    <h2><Check aria-hidden="true"/>{t("Today's queue is complete", "Today's queue is complete")}</h2>
    <p>{done} <span>{t(done === 1 ? 'problem' : 'problems', done === 1 ? 'problem' : 'problems')}</span></p>
  </section>
  return <section className="cp-session-end">
    <CircleCheck aria-hidden="true"/>
    {skipped > 0 ? <>
      <h2>{t("No more problems in today's queue", "No more problems in today's queue")}</h2>
      <p>{t('Completed ' + done + ' · Skipped ' + skipped, 'Completed ' + done + ' · Skipped ' + skipped)}</p>
      <Button onClick={showSkipped}>{t('Review skipped problems', 'Review skipped problems')}</Button>
    </> : <h2>{t('No problems scheduled', 'No problems scheduled')}</h2>}
    <div className="cp-toolbar">
      <Button variant="default" className="cp-extra-practice" aria-haspopup="dialog" onClick={pick}><Plus aria-hidden="true"/>{t('Add practice problems', 'Add practice problems')}</Button>
      {done > 0 && <Button variant="ghost" onClick={activity}>{t('View activity', 'View activity')}</Button>}
    </div>
  </section>
}
