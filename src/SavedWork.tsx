import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { ActualCosts, lines } from './ActualCosts'
import type { Actual } from './actuals'
import { localRecords, openRecords, type Change, type RecordSession } from './localRecords'
import { dollars, floorText } from './money'
import { savedRows } from './learning'
import { RecentJobs } from './RecentJobs'
import type { Saved, Snapshot } from './snapshots'
import { storageKeys } from './storageIdentity'

export interface SavedWorkControls {
  reopen: (record: Saved) => void
  pendingDeletion: RefObject<HTMLParagraphElement | null>
}

function label(record: Saved) {
  const { id, estimate, shop, trade } = record
  const kind = trade === 'woodworking' ? 'Walnut media console' : 'Buffet service'
  if (!estimate) return `#${id} · ${trade === 'woodworking' ? 'Woodshop' : 'Kitchen'} · ${floorText(shop.marginFloorPercent)} margin floor`
  const price = estimate.provisional ? 'Provisional' : estimate.job.offerCents === null ? 'Quote' : 'Offer'
  const decision = estimate.fits === null ? 'Needs review' : estimate.fits ? 'Yes' : 'No'
  return `#${id} · ${kind} · ${price} ${dollars(estimate.priceCents)} · Historical decision · ${decision}`
}

function walnutHistory(record: Saved) {
  if (record.trade !== 'woodworking' || !record.estimate) return null
  const { details, mode } = record.estimate.terms.walnut
  if (record.estimate.job.walnutBf <= record.shop.walnutOnHandBf) return 'Full stock. No walnut order.'
  if (details?.confirmedFree) return 'Reconfirm the no-charge replacement and release day.'
  const day = details?.paymentDay
  return `Walnut ${mode === 'prepayment' ? 'prepayment' : 'payment'} ${day == null ? 'day unknown' : 'on day ' + day}. Re-enter supplier dates if the order changes.`
}

export function History({ record }: { record: Saved }) {
  const { estimate } = record
  return (
    <section className="panel history" aria-label={estimate ? 'Historical estimate' : 'Reopened settings'}>
      <h2>{estimate ? 'Historical estimate' : 'New job with saved settings'}</h2>
      <p>{label(record)}</p>
      {estimate && <>
        <p>Cost {dollars(estimate.costCents)} · {estimate.costs.map(line =>
          `${lines[line.id]} ${dollars(line.cents)}`).join(' · ')}</p>
        <p>Deposit {estimate.terms.deposit.cents === undefined ? floorText(estimate.terms.deposit.percent)
          : dollars(estimate.terms.deposit.cents)} · Funds {estimate.funds === null ? 'unknown' : dollars(estimate.funds)}
          {record.trade === 'woodworking' && ` · ${record.shop.walnutOnHandBf} bf on hand`} · Formula v{record.formulaVersion}</p>
        {record.trade === 'woodworking' && <p>{walnutHistory(record)}</p>}
      </>}
      <p><strong>Working copy below.</strong> Recheck {record.trade === 'woodworking' && 'stock, '}usable hours and available funds. Saving again creates a separate record.</p>
    </section>
  )
}

interface Props extends SavedWorkControls {
  settings: () => Snapshot
  estimate: (() => Snapshot) | null
  invalidShop: boolean
}

const unconfirmed = 'Deletion could not be confirmed. Check the saved list and try again if needed.'

const unsaved = 'Actual costs were not saved. Check for changes in another tab and reload before retrying.'
const lost = 'Saved data may have changed or been cleared. Refresh the saved list before continuing. Your current estimate is still available.'
const unavailable = 'Could not access saved data. No changes saved. You can keep estimating without saving.'

function guardDeletion() {
  function warn(event: BeforeUnloadEvent) {
    event.preventDefault()
    event.returnValue = true
  }
  function markInterrupted() {
    // Only a warning for this tab. Never store or replay a removal request.
    try { sessionStorage.setItem(storageKeys().interruptedKey, '1') } catch { /* Storage may be unavailable. */ }
  }
  window.addEventListener('beforeunload', warn)
  window.addEventListener('pagehide', markInterrupted)
  return () => {
    window.removeEventListener('beforeunload', warn)
    window.removeEventListener('pagehide', markInterrupted)
  }
}

function takeInterruptionWarning() {
  try {
    const { interruptedKey } = storageKeys()
    if (sessionStorage.getItem(interruptedKey) !== '1') return false
    sessionStorage.removeItem(interruptedKey)
    return true
  } catch {
    return false
  }
}

export function SavedWork({ settings, estimate, invalidShop, reopen, pendingDeletion }: Props) {
  const [records, setRecords] = useState<ReturnType<typeof savedRows>>([])
  const [session, setSession] = useState<RecordSession>()
  const [refresh, setRefresh] = useState(0)
  const [busy, setBusy] = useState(true)
  const [message, setMessage] = useState('')
  const status = useRef<HTMLParagraphElement>(null)
  const changes = useRef<BroadcastChannel | null>(null)
  const readId = useRef(0)
  const [sampleStatus, setSampleStatus] = useState<'ready' | 'checking' | 'failed'>('ready')

  // Read only from the connection that supplied the list. Keep the rows mounted
  // during the check so unchanged jobs retain their unsaved edits.
  const recheck = useCallback(async (source: RecordSession) => {
    if (!source.active) return
    const id = ++readId.current
    setSampleStatus('checking')
    try {
      const list = await localRecords(source)
      if (!source.active || id !== readId.current) return
      setRecords(savedRows(list))
      setSampleStatus('ready')
    } catch {
      if (source.active && id === readId.current) setSampleStatus('failed')
    }
  }, [])

  async function update(change: Change) {
    if (!session?.active) return false
    setBusy(true)
    const updatingActual = change !== 'clear' && 'actual' in change
    const deleting = change === 'clear' || 'remove' in change || (updatingActual && !change.actual)
    const stopGuard = deleting ? guardDeletion() : undefined
    if (deleting) {
      pendingDeletion.current = status.current
      setMessage('Deleting… Wait for confirmation before switching templates or leaving this page.')
    } else if (updatingActual) setMessage('Saving actual costs…')
    try {
      const list = await localRecords(session, change)
      if (!session.active) return false
      // Only signal committed changes. No job details leave this tab.
      changes.current?.postMessage(null)
      setRecords(savedRows(list))
      setMessage(change === 'clear' ? 'Saved data cleared.'
        : deleting ? 'Deleted on this device.' : 'Saved on this device.')
      return true
    } catch {
      if (session.active) setMessage(deleting ? unconfirmed : updatingActual ? unsaved : unavailable)
      return false
    } finally {
      stopGuard?.()
      if (deleting) pendingDeletion.current = null
      setBusy(false)
    }
  }

  useEffect(() => {
    let disposed = false
    let source: RecordSession | undefined
    function refreshList() {
      if (source && !disposed) void recheck(source)
    }
    function invalidate() {
      if (disposed) return
      setSession(undefined)
      setRecords([])
      setMessage(lost)
    }
    async function load() {
      setBusy(true)
      try {
        source = await openRecords(invalidate)
        if (disposed) return source.db.close()
        if (typeof BroadcastChannel !== 'undefined') {
          changes.current = new BroadcastChannel('saved-records-changed')
          changes.current.onmessage = refreshList
        }
        window.addEventListener('focus', refreshList)
        setSampleStatus('ready')
        const list = await localRecords(source)
        if (disposed || !source.active) return
        setRecords(savedRows(list))
        setSession(source)
        setMessage(takeInterruptionWarning() && list.length ? unconfirmed : '')
      } catch {
        source?.db.close()
        if (!disposed && source?.active !== false) setMessage(unavailable)
      } finally {
        if (!disposed) setBusy(false)
      }
    }
    void load()
    return () => {
      disposed = true
      readId.current++
      window.removeEventListener('focus', refreshList)
      changes.current?.close()
      changes.current = null
      source?.db.close()
    }
  }, [refresh, recheck])
  useEffect(() => {
    pendingDeletion.current?.scrollIntoView({ block: 'nearest' })
    if (message === unconfirmed || message === unsaved || message === lost) status.current?.focus()
  }, [message, pendingDeletion])

  function remove(record?: Saved, previous?: Actual) {
    const prompt = !record ? 'Clear all saved settings, estimates and actual costs for this app?'
      : previous ? `Delete only the actual costs for #${record.id}?`
      : `Delete saved record #${record.id}${record.estimate ? ' and any actual costs' : ''}?`
    if (window.confirm(prompt + ' This cannot be undone. The working copy stays open. Wait for deletion to finish before leaving.')) {
      void update(!record ? 'clear' : previous ? { record, previous, actual: null } : { remove: record.id })
    }
  }

  function group(jobs: boolean) {
    const kind = jobs ? 'estimate' : 'settings'
    const entries = records.filter(({ record }) => !!record.estimate === jobs)
    return (
      <div>
        <h3>{jobs ? 'Estimates' : 'Shop settings'}</h3>
        {jobs
          ? <button disabled={busy || !session || !estimate} onClick={() => estimate && update({ add: estimate() })}>Save estimate</button>
          : <button disabled={busy || !session || invalidShop} onClick={() => update({ add: settings() })}>Save shop settings</button>}
        {entries.map(({ record, actual, available, comparison }) => (
          <div className="saved-row" key={record.id}>
            <p>{available ? label(record) : 'Incompatible or unreadable. Excluded. Original kept.'}</p>
            <button disabled={busy || !available} onClick={() => reopen(record)}>Reopen {kind}</button>
            <button disabled={busy} onClick={() => remove(record)}>Delete {kind}</button>
            {/* Clearing browser storage can give a different job the same numeric ID. */}
            {available && record.estimate && <ActualCosts key={JSON.stringify(record)}
              estimate={record.estimate} actual={actual} comparison={comparison} busy={busy}
              save={next => update({ record, previous: actual, actual: next })}
              remove={() => remove(record, actual)} />}
          </div>
        ))}
      </div>
    )
  }

  return (
    <section id="saved" className="panel saved" aria-labelledby="saved-title">
      <h2 id="saved-title">Save on this device</h2>
      <p>Anyone using this browser profile can see saved figures. Clearing browser data removes them.
        Notes, demo choices and helper activity stay out of saves.</p>
      <p>Settings open a fresh sample. Each estimate keeps its own shop snapshot even if you delete the settings.</p>
      <p ref={status} tabIndex={-1} aria-live="polite">{message}</p>
      {!session && !busy && <button onClick={() => setRefresh(value => value + 1)}>Refresh saved list</button>}
      {session && estimate && (sampleStatus === 'failed'
        ? <p>Could not check recent jobs. <button onClick={() => recheck(session)}>Retry comparison</button></p>
        : <RecentJobs current={estimate()} rows={records} checking={sampleStatus === 'checking'} recheck={() => recheck(session)} />)}
      <div className="saved-groups">{group(false)}{group(true)}</div>
      {!!records.length && <button disabled={busy} onClick={() => remove()}>Clear all saved data</button>}
    </section>
  )
}
