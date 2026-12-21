import { expect, test } from 'vitest'
import { suggestTrade } from './suggest'

test('the simulation suggests a template for a single clear topic and explains why', () => {
  expect(suggestTrade(['furniture'])).toMatchObject({ trade: 'woodworking', reason: expect.stringMatching(/furniture/i) })
  expect(suggestTrade(['food'])).toMatchObject({ trade: 'catering', reason: expect.stringMatching(/food/i) })
})

test('the simulation leaves unclear choices to the owner and rejects an empty list', () => {
  expect(suggestTrade(['ambiguous']).trade).toBeNull()
  expect(suggestTrade(['furniture', 'food']).trade).toBeNull()
  expect(() => suggestTrade([])).toThrow()
})
