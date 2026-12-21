import { buffet, catering, decideCatering, type CateringDecision, type Order } from './catering'
import { decide, type Decision, type Estimate } from './decision'
import { marginCoverage } from './finance'
import { decimal, quantityText } from './money'
import { walnutOrder, type PaymentTerms } from './payments'
import type { Availability } from './schedule'
import { mediaConsole, seededJob } from './seed'
import type { Job, Shop } from './types'
import { costLines } from './verdict'
import { woodworking } from './woodworking'

// Preserve exact percentages without retaining the owner's typed representation.
function percent(value: string | number) {
  const parsed = decimal(value)
  if (!parsed || parsed.units < 0n) throw new RangeError()
  return quantityText(parsed)
}

const versions = { shopVersion: 1, formulaVersion: 1 }

export function woodSettings(shop: Shop) {
  const { benchHoursFree3Weeks, boothHoursFree3Weeks, boothHoursFree4Weeks, walnutOnHandBf,
    stockUnitCents, importUnitCents, importLeadDays, labourRateCents, overheadPercent } = shop
  return {
    ...versions, trade: 'woodworking' as const, templateId: mediaConsole.id, templateVersion: mediaConsole.version,
    shop: { benchHoursFree3Weeks, boothHoursFree3Weeks, boothHoursFree4Weeks, walnutOnHandBf,
      stockUnitCents, importUnitCents, importLeadDays, labourRateCents, overheadPercent,
      marginFloorPercent: percent(shop.marginFloorPercent) },
  }
}

export function kitchenSettings(order: Order) {
  const { capacity, ingredientCents, rateCents, marginFloorPercent } = order
  return {
    ...versions, trade: 'catering' as const, templateId: catering.id, templateVersion: catering.version,
    shop: { capacity, ingredientCents, rateCents, marginFloorPercent: percent(marginFloorPercent) },
  }
}

function payments({ deposit, depositDay, balanceDelay, payrollDay, overhead }: Order['terms'] | PaymentTerms) {
  return {
    deposit: deposit.cents === undefined ? { percent: percent(deposit.percent) } : { cents: deposit.cents },
    depositDay, balanceDelay, payrollDay,
    overhead: overhead && { cents: overhead.cents, day: overhead.day },
  }
}

function result({ plan, verdict, fits, cash }: Estimate) {
  return {
    funds: cash.availableCents, fits, costCents: verdict.costCents,
    priceCents: plan.priceCents, provisional: plan.priceProvisional,
  }
}

export function woodSnapshot(job: Job, hours: Availability, current: Decision) {
  const { deliveryWeeks, offerCents, benchHours, boothHours, walnutBf, otherMaterialsCents, buildFinishDays } = job
  const { terms, cost } = current.plan
  const { walnut, otherMaterialsDay, otherMaterialsInvoiceDay } = terms
  const { mode, details } = walnut
  return {
    jobVersion: job.schemaVersion,
    job: { deliveryWeeks, offerCents, benchHours, boothHours, walnutBf, otherMaterialsCents, buildFinishDays },
    hours: { bench: hours.bench, booth: hours.booth, inOrder: hours.inOrder },
    terms: {
      ...payments(terms), otherMaterialsDay, otherMaterialsInvoiceDay,
      walnut: { mode, details: details?.confirmedFree ? { confirmedFree: true as const, releaseDay: details.releaseDay }
        : details && { paymentDay: details.paymentDay, invoiceDay: details.invoiceDay } },
    },
    ...result(current), costs: costLines(cost),
  }
}

export function kitchenSnapshot(order: Order, current: CateringDecision) {
  const { portions, kitchenHours, eventDay, ingredientDays, prepDays, offerCents, usableHours, terms } = order
  const { ingredientCents, labourCents, overheadCents } = current.plan.cost
  return {
    jobVersion: order.schemaVersion,
    job: { portions, kitchenHours, eventDay, ingredientDays, prepDays, offerCents },
    usableHours, terms: { ...payments(terms), ingredientDay: terms.ingredientDay },
    ...result(current), costs: [
      { id: 'ingredients', cents: ingredientCents }, { id: 'labour', cents: labourCents }, { id: 'overhead', cents: overheadCents },
    ],
  }
}

export type WoodRecord = ReturnType<typeof woodSettings> & { estimate: ReturnType<typeof woodSnapshot> | null }
export type KitchenRecord = ReturnType<typeof kitchenSettings> & { estimate: ReturnType<typeof kitchenSnapshot> | null }
export type Snapshot = WoodRecord | KitchenRecord
export type Saved = Snapshot & { id: number }

export function woodTerms(shop: Shop, job: Job, terms: NonNullable<WoodRecord['estimate']>['terms'], historical = false) {
  const { mode, details } = terms.walnut
  // A replacement and its release date must be verified again, even with unchanged stock.
  return { ...terms, walnut: walnutOrder(shop, job, mode, !historical && details?.confirmedFree ? null : details) }
}

// Check each record in isolation. Never migrate or rewrite data while reading.
// Rebuild from the supported schema and verify the original decision before reuse.
export function compatible(record: Saved) {
  try {
    const { id } = record
    if (!Number.isSafeInteger(id) || id < 1) return false
    if (record.shopVersion !== versions.shopVersion || record.formulaVersion !== versions.formulaVersion) return false
    marginCoverage(record.shop.marginFloorPercent)
    if (record.trade === 'woodworking') {
      const { shop, estimate } = record
      const settings = woodSettings(shop)
      const job = { ...seededJob, ...estimate?.job }
      woodworking.validate(shop, job)
      let original = null
      if (estimate) {
        const terms = woodTerms(shop, job, estimate.terms, true)
        const { schedule } = woodworking.prepare(shop, job, terms)
        const hours = { ...estimate.hours, key: schedule.key }
        const current = decide(shop, job, terms, estimate.funds, hours)
        original = woodSnapshot(job, hours, current)
      }
      return matches(record, { ...settings, estimate: original, id })
    }
    if (record.trade === 'catering') {
      const { estimate } = record
      const order = { ...buffet, ...record.shop, ...estimate?.job }
      catering.validate(order)
      let original = null
      if (estimate) {
        const { terms, funds, usableHours } = estimate
        const input = { ...order, terms, funds, usableHours }
        original = kitchenSnapshot(input, decideCatering(input))
      }
      return matches(record, { ...kitchenSettings(order), estimate: original, id })
    }
  } catch {
    return false
  }
  return false
}

function matches(actual: Saved, expected: Saved) {
  return JSON.stringify(actual) === JSON.stringify(expected)
}
