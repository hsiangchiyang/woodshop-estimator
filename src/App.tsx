import { Counteroffer } from './Counteroffer'
import { useRef, useState } from 'react'
import { NumericField, useNumericFields } from './NumericField'
import { PaymentError, shipmentFor, walnutOrder, type PaymentTerms } from './payments'
import { decide } from './decision'
import { CashTimeline } from './CashTimeline'
import { PaymentFields, sampleTerms, usePayments } from './PaymentFields'
import { ActivitySession, DisclosurePanel } from './DisclosurePanel'
import { CustomerNotes, DecisionPanel } from './DecisionPanel'
import { CateringEstimate } from './CateringEstimate'
import { History, SavedWork, type SavedWorkControls } from './SavedWork'
import { woodSettings, woodSnapshot, woodTerms, type Saved, type WoodRecord } from './snapshots'
import { negotiate } from './negotiation'
import { benchCutoff, scheduleFor, type Availability } from './schedule'
import { seededJob, seededShop } from './seed'
import { woodworking } from './woodworking'
import type { Trade } from './suggest'
import type { Job, Shop } from './types'
import { calculateImport, days } from './verdict'

const { shopFields, needsFields } = woodworking

interface ScheduleProps {
  job: Job
  schedule: ReturnType<typeof scheduleFor>
  hours: Availability
  fields: ReturnType<typeof useNumericFields>
  showTiming: boolean
  onChange: (hours: Availability) => void
}

function Schedule({ job, schedule, hours, fields, showTiming, onChange }: ScheduleProps) {
  const { key, wait, deadline, benchTotal, boothTotal } = schedule
  const bench = job.benchHours > 0 && wait < benchCutoff
  const booth = job.boothHours > 0 && wait < deadline
  const sample = hours === sampleHours
  if (!schedule.confirmed) return showTiming ? (
    <p className="schedule">Confirm when the walnut will ship in Payment terms, then recheck usable hours and work order.</p>
  ) : null
  if (!showTiming && (sample || (!bench && !booth))) return null

  function field(name: 'bench' | 'booth', limit: number) {
    function setHours(value?: number) {
      onChange({ ...hours, [name]: value, inOrder: undefined })
    }
    return <NumericField {...fields.field(name)} label={`Usable ${name} hours`} unit="hr" maxHours={limit}
      hint={showTiming ? `Up to ${limit} hr` : undefined}
      value={hours[name] ?? null} onValue={setHours} onEmpty={() => setHours()} />
  }

  return (
    <section className="schedule" aria-labelledby="schedule-title">
      <h3 id="schedule-title">Work after the walnut arrives</h3>
      {showTiming && <p>Wood ready on day {wait} · {days(Math.max(0, deadline - wait))} left until delivery.</p>}
      {sample ? (
        <>
          <p>The sample assumes {hours.bench} bench hours and {hours.booth} booth hours are usable in that order. Check your own bookings before committing.</p>
          <button type="button" onClick={() => onChange({ key })}>Enter my usable hours</button>
        </>
      ) : (bench || booth) && (
        <>
          <p>Count only time after arrival. Bench work ends by day {benchCutoff}, booth work by day {deadline}. Reserve the time separately.</p>
          <div className="job-fields">
            {bench && field('bench', benchTotal)}
            {booth && field('booth', boothTotal)}
          </div>
          {bench && booth && (
            <div className="field">
              <label htmlFor="order">Bench before booth</label>
              <select id="order" value={hours.inOrder === undefined ? '' : hours.inOrder ? 'yes' : 'no'}
                onChange={event => {
                  const order = event.currentTarget.value
                  onChange({ ...hours, inOrder: order === '' ? undefined : order === 'yes' })
                }}>
                <option value="">Order unconfirmed</option>
                <option value="yes">Yes, the booth is available after bench work</option>
                <option value="no">No, the work cannot fit in that order</option>
              </select>
            </div>
          )}
        </>
      )}
    </section>
  )
}

const sampleHours: Availability = {
  key: decide(seededShop, seededJob, sampleTerms, null).schedule.key,
  bench: seededShop.benchHoursFree3Weeks, booth: seededShop.boothHoursFree3Weeks, inOrder: true,
}

function WoodworkingEstimate({ saved, ...controls }: { saved?: WoodRecord } & SavedWorkControls) {
  const [shop, setShop] = useState<Shop>(saved?.shop ?? seededShop)
  const [job, setJob] = useState({ ...seededJob, ...saved?.estimate?.job })
  const [stockMissing, setStockMissing] = useState(!!saved)
  const stockEntryOrder = useRef<PaymentTerms['walnut'] | null>(null)
  const shopInputs = useNumericFields()
  const inputs = useNumericFields()
  const usableHours = useNumericFields()
  const [hours, setHours] = useState<Availability>(saved ? { key: '' } : sampleHours)

  function resetHours() {
    usableHours.reset()
    setHours({ key: '' })
  }

  const [initialTerms] = useState(() => {
    if (!saved) return sampleTerms
    if (saved.estimate) return woodTerms(shop, job, saved.estimate.terms)

    // Settings start a sample job. Its supplier dates belong only to the sample order.
    const walnut = walnutOrder(shop, job, sampleTerms.walnut.mode)
    return walnut.key === sampleTerms.walnut.key ? sampleTerms : { ...sampleTerms, walnut }
  })
  const payments = usePayments(shop, job, resetHours, initialTerms, saved ? null : 900_000)

  function resetIfChanged(nextShop: Shop, nextJob: Job, enteringStock = false) {
    if (scheduleFor(nextShop, nextJob).key !== scheduleFor(shop, job).key) resetHours()
    if (!enteringStock) stockEntryOrder.current = null
    payments.checkOrder(nextShop, nextJob, undefined, stockEntryOrder.current)
    if (nextShop.walnutOnHandBf === saved?.shop.walnutOnHandBf) stockEntryOrder.current = null
  }

  function updateShop<K extends keyof Shop>(key: K, value: Shop[K]) {
    if (key === 'walnutOnHandBf' && stockMissing) {
      // Typing 24 passes through 2. Keep only the terms still valid at the first digit.
      stockEntryOrder.current = payments.terms.walnut
      setStockMissing(false)
    }
    const next = { ...shop, [key]: value }
    resetIfChanged(next, job, key === 'walnutOnHandBf')
    setShop(next)
  }

  function updateJob<K extends keyof Job>(key: K, value: Job[K]) {
    const next = { ...job, [key]: value }
    resetIfChanged(shop, next)
    setJob(next)
  }

  const invalid = stockMissing || shopInputs.invalid || inputs.invalid || usableHours.invalid || payments.invalid
  let estimate = null
  let charge
  let paymentError
  let schedule
  let message = 'Correct the highlighted fields to see the decision.'
  try {
    estimate = decide(shop, job, payments.terms, payments.funds, hours)
    charge = estimate.plan.cost.importCents
    schedule = estimate.schedule
  } catch (error) {
    if (!(error instanceof RangeError)) throw error
    // Keep edits tied to the real shipment even when another cost is invalid.
    // If the shipment itself is invalid, no hours can be confirmed yet.
    try {
      const order = calculateImport(shop, job)
      charge = order.importCents
      const { shipment } = shipmentFor(shop, job, order, payments.terms.walnut)
      schedule = scheduleFor(shop, job, shipment)
    } catch (shipmentError) {
      if (!(shipmentError instanceof RangeError)) throw shipmentError
    }
    if (error instanceof PaymentError) paymentError = error
    message = paymentError?.message ?? 'A cost, price or payment is outside the supported range. Check the amounts, dates and margin floor.'
  }
  const current = invalid ? null : estimate
  if (stockMissing) message = 'Enter current walnut on hand in Shop snapshot before checking the new decision.'

  return (
    <>
      <DecisionPanel current={current} floor={shop.marginFloorPercent} message={message}
        sampleFunds={!saved && !payments.fields.field('funds').edit}
        assumptions={<>Bench cutoff · Day {benchCutoff} &nbsp; / &nbsp; Fixed overhead · {shop.overheadPercent}% of labour</>}>
        {current && <Counteroffer current={current} trials={negotiate(shop, job, hours, current)} />}
        {!stockMissing && schedule && <Schedule schedule={schedule} job={job} hours={hours} fields={usableHours} showTiming={!!current}
          onChange={next => setHours({ ...next, key: schedule.key })} />}
      </DecisionPanel>
      <section className="panel job-panel" aria-labelledby="job-title">
        <h2 id="job-title">Job details</h2>
        <div className="job-template">
          <strong>{woodworking.name}</strong>
          <small>Woodworking template · {saved?.estimate ? 'Working copy' : 'Edit the sample values below.'}</small>
        </div>
        <div className="job-fields">
          <div className="field">
            <label htmlFor="delivery">Delivery window</label>
            <select id="delivery" value={job.deliveryWeeks} onChange={event => updateJob('deliveryWeeks', event.currentTarget.value === '4' ? 4 : 3)}>
              <option value="3">3 weeks</option>
              <option value="4">4 weeks</option>
            </select>
          </div>
          <NumericField {...inputs.field('offerCents')} label="Client offer" unit="$" money value={job.offerCents}
            hint="Leave empty to quote this job." onValue={value => updateJob('offerCents', value)} onEmpty={() => updateJob('offerCents', null)} />
        </div>
        <h3 className="needs-heading">Job requirements</h3>
        <div className="job-fields">
          {(Object.keys(needsFields) as Array<keyof typeof needsFields>).map(key => (
            <NumericField key={key} {...inputs.field(key)} {...needsFields[key]} value={job[key]} onValue={value => updateJob(key, value)} />
          ))}
        </div>
        <CustomerNotes />
      </section>
      <section className="panel shop-panel" aria-labelledby="shop-title">
        <div className="shop-heading">
          <h2 id="shop-title">Shop snapshot</h2>
          <p>Fixed overhead · {shop.overheadPercent}% of labour</p>
        </div>
        <div className="shop-fields">
          {(Object.keys(shopFields) as Array<keyof typeof shopFields>).map(key => (
            <NumericField key={key} {...shopInputs.field(key)} {...shopFields[key]}
              value={stockMissing && key === 'walnutOnHandBf' ? null : shop[key]}
              hint={stockMissing && key === 'walnutOnHandBf' ? 'Recheck usable stock for this job.' : undefined}
              onBlur={key === 'walnutOnHandBf' ? () => { stockEntryOrder.current = null } : undefined}
              onValue={(value, text) => key === 'marginFloorPercent' ? updateShop(key, text) : updateShop(key, value)} />
          ))}
        </div>
      </section>
      <PaymentFields payments={payments} shop={shop} job={job} charge={charge} error={paymentError} reopened={!!saved} stockMissing={stockMissing} />
      {current && <CashTimeline result={current} />}
      <SavedWork {...controls} invalidShop={stockMissing || shopInputs.invalid}
        settings={() => ({ ...woodSettings(shop), estimate: null })}
        estimate={current && (() => ({ ...woodSettings(shop), estimate: woodSnapshot(job, hours, current) }))} />
      <DisclosurePanel current={current} />
    </>
  )
}

export function App() {
  const [{ trade, revision, saved }, setTemplate] = useState<{ trade: Trade, revision: number, saved?: Saved }>({ trade: 'woodworking', revision: 0 })
  const heading = useRef<HTMLHeadingElement>(null)
  const pendingDeletion = useRef<HTMLParagraphElement>(null)
  const catering = trade === 'catering'
  const next = catering ? 'woodworking' : 'catering'

  function reopen(record: Saved) {
    const action = record.estimate ? 'Open a working copy' : 'Start a fresh sample with these settings'
    if (window.confirm(action + '? This will replace your estimate, edits and customer notes. Local activity stays until reload.')) {
      setTemplate({ trade: record.trade, revision: revision + 1, saved: record })
      heading.current?.focus()
    }
  }

  function applyTemplate(choice: Trade) {
    // Even reapplying the same template would discard the deletion result.
    if (pendingDeletion.current) {
      pendingDeletion.current.focus()
      return
    }
    if (window.confirm(`Start a fresh ${choice} sample? This will replace your estimate, edits and customer notes. Local activity stays until reload.`)) {
      setTemplate({ trade: choice, revision: revision + 1 })
      heading.current?.focus()
    }
  }

  const controls = { reopen, pendingDeletion }
  return (
    <div className="workspace">
      <header className="page-header">
        <div>
          <p className="shop-name">{catering ? 'Catering' : 'Woodshop'}</p>
          <h1 ref={heading} tabIndex={-1}>Job estimate</h1>
        </div>
        <a href="#saved">Save on this device</a>
        <button type="button" id="choose-trade" onClick={() => applyTemplate(next)}>Switch to {next}</button>
      </header>
      {saved && <History record={saved} />}
      <main className="owner-layout">
        <ActivitySession applyTemplate={applyTemplate}>
          {catering
            ? <CateringEstimate key={revision} {...controls} saved={saved?.trade === 'catering' ? saved : undefined} />
            : <WoodworkingEstimate key={revision} {...controls} saved={saved?.trade === 'woodworking' ? saved : undefined} />}
        </ActivitySession>
      </main>
    </div>
  )
}
