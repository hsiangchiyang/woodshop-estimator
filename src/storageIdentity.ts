import * as metadata from '../package.json'

// Keep these names stable across upgrades, even if the package is renamed.
// Validate on storage access so a configuration error still allows an unsaved estimate.
export function storageKeys() {
  const id = metadata.storageId
  if (typeof id !== 'string' || !id || id.trim() !== id) throw new Error('Invalid storage identity')
  return { database: id, interruptedKey: id + ':deletion-interrupted' }
}
