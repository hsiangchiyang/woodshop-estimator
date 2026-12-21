import { decide, type Decision, type Estimate } from './decision'
import { splitPrice, type Receipts } from './receipts'
import type { Availability } from './schedule'
import type { Job, Shop } from './types'

type Row = NonNullable<Estimate['cash']['timeline']>['events'][number]

interface DepositCheck {
  before?: Row
  after?: Row
  overPrice?: boolean
  moved?: Estimate
  proposal: {
    day: number
    totalCents: number
    increaseCents: number
    dueCents: number
    result: Estimate
  } | null
}

type Trial = (offerCents: number | null, terms: Partial<Receipts>) => Estimate

function depositCheck(current: Estimate, trial: Trial): DepositCheck {
  const { plan: { terms, priceCents, balanceDay }, cash } = current
  const { timeline, availableCents: funds } = cash
  const { depositDay } = terms
  const offer = current.plan.priceProjected ? null : priceCents
  const check: DepositCheck = { proposal: null }
  if (!timeline || funds === null || cash.pass || depositDay === null) return check

  // A bill on either receipt day leaves before the receipt. Only deficits
  // between receipts can shrink when more of the same price is paid upfront.
  for (const row of timeline.events) {
    if (row.cents >= 0 || row.balanceCents >= -funds) continue
    // Keep any day-zero conflict visible even if later bills cost more.
    if (row.day <= depositDay && (row.day === 0 || check.before?.day !== 0)) check.before = row
    if (balanceDay !== null && row.day > balanceDay) check.after = row
  }
  if (check.after) return check

  let day = depositDay
  if (check.before) {
    if (check.before.day === 0) return check
    day = 0
    check.moved = trial(offer, { depositDay: day })
  }

  // With both fixed intervals covered, the remaining peak gap is exactly
  // the increase needed. Check the cap before adding even a single cent.
  const increaseCents = (check.moved ?? current).cash.shortageCents
  if (increaseCents === null) return check
  const { depositCents, balanceCents } = splitPrice(priceCents, terms.deposit)
  if (increaseCents > balanceCents) {
    check.overPrice = true
    return check
  }

  const totalCents = depositCents + increaseCents
  const result = trial(offer, { depositDay: day, deposit: { cents: totalCents } })
  if (result.cash.pass) check.proposal = { day, totalCents, increaseCents, dueCents: priceCents - totalCents, result }
  return check
}

export function negotiate(shop: Shop, job: Job, hours: Availability, current: Decision) {
  return compareTerms(current, (offerCents, terms) =>
    decide(shop, { ...job, offerCents }, { ...current.plan.terms, ...terms }, current.cash.availableCents, hours))
}

export function compareTerms(current: Estimate, trial: Trial) {
  const { plan } = current
  const priceTrial = !plan.priceProvisional && plan.priceCents < plan.minimumOfferCents
    ? trial(plan.minimumOfferCents, {})
    : null
  return { priceTrial, deposit: depositCheck(current, trial) }
}
