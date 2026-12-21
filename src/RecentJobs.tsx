import { useState } from 'react'
import { projection, recentJobs, type savedRows } from './learning'
import { dollars, floorText } from './money'
import type { Snapshot } from './snapshots'

interface SampleCheck {
  checking: boolean
  recheck: () => void
}

function PlanningQuote({ estimate, floor, quote, checking, recheck }: SampleCheck & {
  estimate: NonNullable<Snapshot['estimate']>
  floor: string
  quote: number | null
}) {
  const [show, setShow] = useState(false)
  if (quote === null) return <p>The planning quote is outside the supported range.</p>
  if (!quote) return <p>A zero cost gives a $0 calculation. Choose a positive price before quoting.</p>
  return <>
    <label><input type="checkbox" checked={show} onChange={event => {
      if (event.target.checked) recheck()
      setShow(event.target.checked)
    }} />
      Show planning quote</label>
    {show && !checking && <>
      <p>{estimate.job.offerCents === null ? 'Original quote' : 'Client offer'} {dollars(estimate.priceCents)}
        {' · '}<strong>Planning quote {dollars(quote)}</strong> at the same {floorText(floor)} margin floor.</p>
      <p>The decision and cash flow still use the original estimate. Check which costs would change
        and when you would pay them before deciding whether you can fund this plan.</p>
    </>}
  </>
}

export function RecentJobs({ current, rows, checking, recheck }: SampleCheck & { current: Snapshot, rows: ReturnType<typeof savedRows> }) {
  const { estimate, shop: { marginFloorPercent: floor } } = current
  if (!estimate) return null
  const sample = recentJobs(current, rows)
  const plan = projection(sample, estimate.costCents, floor)
  const trade = current.trade === 'woodworking' ? 'Woodworking' : 'Catering'
  return <section className="recent-jobs" aria-labelledby="recent-title" aria-busy={checking}>
    <h3 id="recent-title">Recent comparable jobs</h3>
    {!plan ? <p>{trade} · {sample.length} of 5 comparable jobs recorded. You can compare costs once five qualify.</p>
      : <>
        <p>{trade} · {sample.length} jobs · Each job counts equally. The factor averages actual cost divided by original cost.</p>
        <p hidden={checking}>Most recent first (up to 10) · {sample.map(job => '#' + job.id).join(', ')}</p>
        <p hidden={checking}><strong>Factor {plan.factor}</strong> · Original cost {dollars(estimate.costCents)}
          {' · '}<strong>Adjusted cost {plan.adjustedCents === null ? 'outside the supported range' : dollars(plan.adjustedCents)}</strong></p>
        <p>Past costs cannot predict this job. Saving keeps your original estimate.</p>
        {estimate.provisional ? <p>Verify the walnut charge before planning a quote. Costs are provisional.</p>
          : plan.adjustedCents !== null && <PlanningQuote key={JSON.stringify([sample, estimate, floor])}
            estimate={estimate} floor={floor} quote={plan.quoteCents} checking={checking} recheck={recheck} />}
      </>}
  </section>
}
