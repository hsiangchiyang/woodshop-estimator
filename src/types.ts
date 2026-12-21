export interface Shop {
  benchHoursFree3Weeks: number
  boothHoursFree3Weeks: number
  boothHoursFree4Weeks: number
  walnutOnHandBf: number
  stockUnitCents: number
  importUnitCents: number
  importLeadDays: number
  labourRateCents: number
  overheadPercent: number
  // Retain decimal input that cannot round-trip through a number.
  marginFloorPercent: number | string
}

interface Needs {
  benchHours: number
  boothHours: number
  walnutBf: number
  buildFinishDays: number
  otherMaterialsCents: number
}

export interface JobTemplate extends Needs {
  version: number
  schemaVersion: number
  id: string
  name: string
}

export interface Job extends Needs {
  id: string
  templateId: string
  templateVersion: number
  schemaVersion: number
  deliveryWeeks: 3 | 4
  offerCents: number | null
}

// The two values use hours for capacity, calendar days for walnut and cents for money.
export type Check = {
  // null means there is not enough evidence to decide.
  pass: boolean | null
  reason: string
} & (
  // Skipped work has no availability measurement. Zero means no hours are free.
  | { name: 'bench' | 'booth', have: number | null, need: number, upperBound?: boolean }
  | { name: 'money', have: number, need: number }
  // Day totals above the safe integer range use exact decimal strings.
  | { name: 'walnut', have: number, need: number | string }
)

export interface Verdict {
  checks: Check[]
  costCents: number
  suggestedQuoteCents: number
  minimumOfferCents: number
  profitCents: number
  marginPercent: number | null
  fits: boolean | null
}
