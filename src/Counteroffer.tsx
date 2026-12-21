import type { Estimate } from './decision'
import { dollars, wholeDollars } from './money'
import type { compareTerms } from './negotiation'

function Trial({ label, result }: { label: string, result: Estimate }) {
  const { fits, cash, verdict } = result
  const names = { portions: 'service capacity', kitchen: 'kitchen hours', timing: 'ingredient and prep timing', bench: 'bench', booth: 'booth', walnut: 'walnut timing', money: 'price' }
  function remaining(status: false | null) {
    const checks = verdict.checks.filter(check => check.pass === status).map(check => names[check.name])
    if (cash.pass === status) checks.push('funding')
    return checks.join(', ')
  }
  const failed = remaining(false)
  const unknown = remaining(null)
  return (
    <p>
      <strong className={fits === null ? '' : fits ? 'decision-yes' : 'decision-no'}>
        {label}: {fits === null ? 'Needs review' : fits ? 'Yes' : 'No'}
      </strong>
      {failed && <> · Still short: {failed}</>}
      {unknown && <> · Check: {unknown}</>}
      {cash.shortageCents !== null && cash.shortageCents > 0 &&
        <> · {!cash.timeline && 'At least '}{dollars(cash.shortageCents)} short</>}
    </p>
  )
}

function DepositTrial({ current, deposit }: {
  current: Estimate, deposit: ReturnType<typeof compareTerms>['deposit']
}) {
  const { plan, cash } = current
  const { before, after, moved, overPrice, proposal } = deposit
  if (cash.pass) return null
  if (!cash.timeline) return <p>Complete the cash timeline before testing a deposit.</p>
  if (cash.availableCents === null) return <p>Enter available funds to test a deposit.</p>
  if (plan.terms.depositDay === null) return <p>Enter a deposit day to test an upfront payment.</p>

  const original = plan.events.find(event => event.id === 'deposit')?.cents ?? 0
  const peak = proposal?.result.cash.timeline
  const dueThatDayCents = cash.timeline.events
    .filter(event => event.day === before?.day && event.cents < 0)
    .reduce((total, event) => total - event.cents, 0)
  return (
    <div className="deposit-trial">
      <h4>Funding at the {plan.priceProjected ? 'projected quote' : 'current offer'} of {dollars(plan.priceCents)}</h4>
      {before && <p>By day {before.day}, the shop needs {dollars(-before.balanceCents)} in total before the deposit.
        {dueThatDayCents < -before.balanceCents && <> This includes {dollars(dueThatDayCents)} due that day.</>}{' '}
        A larger deposit on day {plan.terms.depositDay} would arrive too late.</p>}
      {after && <p>Even after collecting the full price, day {after.day} bills leave the shop {dollars(-after.balanceCents - cash.availableCents)} short.
        Moving receipts cannot cover that payment.</p>}
      {moved && original > 0 && moved.cash.shortageCents !== null && moved.cash.shortageCents > 0 &&
        <p>Moving {dollars(original)} to day 0 still leaves {dollars(moved.cash.shortageCents)} short.</p>}
      {overPrice && <p>The deposit needed would exceed the price. Even full payment upfront falls short.</p>}
      {proposal && peak && <>
        {proposal.increaseCents > 0
          ? <p>Minimum deposit · <strong>{dollars(proposal.totalCents)} total on day {proposal.day}</strong> ({dollars(proposal.increaseCents)} more).</p>
          : <p>Move the same deposit to day 0 ({dollars(proposal.totalCents)}).</p>}
        <p>{proposal.dueCents ? <>{dollars(proposal.dueCents)} due on day {plan.balanceDay}</> : 'No balance due'} · Peak funding {dollars(peak.requiredCents)} on day {peak.lowest.day}.</p>
        <Trial label="With this deposit" result={proposal.result} />
      </>}
    </div>
  )
}

export function Counteroffer({ current, trials }: {
  current: Estimate, trials: ReturnType<typeof compareTerms>
}) {
  const { plan, verdict } = current
  const { priceTrial, deposit } = trials
  const completion = verdict.checks.find(check => check.name === 'walnut' || check.name === 'timing')?.need
  const woodworking = 'schedule' in current
  return (
    <section className="counteroffer" aria-labelledby="counter-title">
      <div className="check-title">
        <h3 id="counter-title">Counteroffer</h3>
        <small>Read-only · Each change starts from your entries</small>
      </div>
      <dl className="quantities">
        {!plan.priceProvisional && <>
          <div><dt>Minimum client offer</dt><dd>{dollars(plan.minimumOfferCents)}</dd></div>
          <div><dt>Whole-dollar shop quote</dt><dd>{plan.suggestedQuoteCents
            ? wholeDollars.format(plan.suggestedQuoteCents / 100) : 'Price required'}</dd></div>
        </>}
        <div><dt>Earliest finish after arrival</dt><dd>Day {completion}{woodworking && !current.schedule.confirmed && ' or later'}</dd></div>
      </dl>
      {plan.priceProvisional
        ? <p>Verify the walnut charge before quoting.</p>
        : plan.suggestedQuoteCents
          ? <p><strong>Both prices meet your margin floor.</strong> A lower price can reduce a percentage deposit and increase the cash you need.
            Enter the new offer or clear it for the quote, then check funding again.</p>
          : <p>The minimum client offer meets your margin floor. Enter a positive offer and check funding again.</p>}
      <p>{woodworking ? 'This day includes transit and build time. Recheck hours and work order for a new delivery window.'
        : 'Allow for ingredient delivery and prep. Recheck kitchen hours if the event changes.'}</p>
      {priceTrial && <Trial label="At the minimum offer" result={priceTrial} />}
      <DepositTrial current={current} deposit={deposit} />
    </section>
  )
}
