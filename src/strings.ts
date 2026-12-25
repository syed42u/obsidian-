import { daysBetween, type Difficulty, type Rating, type Status } from './model'
export type Translate = (en: string, zh: string) => string
export const ratingLabel = (rating: Rating, t: Translate) => ({
  again: t('Again', 'Again'), hard: t('Hard', 'Hard'), good: t('Good', 'Good'), easy: t('Easy', 'Easy'),
})[rating]
export const ratingDescription = (rating: Rating, t: Translate) => ({
  again: t('I needed a key hint or could not finish.', 'I needed a key hint or could not finish.'),
  hard: t('I solved it independently, but got stuck along the way.', 'I solved it independently, but got stuck along the way.'),
  good: t('I solved it independently and can explain my approach.', 'I solved it independently and can explain my approach.'),
  easy: t('I could implement and explain the solution fluently.', 'I could implement and explain the solution fluently.'),
})[rating]
export const statusLabel = (status: Status, t: Translate) => ({
  new: t('New', 'New'), unscheduled: t('Awaiting first schedule', 'Awaiting first schedule'), learning: t('Learning', 'Learning'), reviewing: t('Reviewing', 'Reviewing'), stable: t('Stable', 'Stable'),
})[status]

export const difficultyLabel = (difficulty: Difficulty, t: Translate) => ({
  Easy: t('Easy', 'Easy'), Medium: t('Medium', 'Medium'), Hard: t('Hard', 'Hard'), Unknown: t('Unknown', 'Unknown'),
})[difficulty]

/** A date as its distance from today: yesterday, in 3d, 12d ago. */
export function relativeDay(date: string, today: string, t: Translate) {
  const n = daysBetween(today, date)
  if (Math.abs(n) <= 1) return [t('yesterday', 'yesterday'), t('today', 'today'), t('tomorrow', 'tomorrow')][n + 1]
  return n > 0 ? t(`in ${n}d`, `in ${n}d`) : t(`${-n}d ago`, `${-n}d ago`)
}

export type QueueStatus = 'queued' | 'done' | 'skipped' | 'suspended'
export function queueStatusLabel(status: QueueStatus, t: Translate) {
  return { queued: t('In queue', 'In queue'), done: t('Done today', 'Done today'),
    skipped: t('Skipped today', 'Skipped today'), suspended: t('Suspended', 'Suspended') }[status]
}

export class AddProblemError extends Error {
  constructor(readonly kind: 'unknown-slug' | 'name-conflict', readonly value: string) { super(kind) }
}

export function errorText(error: unknown, t: Translate) {
  if (error instanceof AddProblemError) {
    return error.kind === 'unknown-slug'
      ? t('No LeetCode problem found for ' + error.value + '. Check the link.', 'No LeetCode problem found for ' + error.value + '. Check the link.')
      : t('Check the existing note ' + error.value + ' or choose another title.', 'Check the existing note ' + error.value + ' or choose another title.')
  }
  const message = error instanceof Error ? error.message : String(error)
  const translations: Record<string, string> = {
    'Unsupported practice log format': 'Unsupported practice log format. Check the log property in the note, keep existing entries, and use text or list format.',
    'Multiple notes claim this problem': 'Multiple notes claim this problem. Check for duplicates or conflicting problem IDs.',
    'Source and problem ID disagree': 'Source link and note problem ID disagree.',
    'no valid problem_id': 'Missing valid problem_id.',
    'no title': 'Missing title.',
    'Invalid problem properties': 'Could not read problem properties from this note.',
    'Problem identity changed': 'Problem identity changed. Please select the problem again.',
    'This rating changed or cannot be identified. Check the practice log.': 'This rating changed or cannot be identified. Check the practice log.',
    'Enter a LeetCode or FastPrep problem link': 'Enter a LeetCode or FastPrep problem link.',
    'Use a public problem link': 'Use a public problem link.',
    'Use a LeetCode or FastPrep problem link': 'Use a LeetCode or FastPrep problem link.',
    'Enter the title for a new FastPrep problem': 'Enter the title for a new FastPrep problem.',
    'LeetCode could not be reached for the problem number. Try again in a moment.': 'LeetCode could not be reached for the problem number. Try again in a moment.',
  }
  return t(message, translations[message] ?? message)
}
