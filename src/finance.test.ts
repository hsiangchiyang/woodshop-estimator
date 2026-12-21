import { expect, test } from 'vitest'
import { evaluateFinancials } from './finance'

// A data-only contract probe. No shop, job, field names, units or template functions.
const lines = {
  costs: [{ id: 'a', cents: 300 }, { id: 'b', cents: 101 }],
  obligations: [{ id: 'x', cents: 300, day: 1 }],
  deliveryDay: 3,
}
const terms = { offerCents: null, marginFloorPercent: 20, deposit: { percent: 25 }, depositDay: 0, balanceDelay: 1 }

test.each([
  [true, true, 150, true],
  [true, true, 149, false],
  [true, null, 150, null],
  [false, null, null, false],
] as const)('combine unnamed outcomes %s, %s with %s cents available', (first, second, funds, fits) => {
  const checks = [{ pass: first }, { pass: second }]
  const result = evaluateFinancials({ ...lines, checks }, terms, funds)
  expect(result).toMatchObject({
    fits,
    verdict: {
      costCents: 401, profitCents: 199, minimumOfferCents: 502, suggestedQuoteCents: 600,
      checks: [...checks, { name: 'money', pass: true }],
    },
    cash: { timeline: { requiredCents: 150, events: [
      { id: 'deposit', day: 0, cents: 150 },
      { id: 'x', day: 1, cents: -300 },
      { id: 'balance', day: 4, cents: 450 },
    ] } },
  })
})

test('an undated prepayment uses the supplied obligation and candidate days', () => {
  const facts = {
    ...lines, obligations: [{ id: 'x', cents: 300, day: null }], checks: [{ pass: null }],
    prepayment: { id: 'x', days: [0, 1] },
  }
  expect(evaluateFinancials(facts, terms, 149)).toMatchObject({
    fits: false, noDay: false, cash: { timeline: null, shortageCents: 1, lowerBound: {
      candidates: [{ day: 0, requiredCents: 300 }, { day: 1, requiredCents: 150 }],
    } },
  })
})

test('an undated expense cannot become an early receipt based on its identifier', () => {
  const trade = {
    ...lines, checks: [{ pass: true }],
    obligations: [{ id: 'balance', cents: 300, day: null }],
  }
  const result = evaluateFinancials(trade, terms, 0)
  expect(result.cash.lowerBound?.dated.events.map(event => event.cents)).toEqual([150, 450])
  expect(result.fits).toBeNull()
})
