import { expect, test } from 'vitest'
import { checkOutcomes } from './disclosure'
import { woodworking } from './woodworking'
import { decide } from './decision'
import { walnutOrder } from './payments'
import { seededJob, seededShop as shop } from './seed'

const work = { ...seededJob, deliveryWeeks: 4 as const, offerCents: 1_966_000 }
const terms = {
  deposit: { percent: 40 }, depositDay: 0, balanceDelay: 7,
  walnut: walnutOrder(shop, work, 'credit', { paymentDay: 1 }),
  otherMaterialsDay: 1, payrollDay: 21,
}

test.each([
  { templateId: '' }, { templateId: 'unknown' },
  { templateVersion: 0 }, { schemaVersion: 2 },
])('reject an incompatible console before pricing it: %j', identity => {
  expect(() => decide(shop, { ...work, ...identity }, terms, 900_000)).toThrow(/template/i)
})

test('W4 sends separate cost and cash lines with only the commercial terms', () => {
  const { facts, commercial } = woodworking.prepare(shop, work, terms)
  expect(commercial).toStrictEqual({
    marginFloorPercent: 15, offerCents: 1_966_000, deposit: { percent: 40 }, depositDay: 0, balanceDelay: 7,
  })
  expect(facts).toStrictEqual({
    deliveryDay: 28, prepayment: undefined, provisional: undefined,
    costs: [
      { id: 'stock', cents: 86_400 }, { id: 'walnut', cents: 268_800 },
      { id: 'otherMaterials', cents: 484_800 }, { id: 'labour', cents: 704_000 },
      { id: 'overhead', cents: 126_720 },
    ],
    obligations: [
      { id: 'walnut', day: 1, cents: 268_800 }, { id: 'otherMaterials', day: 1, cents: 484_800 },
      { id: 'payroll', day: 21, cents: 704_000 },
    ],
    checks: [
      expect.objectContaining({ name: 'bench', pass: null }),
      expect.objectContaining({ name: 'booth', pass: null }),
      expect.objectContaining({ name: 'walnut', pass: true }),
    ],
  })
})

test.each([
  [95, 44, true, 10, false, true, true],
  [120, 31, true, 10, true, false, true],
  [120, 44, false, 10, true, false, true],
  [120, 44, true, 17, true, true, false],
] as const)('each operational failure survives a profitable price and covered funding (%i, %i, %s, %i)',
  (bench, booth, inOrder, buildFinishDays, benchFits, boothFits, timingFits) => {
    const job = { ...work, buildFinishDays }
    const { key } = woodworking.prepare(shop, job, terms).schedule
    const result = decide(shop, job, terms, 900_000, { key, bench, booth, inOrder })
    expect(result.fits).toBe(false)
    expect(result.verdict.profitCents).toBe(295_280)
    expect(result.cash.timeline?.requiredCents).toBe(671_200)
    expect(checkOutcomes(result.verdict.checks, result.cash.pass, result.noDay)).toStrictEqual({
      benchKnown: true, benchFits, boothKnown: true, boothFits, timingKnown: true, timingFits,
      marginKnown: true, marginMet: true, fundingKnown: true, fundingCovered: true,
    })
  },
)

test('the template validator rejects finer stock and invalid hours before applying rates', () => {
  expect(() => woodworking.validate({ ...shop, walnutOnHandBf: 79.9999 }, work)).toThrow(RangeError)
  expect(() => woodworking.validate(shop, { ...work, benchHours: NaN })).toThrow(RangeError)
})
