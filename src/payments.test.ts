import { expect, it } from 'vitest'
import { seededJob, seededShop } from './seed'
import { paymentPlan, splitPrice, walnutOrder, type PaymentTerms } from './payments'

const job = { ...seededJob, deliveryWeeks: 4, offerCents: 1_966_000 } as const
const terms: PaymentTerms = {
  deposit: { percent: 40 },
  depositDay: 0,
  balanceDelay: 7,
  walnut: walnutOrder(seededShop, job, 'credit', { paymentDay: 1 }),
  otherMaterialsDay: 1,
  payrollDay: 21,
} as const

it('F6 splits five cents in half once, leaving exactly two cents to collect', () => {
  expect(splitPrice(5, { percent: 50 })).toEqual({ depositCents: 3, balanceCents: 2 })
})

it('F7 costs all 80 bf of paid stock without billing again for stock or the allocation', () => {
  const plan = paymentPlan({ ...seededShop, walnutOnHandBf: 80 }, job, terms)
  // 288,000 stock + 484,800 materials + 704,000 labour + 126,720 overhead
  expect(plan.cost.costCents).toBe(1_603_520)
  expect(plan.events).toEqual([
    { id: 'deposit', day: 0, cents: 786_400 },
    { id: 'otherMaterials', day: 1, cents: -484_800 },
    { id: 'payroll', day: 21, cents: -704_000 },
    { id: 'balance', day: 35, cents: 1_179_600 },
  ])
})

it('F1 lists each signed payment and receipt once, in day and line order', () => {
  const plan = paymentPlan(seededShop, job, { ...terms, deposit: { percent: 30 } })
  expect(plan.cost.costCents).toBe(1_670_720)
  expect(plan.events).toEqual([
    { id: 'deposit', day: 0, cents: 589_800 },
    { id: 'walnut', day: 1, cents: -268_800 },
    { id: 'otherMaterials', day: 1, cents: -484_800 },
    { id: 'payroll', day: 21, cents: -704_000 },
    { id: 'balance', day: 35, cents: 1_376_200 },
  ])
  expect(plan.cashComplete).toBe(true)
})

it('F6 keeps percentage digits, both endpoints and exact cents near the limit', () => {
  expect(splitPrice(5, { percent: 0 })).toEqual({ depositCents: 0, balanceCents: 5 })
  expect(splitPrice(5, { percent: 100 })).toEqual({ depositCents: 5, balanceCents: 0 })
  expect(splitPrice(5, { percent: '49.9999999999999999' }).depositCents).toBe(2)
  expect(splitPrice(Number.MAX_SAFE_INTEGER, { percent: 50 })).toEqual({
    depositCents: 4_503_599_627_370_496, balanceCents: 4_503_599_627_370_495,
  })
})

it.each([
  [1_966_000, 1_966_000, 786_400, 1_179_600],
  [1_500_001, 1_500_001, 600_000, 900_001],
  [null, 1_965_600, 786_240, 1_179_360],
  [0, 0, 0, 0],
])('recalculates both receipts for offer %s, including a blank quote request', (offerCents, price, deposit, balance) => {
  const plan = paymentPlan(seededShop, { ...job, offerCents }, terms)
  expect(plan.priceCents).toBe(price)
  const receipts = plan.events.filter(event => event.cents > 0)
  expect(receipts.map(event => event.cents)).toEqual([deposit, balance].filter(Boolean))
  expect(receipts.reduce((sum, event) => sum + event.cents, 0)).toBe(price)
})

it('rechecks fixed deposits and moves the balance with delivery', () => {
  const fixed = { ...terms, deposit: { cents: 657_600 } }
  const plan = paymentPlan(seededShop, seededJob, fixed)
  expect(plan.events.at(-1)).toEqual({ id: 'balance', day: 28, cents: 842_400 })
  expect(() => paymentPlan(seededShop, { ...job, offerCents: 657_599 }, fixed)).toThrow(RangeError)
})

it('rejects ambiguous deposits, invalid cents, percentages and unsafe totals', () => {
  // @ts-expect-error A caller outside TypeScript could still supply both modes.
  expect(() => splitPrice(5, { cents: 3, percent: 50 })).toThrow(RangeError)
  for (const percent of [-1, '100.0000000000000001', 'invalid', NaN]) {
    expect(() => splitPrice(5, { percent })).toThrow(RangeError)
  }
  for (const cents of [-1, 0.1, NaN, Number.MAX_SAFE_INTEGER + 1]) {
    expect(() => splitPrice(cents, { percent: 0 })).toThrow(RangeError)
    expect(() => splitPrice(5, { cents })).toThrow(RangeError)
    expect(() => paymentPlan(seededShop, job, { ...terms, overhead: { cents, day: 1 } })).toThrow(RangeError)
  }
  const overhead = { cents: Number.MAX_SAFE_INTEGER, day: 1 }
  expect(() => paymentPlan(seededShop, job, { ...terms, overhead })).toThrow(RangeError)
})

it('pays all same-day bills before either receipt, keeping overhead out of cost a second time', () => {
  const plan = paymentPlan(seededShop, job, {
    ...terms, depositDay: 28, balanceDelay: 0,
    walnut: walnutOrder(seededShop, job, 'credit', { paymentDay: 28 }),
    otherMaterialsDay: 28, payrollDay: 28, overhead: { cents: 25_000, day: 28 },
  })
  expect(plan.events.map(({ id, cents }) => [id, cents])).toEqual([
    ['walnut', -268_800], ['otherMaterials', -484_800], ['payroll', -704_000],
    ['overhead', -25_000], ['deposit', 786_400], ['balance', 1_179_600],
  ])
  expect(plan.cost.costCents).toBe(1_670_720)
})

it('keeps missing nonzero lines separate from day zero and dates after delivery', () => {
  const plan = paymentPlan(seededShop, job, {
    ...terms, depositDay: null, balanceDelay: null, payrollDay: null,
    otherMaterialsDay: 0, overhead: { cents: 1, day: null },
    walnut: walnutOrder(seededShop, job, 'credit', { paymentDay: 36 }),
  })
  expect(plan.events).toEqual([
    { id: 'otherMaterials', day: 0, cents: -484_800 },
    { id: 'walnut', day: 36, cents: -268_800 },
  ])
  expect(plan.undated).toEqual([
    { id: 'payroll', cents: -704_000 }, { id: 'overhead', cents: -1 },
    { id: 'deposit', cents: 786_400 }, { id: 'balance', cents: 1_179_600 },
  ])
  expect(plan.cashComplete).toBe(false)
})

it('does not require dates for zero lines', () => {
  const empty = { ...job, benchHours: 0, boothHours: 0, walnutBf: 0, otherMaterialsCents: 0 }
  const plan = paymentPlan(seededShop, empty, {
    ...terms, deposit: { percent: 100 }, balanceDelay: null, otherMaterialsDay: null,
    payrollDay: null, overhead: { cents: 0, day: null },
  })
  expect(plan.events).toEqual([{ id: 'deposit', day: 0, cents: 1_966_000 }])
  expect(plan.cashComplete).toBe(true)
})

it('W11 counts transit from the order on credit and from payment on prepayment', () => {
  for (const mode of ['credit', 'prepayment', null] as const) {
    const walnut = walnutOrder(seededShop, job, mode, { invoiceDay: 1, paymentDay: 10 })
    const plan = paymentPlan(seededShop, job, { ...terms, walnut })
    expect(plan.shipment.arrivalDay).toBe(mode === 'credit' ? 12 : mode === 'prepayment' ? 22 : null)
    expect(plan.events.find(event => event.id === 'walnut')?.day).toBe(10)
    const missing = paymentPlan(seededShop, job, { ...terms, walnut: walnutOrder(seededShop, job, mode) })
    expect(missing.shipment.arrivalDay).toBe(mode === 'credit' ? 12 : null)
    expect(missing.shipment.earliestArrivalDay).toBe(12)
    expect(missing.undated).toEqual([{ id: 'walnut', cents: -268_800 }])
  }
})

it('F7 keeps a 0.001 bf order provisional until stock and the supplier charge are verified', () => {
  const shop = { ...seededShop, walnutOnHandBf: 79.999, importUnitCents: 480 }
  const plan = paymentPlan(shop, job, terms)
  expect(plan.cost).toMatchObject({ importBf: 0.001, importCents: 0 })
  expect(plan.shipment).toMatchObject({ status: 'unverified', arrivalDay: null, earliestArrivalDay: 12 })
  expect(plan.priceProvisional).toBe(true)
  expect(plan.cashComplete).toBe(false)
  expect(plan.undated).toEqual([])
  expect(plan.events.some(event => event.id === 'walnut')).toBe(false)
  const offcut = paymentPlan({ ...shop, walnutOnHandBf: 80 }, job, terms)
  expect(offcut.shipment).toMatchObject({ status: 'stock', arrivalDay: 0 })
  expect(offcut.priceProvisional).toBe(false)
  const paid = { ...shop, importUnitCents: 500 }
  const walnut = walnutOrder(paid, job, 'prepayment', { paymentDay: 2 })
  const penny = paymentPlan(paid, job, { ...terms, walnut })
  expect(penny.events.find(event => event.id === 'walnut')).toEqual({ id: 'walnut', day: 2, cents: -1 })
  expect(penny.shipment.arrivalDay).toBe(14)
})

const replacement = { ...seededShop, walnutOnHandBf: 79, importUnitCents: 0 }
it.each([[null, null], [0, 12], [6, 18], [7, 19]])('F7 confirms free release on day %s independently of cash', (releaseDay, arrivalDay) => {
  const walnut = walnutOrder(replacement, job, 'prepayment', { confirmedFree: true, releaseDay })
  const plan = paymentPlan(replacement, job, { ...terms, walnut })
  expect(plan.cost).toMatchObject({ costCents: 1_599_920, importBf: 1, importCents: 0 })
  expect(plan.shipment).toMatchObject({ status: 'free', releaseDay, arrivalDay })
  expect(plan.events.some(event => event.id === 'walnut')).toBe(false)
  expect(plan.cashComplete).toBe(true)
  expect(plan.priceProvisional).toBe(false)
})

it('F7 discards old payment and invoice dates when confirming a free replacement', () => {
  const details = Object.freeze({ paymentDay: -2, invoiceDay: 1, confirmedFree: true, releaseDay: 6 })
  const walnut = walnutOrder(replacement, job, 'prepayment', details)
  const plan = paymentPlan(replacement, job, { ...terms, walnut })
  expect(plan.shipment.arrivalDay).toBe(18)
  expect(plan.events.some(event => event.id === 'walnut')).toBe(false)
  expect(plan.terms.walnut.details).toStrictEqual({ confirmedFree: true, releaseDay: 6 })
  expect(walnut.details).toStrictEqual(plan.terms.walnut.details)
})

it('F7 drops a stale release day on paid orders and preserves the invoice entry', () => {
  for (const paid of [{ paymentDay: 2 }, { paymentDay: 2, invoiceDay: null }, { paymentDay: 2, invoiceDay: 1 }]) {
    const details = Object.freeze({ ...paid, releaseDay: 6 })
    const walnut = walnutOrder(seededShop, job, 'prepayment', details)
    const plan = paymentPlan(seededShop, job, { ...terms, walnut })
    expect(plan.shipment.arrivalDay).toBe(14)
    expect(plan.terms.walnut.details).toStrictEqual(paid)
    expect(walnut.details).toStrictEqual(paid)
  }
})

it('F7 drops confirmations and payment days on order changes, retaining them across price edits', () => {
  const walnut = walnutOrder(replacement, job, 'prepayment', { confirmedFree: true, releaseDay: 6 })
  const free = { ...terms, walnut }
  expect(paymentPlan(replacement, { ...job, offerCents: null }, free).shipment.arrivalDay).toBe(18)
  expect(paymentPlan(replacement, { ...job, walnutBf: 81 }, free).shipment.status).toBe('unverified')
  expect(paymentPlan(replacement, { ...job, id: 'another' }, free).shipment.status).toBe('unverified')
  const paid = paymentPlan(seededShop, job, free)
  expect(paid.shipment).toMatchObject({ status: 'chargeable', releaseDay: null, arrivalDay: null })
  expect(paid.undated).toEqual([{ id: 'walnut', cents: -268_800 }])
  const edited = paymentPlan({ ...seededShop, walnutOnHandBf: 25 }, job, terms)
  expect(edited.undated).toEqual([{ id: 'walnut', cents: -264_000 }])
})

it('rejects out-of-window deposits, malformed days and overflow in derived dates', () => {
  for (const day of [-1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    for (const field of ['depositDay', 'balanceDelay', 'otherMaterialsDay', 'payrollDay']) {
      expect(() => paymentPlan(seededShop, job, { ...terms, [field]: day })).toThrow(RangeError)
    }
    expect(() => paymentPlan(replacement, job, {
      ...terms, walnut: walnutOrder(replacement, job, 'credit', { confirmedFree: true, releaseDay: day }),
    })).toThrow(RangeError)
  }
  expect(() => paymentPlan(seededShop, job, { ...terms, depositDay: 29 })).toThrow(RangeError)
  const max = Number.MAX_SAFE_INTEGER
  expect(() => paymentPlan(seededShop, job, { ...terms, balanceDelay: max })).toThrow(RangeError)
  const walnut = walnutOrder(seededShop, job, 'prepayment', { paymentDay: max })
  expect(() => paymentPlan(seededShop, job, { ...terms, walnut })).toThrow(RangeError)
})

it('starts a fresh order after switching away and back, even at the same rate', () => {
  const walnut = walnutOrder(replacement, job, 'prepayment', { confirmedFree: true, releaseDay: 6 })
  const paid = paymentPlan(seededShop, job, { ...terms, walnut })
  const back = paymentPlan(replacement, job, paid.terms)
  expect(back.shipment).toMatchObject({ status: 'unverified', releaseDay: null })
  const changed = paymentPlan(seededShop, job, { ...terms, walnut: { ...terms.walnut, mode: 'prepayment' } })
  expect(changed.shipment).toMatchObject({ paymentDay: null, arrivalDay: null })
  expect(changed.cashComplete).toBe(false)
})

it('W4 uses the two actual payment dates even when both invoices are dated day 1', () => {
  const walnut = walnutOrder(seededShop, job, 'credit', { invoiceDay: 1, paymentDay: 36 })
  const plan = paymentPlan(seededShop, job, { ...terms, walnut, otherMaterialsInvoiceDay: 1, otherMaterialsDay: 36 })
  expect(plan.events.slice(-2)).toEqual([
    { id: 'walnut', day: 36, cents: -268_800 }, { id: 'otherMaterials', day: 36, cents: -484_800 },
  ])
  expect(plan.shipment.arrivalDay).toBe(12)
  expect(plan.cost.costCents).toBe(1_670_720)
})

it('checks invoice, payment and optional overhead days, even when the invoice moves no cash', () => {
  expect(() => paymentPlan(seededShop, job, { ...terms, otherMaterialsInvoiceDay: -1 })).toThrow(RangeError)
  expect(() => paymentPlan(seededShop, job, { ...terms, overhead: { day: 0.1, cents: 1 } })).toThrow(RangeError)
  expect(() => walnutOrder(seededShop, job, 'prepayment', { paymentDay: 0.1 })).toThrow(RangeError)
  expect(() => walnutOrder(seededShop, job, 'credit', { invoiceDay: -1, paymentDay: 1 })).toThrow(RangeError)
})

it('validates revised supplier details even with an unchanged order', () => {
  const walnut = { ...terms.walnut, details: { invoiceDay: -1, paymentDay: 1 } }
  expect(() => paymentPlan(seededShop, job, { ...terms, walnut })).toThrow(RangeError)
})

it('accepts a zero deposit without a date and collects the full balance on delivery', () => {
  const plan = paymentPlan(seededShop, job, { ...terms, deposit: { cents: 0 }, depositDay: null, balanceDelay: 0 })
  expect(plan.cashComplete).toBe(true)
  expect(plan.events.filter(event => event.cents > 0)).toEqual([{ id: 'balance', day: 28, cents: 1_966_000 }])
})
