import { marginCoverage, prices, priceVerdict } from './finance'
import { addQuantities, lineCost, quantity, quantityText } from './money'
import { benchCutoff, scheduleFor, type Availability } from './schedule'
import type { Check, Job, Shop, Verdict } from './types'
import { validateWalnut, validateWoodworking } from './woodworkingInputs'

// Shipment timing depends on the shortage and its rounded charge, even if
// pricing stock or labour would put the estimate outside the supported range.
export function calculateImport(shop: Shop, job: Job) {
  validateWalnut(shop, job)
  return priceImport(shop, job)
}

function priceImport(shop: Shop, job: Job) {
  const stockBf = Math.min(job.walnutBf, shop.walnutOnHandBf)
  const remaining = addQuantities(job.walnutBf, -stockBf)
  const importCents = lineCost(remaining, shop.importUnitCents)
  const importBf = Number(quantityText(remaining))
  return { stockBf, importBf, importCents }
}

export function calculateCost(shop: Shop, job: Job) {
  validateWoodworking(shop, job)
  const { stockBf, importBf, importCents } = priceImport(shop, job)
  const stockCents = lineCost(quantity(stockBf), shop.stockUnitCents)
  const materialsCents = stockCents + importCents + job.otherMaterialsCents
  const hours = addQuantities(job.benchHours, job.boothHours)
  const labourCents = lineCost(hours, shop.labourRateCents)
  const overheadCents = lineCost(quantity(shop.overheadPercent), labourCents, 100n)

  return {
    stockBf,
    stockCents,
    importBf,
    importCents,
    otherMaterialsCents: job.otherMaterialsCents,
    materialsCents,
    labourCents,
    overheadCents,
    costCents: materialsCents + labourCents + overheadCents,
  }
}

function hoursCheck(name: 'bench' | 'booth', have: number, need: number, upperBound = false): Check {
  const pass = have >= need
  let reason = 'Enough hours'
  if (!pass) {
    const short = quantityText(addQuantities(need, -have))
    reason = `Short by ${upperBound ? 'at least ' : ''}${short} ${short === '1' ? 'hour' : 'hours'}`
  }
  return { name, have, need, pass, reason, upperBound }
}

export function days(count: number | bigint | string) {
  return `${count} ${String(count) === '1' ? 'day' : 'days'}`
}

function calendarDays(have: number, wait: number, build: number) {
  // Two safe inputs can exceed the safe range together. Subtract before converting.
  const total = BigInt(wait) + BigInt(build)
  const spare = BigInt(have) - total
  const need = total > BigInt(Number.MAX_SAFE_INTEGER) ? total.toString() : Number(total)
  return { need, spare }
}

function walnutCheck(job: Job, importBf: number, wait: number, confirmed: boolean): Check {
  const have = job.deliveryWeeks * 7
  const { need, spare } = calendarDays(have, wait, job.buildFinishDays)
  let result = 'Exact fit'
  if (spare < 0n) result = `Short by ${days(-spare)}`
  if (spare > 0n) result = `${days(spare)} to spare`

  let supply = 'No import or wait.'
  if (importBf > 0) {
    const quantity = importBf.toLocaleString('en-US', { maximumFractionDigits: 3 })
    const timing = wait > have ? 'past the deadline' : `leaving ${days(have - wait)}`
    if (!confirmed) {
      const reason = `Earliest arrival for ${quantity} bf is day ${wait}. Allow ${days(job.buildFinishDays)} to build and finish.`
      return { name: 'walnut', have, need, pass: spare < 0n ? false : null,
        reason: spare < 0n ? `Short by at least ${days(-spare)}. ${reason}` : reason }
    }
    supply = `Importing ${quantity} bf takes ${days(wait)}, ${timing}.`
  }
  const reason = `${result}. ${supply} You need ${days(job.buildFinishDays)} to build and finish.`
  return { name: 'walnut', have, need, pass: spare >= 0n, reason }
}

// Only the unit price of an unverified shipment can change in this projection.
export function maximumProvisionalQuote(shop: Shop, job: Job, knownCostCents: number, importLimitCents: number) {
  const remaining = addQuantities(job.walnutBf, -shop.walnutOnHandBf)
  const { coverage, scale } = marginCoverage(shop.marginFloorPercent)
  const max = BigInt(Number.MAX_SAFE_INTEGER)
  // The highest safe whole-dollar price must still cover the cost at this margin.
  const maxCostCents = (max / 100n) * coverage / scale
  const limit = Math.min(importLimitCents, Number(maxCostCents) - knownCostCents)

  // A charge at limit + half a cent rounds up and is already too high.
  const exclusive = (2n * BigInt(limit) + 1n) * remaining.scale
  const maxRate = (exclusive - 1n) / (2n * remaining.units)
  const chargeCents = lineCost(remaining, Number(maxRate < max ? maxRate : max))
  return prices(knownCostCents + chargeCents, shop.marginFloorPercent).suggestedQuoteCents
}

function capacityCheck(
  name: 'bench' | 'booth', need: number, total: number, usable: number | undefined,
  arrival: number, cutoff: number, confirmed: boolean,
): Check {
  if (need === 0) return { name, need, have: null, pass: true, reason: 'No hours required.' }
  if (arrival >= cutoff) {
    const closed = hoursCheck(name, 0, need)
    return {
      ...closed,
      reason: `Window closed. Wood arrives ${confirmed ? 'on' : 'no earlier than'} day ${arrival}. The ${name} cutoff is day ${cutoff}. ${closed.reason}.`,
    }
  }
  if (usable !== undefined && Number.isFinite(usable) && usable >= 0 && usable <= total) {
    return hoursCheck(name, usable, need)
  }
  // A known upper bound can disprove a fit, but cannot prove one.
  if (total < need) return hoursCheck(name, total, need, true)
  return { name, need, have: total, upperBound: true, pass: null, reason: `Enter usable ${name} hours after the wood arrives.` }
}

export function costLines(cost: ReturnType<typeof calculateCost>) {
  return [
    { id: 'stock', cents: cost.stockCents },
    { id: 'walnut', cents: cost.importCents },
    { id: 'otherMaterials', cents: cost.otherMaterialsCents },
    { id: 'labour', cents: cost.labourCents },
    { id: 'overhead', cents: cost.overheadCents },
  ]
}

export function operationalChecks(
  job: Job, importBf: number, schedule: ReturnType<typeof scheduleFor>, availability?: Availability,
) {
  const { key, wait, confirmed, deadline, benchTotal, boothTotal } = schedule
  const hours = confirmed && availability?.key === key ? availability : undefined
  const bench = capacityCheck('bench', job.benchHours, benchTotal, hours?.bench, wait, benchCutoff, confirmed)
  const booth = capacityCheck('booth', job.boothHours, boothTotal, hours?.booth, wait, deadline, confirmed)
  if (job.benchHours > 0 && job.boothHours > 0 && booth.pass !== false) {
    if (hours?.inOrder === false) {
      booth.pass = false
      booth.reason = 'The booth cannot follow the bench work in time.'
    } else if (wait >= benchCutoff) {
      booth.pass = null
      booth.reason = 'The bench window is closed. Recheck the work order after changing the schedule.'
    } else if (hours?.inOrder === undefined) {
      booth.pass = null
      booth.reason += ' Confirm the bench work can finish before the booth starts.'
    }
  }

  return [bench, booth, walnutCheck(job, importBf, wait, confirmed)]
}

export function evaluate(shop: Shop, job: Job, availability?: Availability): Verdict {
  const cost = calculateCost(shop, job)
  const checks = operationalChecks(job, cost.importBf, scheduleFor(shop, job), availability)
  return priceVerdict(costLines(cost), checks, {
    offerCents: job.offerCents, marginFloorPercent: shop.marginFloorPercent,
  })
}
