import { expect, test } from 'vitest'
import { actualCosts, compareActual } from './actuals'

const original = {
  provisional: false,
  costCents: 10000,
  costs: [{ id: 'ingredients', cents: 10000 }, { id: 'labour', cents: 0 }, { id: 'overhead', cents: 0 }],
}

test.each([
  [11000, 1000, '10.00%'], [9000, -1000, '-10.00%'], [10000, 0, '0.00%'], [0, -10000, '-100.00%'],
])('signed difference from the original $100, actual %i cents', (ingredients, difference, percent) => {
  const actual = actualCosts(original, '2024-02-29', false, { ingredients, labour: 0 })
  expect(compareActual(original, actual)).toEqual({ exclusions: [], total: ingredients, difference, percent })
})

test('overhead rounds half up on labour, with exact percentages and safe totals', () => {
  const actual = actualCosts(original, '2026-01-01', true, { ingredients: 0, labour: 25 })
  expect(actual.costs[2]).toEqual({ id: 'overhead', cents: 5 })
  expect(compareActual(original, actual)).toEqual({
    exclusions: ['scope changed'], total: 30, difference: -9970, percent: '-99.70%',
  })
  expect(() => actualCosts(original, null, null, { ingredients: Number.MAX_SAFE_INTEGER, labour: 1 })).toThrow()
})

test('zero estimate keeps the dollar variance while an unfinished job has no final comparison', () => {
  const zero = { ...original, costCents: 0, costs: original.costs.map(line => ({ ...line, cents: 0 })) }
  const actual = actualCosts(zero, '2026-01-01', false, { ingredients: 100, labour: 0 })
  expect(compareActual(zero, actual)).toEqual({ exclusions: ['zero estimate'], total: 100, difference: 100, percent: null })
  const partial = actualCosts(original, null, null, { ingredients: 0 })
  expect(partial.costs.map(line => line.cents)).toEqual([0, null, null])
  expect(compareActual(original, partial)).toEqual({
    exclusions: ['unfinished work', 'scope unconfirmed', 'missing costs'], total: null, difference: null, percent: null,
  })
})

test('reject incompatible versions, invalid dates, changed categories and unsafe amounts', () => {
  const actual = actualCosts(original, '2026-01-01', false, { ingredients: 100, labour: 0 })
  const [food, labour, overhead] = actual.costs
  for (const changes of [
    { version: 2 }, { completionDate: '2025-02-29' }, { completionDate: '1/5/2026' }, { scopeChanged: 'false' },
    { costs: [food, labour] }, { costs: [food, food, overhead] }, { costs: [food, labour, { ...overhead, cents: 1 }] },
    { costs: [{ id: 'stock', cents: 100 }, labour, overhead] }, { notes: 'private' },
    ...[-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1].map(cents => ({ costs: [{ ...food, cents }, labour, overhead] })),
  ]) expect(() => compareActual(original, { ...actual, ...changes } as typeof actual)).toThrow()
})

test('a malformed allocation cannot stand in for unknown overhead', () => {
  const actual = actualCosts(original, null, null, { ingredients: 0 })
  actual.costs[2].cents = NaN
  expect(() => compareActual(original, actual)).toThrow()
})
