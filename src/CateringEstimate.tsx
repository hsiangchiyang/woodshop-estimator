import { useState } from 'react'
import { buffet, catering, decideCatering } from './catering'
import { CashTimeline } from './CashTimeline'
import { Counteroffer } from './Counteroffer'
import { CustomerNotes, DecisionPanel } from './DecisionPanel'
import { DisclosurePanel } from './DisclosurePanel'
import { compareTerms } from './negotiation'
import { NumericField, useNumericFields } from './NumericField'
import { PaymentFields, usePaymentInputs } from './PaymentFields'
import { SavedWork, type SavedWorkControls } from './SavedWork'
import { kitchenSettings, kitchenSnapshot, type KitchenRecord } from './snapshots'
import { PaymentError } from './receipts'

const { terms, funds, ...sample } = buffet

export function CateringEstimate({ saved, ...controls }: { saved?: KitchenRecord } & SavedWorkControls) {
  const [job, setJob] = useState({
    ...sample, ...saved?.shop, ...saved?.estimate?.job, usableHours: saved ? null : sample.usableHours,
  })
  const kitchen = useNumericFields()
  const inputs = useNumericFields()
  const hours = useNumericFields()
  const payments = usePaymentInputs(saved?.estimate?.terms ?? terms, saved ? null : funds)
  const order = { ...job, terms: payments.terms, funds: payments.funds }

  function field(key: keyof typeof catering.fields) {
    function change(value: number) {
      const reschedule = key !== 'ingredientCents' && key !== 'rateCents' && value !== job[key]
      if (reschedule) hours.reset()
      setJob({ ...job, [key]: value, usableHours: reschedule ? null : job.usableHours })
    }
    const group = key === 'capacity' || key === 'ingredientCents' || key === 'rateCents' ? kitchen : inputs
    return <NumericField {...group.field(key)} {...catering.fields[key]} value={job[key]} onValue={change} />
  }

  let current = null
  let paymentError
  let message = 'Correct the highlighted fields to see the decision.'
  if (!kitchen.invalid && !inputs.invalid && !hours.invalid && !payments.invalid) {
    try {
      current = decideCatering(order)
    } catch (error) {
      if (!(error instanceof RangeError)) throw error
      if (error instanceof PaymentError) paymentError = error
      message = paymentError?.message ?? 'A cost, price or payment is outside the supported range. Check the amounts, dates and margin floor.'
    }
  }

  return (
    <>
      <DecisionPanel current={current} floor={job.marginFloorPercent} message={message}
        sampleFunds={!saved && !payments.fields.field('funds').edit}
        assumptions={<>Event on day {job.eventDay} &nbsp; / &nbsp; Fixed overhead · 18% of labour</>}>
        {current && <Counteroffer current={current} trials={compareTerms(current, (offerCents, terms) =>
          decideCatering({ ...order, offerCents, terms: { ...order.terms, ...terms } }))} />}
      </DecisionPanel>
      <section className="panel job-panel" aria-labelledby="job-title">
        <h2 id="job-title">Job details</h2>
        <div className="job-template">
          <strong>{catering.name}</strong>
          <small>Catering template · Day 0 is acceptance. {saved?.estimate ? 'Working copy' : 'Edit the sample values below.'}</small>
        </div>
        <div className="job-fields">
          {field('eventDay')}
          <NumericField {...inputs.field('offer')} label="Client offer" unit="$" money value={job.offerCents}
            hint="Leave empty to quote this job." onValue={offerCents => setJob({ ...job, offerCents })}
            onEmpty={() => setJob({ ...job, offerCents: null })} />
        </div>
        <h3 className="needs-heading">Job requirements</h3>
        <div className="job-fields">
          {field('portions')}
          {field('kitchenHours')}
          {field('ingredientDays')}
          {field('prepDays')}
        </div>
        <CustomerNotes />
      </section>
      <section className="panel shop-panel" aria-labelledby="shop-title">
        <div className="shop-heading">
          <h2 id="shop-title">Kitchen snapshot</h2>
          <p>Count only hours you can use after the ingredients arrive and before the event. Reserve the time separately.</p>
        </div>
        <div className="shop-fields">
          {field('capacity')}
          <NumericField {...hours.field('usable')} label="Usable kitchen hours" unit="hr" value={job.usableHours}
            hint={job.usableHours !== null && !hours.field('usable').edit ? 'Sample hours. Check your bookings.' : 'Leave blank if unknown.'}
            onValue={usableHours => setJob({ ...job, usableHours })} onEmpty={() => setJob({ ...job, usableHours: null })} />
          {field('ingredientCents')}
          {field('rateCents')}
          <NumericField {...kitchen.field('floor')} label="Margin floor" unit="%" percentage value={job.marginFloorPercent}
            onValue={(_, marginFloorPercent) => setJob({ ...job, marginFloorPercent })} />
        </div>
      </section>
      <PaymentFields payments={payments} error={paymentError} reopened={!!saved} />
      {current && <CashTimeline result={current} />}
      <SavedWork {...controls} invalidShop={kitchen.invalid}
        settings={() => ({ ...kitchenSettings(order), estimate: null })}
        estimate={current && (() => ({ ...kitchenSettings(order), estimate: kitchenSnapshot(order, current) }))} />
      <DisclosurePanel current={current} />
    </>
  )
}
