import { expect, it } from 'vitest'
import { buffet, decideCatering } from './catering'

it('C1: the buffet earns $166 and uses exactly $380 of available funds on day 2', () => {
  const order = decideCatering(buffet)
  expect(order.fits).toBe(true)
  expect(order.verdict).toMatchObject({ costCents: 83400, profitCents: 16600, marginPercent: 16.6 })
  expect(order.cash.timeline).toMatchObject({
    requiredCents: 38000, lowest: { day: 2 },
    events: [
      { day: 0, cents: 40000 },
      { day: 1, cents: -48000 },
      { day: 2, cents: -30000 },
      { day: 4, cents: 60000 },
    ],
  })
})

it.each([
  [{ capacity: 59 }, 'portions'],
  [{ usableHours: 9 }, 'kitchen'],
  [{ ingredientDays: 4 }, 'timing'],
  [{ prepDays: 3 }, 'timing'],
  [{ ingredientDays: 3, prepDays: 0 }, 'kitchen'],
  [{ offerCents: 98117 }, 'money'],
] as const)('rejects %o with a failed %s check', (change, name) => {
  const result = decideCatering({ ...buffet, ...change })
  expect(result.fits).toBe(false)
  expect(result.verdict.checks).toContainEqual(expect.objectContaining({ name, pass: false }))
})

it('keeps unknown hours separate from a known shortage and skips zero work', () => {
  const order = { ...buffet, usableHours: null, prepDays: 2 }
  expect(decideCatering(order).fits).toBeNull()
  expect(decideCatering({ ...order, capacity: 59 }).fits).toBe(false)
  expect(decideCatering({ ...order, usableHours: 10 }).fits).toBe(true)
  expect(decideCatering({ ...order, kitchenHours: 0, prepDays: 0, eventDay: 1 }).fits).toBe(true)
})

it('quotes at the exact floor and rounds wages before allocating overhead', () => {
  const quote = decideCatering({ ...buffet, offerCents: null })
  expect(quote.verdict).toMatchObject({ minimumOfferCents: 98118, suggestedQuoteCents: 98200, profitCents: 14800 })
  expect(decideCatering({ ...buffet, offerCents: 98118 }).fits).toBe(true)
  const half = decideCatering({ ...buffet, kitchenHours: 0.5, rateCents: 49 })
  expect(half.plan.cost).toMatchObject({ labourCents: 25, overheadCents: 5 })
})

it('C1: a one-cent shortfall fails, unknown funds or payment dates cannot pass', () => {
  const short = decideCatering({ ...buffet, funds: 37999 })
  expect(short.fits).toBe(false)
  expect(short.cash.shortageCents).toBe(1)
  expect(decideCatering({ ...buffet, funds: null }).fits).toBeNull()
  const missing = decideCatering({ ...buffet, terms: { ...buffet.terms, ingredientDay: null } })
  expect(missing.fits).toBeNull()
  expect(missing.cash.timeline).toBeNull()
})

it.each([
  { portions: 0 }, { portions: 1.5 }, { capacity: 0.2 }, { ingredientDays: -1 }, { prepDays: 1.5 },
  { eventDay: 1.1 }, { usableHours: -1 }, { kitchenHours: NaN }, { ingredientCents: Number.MAX_SAFE_INTEGER },
  { templateId: 'media-console' }, { templateVersion: 2 }, { schemaVersion: 0 },
])('rejects invalid catering inputs %o', change => {
  expect(() => decideCatering({ ...buffet, ...change })).toThrow(RangeError)
})

it('keeps billed ingredients, payroll and explicit overhead separate from allocated overhead', () => {
  const terms = { ...buffet.terms, deposit: { percent: 40 }, overhead: { cents: 5400, day: 1 } }
  const result = decideCatering({ ...buffet, terms })
  expect(result.verdict).toMatchObject({ costCents: 83400, profitCents: 16600 })
  expect(result.cash.timeline?.requiredCents).toBe(43400)
  expect(result.fits).toBe(false)
})

it('a zero-day allowance still needs a day between ingredient arrival and the event for kitchen work', () => {
  const sameDay = { ...buffet, prepDays: 0, eventDay: 1 }
  const order = decideCatering(sameDay)
  expect(order.fits).toBe(false)
  expect(order.verdict.checks.find(check => check.name === 'timing')).toMatchObject({ need: '2', pass: false })
  expect(decideCatering({ ...sameDay, kitchenHours: 0 }).fits).toBe(true)
  expect(decideCatering({ ...sameDay, eventDay: 2 }).fits).toBe(true)
})
