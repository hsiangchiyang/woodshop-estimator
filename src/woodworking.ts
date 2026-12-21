import { woodworkingPayments, type PaymentTerms } from './payments'
import { scheduleFor, type Availability } from './schedule'
import { mediaConsole } from './seed'
import type { Job, Shop } from './types'
import { operationalChecks } from './verdict'
import { needsFields, shopFields, validateWoodworking } from './woodworkingInputs'

function prepare(shop: Shop, job: Job, terms: PaymentTerms, hours?: Availability) {
  const { lines, commercial, details } = woodworkingPayments(shop, job, terms)
  const schedule = scheduleFor(shop, job, details.shipment)
  const checks = operationalChecks(job, details.cost.importBf, schedule, hours)
  return { facts: { ...lines, checks }, commercial, details, schedule }
}

export const woodworking = {
  ...mediaConsole, shopFields, needsFields, validate: validateWoodworking, prepare,
}
