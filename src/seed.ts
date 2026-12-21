import type { Job, JobTemplate, Shop } from './types'

export const seededShop: Shop = {
  benchHoursFree3Weeks: 120,
  boothHoursFree3Weeks: 27,
  boothHoursFree4Weeks: 44,
  walnutOnHandBf: 24,
  stockUnitCents: 3_600,
  importUnitCents: 4_800,
  importLeadDays: 12,
  labourRateCents: 5_500,
  overheadPercent: 18,
  marginFloorPercent: 15,
}

export const mediaConsole: JobTemplate = {
  id: 'media-console',
  version: 1,
  schemaVersion: 1,
  name: 'Walnut media console',
  benchHours: 96,
  boothHours: 32,
  walnutBf: 80,
  buildFinishDays: 10,
  otherMaterialsCents: 484_800,
}

export const seededJob: Job = {
  id: 'walnut-console',
  templateId: mediaConsole.id,
  templateVersion: mediaConsole.version,
  schemaVersion: mediaConsole.schemaVersion,
  deliveryWeeks: 3,
  offerCents: 1_500_000,
  benchHours: mediaConsole.benchHours,
  boothHours: mediaConsole.boothHours,
  walnutBf: mediaConsole.walnutBf,
  buildFinishDays: mediaConsole.buildFinishDays,
  otherMaterialsCents: mediaConsole.otherMaterialsCents,
}
