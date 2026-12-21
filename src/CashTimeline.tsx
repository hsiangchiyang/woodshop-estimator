import type { Estimate } from './decision'
import { days } from './verdict'
import { dollars } from './money'

const labels = {
  ingredients: 'Ingredients', opening: 'Opening', walnut: 'Walnut', otherMaterials: 'Materials', payroll: 'Payroll',
  overhead: 'Overhead', deposit: 'Deposit', balance: 'Balance due',
}

export function FundingSummary({ result, sampleFunds }: { result: Estimate, sampleFunds: boolean }) {
  const { cash, noDay, plan } = result
  const { timeline, lowerBound, availableCents, shortageCents, pass } = cash
  const status = pass === null ? 'Unknown' : pass ? 'Covered' : 'Short'
  const difference = timeline && availableCents !== null ? availableCents - timeline.requiredCents : null
  return (
    <section className="funding" aria-label="Job funding">
      <div className="check-title">
        <h3>{plan.priceProvisional ? 'Provisional funding' : plan.priceProjected ? 'Projected funding' : 'Job funding'}</h3>
        <span className={pass === null ? 'status unknown' : pass ? 'status pass' : 'status short'}>{status}</span>
      </div>
      {timeline && <p><strong>{dollars(timeline.requiredCents)} on day {timeline.lowest.day}</strong> · Peak funding</p>}
      {lowerBound && <>
        <p><strong>Peak unknown</strong> · At least {dollars(lowerBound.requiredCents)}
          {lowerBound.candidates.length > 0 ? ' for on-time delivery' : ` needed by day ${lowerBound.dated.lowest.day}`}.</p>
        {noDay && <p>No prepayment day leaves enough time to complete the work.</p>}
        {plan.undated.length > 0 && <p>Confirm payment dates for {plan.undated.map(line => labels[line.id].toLowerCase()).join(', ')}.</p>}
        {plan.priceProvisional && <p>Recheck stock and verify the supplier minimum including freight.</p>}
      </>}
      <p>{availableCents === null ? 'Enter available funds to check coverage.' : `${dollars(availableCents)} available${sampleFunds ? ' (sample)' : ''}`}
        {shortageCents !== null && shortageCents > 0 && <strong className="decision-no"> · {lowerBound && 'At least '}{dollars(shortageCents)} short</strong>}
        {difference !== null && difference >= 0 && <> · {dollars(difference)} to spare</>}
      </p>
      <div className="funding-links">
        <a href="#terms">Check payment terms</a>
        <a href="#helper-title">Go to optional helper</a>
      </div>
    </section>
  )
}

export function CashTimeline({ result }: { result: Estimate }) {
  const { plan, cash, verdict } = result
  const { timeline } = cash
  const { cost } = plan
  const pendingQuote = plan.priceProvisional && plan.priceProjected
  const dated = pendingQuote ? plan.events.filter(row => row.cents < 0) : plan.events
  const rows = timeline ? [{ id: 'opening' as const, cents: 0, day: 0, balanceCents: 0 }, ...timeline.events] : dated
  return (
    <section className="panel cash" aria-labelledby="cash-title">
      <h2 id="cash-title">{plan.priceProjected ? 'Projected cash flow' : 'Cash flow'}</h2>
      <p className="cash-result">
        {result.fits === null ? 'Needs review' : result.fits ? 'Yes under these terms' : 'No'}
        {cash.shortageCents !== null && cash.shortageCents > 0 && <> · {!timeline && 'At least '}{dollars(cash.shortageCents)} short</>}
        {' · '}<a href="#decision">View decision</a>
      </p>
      <p>Start at zero. Pay bills before counting receipts on the same day. A negative balance is what the shop must advance.</p>
      {!timeline && <p><strong>Incomplete timeline.</strong> Dated entries only. Running balances and peak funding await confirmation.</p>}
      {plan.priceProvisional && <p>All figures are provisional until you verify the walnut charge.</p>}
      <table aria-label={timeline ? 'Cash timeline' : 'Dated cash entries'}>
        <thead><tr><th>Day</th><th>Entry</th><th>Change</th>{timeline && <th>Balance</th>}</tr></thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.id} className={timeline?.lowest.id === row.id ? 'lowest' : undefined}>
              <td>{row.day}</td><th scope="row">{labels[row.id]}</th>
              <td>{dollars(row.cents)}</td>{'balanceCents' in row && <td>{dollars(row.balanceCents)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      {timeline && <p className="low-point">First low · {labels[timeline.lowest.id]}, day {timeline.lowest.day} · {dollars(timeline.requiredCents)} required</p>}
      {plan.undated.filter(line => !pendingQuote || line.cents < 0).map(line => <p key={line.id}>{labels[line.id]} · {dollars(line.cents)} · Date missing</p>)}
      {'shipment' in plan && <>
        <h3>Delivery</h3>
        <p>Day {plan.deliveryDay} deadline. {plan.shipment.status === 'stock' ? 'All walnut is in stock.' :
          plan.shipment.arrivalDay === null || plan.shipment.releaseDay === null
            ? `Confirm ${plan.shipment.status === 'free' ? 'the release day' : 'the shipment'} and allow ${days(plan.shipment.earliestArrivalDay)} in transit.`
            : `Release on day ${plan.shipment.releaseDay}, then ${days(plan.shipment.arrivalDay - plan.shipment.releaseDay)} in transit. Wood ready on day ${plan.shipment.arrivalDay}.`}</p>
      </>}
      <h3>Cash and profit</h3>
      <p>Cost includes {'stockCents' in cost ? <>{dollars(cost.stockCents)} of paid stock</>
        : <>{dollars(cost.ingredientCents)} for ingredients, {dollars(cost.labourCents)} for kitchen labour</>} and {dollars(cost.overheadCents)} of allocated overhead.
        Only an explicit overhead payment changes cash.
        {!plan.priceProvisional && <> {plan.priceProjected ? 'Projected profit' : 'Profit'} is {dollars(verdict.profitCents)}.</>}</p>
    </section>
  )
}
