import { evaluateFinancials } from './finance'
import { addQuantities, lineCost, quantity, quantityText } from './money'
import { whole, type Day, type Receipts } from './receipts'
import type { Field } from './NumericField'
import { days } from './verdict'

interface CateringTerms extends Receipts {
  ingredientDay: Day
  payrollDay: Day
  overhead?: { cents: number, day: Day }
}

export interface Order {
  templateId: string
  templateVersion: number
  schemaVersion: number
  portions: number
  capacity: number
  ingredientCents: number
  kitchenHours: number
  usableHours: number | null
  rateCents: number
  eventDay: number
  ingredientDays: number
  prepDays: number
  offerCents: number | null
  marginFloorPercent: number | string
  terms: CateringTerms
  funds: number | null
}

const template = { id: 'buffet', version: 1, schemaVersion: 1, name: 'Buffet service' }

export const buffet: Order = {
  templateId: template.id, templateVersion: template.version, schemaVersion: template.schemaVersion,
  portions: 60, capacity: 60, ingredientCents: 800, kitchenHours: 10, usableHours: 10, rateCents: 3000,
  eventDay: 3, ingredientDays: 1, prepDays: 1, offerCents: 100000, marginFloorPercent: 15,
  terms: { deposit: { cents: 40000 }, depositDay: 0, ingredientDay: 1, payrollDay: 2, balanceDelay: 1 },
  funds: 38000,
}

const fields = {
  portions: { label: 'Portions', unit: 'qty', validate: value =>
    !value || value.units <= 0n || value.units % value.scale ? 'Enter a whole number of portions above zero.' : undefined },
  capacity: { label: 'Service capacity', unit: 'portions', validate: value =>
    !value || value.units < 0n || value.units % value.scale ? 'Enter a whole number of portions, 0 or more.' : undefined },
  ingredientCents: { label: 'Ingredient cost per portion', unit: '$', money: true },
  kitchenHours: { label: 'Kitchen hours needed', unit: 'hr' },
  rateCents: { label: 'Labour rate', unit: '$ / hr', money: true },
  eventDay: { label: 'Event day', unit: 'day', wholeDays: true },
  ingredientDays: { label: 'Ingredient lead time', unit: 'days', wholeDays: true },
  prepDays: { label: 'Preparation time', unit: 'days', wholeDays: true },
} satisfies Partial<Record<keyof Order, Field>>

function validate(order: Order) {
  if (order.templateId !== template.id || order.templateVersion !== template.version ||
      order.schemaVersion !== template.schemaVersion) throw new RangeError('Incompatible catering template or schema.')
  if (!whole(order.portions)) throw new RangeError('A buffet needs at least one portion.')
  for (const value of [order.capacity, order.ingredientCents, order.rateCents,
    order.ingredientDays, order.prepDays, order.eventDay]) whole(value)
  for (const hours of [order.kitchenHours, order.usableHours ?? 0]) {
    if (!Number.isFinite(hours) || hours < 0 || !Number.isSafeInteger(Math.trunc(hours))) throw new RangeError()
  }
}

function operationalChecks(order: Order) {
  const { capacity, portions, eventDay, ingredientDays, prepDays, kitchenHours, usableHours } = order
  const missing = portions - capacity
  const service = {
    name: 'portions', have: capacity, need: portions, pass: missing <= 0,
    reason: missing > 0 ? `Short by ${missing} ${missing === 1 ? 'portion' : 'portions'}.` : 'Within service capacity.',
  } as const

  const closed = ingredientDays >= eventDay
  const have = kitchenHours === 0 ? null : closed ? 0 : usableHours
  const kitchen = {
    name: 'kitchen', have, need: kitchenHours,
    pass: kitchenHours === 0 ? true : have === null ? null : have >= kitchenHours,
    reason: kitchenHours === 0 ? 'No kitchen work required.'
      : closed ? 'No kitchen time between ingredient arrival and the event.'
      : have === null ? 'Confirm usable kitchen hours after the ingredients arrive.'
      : have >= kitchenHours ? 'Enough usable kitchen time.'
      : `Short by ${quantityText(addQuantities(kitchenHours, -have))} hr in the kitchen.`,
  } as const

  // Whole event days require a gap for positive work, even with zero prep days.
  const needsWindow = kitchenHours > 0 && prepDays === 0
  const finish = BigInt(ingredientDays) + BigInt(needsWindow ? 1 : prepDays)
  const late = finish - BigInt(eventDay)
  const timing = {
    name: 'timing', have: eventDay, need: String(finish), pass: late <= 0n,
    reason: `Ingredients arrive on day ${ingredientDays}, ` +
      (ingredientDays > eventDay ? `${days(ingredientDays - eventDay)} after the event.`
        : `leaving ${days(eventDay - ingredientDays)} for ${days(prepDays)} of prep.`) +
      (needsWindow ? ' Kitchen work requires an event after arrival day.' : '') +
      (late > 0n ? ` Short by ${days(late)}.` : ''),
  } as const
  return [service, kitchen, timing]
}

export type CateringCheck = ReturnType<typeof operationalChecks>[number]

function prepare(order: Order) {
  validate(order)
  const { terms, offerCents, marginFloorPercent } = order
  const { ingredientDay, payrollDay, overhead, deposit, depositDay, balanceDelay } = terms
  const ingredientCents = lineCost(quantity(order.portions), order.ingredientCents)
  const labourCents = lineCost(quantity(order.kitchenHours), order.rateCents)
  const overheadCents = lineCost(quantity(18), labourCents, 100n)
  const costs = [
    { id: 'ingredients', cents: ingredientCents },
    { id: 'labour', cents: labourCents },
    { id: 'overhead', cents: overheadCents },
  ]
  const obligations = [
    { id: 'ingredients', day: ingredientDay, cents: ingredientCents },
    { id: 'payroll', day: payrollDay, cents: labourCents },
    ...(overhead ? [{ id: 'overhead' as const, ...overhead }] : []),
  ] as const
  return {
    facts: { costs, obligations, deliveryDay: order.eventDay, checks: operationalChecks(order) },
    commercial: { offerCents, marginFloorPercent, deposit, depositDay, balanceDelay },
    cost: { ingredientCents, labourCents, overheadCents },
  }
}

export const catering = { ...template, fields, validate, prepare }

export function decideCatering(order: Order) {
  const { facts, commercial, cost } = catering.prepare(order)
  const result = evaluateFinancials(facts, commercial, order.funds)
  return { ...result, plan: { ...result.plan, cost, terms: order.terms } }
}

export type CateringDecision = ReturnType<typeof decideCatering>
