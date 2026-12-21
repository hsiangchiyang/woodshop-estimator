type Trade = 'woodworking' | 'catering'
type RouteCase = {
  id: string
  group: 'clear' | 'unclear' | 'fallback'
  demo: keyof typeof requests
  start: 'W4' | 'C9'
  action: 'accept' | 'correct' | 'refuse' | 'Furniture' | 'Food service' | 'Skip'
    | 'empty' | 'unsupported' | 'unknown' | 'cancelled' | 'stale' | 'unavailable'
  template: Trade | 'keep'
  job: keyof typeof jobs
}

// Fixed topics and responses from design §11.1, independent of the demo menu.
export const requests = {
  'media-console': { topics: ['furniture'], response: 'woodworking' },
  'boxed-lunches': { topics: ['food'], response: 'catering' },
  'buffet-table': { topics: ['ambiguous'], response: null },
  'mixed-request': { topics: ['furniture', 'food'], response: null },
  '': { topics: [], response: null },
  plumbing: { topics: [], response: null },
  unknown: { topics: [], response: null },
} as const

// Hours, costs and payment dates otherwise follow the W1–W4, F1/F3 and C1 samples.
// Checks are bench/booth or portions/kitchen, then timing, margin and funding.
export const jobs = {
  W1: { trade: 'woodworking', weeks: 3, offer: 15000, deposit: 40, funds: 9000, checks: [true, false, false, false, true], fits: false },
  W2: { trade: 'woodworking', weeks: 3, offer: 19660, deposit: 40, funds: 9000, checks: [true, false, false, true, true], fits: false },
  W3: { trade: 'woodworking', weeks: 4, offer: 15000, deposit: 40, funds: 9000, checks: [true, true, true, false, true], fits: false },
  W4: { trade: 'woodworking', weeks: 4, offer: 19660, deposit: 40, funds: 9000, checks: [true, true, true, true, true], fits: true },
  F1: { trade: 'woodworking', weeks: 4, offer: 19660, deposit: 30, funds: null, checks: [true, true, true, true, null], fits: null },
  F3: { trade: 'woodworking', weeks: 4, offer: 19660, deposit: 30, funds: 8000, checks: [true, true, true, true, false], fits: false },
  C1: { trade: 'catering', capacity: 60, hours: 10, offer: 1000, funds: 380, checks: [true, true, true, true, true], fits: true },
  C9: { trade: 'catering', capacity: 60, hours: 9, offer: 1000, funds: 380, checks: [true, false, true, true, true], fits: false },
  C59: { trade: 'catering', capacity: 59, hours: 10, offer: 1000, funds: 380, checks: [false, true, true, true, true], fits: false },
  Ccash: { trade: 'catering', capacity: 60, hours: 10, offer: 1000, funds: 379.99, checks: [true, true, true, true, false], fits: false },
  Cprice: { trade: 'catering', capacity: 60, hours: 10, offer: 950, funds: 380, checks: [true, true, true, false, true], fits: false },
} as const

export const casesV1: RouteCase[] = [
  { id: 'R01', group: 'clear', demo: 'media-console', start: 'C9', action: 'accept', template: 'woodworking', job: 'W4' },
  { id: 'R02', group: 'clear', demo: 'media-console', start: 'W4', action: 'accept', template: 'woodworking', job: 'F3' },
  { id: 'R03', group: 'clear', demo: 'media-console', start: 'W4', action: 'correct', template: 'catering', job: 'C59' },
  { id: 'R04', group: 'clear', demo: 'media-console', start: 'C9', action: 'refuse', template: 'keep', job: 'C9' },
  { id: 'R05', group: 'clear', demo: 'boxed-lunches', start: 'W4', action: 'accept', template: 'catering', job: 'C1' },
  { id: 'R06', group: 'clear', demo: 'boxed-lunches', start: 'C9', action: 'accept', template: 'catering', job: 'Ccash' },
  { id: 'R07', group: 'clear', demo: 'boxed-lunches', start: 'C9', action: 'correct', template: 'woodworking', job: 'W2' },
  { id: 'R08', group: 'clear', demo: 'boxed-lunches', start: 'W4', action: 'refuse', template: 'keep', job: 'W4' },

  { id: 'R09', group: 'unclear', demo: 'buffet-table', start: 'C9', action: 'Furniture', template: 'woodworking', job: 'W3' },
  { id: 'R10', group: 'unclear', demo: 'buffet-table', start: 'W4', action: 'Food service', template: 'catering', job: 'Cprice' },
  { id: 'R11', group: 'unclear', demo: 'buffet-table', start: 'C9', action: 'Skip', template: 'woodworking', job: 'F1' },
  { id: 'R12', group: 'unclear', demo: 'mixed-request', start: 'C9', action: 'Furniture', template: 'woodworking', job: 'W1' },
  { id: 'R13', group: 'unclear', demo: 'mixed-request', start: 'W4', action: 'Food service', template: 'catering', job: 'C9' },
  { id: 'R14', group: 'unclear', demo: 'mixed-request', start: 'W4', action: 'Skip', template: 'catering', job: 'C1' },

  { id: 'R15', group: 'fallback', demo: '', start: 'C9', action: 'empty', template: 'woodworking', job: 'W4' },
  { id: 'R16', group: 'fallback', demo: 'plumbing', start: 'W4', action: 'unsupported', template: 'keep', job: 'W4' },
  { id: 'R17', group: 'fallback', demo: 'unknown', start: 'W4', action: 'unknown', template: 'catering', job: 'C59' },
  { id: 'R18', group: 'fallback', demo: 'boxed-lunches', start: 'C9', action: 'cancelled', template: 'woodworking', job: 'F3' },
  { id: 'R19', group: 'fallback', demo: 'media-console', start: 'W4', action: 'stale', template: 'catering', job: 'Ccash' },
  { id: 'R20', group: 'fallback', demo: 'mixed-request', start: 'C9', action: 'unavailable', template: 'woodworking', job: 'F1' },
]
