import { decimal } from './money'

type Deposit = { cents: number, percent?: never } | { percent: number | string, cents?: never }
export type Day = number | null

export interface Receipts {
  deposit: Deposit
  depositDay: Day
  balanceDelay: Day
}

interface CashLine<Id extends string> {
  id: Id | 'deposit' | 'balance'
  cents: number
}

export interface CashEvent<Id extends string> extends CashLine<Id> {
  day: number
}

export function whole(value: number) {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError('Expected a nonnegative safe integer.')
  return value
}

export class PaymentError extends RangeError {
  constructor(readonly field: string, message: string) {
    super(message)
  }
}

export function plusDays(day: Day, delay: number, field: string) {
  if (day === null) return null
  const total = whole(day) + delay
  if (!Number.isSafeInteger(total)) {
    throw new PaymentError(field, 'The resulting day is outside the supported range. Enter an earlier date.')
  }
  return total
}

export function splitPrice(priceCents: number, deposit: Deposit) {
  whole(priceCents)
  if (('cents' in deposit) === ('percent' in deposit)) throw new RangeError('Choose one deposit mode.')
  let depositCents: number
  if (deposit.cents !== undefined) {
    depositCents = whole(deposit.cents)
    if (depositCents > priceCents) throw new PaymentError('deposit', 'Deposit cannot exceed the offer or quote.')
  } else {
    const rate = decimal(deposit.percent)
    if (!rate || rate.units < 0n || rate.units > 100n * rate.scale) throw new RangeError('Invalid deposit percentage.')
    const divisor = 100n * rate.scale
    depositCents = Number((BigInt(priceCents) * rate.units + divisor / 2n) / divisor)
  }
  return { depositCents, balanceCents: priceCents - depositCents }
}

export interface Bills<Id extends string> {
  deliveryDay: number
  obligations: readonly { id: Id, cents: number, day: Day }[]
  prepayment?: { id: Id, days: readonly number[] }
}

interface Price {
  priceCents: number
  priceProjected: boolean
  priceProvisional: boolean
  maxPriceCents: number
}

export function cashPlan<Id extends string>(bills: Bills<Id>, terms: Receipts, price: Price) {
  const { depositCents, balanceCents } = splitPrice(price.priceCents, terms.deposit)
  const deliveryDay = whole(bills.deliveryDay)
  if (terms.depositDay !== null && terms.depositDay > deliveryDay) throw new PaymentError('depositDay', 'Receive the deposit by delivery.')
  const balanceDay = plusDays(terms.balanceDelay, deliveryDay, 'balanceDelay')

  const events: CashEvent<Id>[] = []
  const undated: CashLine<Id>[] = []
  function add(id: CashLine<Id>['id'], day: Day, cents: number) {
    if (day !== null) whole(day)
    if (cents === 0) return
    if (day === null) undated.push({ id, cents })
    else events.push({ id, cents, day })
  }

  // Preserve the template's order within each day, with all payments first.
  let billed = 0
  for (const { id, cents, day } of bills.obligations) {
    billed = whole(billed + whole(cents))
    add(id, day, -cents)
  }
  add('deposit', terms.depositDay, depositCents)
  add('balance', balanceDay, balanceCents)
  events.sort((a, b) => a.day - b.day)

  return {
    terms, ...price,
    deliveryDay, balanceDay, events, undated, prepaymentId: bills.prepayment?.id,
    cashComplete: !price.priceProvisional && undated.length === 0,
  }
}

export type CashPlan<Id extends string> = ReturnType<typeof cashPlan<Id>>
