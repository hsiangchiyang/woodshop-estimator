import { compareActual, localDay, type Actual } from './actuals'
import { prices } from './finance'
import { lineCost } from './money'
import { whole } from './receipts'
import { compatible, type Saved } from './snapshots'

type Stored = Saved & { actual?: Actual }

// The list and its sample share one local day, even if midnight falls between rows.
export function savedRows(list: readonly Stored[]) {
  const today = localDay()
  return list.map(entry => savedRow(entry, today))
}

function savedRow({ actual, ...record }: Stored, today: string) {
  const available = compatible(record)
  let comparison
  if (available && record.estimate && actual !== undefined) {
    try {
      comparison = compareActual(record.estimate, actual, today)
    } catch {
      comparison = null // An unreadable actual leaves the original available.
    }
  }
  return { record, actual, available, comparison }
}

type Identity = Pick<Saved, 'trade' | 'templateId' | 'templateVersion' | 'formulaVersion'>

export function recentJobs(current: Identity, rows: ReturnType<typeof savedRow>[]) {
  const jobs = []
  for (const { record, actual, comparison } of rows) {
    if (!record.estimate || !actual?.completionDate || comparison?.total == null || comparison.exclusions.length) continue
    if (record.trade !== current.trade || record.templateId !== current.templateId ||
        record.templateVersion !== current.templateVersion || record.formulaVersion !== current.formulaVersion) continue
    jobs.push({
      id: record.id, date: actual.completionDate, originalCents: record.estimate.costCents, actualCents: comparison.total,
    })
  }
  // Validated YYYY-MM-DD values sort in calendar order without a time zone conversion.
  return jobs.sort((a, b) => a.date === b.date ? a.id - b.id : a.date > b.date ? -1 : 1).slice(0, 10)
}

function factorText(units: bigint, scale: bigint) {
  const rounded = (units * 10000n + scale / 2n) / scale
  if (units && !rounded) return '<0.0001×'
  const digits = String(rounded % 10000n).padStart(4, '0').replace(/0+$/, '').padEnd(2, '0')
  const prefix = rounded * scale === units * 10000n ? '' : '≈ '
  return `${prefix}${rounded / 10000n}.${digits}×`
}

export function projection(sample: ReturnType<typeof recentJobs>, costCents: number, floor: number | string) {
  if (sample.length < 5) return null
  // Add fractions without rounding. Only ten denominators ever enter the product.
  let units = 0n
  let scale = 1n
  for (const { actualCents, originalCents } of sample) {
    units = units * BigInt(originalCents) + BigInt(actualCents) * scale
    scale *= BigInt(originalCents)
  }
  scale *= BigInt(sample.length)
  const factor = factorText(units, scale)
  let adjustedCents = null
  let quoteCents = null
  try {
    adjustedCents = lineCost({ units, scale }, whole(costCents))
    quoteCents = prices(adjustedCents, floor).suggestedQuoteCents
  } catch (error) {
    if (!(error instanceof RangeError)) throw error
    // Keep a representable cost visible even if the quote overflows.
  }
  return { factor, adjustedCents, quoteCents }
}
