import { expect, test } from 'vitest'
import { buffet, decideCatering } from './catering'
import { decide } from './decision'
import { walnutOrder } from './payments'
import { seededJob, seededShop } from './seed'
import { compatible, kitchenSettings, kitchenSnapshot, woodSettings, woodSnapshot, woodTerms } from './snapshots'

test('a saved replacement keeps its historical terms only and requires fresh supplier confirmation', () => {
  const shop = { ...seededShop, walnutOnHandBf: 79, importUnitCents: 0 }
  const job = { ...seededJob, deliveryWeeks: 4 as const, offerCents: 1966000 }
  const terms = {
    deposit: { percent: '40.000' }, depositDay: 0, balanceDelay: 7,
    walnut: walnutOrder(shop, job, 'prepayment', { confirmedFree: true, releaseDay: 0 }),
    otherMaterialsDay: 1, payrollDay: 21,
  }
  const { schedule } = decide(shop, job, terms, null)
  const hours = { key: schedule.key, bench: 120, booth: 44, inOrder: true }
  const saved = woodSnapshot(job, hours, decide(shop, job, terms, 900000, hours))
  expect(compatible({ ...woodSettings(shop), estimate: saved, id: 1 })).toBe(true)
  expect(saved).toMatchObject({ fits: true, costCents: 1599920, priceCents: 1966000 })
  const working = woodTerms(shop, job, saved.terms)
  expect(working.walnut.details).toBeNull()
  expect(decide(shop, job, working, 900000, hours).fits).toBeNull()
  expect(saved.terms.walnut.details).toEqual({ confirmedFree: true, releaseDay: 0 })
})

test('the original version, template and cost basis must agree before reopening', () => {
  const estimate = kitchenSnapshot(buffet, decideCatering(buffet))
  const record = { ...kitchenSettings(buffet), estimate, id: 1 }
  expect(compatible(record)).toBe(true)
  expect(compatible({ ...record, estimate: null })).toBe(true)
  for (const field of ['shopVersion', 'templateVersion', 'formulaVersion']) {
    expect(compatible({ ...record, [field]: 2 })).toBe(false)
    expect(compatible({ ...record, estimate: null, [field]: 2 })).toBe(false)
  }
  expect(compatible({ ...record, templateId: 'media-console' })).toBe(false)
  for (const change of [{ jobVersion: 2 }, { costCents: 83500 }, { costs: [] }, { priceCents: 1 }]) {
    expect(compatible({ ...record, estimate: { ...estimate, ...change } })).toBe(false)
  }
})

test('canonical decimal percentages retain exact precision but no raw edits or helper context', () => {
  const extra = { note: 'private', demo: 'boxed-lunches', permission: true, activity: ['food'] }
  const order = {
    ...buffet, ...extra, marginFloorPercent: '015.00000000000000000100',
    terms: { ...buffet.terms, ...extra, deposit: { percent: '4.0000000000000000001e1', ...extra } },
  }
  const settings = kitchenSettings(order)
  const estimate = kitchenSnapshot(order, decideCatering(order))
  const record = { ...settings, estimate, id: 1 }
  expect(settings.shop.marginFloorPercent).toBe('15.000000000000000001')
  expect(estimate.terms.deposit).toEqual({ percent: '40.000000000000000001' })
  expect(JSON.stringify(record)).not.toMatch(/private|lunch|food|permission|activity/)
  expect(compatible(record)).toBe(true)
})
