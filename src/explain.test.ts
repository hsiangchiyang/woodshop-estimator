import { expect, test } from 'vitest'
import { checkOutcomes } from './disclosure'
import { explainChecks } from './explain'
import { confirmedEstimate } from './confirmedFixture'
import { seededJob, seededShop } from './seed'

const checks = confirmedEstimate(seededShop, seededJob).checks

test('P2 all checks passing gives no promise, even with “: short” in every reason', () => {
  const passed = checks.map(check => ({ ...check, pass: true, reason: 'Delivery: short notice.' }))
  expect(explainChecks(checkOutcomes(passed, true, false))).toBe('All checks pass under the current assumptions.')
})

test('P2 a missed margin alone prevents an all-clear', () => {
  const priceOnly = checks.map(check => ({ ...check, pass: check.name !== 'money' }))
  expect(explainChecks(checkOutcomes(priceOnly, true, false))).toBe('The price misses the required margin.')
})

test('P2 name every failed check without figures', () => {
  const failed = checks.map(check => ({ ...check, pass: false }))
  expect(explainChecks(checkOutcomes(failed, false, false))).toBe(
    'Bench time falls short. Booth work does not fit the schedule. The work cannot finish in time. The price misses the required margin. Available funds fall short.')
})

test('P2 ask for confirmation of every unknown instead of claiming a failure', () => {
  expect(explainChecks(checkOutcomes([], null, false))).toBe(
    'Confirm usable bench hours. Check booth availability and, if needed, the order of work. Verify material timing. Check costs before relying on the margin. Verify payment dates and available funds.')
})
