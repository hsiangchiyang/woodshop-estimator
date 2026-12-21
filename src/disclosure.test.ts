import { buffet, decideCatering } from './catering'
import { expect, test } from 'vitest'
import { checkOutcomes, tradeTopics } from './disclosure'
import { confirmedEstimate } from './confirmedFixture'
import { seededJob, seededShop } from './seed'

const privateNotes = [
  'Contact: Jane M.J.\nCatering, 555-0147', 'Catering? No thanks—build an oak desk',
  'Build an oak desk\nNo catering, walnut cabinet', 'Sam Birch, walnut cabinet, $300 deposit',
  'sam@catering.example', '123 Catering Hill Rd#2', 'PO # Catering', '20k', '$45/bf',
  '15%', '300 linear feet', 'Sixty boxed lunch orders', '４５ guests', 'Catering: short notice',
  'Build 1 oak desk, 1 boxed lunch', 'Catering', 'Oak desk', 'Boxed lunch', 'Buffet table',
]

test.each<[string, string[]]>([
  ['media-console', ['furniture']],
  ['boxed-lunches', ['food']],
  ['buffet-table', ['ambiguous']],
  ['mixed-request', ['furniture', 'food']],
  ['plumbing', []],
  ['', []],
])('P1 fixed demo input %j has exactly the approved categories', (id, expected) => {
  expect(tradeTopics(id)).toStrictEqual(expected)
})

test('P1 unknown identifiers and free text never generate trade topics', () => {
  for (const value of [...privateNotes, 'unknown', 'constructor', '__proto__', 'media-console, catering']) {
    expect(tradeTopics(value), value).toStrictEqual([])
  }
})

const checks = confirmedEstimate(seededShop, seededJob).checks
const seed = {
  benchKnown: true, benchFits: true,
  boothKnown: true, boothFits: false,
  timingKnown: true, timingFits: false,
  marginKnown: true, marginMet: false,
  fundingKnown: true, fundingCovered: true,
}

test('P1 ignores order, reasons, private fields and literal status text', () => {
  for (const description of privateNotes) {
    const detailed = checks.map(check => ({ ...check, reason: description, description })).reverse()
    expect(checkOutcomes(detailed, true, false)).toStrictEqual(seed)
  }
  expect(checkOutcomes(checks, null, true)).toStrictEqual({
    benchKnown: true, benchFits: true, boothKnown: true, boothFits: false,
    timingKnown: true, timingFits: false, marginKnown: true, marginMet: false, fundingKnown: false,
  })
})

test('P1 each of the five checks has only a known flag and, when known, its outcome', () => {
  const fields = [
    ['benchKnown', 'benchFits'], ['boothKnown', 'boothFits'], ['timingKnown', 'timingFits'],
    ['marginKnown', 'marginMet'], ['fundingKnown', 'fundingCovered'],
  ]
  const states = [true, false, null]
  for (let i = 0; i < 3 ** fields.length; i++) {
    const expected: Record<string, boolean> = {}
    const passes = fields.map(([known, outcome], index) => {
      const pass = states[Math.floor(i / 3 ** index) % 3]
      expected[known] = pass !== null
      if (pass !== null) expected[outcome] = pass
      return pass
    })
    const current = checks.map((check, index) => ({ ...check, pass: passes[index] }))
    expect(checkOutcomes(current, passes[4], false)).toStrictEqual(expected)
  }
})

test('no on-time prepayment day means timing fails even with unknown shipment timing', () => {
  expect(checkOutcomes([], null, true)).toStrictEqual({
    benchKnown: false, boothKnown: false, timingKnown: true, timingFits: false,
    marginKnown: false, fundingKnown: false,
  })
})

test.each(['bench', 'booth'] as const)('skipping the %s passes without inventing capacity', name => {
  const job = { ...seededJob, deliveryWeeks: 4 as const, offerCents: 1_966_000, [name + 'Hours']: 0 }
  const estimate = confirmedEstimate(seededShop, job)
  expect(estimate.checks.find(check => check.name === name)).toMatchObject({ have: null, pass: true })
  expect(checkOutcomes(estimate.checks, true, false)).toStrictEqual({
    ...seed, boothFits: true, timingFits: true, marginMet: true,
  })
})

test('catering exposes only service, kitchen, timing, margin and funding booleans', () => {
  const order = decideCatering({ ...buffet, capacity: 59, usableHours: 9, prepDays: 3, offerCents: 90000, funds: null })
  const checks = order.verdict.checks.map(check => ({ ...check, reason: 'Private event details' })).reverse()
  expect(checkOutcomes(checks, order.cash.pass, order.noDay)).toStrictEqual({
    portionsKnown: true, portionsFit: false, kitchenKnown: true, kitchenFits: false,
    timingKnown: true, timingFits: false, marginKnown: true, marginMet: false, fundingKnown: false,
  })
})
