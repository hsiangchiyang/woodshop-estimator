import type { shipmentFor } from './payments'
import type { Job, Shop } from './types'

export const benchCutoff = 21

export function scheduleFor(shop: Shop, job: Job, shipment?: ReturnType<typeof shipmentFor>['shipment']) {
  const wait = shipment?.earliestArrivalDay ?? (job.walnutBf > shop.walnutOnHandBf ? shop.importLeadDays : 0)
  const confirmed = shipment?.arrivalDay !== null
  const deadline = job.deliveryWeeks * 7
  const benchTotal = shop.benchHoursFree3Weeks
  const boothTotal = job.deliveryWeeks === 3 ? shop.boothHoursFree3Weeks : shop.boothHoursFree4Weeks
  // Price edits don't change which hours can be used.
  const key = JSON.stringify([
    job.id, job.templateId, job.templateVersion, job.schemaVersion, deadline, job.benchHours, job.boothHours, job.walnutBf,
    job.buildFinishDays, shop.walnutOnHandBf, shop.importLeadDays, benchTotal,
    shop.boothHoursFree3Weeks, shop.boothHoursFree4Weeks,
    shipment?.status, shipment?.mode, shipment?.releaseDay, shop.importUnitCents,
  ])
  return { key, wait, confirmed, deadline, benchTotal, boothTotal }
}

export interface Availability {
  key: string
  bench?: number
  booth?: number
  inOrder?: boolean
}
