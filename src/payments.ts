import { financialPlan } from './finance'
import { plusDays, whole, type Day, type Receipts } from './receipts'
import { benchCutoff } from './schedule'
import type { Job, Shop } from './types'
import { calculateCost, type calculateImport, costLines, maximumProvisionalQuote } from './verdict'

export { PaymentError, splitPrice } from './receipts'

type SupplierMode = 'credit' | 'prepayment' | null
type OrderDetails =
  | { paymentDay: Day, invoiceDay?: Day, confirmedFree?: never }
  | { confirmedFree: true, releaseDay: Day }

export interface PaymentTerms extends Receipts {
  walnut: ReturnType<typeof walnutOrder>
  otherMaterialsInvoiceDay?: Day
  otherMaterialsDay: Day
  payrollDay: Day
  overhead?: { cents: number, day: Day }
}

// Bind confirmations and dates to the order they describe. Price-only edits keep them.
function orderKey(shop: Shop, job: Job, mode: SupplierMode) {
  return JSON.stringify([
    job.id, job.templateId, job.templateVersion, job.schemaVersion, job.walnutBf, shop.walnutOnHandBf,
    shop.importUnitCents, shop.importLeadDays, mode,
  ])
}

export function walnutOrder(shop: Shop, job: Job, mode: SupplierMode, input: OrderDetails | null = null) {
  if (mode !== null && mode !== 'credit' && mode !== 'prepayment') throw new RangeError('Invalid supplier terms.')
  let details: OrderDetails | null = null
  if (input?.confirmedFree === true) {
    if (input.releaseDay !== null) whole(input.releaseDay)
    details = { confirmedFree: true, releaseDay: input.releaseDay }
  } else if (input) {
    const { paymentDay, invoiceDay } = input
    if (paymentDay !== null) whole(paymentDay)
    if (invoiceDay != null) whole(invoiceDay)
    details = invoiceDay === undefined ? { paymentDay } : { paymentDay, invoiceDay }
  }
  return { key: orderKey(shop, job, mode), mode, details } as const
}

export function shipmentFor(shop: Shop, job: Job, cost: ReturnType<typeof calculateImport>, order: PaymentTerms['walnut']) {
  const transit = whole(shop.importLeadDays)
  const { mode } = order
  const stock = cost.importBf === 0
  const chargeable = cost.importCents > 0
  const current = order.key === orderKey(shop, job, mode)
  const compatible = chargeable ? !order.details?.confirmedFree : order.details?.confirmedFree === true
  const walnut = walnutOrder(shop, job, mode, current && !stock && compatible ? order.details : null)
  const { details } = walnut
  const status = stock ? 'stock' : chargeable ? 'chargeable' : details?.confirmedFree ? 'free' : 'unverified'
  const paymentDay = details && !details.confirmedFree ? details.paymentDay : null
  let releaseDay: Day = null
  if (details?.confirmedFree) releaseDay = details.releaseDay
  if (chargeable && mode !== null) releaseDay = mode === 'credit' ? 0 : paymentDay
  const arrivalDay = stock ? 0 : plusDays(releaseDay, transit, 'walnut')
  const shipment = {
    status, mode, paymentDay, releaseDay, arrivalDay, earliestArrivalDay: arrivalDay ?? transit,
  } as const
  return { walnut, shipment }
}

// A date must leave the build allowance and a nonempty window for each required operation.
// These are necessary conditions only. The owner still has to confirm usable hours.
function onTimeDays(shop: Shop, job: Job, deadline: number) {
  const days: number[] = []
  for (let day = 0; day <= deadline; day++) {
    const remaining = deadline - day - shop.importLeadDays
    if (remaining < job.buildFinishDays) break
    if (job.benchHours > 0 && day + shop.importLeadDays >= benchCutoff) break
    if (job.boothHours > 0 && remaining === 0) break
    days.push(day)
  }
  return days
}

export function woodworkingPayments(shop: Shop, job: Job, terms: PaymentTerms) {
  const cost = calculateCost(shop, job)
  if (terms.otherMaterialsInvoiceDay != null) whole(terms.otherMaterialsInvoiceDay)
  const { walnut, shipment } = shipmentFor(shop, job, cost, terms.walnut)
  const deliveryDay = job.deliveryWeeks * 7
  const obligations = [
    { id: 'walnut', day: shipment.paymentDay, cents: cost.importCents },
    { id: 'otherMaterials', day: terms.otherMaterialsDay, cents: cost.otherMaterialsCents },
    { id: 'payroll', day: terms.payrollDay, cents: cost.labourCents },
    ...(terms.overhead ? [{ id: 'overhead' as const, day: terms.overhead.day, cents: terms.overhead.cents }] : []),
  ] as const
  const prepayment = shipment.status === 'chargeable' &&
    shipment.mode === 'prepayment' && shipment.paymentDay === null
    ? { id: 'walnut' as const, days: onTimeDays(shop, job, deliveryDay) } : undefined
  let provisional
  if (shipment.status === 'unverified') {
    const bills = obligations.reduce((sum, line) => whole(sum + whole(line.cents)), 0)
    provisional = {
      reason: 'Provisional. Verify the walnut charge before relying on this price or margin.',
      maxQuoteCents: job.offerCents ?? maximumProvisionalQuote(shop, job, cost.costCents, Number.MAX_SAFE_INTEGER - bills),
    }
  }
  const { deposit, depositDay, balanceDelay } = terms
  return {
    lines: { costs: costLines(cost), obligations, deliveryDay, prepayment, provisional },
    commercial: { offerCents: job.offerCents, marginFloorPercent: shop.marginFloorPercent, deposit, depositDay, balanceDelay },
    details: { cost, shipment, terms: { ...terms, walnut } },
  }
}

// Payment-only callers need no schedule evidence or funding decision.
export function paymentPlan(shop: Shop, job: Job, terms: PaymentTerms) {
  const { lines, commercial, details } = woodworkingPayments(shop, job, terms)
  const { plan } = financialPlan({ ...lines, checks: [] }, commercial)
  return { ...plan, ...details }
}
