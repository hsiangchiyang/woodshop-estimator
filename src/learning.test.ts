import { expect, test, vi } from 'vitest'
import { actualCosts, compareActual } from './actuals'
import { buffet, decideCatering } from './catering'
import { decide } from './decision'
import { projection, recentJobs, savedRows } from './learning'
import { walnutOrder } from './payments'
import { seededJob, seededShop } from './seed'
import { kitchenSettings, kitchenSnapshot, woodSettings, woodSnapshot } from './snapshots'

const settings = kitchenSettings(buffet)

function job(id: number, actualCents = 10000, original = 10000, date = '2026-01-15') {
  const order = { ...buffet, portions: 1, ingredientCents: original, kitchenHours: 0, usableHours: null }
  const estimate = kitchenSnapshot(order, decideCatering(order))
  const actual = actualCosts(estimate, date, false, { ingredients: actualCents, labour: 0 })
  return { ...kitchenSettings(order), estimate, id, actual }
}

const history = [11000, 12000, 9000, 10000, 13000].map((amount, index) => job(index + 1, amount))

function consoleJob(id: number, { shipment = 'paid', funds = 900000, confirmHours = true } = {}) {
  const shop = { ...seededShop, importUnitCents: shipment === 'paid' ? 4800 : 0 }
  const work = { ...seededJob, deliveryWeeks: 4 as const, offerCents: 1966000 }
  const terms = {
    deposit: { percent: 40 }, depositDay: 0, balanceDelay: 7, otherMaterialsDay: 1, payrollDay: 21,
    walnut: walnutOrder(shop, work, 'credit', shipment === 'paid' ? { paymentDay: 1 }
      : shipment === 'free' ? { confirmedFree: true, releaseDay: 0 } : null),
  }
  const { schedule } = decide(shop, work, terms, funds)
  const hours = confirmHours ? { key: schedule.key, bench: 120, booth: 44, inOrder: true } : { key: schedule.key }
  const estimate = woodSnapshot(work, hours, decide(shop, work, terms, funds, hours))
  const actual = actualCosts(estimate, '2026-01-15', false, {
    stock: 86400, walnut: shipment === 'paid' ? 268800 : 0, otherMaterials: 484800, labour: 704000,
  })
  return { ...woodSettings(shop), estimate, id, actual }
}

test('a newer provisional job with zero actual walnut charge cannot displace the tenth priced job', () => {
  const ten = Array.from({ length: 10 }, (_, index) => consoleJob(index + 1))
  const newest = consoleJob(11, { shipment: 'unverified' })
  newest.actual.completionDate = '2026-01-16'
  expect(newest.estimate).toMatchObject({ provisional: true, costCents: 1401920 })
  const rows = savedRows([...ten, newest])
  expect(recentJobs(newest, rows).map(row => row.id)).toEqual(ten.map(row => row.id))
  expect(rows.at(-1)?.comparison).toMatchObject({ total: 1401920, difference: 0, percent: '0.00%' })
})

test('a provisional original keeps other exclusions and waits for a complete cost comparison', () => {
  const { estimate, actual } = consoleJob(1, { shipment: 'unverified' })
  const reason = 'walnut charge unconfirmed when estimated'
  const partial = actualCosts(estimate, null, false, { stock: 86400 })
  expect(compareActual(estimate, partial)).toEqual({
    exclusions: ['unfinished work', 'missing costs', reason], total: null, difference: null, percent: null,
  })
  expect(compareActual(estimate, actual, '2026-01-14')).toEqual({
    exclusions: ['future completion date', reason], total: null, difference: null, percent: null,
  })
})

test.each([
  ['confirmed free shipment', { shipment: 'free' }, true],
  ['No for insufficient funds', { funds: 0 }, false],
  ['Needs review for unconfirmed hours', { confirmHours: false }, null],
] as const)('a fully priced job can count with %s', (_, options, fits) => {
  const record = consoleJob(5, options)
  expect(record.estimate).toMatchObject({ provisional: false, fits })
  const four = [1, 2, 3, 4].map(id => consoleJob(id))
  const sample = recentJobs(record, savedRows([...four, record]))
  expect(sample.map(row => row.id)).toEqual([1, 2, 3, 4, 5])
  expect(projection(sample, 1670720, 15)).toMatchObject({ factor: '1.00×', adjustedCents: 1670720 })
})

test('midnight during a list refresh cannot split jobs with the same completion date', () => {
  vi.useFakeTimers()
  try {
    vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 59, 999))
    const first = job(1, 60000, 10000, '2027-01-01')
    const last = job(6, 10000, 10000, '2027-01-01')
    const list = [first, job(2), job(3), job(4), job(5), {
      ...last,
      get actual() {
        // Cross local midnight as the last row is read, without a real-time wait.
        vi.setSystemTime(new Date(2027, 0, 1))
        return last.actual
      },
    }]
    const refresh = () => recentJobs(settings, savedRows(list))
    const before = refresh()
    expect(before.map(row => row.id)).toEqual([2, 3, 4, 5])
    expect(projection(before, 10000, 15)).toBeNull()

    const after = refresh()
    expect(after.map(row => row.id)).toEqual([1, 6, 2, 3, 4, 5])
    expect(projection(after, 10000, 15)).toMatchObject({ adjustedCents: 18333, quoteCents: 21600 })
  } finally {
    vi.useRealTimers()
  }
})

test('a saved future completion cannot unlock a projection or displace a completed job', () => {
  vi.useFakeTimers()
  try {
    vi.setSystemTime(new Date(2027, 0, 1, 12))
    const fifth = job(5, 60000, 10000, '2027-01-01')
    const prior = [1, 2, 3, 4, 6, 7, 8, 9, 10, 11].map(id => job(id))
    vi.setSystemTime(new Date(2026, 11, 31, 23, 59))
    const [future, ...rows] = savedRows([fifth, ...prior])
    expect(future.comparison).toMatchObject({ exclusions: ['future completion date'], total: null, difference: null })
    const four = recentJobs(settings, [...rows.slice(0, 4), future])
    expect(four).toHaveLength(4)
    expect(projection(four, 10000, 15)).toBeNull()
    expect(recentJobs(settings, [...rows, future]).map(row => row.id)).toEqual(prior.map(row => row.id))

    vi.setSystemTime(new Date(2027, 0, 1))
    const five = recentJobs(settings, savedRows([...prior.slice(0, 4), fifth]))
    expect(projection(five, 10000, 15)?.adjustedCents).toBe(20000)
  } finally {
    vi.useRealTimers()
  }
})

test('L2 · four jobs leave the estimate alone, five suggest $220 and a $259 quote', () => {
  const rows = savedRows(history)
  const four = recentJobs(settings, rows.slice(0, 4))
  expect(four).toHaveLength(4)
  expect(projection(four, 20000, 15)).toBeNull()
  expect(projection(recentJobs(settings, rows), 20000, 15)).toEqual({
    factor: '1.10×', adjustedCents: 22000, quoteCents: 25900,
  })
})

test('filter before taking ten, newest calendar date first then lowest numeric ID', () => {
  const ten = Array.from({ length: 10 }, (_, i) => job(i + 1))
  const newest = job(11, 20000, 10000, '2026-01-16')
  const extra = job(12, 90000, 10000, '2026-01-17')
  const excluded = [
    { ...extra, actual: undefined }, { ...extra, estimate: null },
    ...[{ scopeChanged: true }, { scopeChanged: null }, { completionDate: null },
      { costs: [] }, { costs: extra.actual.costs.map(line => ({ ...line, cents: null })) },
    ].map(change => ({ ...extra, actual: { ...extra.actual, ...change } })),
    { ...extra, actual: { ...extra.actual, version: 2 } as unknown as typeof extra.actual },
    job(13, 100, 0, '2026-01-18'),
    { ...extra, templateId: 'other' }, { ...extra, templateVersion: 2 }, { ...extra, formulaVersion: 2 },
  ]
  const rows = savedRows(ten.reverse())
  expect(recentJobs(settings, rows)).toHaveLength(10)
  const sample = recentJobs(settings, savedRows([...ten, newest, ...excluded]))
  expect(sample.map(job => job.id)).toEqual([11, 1, 2, 3, 4, 5, 6, 7, 8, 9])
  expect(projection(sample, 20000, 15)?.adjustedCents).toBe(22000)
  const [revised] = savedRows([job(11, 20000, 10000, '2026-01-14')])
  expect(recentJobs(settings, [...rows, revised])).toEqual(recentJobs(settings, rows))
  expect(recentJobs(settings, [...rows.slice(1), revised]).at(-1)?.id).toBe(11)
  for (const change of [{ trade: 'woodworking' as const }, { templateId: 'other' }, { templateVersion: 2 }, { formulaVersion: 2 }]) {
    expect(recentJobs({ ...settings, ...change }, rows)).toEqual([])
  }
})

test('average ratios equally, include zero actuals and round only the final half cent up', () => {
  // (1/3 + 1/2 + 0 + 0 + 0) / 5 = 1/6, independent of the size of each job.
  const sample = recentJobs(settings, savedRows([job(1, 1, 3), job(2, 50, 100), job(3, 0), job(4, 0), job(5, 0)]))
  expect(projection(sample, 3, 0)?.adjustedCents).toBe(1)
  expect(projection(sample, 2, 0)?.adjustedCents).toBe(0)
  expect(projection(sample, 6000000, 0)?.adjustedCents).toBe(1000000)
  expect(projection(sample, 0, 15)).toMatchObject({ adjustedCents: 0, quoteCents: 0 })
})

test('exact floor and safe outputs even when the intermediate products exceed safe integers', () => {
  const sample = recentJobs(settings, savedRows(history))
  expect(projection(sample, 8000, 12)?.quoteCents).toBe(10000)
  expect(projection(sample, 8000, '12.000000000000000001')?.quoteCents).toBe(10100)
  expect(projection(sample, Number.MAX_SAFE_INTEGER, 0)).toMatchObject({ adjustedCents: null, quoteCents: null })
  expect(projection(sample, 8000000000000000, 10)).toMatchObject({ adjustedCents: 8800000000000000, quoteCents: null })
})
