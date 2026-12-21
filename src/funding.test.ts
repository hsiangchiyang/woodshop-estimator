import { expect, it } from 'vitest'
import { funding } from './funding'
import { paymentPlan, walnutOrder, type PaymentTerms } from './payments'
import { seededJob, seededShop } from './seed'

const job = { ...seededJob, deliveryWeeks: 4, offerCents: 1_966_000 } as const
const terms: PaymentTerms = {
  deposit: { percent: 30 }, depositDay: 0, balanceDelay: 7,
  walnut: walnutOrder(seededShop, job, 'credit', { paymentDay: 1 }),
  otherMaterialsDay: 1, payrollDay: 21,
}

function plan(changes: Partial<PaymentTerms> = {}) {
  return paymentPlan(seededShop, job, { ...terms, ...changes })
}

it('F1 separates the job balance from funds and reconciles closing cash to profit', () => {
  const order = plan()
  const result = funding(order, null)
  expect(result).toMatchObject({ availableCents: null, shortageCents: null, pass: null, lowerBound: null })
  expect(result.timeline?.events).toEqual([
    { id: 'deposit', day: 0, cents: 589_800, balanceCents: 589_800 },
    { id: 'walnut', day: 1, cents: -268_800, balanceCents: 321_000 },
    { id: 'otherMaterials', day: 1, cents: -484_800, balanceCents: -163_800 },
    { id: 'payroll', day: 21, cents: -704_000, balanceCents: -867_800 },
    { id: 'balance', day: 35, cents: 1_376_200, balanceCents: 508_400 },
  ])
  expect(result.timeline).toMatchObject({
    lowest: { id: 'payroll', day: 21, balanceCents: -867_800 }, requiredCents: 867_800,
  })
  const closing = result.timeline!.events.at(-1)!.balanceCents
  expect(closing - order.cost.stockCents - order.cost.overheadCents).toBe(295_280)
  expect(order.priceCents - order.cost.costCents).toBe(295_280)
})

it.each([
  [0, 867_800, false],
  [867_799, 1, false],
  [867_800, 0, true],
  [900_000, 0, true],
])('F1–F2 compares %s available cents with the same peak', (availableCents, shortageCents, pass) => {
  expect(funding(plan(), availableCents)).toMatchObject({
    availableCents, shortageCents, pass, timeline: { requiredCents: 867_800 },
  })
})

it.each([
  [800_000, 589_800, 0, 1_376_200, 867_800, 67_800],
  [800_000, 657_599, 0, 1_308_401, 800_001, 1],
  [800_000, 657_600, 0, 1_308_400, 800_000, 0],
  [700_000, 589_800, 1, 1_376_200, 867_800, 167_800],
  [700_000, 757_600, 1, 1_208_400, 753_600, 53_600],
  [700_000, 589_800, 0, 1_376_200, 867_800, 167_800],
  [700_000, 757_599, 0, 1_208_401, 700_001, 1],
  [700_000, 757_600, 0, 1_208_400, 700_000, 0],
])('F3–F4 with %i available and %i deposited on day %i', (funds, cents, depositDay, due, requiredCents, shortageCents) => {
  const result = funding(plan({ deposit: { cents }, depositDay }), funds)
  expect(result).toMatchObject({ timeline: { requiredCents }, shortageCents, pass: shortageCents === 0 })
  expect(result.timeline?.events.at(-1)).toMatchObject({ id: 'balance', cents: due })
  if (depositDay === 1) {
    expect(result.timeline?.events[1]).toMatchObject({ id: 'otherMaterials', balanceCents: -753_600 })
  }
})

it('F5 keeps day 36 payroll after collection and finds the first low on day 1', () => {
  const result = funding(plan({ payrollDay: 36 }), 900_000)
  expect(result).toMatchObject({
    pass: true, timeline: { lowest: { id: 'otherMaterials', day: 1 }, requiredCents: 163_800 },
  })
  expect(result.timeline?.events.at(-1)).toEqual({ id: 'payroll', day: 36, cents: -704_000, balanceCents: 508_400 })
})

it.each([
  [900_000, 0, null],
  [160_000, 3_800, false],
  [163_800, 0, null],
  [null, null, null],
])('F5/F8 with missing payroll and %s available exposes only the proven gap', (funds, shortageCents, pass) => {
  expect(funding(plan({ payrollDay: null }), funds)).toMatchObject({
    pass, shortageCents, timeline: null,
    lowerBound: { requiredCents: 163_800, dated: { lowest: { day: 1, id: 'otherMaterials' } } },
  })
})

it('F8 puts missing receipts on day zero and delivery, behind payments on each day', () => {
  const walnut = walnutOrder(seededShop, job, 'credit', { paymentDay: 0 })
  const order = plan({ walnut, depositDay: null, balanceDelay: null, otherMaterialsDay: 28, payrollDay: 29 })
  const result = funding(order, 268_800)
  expect(result).toMatchObject({ timeline: null, pass: null, lowerBound: { requiredCents: 268_800 } })
  expect(result.lowerBound?.dated.events.map(e => [e.id, e.day, e.balanceCents])).toEqual([
    ['walnut', 0, -268_800], ['deposit', 0, 321_000], ['otherMaterials', 28, -163_800],
    ['balance', 28, 1_212_400], ['payroll', 29, 508_400],
  ])
  expect(funding(plan({ depositDay: null }), 867_800)).toMatchObject({ pass: null, shortageCents: 0 })
})

const prepay = { deposit: { percent: 40 }, walnut: walnutOrder(seededShop, job, 'prepayment') }
const days = [0, 1, 2, 3, 4, 5, 6]
it.each([
  [400_000, 271_200, false],
  [402_400, 268_800, false],
  [671_199, 1, false],
  [671_200, 0, null],
  [null, null, null],
])('F8 compares %s cents against every supplied prepayment day without granting a pass', (funds, shortageCents, pass) => {
  const result = funding(plan(prepay), funds, days)
  expect(result).toMatchObject({
    pass, shortageCents, timeline: null,
    lowerBound: { dated: { requiredCents: 402_400, lowest: { day: 21 } }, requiredCents: 671_200 },
  })
  expect(result.lowerBound?.candidates).toEqual(days.map(day => ({ day, requiredCents: 671_200 })))
})

it('F8 includes walnut once per supplied day, before a day 2 deposit, and leaves the day blank', () => {
  const order = plan({ ...prepay, depositDay: 2 })
  const result = funding(order, 671_200, days)
  expect(result).toMatchObject({ pass: null, timeline: null, lowerBound: { requiredCents: 671_200 } })
  expect(result.lowerBound?.candidates.map(c => c.requiredCents)).toEqual([
    753_600, 753_600, 753_600, 671_200, 671_200, 671_200, 671_200,
  ])
  expect(funding(order, 671_200, [2])).toMatchObject({ pass: false, shortageCents: 82_400 })
  expect(funding(order, 671_200).lowerBound?.requiredCents).toBe(484_800)
  expect(order.shipment.paymentDay).toBeNull()
  expect(order.undated).toEqual([{ id: 'walnut', cents: -268_800 }])
})

it('starts at zero even with no events and distinguishes zero from unknown funds', () => {
  const empty = { ...job, offerCents: 0, walnutBf: 0, benchHours: 0, boothHours: 0, otherMaterialsCents: 0 }
  const order = paymentPlan(seededShop, empty, terms)
  expect(funding(order, null)).toMatchObject({
    pass: null, shortageCents: null,
    timeline: { events: [], lowest: { id: 'opening', day: 0, balanceCents: 0 }, requiredCents: 0 },
  })
  expect(funding(order, 0)).toMatchObject({ pass: true, shortageCents: 0 })
  const paid = plan({ deposit: { percent: 100 }, balanceDelay: null })
  expect(funding(paid, null)).toMatchObject({ pass: null, timeline: { lowest: { id: 'opening' } } })
})

it('keeps the first low when a dated overhead payment ties it after the final receipt', () => {
  const order = plan({ overhead: { cents: 1_376_200, day: 40 } })
  const { timeline } = funding(order, 867_800)
  expect(timeline?.events.at(-1)?.balanceCents).toBe(-867_800)
  expect(timeline?.lowest).toMatchObject({ day: 21, id: 'payroll', balanceCents: -867_800 })
})

it('withholds a provisional peak but a confirmed free replacement needs no release day for cash', () => {
  const shop = { ...seededShop, walnutOnHandBf: 79, importUnitCents: 0 }
  const unverified = paymentPlan(shop, job, { ...terms, ...prepay })
  expect(funding(unverified, 900_000)).toMatchObject({ pass: null, timeline: null })
  expect(funding(unverified, 400_000)).toMatchObject({ pass: false, shortageCents: 2_400 })
  const walnut = walnutOrder(shop, job, 'prepayment', { confirmedFree: true, releaseDay: null })
  const free = paymentPlan(shop, job, { ...terms, ...prepay, walnut })
  expect(funding(free, 402_400)).toMatchObject({ pass: true, timeline: { requiredCents: 402_400 } })
})

it('never inserts a candidate for credit, unknown terms or an already dated walnut bill', () => {
  for (const mode of ['credit', null] as const) {
    const walnut = walnutOrder(seededShop, job, mode)
    const result = funding(plan({ ...prepay, walnut }), 402_400, days)
    expect(result).toMatchObject({ pass: null, lowerBound: { candidates: [], requiredCents: 402_400 } })
  }
  const walnut = walnutOrder(seededShop, job, 'prepayment', { paymentDay: 6 })
  expect(funding(plan({ ...prepay, walnut }), 671_200, days)).toMatchObject({
    pass: true, timeline: { requiredCents: 671_200 }, lowerBound: null,
  })
})

it('uses the last safe cent, rejecting unsafe totals, funds and invalid candidate days', () => {
  const max = Number.MAX_SAFE_INTEGER
  const overhead = { day: 1, cents: max - 1_457_600 }
  const order = plan({ overhead, deposit: { cents: 0 } })
  expect(funding(order, max - 1)).toMatchObject({ pass: false, shortageCents: 1, timeline: { requiredCents: max } })
  expect(() => plan({ overhead: { ...overhead, cents: overhead.cents + 1 } })).toThrow(RangeError)
  for (const invalid of [-1, 1.5, NaN, Infinity, max + 1]) {
    expect(() => funding(order, invalid)).toThrow(RangeError)
    expect(() => funding(plan(prepay), 0, [invalid])).toThrow(RangeError)
  }
  expect(() => funding(plan(prepay), 0, [29])).toThrow(RangeError)
})

it('rejects unsafe running balances even when the next receipt would restore the range', () => {
  const order = plan({ deposit: { cents: 0 } })
  order.events[0] = { ...order.events[0], cents: -Number.MAX_SAFE_INTEGER }
  expect(() => funding(order, null)).toThrow(RangeError)
})

it('F8 still omits other undated bills and assumes the earliest receipt in every trial', () => {
  const order = plan({ ...prepay, depositDay: null, payrollDay: null })
  expect(funding(order, 0, [0, 1])).toMatchObject({
    pass: null, timeline: null, lowerBound: {
      requiredCents: 0, candidates: [{ day: 0, requiredCents: 268_800 }, { day: 1, requiredCents: 0 }],
    },
  })
})

const quote = { ...job, offerCents: null, otherMaterialsCents: 484_809 }
const uncertainShop = { ...seededShop, walnutOnHandBf: 79.999, importUnitCents: 480 }

function provisional(changes: Partial<PaymentTerms> = {}, offerCents: number | null = null) {
  const order = { ...quote, offerCents }
  return paymentPlan(uncertainShop, order, {
    ...terms, deposit: { percent: 40 },
    walnut: walnutOrder(uncertainShop, order, 'credit', { paymentDay: 1 }), ...changes,
  })
}

it('F7 a provisional quote can rise enough to cover an apparent 39-cent gap', () => {
  const pending = provisional()
  expect(pending).toMatchObject({ priceProvisional: true, priceCents: 1_886_500 })
  expect(pending.events[0]).toMatchObject({ id: 'deposit', cents: 754_600 })
  const result = funding(pending, 434_170)
  expect(result).toMatchObject({ pass: null, shortageCents: 0, timeline: null })
  expect(result.lowerBound?.dated.events.map(e => [e.id, e.maxCoveredCents])).toEqual([
    ['otherMaterials', 484_809], ['payroll', 1_188_809],
  ])

  const shop = { ...uncertainShop, importUnitCents: 500 }
  const walnut = walnutOrder(shop, quote, 'credit', { paymentDay: 1 })
  const confirmed = paymentPlan(shop, quote, { ...pending.terms, walnut })
  expect(confirmed.cost.costCents - pending.cost.costCents).toBe(1)
  expect(confirmed.priceCents).toBe(1_886_600)
  expect(confirmed.events[0]).toMatchObject({ id: 'deposit', cents: 754_640 })
  expect(funding(confirmed, 434_170)).toMatchObject({ pass: true, timeline: { requiredCents: 434_170 } })
})

it('F7 an entered offer or fixed deposit still proves the 39-cent gap', () => {
  const offered = provisional({}, 1_886_500)
  const fixed = provisional({ deposit: { cents: 754_600 } })
  for (const order of [offered, fixed]) {
    expect(funding(order, 434_170)).toMatchObject({
      pass: false, shortageCents: 39, timeline: null, lowerBound: { requiredCents: 434_209 },
    })
  }
})

it('F7 counts bills through the day of the first uncertain receipt, even when its date is missing', () => {
  for (const depositDay of [1, 2]) {
    const pending = provisional({ depositDay })
    expect(funding(pending, 484_808)).toMatchObject({ pass: false, shortageCents: 1 })
  }
  const missing = provisional({ depositDay: null, otherMaterialsDay: 0 })
  expect(funding(missing, 484_808)).toMatchObject({ pass: false, shortageCents: 1 })
  const noDeposit = provisional({ deposit: { percent: '0.0' }, payrollDay: 28, balanceDelay: null })
  expect(funding(noDeposit, 1_188_808)).toMatchObject({ pass: false, shortageCents: 1 })
})

it('F7 accounts for receipts that are zero on the provisional quote but could rise', () => {
  const tiny = provisional({ deposit: { percent: '0.00001' } })
  expect(tiny.events.some(e => e.id === 'deposit')).toBe(false)
  expect(funding(tiny, 1_188_808)).toMatchObject({ pass: null, shortageCents: 0, timeline: null })

  const fixed = provisional({ deposit: { cents: 1_886_500 }, overhead: { day: 36, cents: 697_692 } })
  expect(fixed.events.some(e => e.id === 'balance')).toBe(false)
  expect(funding(fixed, 0)).toMatchObject({ pass: null, shortageCents: 0, timeline: null })
})

it('F7 a 0.001 bf order cannot raise the deposit above $1.06 even at the highest unit price', () => {
  const pending = provisional({ deposit: { percent: '0.000000001' } })
  const shop = { ...uncertainShop, importUnitCents: Number.MAX_SAFE_INTEGER }
  const walnut = walnutOrder(shop, quote, 'credit', { paymentDay: 1 })
  const highest = paymentPlan(shop, quote, { ...pending.terms, walnut })
  expect(highest.priceCents).toBe(10_596_706_892_100)
  expect(pending.maxPriceCents).toBe(highest.priceCents)
  expect(highest.events[0]).toMatchObject({ id: 'deposit', cents: 106 })
  expect(funding(pending, 1_098_737)).toMatchObject({
    pass: false, shortageCents: 89_966, timeline: null, lowerBound: { requiredCents: 1_188_703 },
  })
})

it.each([
  ['0.000000000000001', 1_188_809, 754_639],
  ['0.000000001', 1_188_703, 754_533],
  ['0.00000001', 1_187_749, 753_579],
] as const)('F7 caps a provisional deposit at rate %s', (percent, requiredCents, shortageCents) => {
  const pending = provisional({ deposit: { percent } })
  expect(pending.events.some(e => e.id === 'deposit')).toBe(false)
  const result = funding(pending, 434_170)
  expect(result).toMatchObject({
    pass: false, shortageCents, timeline: null,
    lowerBound: { requiredCents, dated: { lowest: { day: 21, id: 'payroll' } } },
  })
  expect(result.lowerBound?.dated.events.at(-1)).toMatchObject({ maxCoveredCents: 1_188_809 - requiredCents })
  expect(pending.events.some(e => e.id === 'deposit')).toBe(false)
  expect(funding(pending, requiredCents)).toMatchObject({ pass: null, shortageCents: 0, timeline: null })
})

it('F7 counts payroll before a capped percentage deposit on the same day', () => {
  const pending = provisional({ deposit: { percent: '0.000000001' }, depositDay: 21 })
  expect(funding(pending, 1_188_808)).toMatchObject({
    pass: false, shortageCents: 1, timeline: null, lowerBound: { requiredCents: 1_188_809 },
  })
})

it.each([
  [0, 1_886_500],
  [1, 1_886_600],
])('F7 caps the final receipt when total bills leave room for %i more cents', (room, maxPrice) => {
  const bills = Number.MAX_SAFE_INTEGER - room
  const pending = provisional({ overhead: { day: 36, cents: bills - 1_188_809 } })
  const requiredCents = bills - maxPrice
  const result = funding(pending, requiredCents - 1)
  expect(result).toMatchObject({
    pass: false, shortageCents: 1, timeline: null,
    lowerBound: { requiredCents, dated: { lowest: { day: 36, id: 'overhead' } } },
  })
  expect(result.lowerBound?.dated.events.every(e => e.cents < 0)).toBe(true)
})

it('F7 only counts whole-cent unit prices that keep the quote in range', () => {
  const shop = { ...seededShop, walnutOnHandBf: 0, importUnitCents: 0, marginFloorPercent: '99.9999999999' }
  const order = { ...quote, walnutBf: 200, benchHours: 0, boothHours: 0, otherMaterialsCents: 0 }
  // 45 cents per board foot gives a 9,000-cent cost. At 46 cents the quote overflows.
  const pending = paymentPlan(shop, order, {
    ...terms, walnut: walnutOrder(shop, order, 'credit'),
    overhead: { day: 36, cents: 9_000_000_000_000_001 },
  })
  expect(funding(pending, 0)).toMatchObject({
    pass: false, shortageCents: 1, timeline: null, lowerBound: { requiredCents: 1 },
  })
})
