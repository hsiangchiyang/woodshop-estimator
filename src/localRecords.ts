import { compareActual, futureCompletion, type Actual } from './actuals'
import { compatible, type Saved, type Snapshot } from './snapshots'
import { storageKeys } from './storageIdentity'

type Stored = Saved & { actual?: Actual }
export type Change = { add: Snapshot } | { remove: number } | 'clear'
  | { record: Saved, previous?: Actual, actual: Actual | null }

// A replacement database can reuse both the ID and the contents of a job.
// Only the connection that loaded the list can act on it.
export interface RecordSession {
  db: IDBDatabase
  active: boolean
}

export function openRecords(onLost: () => void) {
  return new Promise<RecordSession>((resolve, reject) => {
    const { database } = storageKeys()
    const open = indexedDB.open(database, 1)
    open.onupgradeneeded = () => open.result.createObjectStore('records', { keyPath: 'id', autoIncrement: true })
    open.onerror = () => reject()
    open.onblocked = () => {
      open.onsuccess = () => open.result.close()
      reject()
    }
    open.onsuccess = () => {
      const db = open.result
      const session = { db, active: true }
      db.onversionchange = db.onclose = () => {
        if (!session.active) return
        session.active = false
        db.close()
        onLost()
      }
      resolve(session)
    }
  })
}

// A new baseline always inserts. Read the resulting list in the same transaction,
// and report success only once it commits, including on quota failures.
export async function localRecords(session: RecordSession, change?: Change) {
  if (!session.active) throw new Error('Saved list is out of date')
  const listeners = new AbortController()
  return new Promise<Stored[]>((resolve, reject) => {
    // Clearing site data during a confirmation can close the connection
    // without a final transaction event. Release the pending action either way.
    const lost = () => reject(new Error('Saved list is out of date'))
    session.db.addEventListener('close', lost, { signal: listeners.signal })
    session.db.addEventListener('versionchange', lost, { signal: listeners.signal })
    const transaction = session.db.transaction('records', change ? 'readwrite' : 'readonly')
    transaction.onabort = () => reject()
    try {
      const store = transaction.objectStore('records')
      function readList() {
        const list = store.getAll()
        transaction.oncomplete = () => resolve(list.result)
      }
      if (change && change !== 'clear' && 'actual' in change) {
        // Store the one actual with its job so removal is atomic. Check the
        // version seen by the editor before replacing anything in another tab.
        const { record, previous, actual } = change
        const read = store.get(record.id)
        read.onsuccess = () => {
          try {
            const { actual: current, ...original } = read.result as Stored
            if (!session.active || !original.estimate || !compatible(original) ||
                JSON.stringify(original) !== JSON.stringify(record) ||
                JSON.stringify(current) !== JSON.stringify(previous)) {
              transaction.abort()
              return
            }
            if (current !== undefined) compareActual(original.estimate, current)
            // A previously saved future date must still allow correction or deletion.
            if (actual) {
              compareActual(original.estimate, actual)
              if (futureCompletion(actual.completionDate)) throw new RangeError()
            }
            store.put(actual ? { ...original, actual } : original)
            readList()
          } catch {
            transaction.abort()
          }
        }
        return
      }
      if (change === 'clear') store.clear()
      else if (change && 'add' in change) store.add(change.add)
      else if (change) store.delete(change.remove)
      readList()
      // Ask the browser to commit without waiting for request callbacks.
      if (change === 'clear' || (change && 'remove' in change)) transaction.commit?.()
    } catch {
      transaction.abort()
      reject()
    }
  }).finally(() => listeners.abort())
}
