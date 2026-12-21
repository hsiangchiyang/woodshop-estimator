import { funding } from './funding'
import { decimal, dollars, floorText } from './money'
import { cashPlan, whole, type Bills, type Receipts } from './receipts'

type Outcome = { pass: boolean | null }
type CostLines = readonly { id: string, cents: number }[]

export interface TradeFacts<Id extends string, Check extends Outcome> extends Bills<Id> {
  costs: CostLines
  checks: readonly Check[]
  provisional?: { reason: string, maxQuoteCents: number }
}

interface PriceTerms {
  offerCents: number | null
  marginFloorPercent: number | string
}

export function marginCoverage(floor: number | string) {
  const target = decimal(floor)
  if (!target) throw new RangeError()
  const { units, scale } = target
  const coverage = 100n * scale - units
  if (units < 0n || coverage <= 0n) throw new RangeError()
  return { coverage, scale }
}

export function prices(costCents: number, floor: number | string) {
  if (!Number.isSafeInteger(costCents) || costCents < 0) throw new RangeError()
  const { coverage, scale } = marginCoverage(floor)

  // Round up the exact threshold to cents first, then to whole dollars.
  // A zero-cost job keeps its $0 calculation but needs a positive offer.
  const cents = (BigInt(costCents) * 100n * scale + coverage - 1n) / coverage
  const quote = (cents + 99n) / 100n * 100n
  const minimum = cents || 1n
  if (minimum > Number.MAX_SAFE_INTEGER || quote > Number.MAX_SAFE_INTEGER) throw new RangeError()
  return { minimumOfferCents: Number(minimum), suggestedQuoteCents: Number(quote) }
}

function moneyCheck(have: number, need: number, profit: number, floor: number | string, projected: boolean) {
  const pass = have >= need
  const target = `${floorText(floor)} margin floor`
  let reason = pass ? `Meets the ${target}.` : `Below the ${target}. Increase the price by ${dollars(need - have)}.`
  if (have === 0) reason = `Enter a positive price of at least ${dollars(need)} for the ${target}.`
  if (projected && have > 0) reason = `The ${dollars(have)} quote meets the ${target}.`
  else if (profit < 0) reason = `Offer is ${dollars(-profit)} under cost. ${reason}`
  else if (profit === 0 && have > 0) reason = `Break-even. ${reason}`
  return { name: 'money' as const, have, need, pass, reason }
}

function combine(passes: (boolean | null)[]) {
  return passes.includes(false) ? false : passes.includes(null) ? null : true
}

export function priceVerdict<Check extends Outcome>(
  costs: CostLines, operations: readonly Check[], terms: PriceTerms, provisionalReason?: string,
) {
  const costCents = costs.reduce((total, line) => total + whole(line.cents), 0)
  const { minimumOfferCents, suggestedQuoteCents } = prices(costCents, terms.marginFloorPercent)
  const projected = terms.offerCents === null
  const price = terms.offerCents === null ? suggestedQuoteCents : whole(terms.offerCents)
  const profitCents = price - costCents
  const marginPercent = price === 0 ? null : 100 * profitCents / price
  const money = moneyCheck(price, minimumOfferCents, profitCents, terms.marginFloorPercent, projected)
  const checks = [...operations, provisionalReason !== undefined && (projected || money.pass)
    ? { ...money, pass: null, reason: provisionalReason } : money]
  return {
    checks, costCents, suggestedQuoteCents, minimumOfferCents, profitCents, marginPercent,
    fits: combine(checks.map(check => check.pass)),
  }
}

export function financialPlan<Id extends string, Check extends Outcome>(
  trade: TradeFacts<Id, Check>, terms: PriceTerms & Receipts,
) {
  const verdict = priceVerdict(trade.costs, trade.checks, terms, trade.provisional?.reason)
  const { minimumOfferCents, suggestedQuoteCents } = verdict
  const priceCents = terms.offerCents ?? suggestedQuoteCents
  const priceProjected = terms.offerCents === null
  const payments = cashPlan(trade, terms, {
    priceCents, priceProjected, priceProvisional: !!trade.provisional,
    maxPriceCents: priceProjected && trade.provisional ? trade.provisional.maxQuoteCents : priceCents,
  })
  return { plan: { ...payments, minimumOfferCents, suggestedQuoteCents }, verdict }
}

export function evaluateFinancials<Id extends string, Check extends Outcome>(
  trade: TradeFacts<Id, Check>, terms: PriceTerms & Receipts, funds: number | null,
) {
  const { plan, verdict } = financialPlan(trade, terms)
  const cash = funding(plan, funds, trade.prepayment?.days)
  const noDay = trade.prepayment?.days.length === 0
  const fits = combine([verdict.fits, cash.pass, !noDay])
  return { plan, cash, verdict, fits, noDay }
}
