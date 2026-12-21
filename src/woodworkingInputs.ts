import type { Field } from './NumericField'
import { decimal } from './money'
import { mediaConsole } from './seed'
import type { Job, Shop } from './types'

function boardFeet(value: ReturnType<typeof decimal>, text: string) {
  if (!text || (value && (value.units < 0n || value.units * 1_000n % value.scale !== 0n))) {
    return 'Enter 0 or more in steps of 0.001 bf.'
  }
}

export const shopFields = {
  benchHoursFree3Weeks: { label: 'Free bench hours in 3 weeks', unit: 'hr' },
  boothHoursFree3Weeks: { label: 'Free booth hours in 3 weeks', unit: 'hr' },
  boothHoursFree4Weeks: { label: 'Free booth hours in 4 weeks', unit: 'hr' },
  walnutOnHandBf: { label: 'Walnut on hand', unit: 'bf', validate: boardFeet },
  stockUnitCents: { label: 'Stock unit cost', unit: '$ / bf', money: true },
  importUnitCents: { label: 'Import unit price', unit: '$ / bf', money: true },
  importLeadDays: { label: 'Import lead time', unit: 'days', wholeDays: true },
  labourRateCents: { label: 'Labour rate', unit: '$ / hr', money: true },
  marginFloorPercent: { label: 'Margin floor', unit: '%', percentage: true },
} satisfies Partial<Record<keyof Shop, Field>>

export const needsFields = {
  benchHours: { label: 'Bench hours needed', unit: 'hr' },
  boothHours: { label: 'Booth hours needed', unit: 'hr' },
  walnutBf: { label: 'Walnut needed', unit: 'bf', validate: boardFeet },
  otherMaterialsCents: { label: 'Other materials', unit: '$', money: true },
  buildFinishDays: { label: 'Build and finish', unit: 'days', wholeDays: true },
} satisfies Partial<Record<keyof Job, Field>>

// The form parses edits. Check the typed revision too, before applying any formulas.
export function validateWoodworking(shop: Shop, job: Job) {
  if (job.templateId !== mediaConsole.id || job.templateVersion !== mediaConsole.version ||
      job.schemaVersion !== mediaConsole.schemaVersion) {
    throw new RangeError('Missing or incompatible woodworking template or input schema.')
  }
  validateWalnut(shop, job)
  if (job.deliveryWeeks !== 3 && job.deliveryWeeks !== 4) throw new RangeError('Unsupported delivery window.')
  if (shop.overheadPercent !== 18) throw new RangeError('Expected the fixed labour allocation.')
  for (const value of [job.benchHours, job.boothHours, shop.benchHoursFree3Weeks,
    shop.boothHoursFree3Weeks, shop.boothHoursFree4Weeks]) {
    if (value < 0 || !Number.isFinite(value) || !Number.isSafeInteger(Math.trunc(value))) throw new RangeError()
  }
  for (const value of [shop.importLeadDays, job.buildFinishDays, shop.stockUnitCents,
    shop.labourRateCents, job.otherMaterialsCents]) {
    if (value < 0 || !Number.isSafeInteger(value)) throw new RangeError()
  }
}

export function validateWalnut(shop: Shop, job: Job) {
  if (!Number.isSafeInteger(shop.importUnitCents) || shop.importUnitCents < 0) throw new RangeError()
  for (const value of [job.walnutBf, shop.walnutOnHandBf]) {
    if (!Number.isFinite(value) || !Number.isSafeInteger(Math.trunc(value)) || boardFeet(decimal(value), String(value))) {
      throw new RangeError('Walnut quantities must be nonnegative multiples of 0.001 bf.')
    }
  }
}
