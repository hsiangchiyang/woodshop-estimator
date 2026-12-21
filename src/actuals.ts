import { lineCost, percentText, quantity } from './money'
import { whole } from './receipts'

export const provisionalReason = 'walnut charge unconfirmed when estimated'

interface Original {
  provisional: boolean
  costCents: number
  costs: { id: string, cents: number }[]
}

export interface Actual {
  version: 1
  completionDate: string | null
  scopeChanged: boolean | null
  costs: { id: string, cents: number | null }[]
}

// Use calendar dates as entered, without converting local midnight to another day.
export function validDate(date: string) {
  return typeof date === 'string' && /^\d{4}-\d\d-\d\d$/.test(date) && !date.startsWith('0000') &&
    Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date
}

// Compare calendar dates on the owner's device, even when UTC is already tomorrow.
export function localDay() {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

export function futureCompletion(date: string | null, today = localDay()) {
  return date !== null && date > today
}

// Both supported templates allocate 18% of rounded labour. Cash payments
// against the allocation are never additional costs.
export function actualCosts(original: Original, completionDate: string | null, scopeChanged: boolean | null,
  amounts: Record<string, number | null>): Actual {
  if (completionDate !== null && !validDate(completionDate)) throw new RangeError()
  if (scopeChanged !== null && typeof scopeChanged !== 'boolean') throw new RangeError()
  const overhead = amounts.labour == null ? null : lineCost(quantity(18), whole(amounts.labour), 100n)
  const costs = original.costs.map(({ id }) => ({ id, cents: id === 'overhead' ? overhead : amounts[id] ?? null }))
  whole(costs.reduce((sum, { cents }) => sum + (cents === null ? 0 : whole(cents)), 0))
  return { version: 1, completionDate, scopeChanged, costs }
}

export function compareActual(original: Original, actual: Actual, today = localDay()) {
  const { completionDate, scopeChanged, costs } = actual
  const amounts = Object.fromEntries(costs.map(({ id, cents }) => [id, cents]))
  const expected = actualCosts(original, completionDate, scopeChanged, amounts)
  if (actual.version !== expected.version || Object.keys(actual).length !== 4 ||
      costs.length !== expected.costs.length || expected.costs.some(({ id, cents }, index) =>
        costs[index].id !== id || costs[index].cents !== cents || Object.keys(costs[index]).length !== 2)) {
    throw new RangeError()
  }

  const exclusions = []
  const future = futureCompletion(completionDate, today)
  if (!completionDate) exclusions.push('unfinished work')
  if (future) exclusions.push('future completion date')
  if (scopeChanged === null) exclusions.push('scope unconfirmed')
  if (scopeChanged) exclusions.push('scope changed')
  const missing = costs.some(line => line.cents === null)
  if (missing) exclusions.push('missing costs')
  if (original.provisional) exclusions.push(provisionalReason)
  if (!original.costCents) exclusions.push('zero estimate')
  if (!completionDate || future || missing) return { exclusions, total: null, difference: null, percent: null }

  const total = costs.reduce((sum, line) => sum + line.cents!, 0)
  const difference = total - original.costCents
  const percent = original.costCents ? percentText(BigInt(difference) * 100n, BigInt(original.costCents)) : null
  return { exclusions, total, difference, percent }
}
