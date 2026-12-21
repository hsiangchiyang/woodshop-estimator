import type { CateringDecision } from './catering'
import { evaluateFinancials } from './finance'
import type { PaymentTerms } from './payments'
import type { Availability } from './schedule'
import type { Job, Shop } from './types'
import { woodworking } from './woodworking'

export function decide(shop: Shop, job: Job, terms: PaymentTerms, funds: number | null, hours?: Availability) {
  const { facts, commercial, details, schedule } = woodworking.prepare(shop, job, terms, hours)
  const result = evaluateFinancials(facts, commercial, funds)
  const plan = { ...result.plan, ...details }
  const complete = plan.cashComplete && funds !== null && schedule.confirmed
  return { ...result, plan, schedule, complete }
}

export type Decision = ReturnType<typeof decide>
export type Estimate = Decision | CateringDecision
