import { expect, test } from 'vitest'
import { buffet, decideCatering } from '../src/catering'
import { decide } from '../src/decision'
import { sampleTerms } from '../src/PaymentFields'
import { seededJob, seededShop } from '../src/seed'
import { tradeTopics } from '../src/disclosure'
import { suggestTrade } from '../src/suggest'
import { casesV1, jobs, requests } from './decisionCases'

test('v1 requires every routing group and distinct cases', () => {
  const clear = casesV1.filter(row => row.group === 'clear')
  const unclear = casesV1.filter(row => row.group === 'unclear')
  const fallback = casesV1.filter(row => row.group === 'fallback')
  expect([clear.length, unclear.length, fallback.length]).toEqual([8, 6, 6])
  expect(new Set(casesV1.map(row => row.id)).size).toBe(20)
  for (const demo of ['media-console', 'boxed-lunches']) {
    const rows = clear.filter(row => row.demo === demo)
    expect(rows).toHaveLength(4)
    expect(rows.map(row => row.action)).toEqual(expect.arrayContaining(['accept', 'correct', 'refuse']))
  }
  for (const demo of ['buffet-table', 'mixed-request']) {
    expect(unclear.filter(row => row.demo === demo).map(row => row.action).sort())
      .toEqual(['Food service', 'Furniture', 'Skip'])
  }
  expect(fallback.map(row => row.action).sort())
    .toEqual(['cancelled', 'empty', 'stale', 'unavailable', 'unknown', 'unsupported'])
  expect(fallback.map(row => row.template)).toEqual(expect.arrayContaining(['woodworking', 'catering']))
})

function evaluate(job: typeof jobs[keyof typeof jobs]) {
  const funds = job.funds === null ? null : job.funds * 100
  const offerCents = job.offer * 100
  if (job.trade === 'catering') {
    return decideCatering({ ...buffet, offerCents, funds, capacity: job.capacity, usableHours: job.hours })
  }
  const work = { ...seededJob, offerCents, deliveryWeeks: job.weeks }
  const terms = { ...sampleTerms, deposit: { percent: job.deposit } }
  const { key } = decide(seededShop, work, terms, funds).schedule
  return decide(seededShop, work, terms, funds, { key, bench: 120, booth: job.weeks === 3 ? 27 : 44, inOrder: true })
}

for (const row of casesV1) {
  test(`v1 ${row.group} ${row.id} topics and simulated route`, () => {
    const expected = requests[row.demo]
    const topics = tradeTopics(row.demo)
    expect(topics).toEqual(expected.topics)
    if (row.action === 'cancelled' || row.action === 'stale') {
      expect(topics.length, 'A pending approval requires at least one topic').toBeGreaterThan(0)
    }
    if (row.group !== 'fallback') expect(suggestTrade(topics).trade).toBe(expected.response)
  })

  test(`v1 ${row.group} ${row.id} ${row.job} checks and decision`, () => {
    const job = jobs[row.job]
    if (row.template === 'keep') expect(row.job).toBe(row.start)
    else expect(job.trade).toBe(row.template)
    if (row.action === 'accept') expect(row.template).toBe(requests[row.demo].response)
    if (row.action === 'correct') expect(row.template).not.toBe(requests[row.demo].response)
    const result = evaluate(job)
    expect([...result.verdict.checks.map(check => check.pass), result.cash.pass]).toEqual(job.checks)
    expect(result.fits).toBe(job.fits)
  })
}
