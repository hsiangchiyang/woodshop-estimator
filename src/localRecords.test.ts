import { expect, test, vi } from 'vitest'
import { openRecords } from './localRecords'
import { storageKeys } from './storageIdentity'

const metadata = vi.hoisted(() => ({ name: 'renamed-estimator', storageId: undefined as unknown }))
vi.mock('../package.json', () => metadata)

test('renaming the package leaves the existing database and interruption key together', () => {
  metadata.storageId = 'existing-shop'
  expect(storageKeys()).toEqual({ database: 'existing-shop', interruptedKey: 'existing-shop:deletion-interrupted' })
})

test.each([undefined, '', ' shop ', 123])('invalid storage identity %j never opens a replacement database', async id => {
  metadata.storageId = id
  const open = vi.fn(() => { throw new Error('Unexpected database open') })
  vi.stubGlobal('indexedDB', { open })
  try {
    await expect(openRecords(() => {})).rejects.toThrow(/storage identity/i)
    expect(open).not.toHaveBeenCalled()
  } finally {
    vi.unstubAllGlobals()
  }
})
