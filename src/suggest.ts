import type { Topic } from './disclosure'

export type Trade = 'woodworking' | 'catering'
export type Suggestion = { trade: Trade | null, reason: string }

// Local simulation. A null trade asks the owner to resolve the example.
export function suggestTrade(topics: readonly Topic[]): Suggestion {
  if (!topics.length) throw new Error('Choose a topic first.')
  if (topics.length > 1) return { trade: null, reason: 'The topics cover both trades.' }
  switch (topics[0]) {
    case 'furniture': return { trade: 'woodworking', reason: 'Furniture fits the woodworking template.' }
    case 'food': return { trade: 'catering', reason: 'Food service fits the catering template.' }
    case 'ambiguous': return { trade: null, reason: 'The topic could fit either trade.' }
  }
}
