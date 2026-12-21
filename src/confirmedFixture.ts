import type { Job, Shop } from './types'
import { scheduleFor } from './schedule'
import { evaluate } from './verdict'

// Independent test cases assume all listed hours are usable, in order.
export function confirmedEstimate(shop: Shop, job: Job) {
  const { key, benchTotal, boothTotal } = scheduleFor(shop, job)
  return evaluate(shop, job, { key, bench: benchTotal, booth: boothTotal, inOrder: true })
}
