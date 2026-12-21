import { splitPrice, type CashEvent, type CashPlan } from './receipts'

type FundingEvent<Id extends string> = CashEvent<Id> & { maxCoveredCents?: number }

function balances<Id extends string>(events: readonly FundingEvent<Id>[]) {
  let netCents = 0
  let lowest: { id: 'opening' | CashEvent<Id>['id'], day: number, balanceCents: number } = {
    id: 'opening', day: 0, balanceCents: 0,
  }
  const rows = events.map(event => {
    netCents += event.cents
    const balanceCents = netCents + (event.maxCoveredCents ?? 0)
    if (!Number.isSafeInteger(event.cents) || !Number.isSafeInteger(netCents) || !Number.isSafeInteger(balanceCents)) {
      throw new RangeError('Cash amounts and balances must be safe whole cents.')
    }
    if (balanceCents < lowest.balanceCents) lowest = { id: event.id, day: event.day, balanceCents }
    return { ...event, balanceCents }
  })
  return { events: rows, lowest, requiredCents: Math.abs(lowest.balanceCents) }
}

function byDay(a: CashEvent<string>, b: CashEvent<string>) {
  return a.day - b.day
}

// The supplier charge can raise the quote. Bound how much of the bills to
// date could be covered, without inventing receipts for the payment plan.
function provisionalBills<Id extends string>(plan: CashPlan<Id>) {
  const { depositCents } = splitPrice(plan.maxPriceCents, plan.terms.deposit)
  const depositDay = plan.terms.depositDay ?? 0
  const balanceDay = plan.balanceDay ?? plan.deliveryDay
  let billedCents = 0
  return plan.events.filter(e => e.cents < 0).map(bill => {
    billedCents -= bill.cents
    // Receipts can cover only bills on later days.
    const limit = bill.day > balanceDay ? plan.maxPriceCents : bill.day > depositDay ? depositCents : 0
    return { ...bill, maxCoveredCents: Math.min(billedCents, limit) }
  })
}

function optimisticEvents<Id extends string>(plan: CashPlan<Id>) {
  if (plan.priceProvisional && plan.priceProjected) return provisionalBills(plan)

  const events = [...plan.events]
  // Stable sort keeps each day's bills before these earliest possible receipts.
  for (const line of plan.undated) {
    if (line.cents < 0) continue
    if (line.id === 'deposit') events.push({ ...line, day: 0 })
    if (line.id === 'balance') events.push({ ...line, day: plan.deliveryDay })
  }
  return events.sort(byDay)
}

function prepaymentNeeds<Id extends string>(plan: CashPlan<Id>, events: readonly CashEvent<Id>[], days: readonly number[]) {
  const bill = plan.undated.find(line => line.cents < 0 && line.id === plan.prepaymentId)
  if (!bill) return []

  return days.map(day => {
    if (!Number.isSafeInteger(day) || day < 0 || day > plan.deliveryDay) {
      throw new RangeError('Expected a whole prepayment day from acceptance through delivery.')
    }
    // The prepayment is the first payment on its day, even if the deposit clears that day.
    const trial = [{ ...bill, day }, ...events].sort(byDay)
    return { day, requiredCents: balances(trial).requiredCents }
  })
}

// The caller supplies candidate days. No delivery decision or selected date here.
export function funding<Id extends string>(plan: CashPlan<Id>, availableCents: number | null, candidateDays: readonly number[] = []) {
  if (availableCents !== null && (!Number.isSafeInteger(availableCents) || availableCents < 0)) {
    throw new RangeError('Expected nonnegative whole cents for available funds.')
  }

  const events = plan.cashComplete ? plan.events : optimisticEvents(plan)
  const dated = balances(events)
  const candidates = prepaymentNeeds(plan, events, candidateDays)
  const requiredCents = candidates.length
    ? Math.min(...candidates.map(candidate => candidate.requiredCents))
    : dated.requiredCents
  const shortageCents = availableCents === null ? null : Math.max(0, requiredCents - availableCents)
  // A lower bound can disprove affordability but cannot establish it.
  const pass = shortageCents !== null && shortageCents > 0 ? false
    : plan.cashComplete && availableCents !== null ? true : null
  return {
    availableCents, shortageCents, pass,
    timeline: plan.cashComplete ? dated : null,
    lowerBound: plan.cashComplete ? null : { dated, candidates, requiredCents },
  }
}
