import { scheduleFor } from './schedule'
import { expect, test } from 'vitest'
import { seededJob, seededShop } from './seed'
import { evaluate } from './verdict'

const fourWeeks = { ...seededJob, deliveryWeeks: 4 as const, offerCents: 1_966_000 }

test('W7: an exact 28-day fit cannot restore bench hours after day 21', () => {
  const verdict = evaluate({ ...seededShop, importLeadDays: 22 }, { ...fourWeeks, buildFinishDays: 6 })
  expect(verdict.checks[2]).toMatchObject({ name: 'walnut', need: 28, pass: true })
  expect(verdict.fits).toBe(false)
  expect(verdict.checks[0]).toMatchObject({ name: 'bench', pass: false, have: 0 })
})

test.each([0, 20, 21, 22])('bench availability with wood on day %i', importLeadDays => {
  const shop = { ...seededShop, importLeadDays, walnutOnHandBf: 79.999 }
  const job = { ...fourWeeks, buildFinishDays: 6 }
  const schedule = scheduleFor(shop, job)
  expect(schedule.wait).toBe(importLeadDays)
  expect(evaluate(shop, job, { key: schedule.key, bench: 96, booth: 32, inOrder: true }).fits)
    .toBe(importLeadDays < 21)
})

test('no capacity or sequencing required for a skipped operation', () => {
  const shop = { ...seededShop, importLeadDays: 28 }
  const job = { ...fourWeeks, buildFinishDays: 0, benchHours: 0 }
  expect(evaluate(shop, job).checks[1]).toMatchObject({ pass: false, have: 0 })
  expect(evaluate(shop, { ...job, boothHours: 0 }).fits).toBe(true)
  const earlier = { ...shop, importLeadDays: 27 }
  expect(evaluate(earlier, job, { key: scheduleFor(earlier, job).key, booth: 32 }).fits).toBe(true)
})

test('W8: a missing fact leaves the decision open unless another check fails', () => {
  const key = scheduleFor(seededShop, fourWeeks).key
  const hours = { key, bench: 96, booth: 32 }
  expect(evaluate(seededShop, fourWeeks, hours).fits).toBeNull()
  expect(evaluate(seededShop, fourWeeks, { ...hours, inOrder: false }).fits).toBe(false)
  const confirmed = { ...hours, inOrder: true }
  expect(evaluate(seededShop, fourWeeks, confirmed).fits).toBe(true)
  expect(evaluate(seededShop, { ...fourWeeks, offerCents: null }, confirmed).fits).toBe(true)
  expect(evaluate({ ...seededShop, importLeadDays: 13 }, fourWeeks, confirmed).fits).toBeNull()
  expect(evaluate(seededShop, fourWeeks, { key, bench: 95.9 })).toMatchObject({
    fits: false, checks: [
      { pass: false, reason: 'Short by 0.1 hours' }, { pass: null }, { pass: true }, { pass: true },
    ],
  })
  expect(evaluate(seededShop, fourWeeks, { ...confirmed, booth: 45 }).fits).toBeNull()
})

test('an insufficient total proves a shortage even with no usable hours reported', () => {
  const shop = { ...seededShop, boothHoursFree4Weeks: 29 }
  const verdict = evaluate(shop, fourWeeks)
  expect(verdict.fits).toBe(false)
  expect(verdict.checks[0].pass).toBeNull()
  expect(verdict.checks[1]).toMatchObject({ pass: false, upperBound: true, reason: 'Short by at least 3 hours' })
  const key = scheduleFor(shop, fourWeeks).key
  expect(evaluate(shop, fourWeeks, { key, booth: 5 }).checks[1].reason).toBe('Short by 27 hours')
  expect(evaluate(shop, fourWeeks, { key, booth: 0 }).checks[1].reason).toBe('Short by 32 hours')
})

test.each([21, 22])('arrival on day %i blocks confirmation even with 44 usable booth hours', importLeadDays => {
  const shop = { ...seededShop, importLeadDays }
  const job = { ...fourWeeks, buildFinishDays: 6 }
  const key = scheduleFor(shop, job).key
  for (const inOrder of [undefined, true]) {
    const result = evaluate(shop, job, { key, booth: 44, inOrder })
    expect(result.fits).toBe(false)
    expect(result.checks[0].pass).toBe(false)
    expect(result.checks[1]).toMatchObject({ pass: null, reason: expect.stringContaining('bench window') })
  }
  expect(evaluate(shop, job, { key, booth: 31 }).checks[1].pass).toBe(false)
})
