import { useMemo, useState } from 'react'
import { RATINGS, type Problem } from '../model'
import { shadowReport } from '../shadow'
import { ratingDescription, ratingLabel, type Translate } from '../strings'

type Props = { problems: Problem[]; today: string; t: Translate }
export function ShadowReport(props: Props) {
  const [expanded, setExpanded] = useState(false)
  return <details className="cp-calendar-card cp-shadow" onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary>{props.t('FSRS trial', 'FSRS trial')}</summary>
    {expanded && <ReportBody {...props}/>}
  </details>
}

function ReportBody({ problems, today, t }: Props) {
  const { recorded, historical, workload } = useMemo(() => shadowReport(problems, today), [problems, today])
  const percent = (total: number, count: number) => count ? (100 * total / count).toFixed(1) + '%' : '—'
  return <>
    <p>{t('FSRS estimates the chance of solving a problem independently on a later day. Its target is 90%. Your practice queue uses the current schedule.',
      'FSRS estimates the chance of solving a problem independently on a later day. Its target is 90%. Your practice queue uses the current schedule.')}</p>
    <div className="cp-table-wrap"><table className="cp-table"><thead><tr>
      {[t('Cross-day reviews', 'Cross-day reviews'), t('Samples', 'Samples'), t('Mean prediction', 'Mean prediction'), t('Solved independently', 'Solved independently')].map(label => <th key={label} scope="col">{label}</th>)}
    </tr></thead><tbody>{([[t('Recorded at review', 'Recorded at review'), recorded], [t('Historical replay', 'Historical replay'), historical]] as const).map(
      ([label, stats]) => <tr key={label}><th scope="row">{label}</th><td>{stats.count}</td><td>{percent(stats.probabilitySum, stats.count)}</td><td>{percent(stats.successes, stats.count)}</td></tr>
    )}</tbody></table></div>
    {!recorded.count && <p>{t('Recorded samples start with your next cross-day review.', 'Recorded samples start with your next cross-day review.')}</p>}
    <p className="cp-muted">{t('First attempts are excluded. Same-day corrections count once. Historical outcomes are inferred from old ratings.',
      'First attempts are excluded. Same-day corrections count once. Historical outcomes are inferred from old ratings.')}</p>
    <h4>{t('Reviews due in the next 7 days', 'Reviews due in the next 7 days')}</h4>
    <div className="cp-table-wrap"><table className="cp-table"><thead><tr><th scope="col">{t('Schedule', 'Schedule')}</th>{workload.map((d, i) =>
      <th key={d.date} scope="col">{i ? d.date.slice(5) : t('Today', 'Today')}</th>)}</tr></thead><tbody>
      {(['live', 'shadow'] as const).map(key => <tr key={key}><th scope="row">{key === 'live' ? t('Current', 'Current') : 'FSRS'}</th>
        {workload.map(d => <td key={d.date}>{d[key]}</td>)}</tr>)}
    </tbody></table></div>
    <p className="cp-muted">{t('Today includes overdue reviews. Counts show the next due date of each active problem, before daily limits.',
      'Today includes overdue reviews. Counts show the next due date of each active problem, before daily limits.')}</p>
    <details><summary>{t('Rating guide', 'Rating guide')}</summary><dl>{RATINGS.map(r => <div key={r}><dt>{ratingLabel(r,t)}</dt><dd>{ratingDescription(r,t)}</dd></div>)}</dl></details>
  </>
}
