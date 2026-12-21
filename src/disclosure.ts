import type { CateringCheck } from './catering'
import type { Check } from './types'

export type Topic = 'furniture' | 'food' | 'ambiguous'

// Only fixed examples supply topics. Labels and customer notes stay outside the payload.
export const demoRequests = [
  { id: 'media-console', label: 'Walnut media console', topics: ['furniture'] },
  { id: 'boxed-lunches', label: 'Boxed lunches for 24', topics: ['food'] },
  { id: 'buffet-table', label: 'Buffet table', topics: ['ambiguous'] },
  { id: 'mixed-request', label: 'Oak desk and boxed lunches', topics: ['furniture', 'food'] },
  { id: 'plumbing', label: 'Plumbing repair', topics: [] },
  { id: '', label: 'No example', topics: [] },
] as const satisfies readonly { id: string, label: string, topics: readonly Topic[] }[]

export function tradeTopics(exampleId: string): readonly Topic[] {
  return demoRequests.find(example => example.id === exampleId)?.topics ?? []
}

export function checkOutcomes(checks: readonly (Check | CateringCheck)[], funding: boolean | null, noDay: boolean) {
  const pass = (name: (Check | CateringCheck)['name']) => checks.find(check => check.name === name)?.pass
  const bench = pass('bench')
  const booth = pass('booth')
  const portions = pass('portions')
  const kitchen = pass('kitchen')
  const catering = portions !== undefined || kitchen !== undefined
  const timing = noDay ? false : pass(catering ? 'timing' : 'walnut')
  const margin = pass('money')

  // Construct only fixed keys. An unknown result has no outcome, even in memory.
  const capacity = catering ? {
    ...(typeof portions === 'boolean' ? { portionsKnown: true as const, portionsFit: portions } : { portionsKnown: false as const }),
    ...(typeof kitchen === 'boolean' ? { kitchenKnown: true as const, kitchenFits: kitchen } : { kitchenKnown: false as const }),
  } : {
    ...(typeof bench === 'boolean' ? { benchKnown: true as const, benchFits: bench } : { benchKnown: false as const }),
    ...(typeof booth === 'boolean' ? { boothKnown: true as const, boothFits: booth } : { boothKnown: false as const }),
  }
  return {
    ...capacity,
    ...(typeof timing === 'boolean' ? { timingKnown: true as const, timingFits: timing } : { timingKnown: false as const }),
    ...(typeof margin === 'boolean' ? { marginKnown: true as const, marginMet: margin } : { marginKnown: false as const }),
    ...(typeof funding === 'boolean' ? { fundingKnown: true as const, fundingCovered: funding } : { fundingKnown: false as const }),
  }
}
