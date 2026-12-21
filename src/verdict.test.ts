import { expect, test } from 'vitest'
import { seededJob, seededShop } from './seed'
import { calculateCost, evaluate } from './verdict'
import { confirmedEstimate } from './confirmedFixture'

const fourWeeks = { ...seededJob, deliveryWeeks: 4 as const, offerCents: 1_966_000 }

test('full stock lets the shop accept a three-week job even with a 60-day lead', () => {
  const shop = { ...seededShop, boothHoursFree3Weeks: 40, walnutOnHandBf: 80, importLeadDays: 60 }
  const verdict = confirmedEstimate(shop, { ...seededJob, offerCents: 1_966_000 })
  expect(verdict.checks.find(check => check.name === 'walnut')).toMatchObject({
    have: 21, need: 10, pass: true,
  })
  expect(verdict.fits).toBe(true)
})

test('3 weeks, $15,000 fails booth, walnut and money', () => {
  expect(confirmedEstimate(seededShop, seededJob)).toMatchObject({
    fits: false,
    costCents: 1_670_720,
    suggestedQuoteCents: 1_965_600,
    checks: [
      { name: 'bench', have: 120, need: 96, pass: true },
      { name: 'booth', have: 27, need: 32, pass: false, reason: expect.stringContaining('5 hours') },
      { name: 'walnut', have: 21, need: 22, pass: false },
      { name: 'money', have: 1_500_000, need: 1_965_553, pass: false, reason: expect.stringContaining('1,707.20') },
    ],
  })
})

test('4 weeks, $19,660 passes all four checks', () => {
  expect(confirmedEstimate(seededShop, fourWeeks)).toMatchObject({
    fits: true,
    checks: [
      { name: 'bench', have: 120, pass: true },
      { name: 'booth', have: 44, pass: true },
      { name: 'walnut', pass: true },
      { name: 'money', have: 1_966_000, pass: true },
    ],
  })
})

test('4 weeks, no offer passes with a $19,656 quote', () => {
  expect(confirmedEstimate(seededShop, { ...fourWeeks, offerCents: null })).toMatchObject({
    fits: true,
    suggestedQuoteCents: 1_965_600,
    checks: [
      { name: 'bench', pass: true },
      { name: 'booth', pass: true },
      { name: 'walnut', pass: true },
      { name: 'money', have: 1_965_600, pass: true, reason: expect.stringContaining('19,656') },
    ],
  })
})

test('the media console uses stock first and charges overhead on labour alone', () => {
  expect(calculateCost(seededShop, seededJob)).toEqual({
    stockBf: 24,
    stockCents: 86_400,
    importBf: 56,
    importCents: 268_800,
    otherMaterialsCents: 484_800,
    materialsCents: 840_000,
    labourCents: 704_000,
    overheadCents: 126_720,
    costCents: 1_670_720,
  })
})

test('40 free booth hours clear the three-week booth shortage', () => {
  const shop = { ...seededShop, boothHoursFree3Weeks: 40 }
  expect(confirmedEstimate(shop, seededJob).checks).toContainEqual(
    expect.objectContaining({ name: 'booth', have: 40, pass: true }),
  )
})

test('four-week jobs still depend on the three-week bench pool', () => {
  const shop = { ...seededShop, benchHoursFree3Weeks: 95 }
  expect(evaluate(shop, fourWeeks).fits).toBe(false)
})

test('a one-day lead clears only the walnut shortage on the original request', () => {
  const verdict = confirmedEstimate({ ...seededShop, importLeadDays: 1 }, seededJob)
  expect(verdict.checks).toMatchObject([
    { name: 'bench', pass: true },
    { name: 'booth', pass: false },
    { name: 'walnut', have: 21, need: 11, pass: true },
    { name: 'money', pass: false },
  ])
})

test.each([
  // weeks, stock, lead, required days, result
  [3, 24, 12, 22, 'Short by 1 day'],
  [4, 24, 12, 22, '6 days to spare'],
  [3, 79, 11, 21, 'Exact fit'],
  [3, 79, 12, 22, 'Short by 1 day'],
  [3, 80, 60, 10, '11 days to spare'],
  [3, 100, 60, 10, '11 days to spare'],
  [4, 24, 60, 70, 'Short by 42 days'],
  [3, 24, 0, 10, '11 days to spare'],
] as const)('%i weeks, %i bf on hand, %i days lead need %i days', (deliveryWeeks, walnutOnHandBf, importLeadDays, need, result) => {
  const shop = { ...seededShop, walnutOnHandBf, importLeadDays }
  const verdict = evaluate(shop, { ...seededJob, deliveryWeeks })
  const have = deliveryWeeks * 7
  expect(verdict.checks.find(check => check.name === 'walnut')).toMatchObject({
    have, need, pass: have >= need, reason: expect.stringContaining(result),
  })
})

test.each([
  [79.9, '0.1 bf'],
  [79.999, '0.001 bf'],
] as const)('a fractional shortfall at %f bf still requires the whole shipment wait', (walnutOnHandBf, quantity) => {
  const verdict = evaluate({ ...seededShop, walnutOnHandBf }, seededJob)
  expect(verdict.checks.find(check => check.name === 'walnut')).toMatchObject({
    need: 22, pass: false, reason: expect.stringContaining(quantity),
  })
})

test.each([
  [Number.MAX_SAFE_INTEGER - 10, 10, Number.MAX_SAFE_INTEGER, '9007199254740970'],
  [Number.MAX_SAFE_INTEGER, 10, '9007199254741001', '9007199254740980'],
  [Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, '18014398509481982', '18014398509481961'],
] as const)('calendar days stay exact for a %i-day lead and %i-day build', (importLeadDays, buildFinishDays, need, short) => {
  const verdict = evaluate({ ...seededShop, importLeadDays }, { ...seededJob, buildFinishDays })
  const walnut = verdict.checks.find(check => check.name === 'walnut')
  expect(walnut).toMatchObject({
    have: 21, need, pass: false, reason: expect.stringContaining(`Short by ${short} days`),
  })
  expect(JSON.parse(JSON.stringify(verdict))).toEqual(verdict)
})

test('full stock bypasses even the maximum import lead before adding build days', () => {
  const shop = { ...seededShop, walnutOnHandBf: 80, importLeadDays: Number.MAX_SAFE_INTEGER }
  const walnut = evaluate(shop, seededJob).checks.find(check => check.name === 'walnut')
  expect(walnut).toMatchObject({ have: 21, need: 10, pass: true })
})

test('a longer build alone can miss the deadline even without an import', () => {
  const shop = { ...seededShop, walnutOnHandBf: 80 }
  const walnut = (buildFinishDays: number) =>
    evaluate(shop, { ...seededJob, buildFinishDays }).checks.find(check => check.name === 'walnut')
  expect(walnut(21)).toMatchObject({ have: 21, need: 21, pass: true })
  expect(walnut(22)).toMatchObject({ have: 21, need: 22, pass: false })
})

test('a $60 labour rate changes both labour and overhead', () => {
  const shop = { ...seededShop, labourRateCents: 6_000 }
  expect(evaluate(shop, seededJob).costCents).toBe(1_746_240)
})

test.each([80, 100])('%i bf in stock eliminates imports and charges only the 80 bf used', walnutOnHandBf => {
  const shop = { ...seededShop, walnutOnHandBf }
  expect(calculateCost(shop, seededJob)).toMatchObject({ stockBf: 80, importBf: 0 })
  expect(evaluate(shop, seededJob).costCents).toBe(1_603_520)
})

test('edited job needs set the booth check and the cost', () => {
  const job = { ...fourWeeks, boothHours: 45, otherMaterialsCents: 484_900 }
  const verdict = confirmedEstimate(seededShop, job)
  expect(verdict.fits).toBe(false)
  expect(verdict.costCents).toBe(1_670_720 + 13 * 6_490 + 100)
})

test('4 weeks, $17,000 fails only the price check', () => {
  const verdict = confirmedEstimate(seededShop, { ...fourWeeks, offerCents: 1_700_000 })
  expect(verdict).toMatchObject({
    fits: false,
    checks: [
      { name: 'bench', pass: true },
      { name: 'booth', pass: true },
      { name: 'walnut', pass: true },
      { name: 'money', pass: false },
    ],
  })
})

test('at a 0% floor a positive offer needs to cover cost, to the cent', () => {
  const shop = { ...seededShop, marginFloorPercent: 0 }
  expect(confirmedEstimate(shop, { ...fourWeeks, offerCents: 1_670_719 }).fits).toBe(false)
  expect(confirmedEstimate(shop, { ...fourWeeks, offerCents: 1_670_720 }).fits).toBe(true)
})

test('a whole-dollar quote increases only when the floor would be missed', () => {
  const shop = { ...seededShop, marginFloorPercent: 20 }
  expect(evaluate(shop, seededJob).suggestedQuoteCents).toBe(2_088_400)
  const job = { ...seededJob, otherMaterialsCents: 484_801 }
  expect(evaluate(shop, job).suggestedQuoteCents).toBe(2_088_500)
})

test('identical inputs give the same result without changing the shop or job', () => {
  const shop = Object.freeze({ ...seededShop })
  const job = Object.freeze({ ...seededJob })
  const first = evaluate(shop, job)
  expect(first).toBeDefined()
  expect(evaluate(shop, job)).toEqual(first)
})

test('a 22.4% floor keeps the exact $24,835 quote', () => {
  const shop = { ...seededShop, marginFloorPercent: 22.4 }
  const job = { ...fourWeeks, offerCents: null, otherMaterialsCents: 741_276 }
  const verdict = evaluate(shop, job)
  expect(verdict.costCents).toBe(1_927_196)
  expect(verdict.suggestedQuoteCents).toBe(2_483_500)
})

test('one cent above the 22.4% boundary requires $24,836', () => {
  const shop = { ...seededShop, marginFloorPercent: 22.4 }
  const job = { ...fourWeeks, offerCents: null, otherMaterialsCents: 741_277 }
  expect(evaluate(shop, job).suggestedQuoteCents).toBe(2_483_600)
})

test('even a tiny increase above the exact 20% floor requires another dollar', () => {
  const shop = { ...seededShop, marginFloorPercent: 20.000000000000004 }
  const job = { ...fourWeeks, offerCents: null }
  expect(evaluate(shop, job).suggestedQuoteCents).toBe(2_088_500)
})

test.each([
  // price, profit, passes
  [1_500_000, -170_720, false],
  [1_670_719, -1, false],
  [1_670_720, 0, false],
  [1_700_000, 29_280, false],
  [1_965_552, 294_832, false],
  [1_965_553, 294_833, true],
  [1_966_000, 295_280, true],
  [null, 294_880, true],
] as const)('four weeks at %s cents earns %i cents', (offerCents, profitCents, fits) => {
  const verdict = confirmedEstimate(seededShop, { ...fourWeeks, offerCents })
  const price = offerCents ?? 1_965_600
  expect(verdict).toMatchObject({ fits, profitCents, minimumOfferCents: 1_965_553 })
  expect(verdict.marginPercent).toBeCloseTo(100 * profitCents / price, 8)
  expect(verdict.checks[3]).toMatchObject({ have: price, need: 1_965_553, pass: fits })
})

test('a fractional floor distinguishes adjacent cents even at an exact dollar boundary', () => {
  const shop = { ...seededShop, marginFloorPercent: 22.4 }
  const job = { ...fourWeeks, otherMaterialsCents: 741_276 }
  expect(confirmedEstimate(shop, { ...job, offerCents: 2_483_499 }).fits).toBe(false)
  expect(confirmedEstimate(shop, { ...job, offerCents: 2_483_500 })).toMatchObject({
    fits: true, minimumOfferCents: 2_483_500, marginPercent: 22.4,
  })
})

const freeJob = { ...fourWeeks, benchHours: 0, boothHours: 0, walnutBf: 0, otherMaterialsCents: 0 }

test('a zero offer never falls back to the quote or gives a defined margin', () => {
  const verdict = confirmedEstimate(seededShop, { ...fourWeeks, offerCents: 0 })
  expect(verdict).toMatchObject({ fits: false, profitCents: -1_670_720, marginPercent: null })
  expect(verdict.checks[3]).toMatchObject({ have: 0, pass: false })
})

test.each([0, null])('zero cost with offer %s needs a positive price even at a 0%% floor', offerCents => {
  const shop = { ...seededShop, marginFloorPercent: 0 }
  const verdict = evaluate(shop, { ...freeJob, offerCents })
  expect(verdict).toMatchObject({
    fits: false, profitCents: 0, marginPercent: null, minimumOfferCents: 1, suggestedQuoteCents: 0,
  })
  expect(verdict.checks[3]).toMatchObject({ have: 0, need: 1, pass: false })
})

test('a one-cent offer on a free job earns 100% margin', () => {
  expect(evaluate(seededShop, { ...freeJob, offerCents: 1 })).toMatchObject({
    fits: true, profitCents: 1, minimumOfferCents: 1, marginPercent: 100,
  })
})

test('an unsafe minimum or whole-dollar quote prevents a decision even with a client price', () => {
  const shop = { ...seededShop, marginFloorPercent: 99.99999999999987 }
  expect(() => evaluate(shop, { ...fourWeeks, offerCents: null })).toThrow(RangeError)
  // The minimum fits in cents but rounding to the next dollar exceeds the safe range.
  const noMargin = { ...seededShop, marginFloorPercent: 0 }
  const job = { ...freeJob, offerCents: Number.MAX_SAFE_INTEGER }
  expect(() => evaluate(noMargin, { ...job, otherMaterialsCents: Number.MAX_SAFE_INTEGER })).toThrow(RangeError)
  expect(evaluate(noMargin, { ...job, otherMaterialsCents: 9_007_199_254_740_900 })).toMatchObject({
    fits: true, suggestedQuoteCents: 9_007_199_254_740_900, profitCents: 91,
  })
})

test.each([
  [96.7, 32],
  [96.9, 31.8],
])('128.7 hours split across %f bench and %f booth hours give the same offer threshold', (benchHours, boothHours) => {
  const shop = { ...seededShop, labourRateCents: 5_505 }
  const job = { ...fourWeeks, benchHours, boothHours }
  expect({
    cost: calculateCost(shop, job),
    below: confirmedEstimate(shop, { ...job, offerCents: 1_971_791 }),
    minimum: confirmedEstimate(shop, { ...job, offerCents: 1_971_792 }),
  }).toMatchObject({
    cost: { materialsCents: 840_000, labourCents: 708_494, overheadCents: 127_529, costCents: 1_676_023 },
    below: { fits: false, minimumOfferCents: 1_971_792 },
    minimum: { fits: true, minimumOfferCents: 1_971_792 },
  })
})

test('stock and import costs each round up at half a cent after subtracting fractional stock', () => {
  const shop = { ...seededShop, walnutOnHandBf: 8.45, stockUnitCents: 3_610, importUnitCents: 4_810 }
  const job = { ...freeJob, walnutBf: 80.1 }
  expect(calculateCost(shop, job)).toMatchObject({
    stockBf: 8.45, stockCents: 30_505,
    importBf: 71.65, importCents: 344_637,
    materialsCents: 375_142, costCents: 375_142,
  })
})

test('overhead rounds half a cent up on the rounded labour charge', () => {
  const shop = { ...seededShop, labourRateCents: 49 }
  expect(calculateCost(shop, { ...freeJob, benchHours: 0.5 })).toMatchObject({
    labourCents: 25, overheadCents: 5, costCents: 30,
  })
})

test('a cost line outside the safe cent range prevents a verdict', () => {
  const shop = { ...seededShop, labourRateCents: Number.MAX_SAFE_INTEGER }
  expect(() => evaluate(shop, { ...freeJob, benchHours: 1.1 })).toThrow(RangeError)
})

test('labour just below a half-cent boundary rounds down even when a floating-point sum reaches it', () => {
  const shop = { ...seededShop, labourRateCents: 5_505 }
  const job = { ...freeJob, benchHours: 0.3, boothHours: 0.19999999999999998 }
  expect(calculateCost(shop, job).labourCents).toBe(2_752)
})

test.each([
  [27, 31.8, 'Short by 4.8 hours'],
  [30.8, 31.8, 'Short by 1 hour'],
  [31.8, 31.800000000000004, 'Short by 0.000000000000004 hours'],
  [0.00000000000000001, 1, 'Short by 0.99999999999999999 hours'],
  [31.8, 31.8, 'Enough hours'],
] as const)('bench and booth show the decimal shortage with %f hours free and %f needed', (have, need, reason) => {
  const shop = { ...seededShop, benchHoursFree3Weeks: have, boothHoursFree3Weeks: have }
  const job = { ...seededJob, benchHours: need, boothHours: need }
  const verdict = confirmedEstimate(shop, job)
  for (const name of ['bench', 'booth']) {
    expect(verdict.checks.find(check => check.name === name)).toMatchObject({ have, need, pass: have >= need, reason })
  }
  expect(verdict.costCents).toBe(evaluate(seededShop, job).costCents)
})

test.each([
  [79.9999, 80],
  [80, 79.9999],
  [-0.001, 10],
  [10, -0.001],
  [2.08e-322, 2.1e-322],
  [Number.MIN_VALUE, 10],
  [10, Number.MIN_VALUE],
])('reject invalid walnut quantities with %s bf on hand and %s bf needed', (walnutOnHandBf, walnutBf) => {
  const shop = { ...seededShop, walnutOnHandBf }
  const job = { ...seededJob, walnutBf }
  expect(() => calculateCost(shop, job)).toThrow(RangeError)
  expect(() => evaluate(shop, job)).toThrow(RangeError)
})

test.each([
  [0, 0.001, 0.001, 22],
  [9.998, 9.999, 0.001, 22],
  [9.999, 9.999, 0, 10],
  [10, 9.999, 0, 10],
])('compare %f bf stocked and %f bf needed in thousandths', (walnutOnHandBf, walnutBf, importBf, need) => {
  const shop = { ...seededShop, walnutOnHandBf }
  const job = { ...seededJob, walnutBf }
  expect(calculateCost(shop, job).importBf).toBe(importBf)
  expect(evaluate(shop, job).checks[2]).toMatchObject({ name: 'walnut', need, pass: need <= 21 })
})
