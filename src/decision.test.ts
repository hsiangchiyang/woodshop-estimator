import { expect, test } from 'vitest'
import { seededJob, seededShop } from './seed'
import { walnutOrder } from './payments'
import { decide } from './decision'

const job = { ...seededJob, deliveryWeeks: 4 as const, offerCents: 1_966_000 }
const terms = {
  deposit: { percent: 40 }, depositDay: 0, balanceDelay: 7,
  walnut: walnutOrder(seededShop, job, 'prepayment'),
  otherMaterialsDay: 1, payrollDay: 21,
}

test('F8 $4,024 covers dated bills but no on-time prepayment', () => {
  const result = decide(seededShop, job, terms, 402_400)
  expect(result.fits).toBe(false)
  expect(result.cash.shortageCents).toBe(268_800)
  expect(result.cash.timeline).toBeNull()
  expect(result.cash.lowerBound?.dated.requiredCents).toBe(402_400)
  expect(result.plan.shipment.arrivalDay).toBeNull()
})

test.each([[400_000, 271_200, false], [671_199, 1, false], [671_200, 0, null]] as const)(
  'F8 minimum on-time shortage with %i cents', (available, gap, fits) => {
    const result = decide(seededShop, job, terms, available)
    expect(result.cash.shortageCents).toBe(gap)
    expect(result.fits).toBe(fits)
    expect(result.cash.lowerBound?.candidates).toEqual(
      [0, 1, 2, 3, 4, 5, 6].map(day => ({ day, requiredCents: 671_200 })),
    )
  },
)

test('F8 days through the deposit need more than the remaining days', () => {
  const result = decide(seededShop, job, { ...terms, depositDay: 2 }, 671_200)
  expect(result.fits).toBeNull()
  expect(result.cash.lowerBound?.candidates.map(c => c.requiredCents))
    .toEqual([753_600, 753_600, 753_600, 671_200, 671_200, 671_200, 671_200])
})

test.each([
  [21, 96, 32, -1], [20, 96, 32, 0], [27, 0, 32, 0], [28, 0, 32, -1], [0, 0, 0, 28],
])('prepay with %i transit days and %i bench / %i booth hours', (importLeadDays, benchHours, boothHours, lastDay) => {
  const shop = { ...seededShop, importLeadDays }
  const work = { ...job, buildFinishDays: 0, benchHours, boothHours }
  const result = decide(shop, work, terms, null)
  expect(result.cash.lowerBound?.candidates.map(c => c.day))
    .toEqual(Array.from({ length: lastDay + 1 }, (_, i) => i))
  expect(result.fits).toBe(lastDay < 0 ? false : null)
})

// W7–W10 exercise edits in schedule.browser.ts and validity.browser.ts.
// W11 and F1–F8 also exercise the payment fields in cash.browser.ts.
test.each([
  // Case, weeks, offer, profit, peak funding, booth, timing, margin, decision
  ['W1', 3, 1_500_000, -170_720, 857_600, false, false, false, false],
  ['W2', 3, 1_966_000, 295_280, 671_200, false, false, true, false],
  ['W3', 4, 1_500_000, -170_720, 857_600, true, true, false, false],
  ['W4', 4, 1_966_000, 295_280, 671_200, true, true, true, true],
  ['W5', 4, null, 294_880, 671_360, true, true, true, true],
  ['W6', 4, 1_700_000, 29_280, 777_600, true, true, false, false],
  ['W6', 4, 1_965_552, 294_832, 671_379, true, true, false, false],
  ['W6', 4, 1_965_553, 294_833, 671_379, true, true, true, true],
] as const)('%s with %i weeks and %s cents', (_, deliveryWeeks, offerCents, profitCents, requiredCents, booth, timing, margin, fits) => {
  const work = { ...job, deliveryWeeks, offerCents }
  const credit = { ...terms, walnut: walnutOrder(seededShop, work, 'credit', { paymentDay: 1 }) }
  const { key } = decide(seededShop, work, credit, 900_000).schedule
  const hours = { key, bench: 120, booth: deliveryWeeks === 3 ? 27 : 44, inOrder: true }
  expect(decide(seededShop, work, credit, 900_000, hours)).toMatchObject({
    fits,
    plan: { priceProjected: offerCents === null, shipment: { arrivalDay: 12 } },
    cash: { pass: true, timeline: { requiredCents, lowest: { day: 21 } } },
    verdict: {
      costCents: 1_670_720, profitCents, minimumOfferCents: 1_965_553, suggestedQuoteCents: 1_965_600,
      checks: [
        { name: 'bench', pass: true }, { name: 'booth', pass: booth },
        { name: 'walnut', pass: timing }, { name: 'money', pass: margin },
      ],
    },
  })
})
