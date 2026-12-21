import { expect, test } from 'vitest'
import { decide } from './decision'
import { negotiate } from './negotiation'
import { walnutOrder, type PaymentTerms } from './payments'
import { seededJob, seededShop as shop } from './seed'

const job = { ...seededJob, deliveryWeeks: 4 as const, offerCents: 1_966_000 }
const terms: PaymentTerms = {
  deposit: { percent: 30 }, depositDay: 0, balanceDelay: 7,
  walnut: walnutOrder(shop, job, 'credit', { paymentDay: 1 }),
  otherMaterialsDay: 1, payrollDay: 21,
}
const hours = { key: decide(shop, job, terms, null).schedule.key, bench: 120, booth: 44, inOrder: true }

function compare(funds: number | null, changes: Partial<PaymentTerms> = {}, offerCents: number | null = job.offerCents) {
  const request = { ...job, offerCents }
  const current = decide(shop, request, { ...terms, ...changes }, funds, hours)
  return negotiate(shop, request, hours, current)
}

test.each([
  ['F3', 0, 800_000, 657_600, 67_800, 1_308_400],
  ['F4', 1, 700_000, 757_600, 167_800, 1_208_400],
] as const)('%s verifies a minimum deposit against every check and the last cent', (_, depositDay, funds, total, increase, due) => {
  const { deposit } = compare(funds, { depositDay })
  expect(deposit.proposal).toMatchObject({
    totalCents: total, increaseCents: increase, dueCents: due, day: 0,
    result: {
      fits: true, verdict: { profitCents: 295_280 },
      cash: { timeline: { requiredCents: funds, lowest: { day: 21 } } },
    },
  })
  expect(deposit.proposal?.result.cash.timeline?.events.at(-1)).toEqual({
    id: 'balance', day: 35, cents: due, balanceCents: 508_400,
  })
  const less = decide(shop, job, { ...terms, deposit: { cents: total - 1 } }, funds, hours)
  expect(less.cash.shortageCents).toBe(1)
  expect(less.fits).toBe(false)
})

test('F4 identifies the earlier deficit separately from the larger peak', () => {
  const { deposit } = compare(700_000, { depositDay: 1 })
  expect(deposit.before).toMatchObject({ day: 1, balanceCents: -753_600 })
  expect(deposit.moved?.cash.shortageCents).toBe(167_800)
})

test('moving the full deposit can be enough even without a residual date', () => {
  const { deposit } = compare(0, { depositDay: 1, deposit: { percent: 100 }, balanceDelay: null })
  expect(deposit.proposal).toMatchObject({ day: 0, totalCents: 1_966_000, increaseCents: 0, dueCents: 0, result: { fits: true } })
})

test('a day zero bill, an amount above price and a later deficit all rule out a deposit fix', () => {
  const early = compare(0, { otherMaterialsDay: 0 })
  expect(early.deposit.before).toMatchObject({ day: 0, balanceCents: -484_800 })
  expect(early.deposit.proposal).toBeNull()
  const capped = compare(0, {}, 1_457_599)
  expect(capped.deposit.overPrice).toBe(true)
  expect(capped.deposit.proposal).toBeNull()
  const late = compare(0, { payrollDay: 36 }, 1_400_000)
  expect(late.deposit.after).toMatchObject({ day: 36, balanceCents: -57_600 })
  expect(late.deposit.proposal).toBeNull()
})

test('a deposit can cover bills on the balance day, even at exactly the price', () => {
  const { deposit } = compare(0, { payrollDay: 35 }, 1_457_600)
  expect(deposit.proposal).toMatchObject({
    totalCents: 1_457_600, dueCents: 0, result: { fits: false, cash: { pass: true } },
  })
})

test('no advice for unknown funds, missing dates, provisional charges or covered cash', () => {
  expect(compare(null).deposit.proposal).toBeNull()
  expect(compare(0, { depositDay: null, deposit: { cents: 0 } }).deposit.proposal).toBeNull()
  expect(compare(0, { payrollDay: null }).deposit.proposal).toBeNull()
  expect(compare(0, { balanceDelay: null }).deposit.proposal).toBeNull()
  expect(compare(867_800).deposit.proposal).toBeNull()
  const unverified = { ...shop, importUnitCents: 0 }
  const lowOffer = { ...job, offerCents: 1_000_000 }
  const trial = negotiate(unverified, lowOffer, hours, decide(unverified, lowOffer, terms, 0))
  expect(trial.deposit.proposal).toBeNull()
  expect(trial.priceTrial).toBeNull()
})

test('reprice the percentage, preserve a fixed receipt and keep both trials independent', () => {
  const { priceTrial, deposit } = compare(800_000, {}, 1_500_000)
  expect(priceTrial?.plan.priceCents).toBe(1_965_553)
  expect(priceTrial?.cash.shortageCents).toBe(67_934)
  expect(priceTrial?.fits).toBe(false)
  expect(deposit.proposal?.result).toMatchObject({ plan: { priceCents: 1_500_000 }, fits: false })
  const fixed = compare(800_000, { deposit: { cents: 450_000 } }, 1_500_000)
  expect(fixed.priceTrial?.cash.shortageCents).toBe(207_600)
})
