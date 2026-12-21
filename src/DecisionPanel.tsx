import { useId, type ReactNode } from 'react'
import { FundingSummary } from './CashTimeline'
import type { Estimate } from './decision'
import { decimal, dollars, percentText, wholeDollars } from './money'
import { days } from './verdict'

const checkTitles = {
  portions: 'Service capacity', kitchen: 'Kitchen hours', timing: 'Ingredients and prep',
  bench: 'Bench hours', booth: 'Booth hours', walnut: 'Walnut timing', money: 'Price coverage',
}

function CheckCard({ check, verdict, projected, provisional, floor }: {
  check: Estimate['verdict']['checks'][number]
  verdict: Estimate['verdict']
  projected: boolean
  provisional: boolean
  floor: number | string
}) {
  const { profitCents } = verdict
  const price = check.name === 'money'
  const target = price ? decimal(floor) : null
  const margin = price && check.have > 0 ? percentText(100n * BigInt(profitCents), BigInt(check.have)) : null

  const unknown = check.pass === null
  const status = unknown ? 'Unknown' : check.pass ? 'Pass' : 'Short'
  const haveLabel = price ? (projected ? 'Quote' : 'Offer')
    : check.name === 'walnut' || check.name === 'timing' || check.name === 'portions' ? 'Have'
    : 'upperBound' in check && check.upperBound ? 'At most' : 'Usable'
  const title = checkTitles[check.name]
  const titleId = useId()
  function amount(field: 'have' | 'need') {
    if (check.name === 'money') return dollars(check[field])
    if (check.name === 'portions') return `${check[field]} portions`
    if (check.name === 'walnut' || check.name === 'timing') return days(check[field])
    return `${check[field]} hr`
  }

  return (
    <article className="check" aria-labelledby={titleId}>
      <div className="check-title">
        <h3 id={titleId}>{title}</h3>
        <span className={`status ${status.toLowerCase()}`}>{status}</span>
      </div>
      {price && provisional && !unknown && <p>Provisional figures exclude the unverified walnut charge.</p>}
      {!(price && provisional && projected) && <dl className={price ? 'quantities prices' : 'quantities'}>
        {check.have !== null && <div><dt>{haveLabel}</dt><dd>{amount('have')}</dd></div>}
        <div><dt>{price ? 'Minimum price' : 'Need'}</dt><dd>{amount('need')}</dd></div>
        {price && <>
          <div>
            <dt>{projected ? 'Projected profit' : profitCents < 0 ? 'Loss' : 'Profit'}</dt>
            <dd>{dollars(profitCents)}</dd>
          </div>
          <div>
            <dt>{projected ? 'Projected margin' : 'Margin'}</dt>
            <dd>{margin ?? 'Unavailable'}</dd>
          </div>
        </>}
      </dl>}
      <p>{check.reason}</p>
      {!provisional && target && margin === percentText(target.units, target.scale) &&
        <p>The check uses the exact price. Only the displayed margin is rounded.</p>}
    </article>
  )
}

export function DecisionPanel({ current, floor, sampleFunds, message, assumptions, children }: {
  current: Estimate | null
  floor: number | string
  sampleFunds: boolean
  message: string
  assumptions: ReactNode
  children: ReactNode
}) {
  const verdict = current?.verdict
  const decision = current?.fits === null ? 'Needs review' : current?.fits ? 'Yes' : 'No'

  return (
    <section className="panel verdict-panel" aria-label="Job verdict" id="decision">
      {current && verdict ? (
        <>
          <div className="verdict-summary">
            <div className="decision" aria-live="polite">
              <p>Can the shop take this job?</p>
              <h2 className={current.fits === null ? 'decision-review' : current.fits ? 'decision-yes' : 'decision-no'}>{decision}</h2>
              {current.plan.priceProvisional && <p>Provisional · Verify the walnut charge</p>}
              {current.fits && <p>Under these terms</p>}
              {current.plan.priceProjected && !current.plan.priceProvisional && verdict.suggestedQuoteCents > 0 && <p>Projected at the suggested quote</p>}
            </div>
            <dl className="summary-money">
              <div><dt>Estimated cost</dt><dd data-testid="job-cost">{dollars(verdict.costCents)}</dd></div>
              {current.plan.priceProjected && !current.plan.priceProvisional && (
                <div>
                  <dt>{verdict.suggestedQuoteCents === 0 ? 'Price required' : 'Suggested quote'}</dt>
                  <dd data-testid="suggested-quote">{wholeDollars.format(verdict.suggestedQuoteCents / 100)}</dd>
                </div>
              )}
            </dl>
          </div>
          <p className="assumptions">{assumptions}</p>
          <FundingSummary result={current} sampleFunds={sampleFunds} />
          <div className="checks">
            {verdict.checks.map(check => (
              <CheckCard key={check.name} check={check} verdict={verdict}
                projected={current.plan.priceProjected} provisional={current.plan.priceProvisional} floor={floor} />
            ))}
          </div>
        </>
      ) : (
        <p role="alert">{message}</p>
      )}
      {children}
    </section>
  )
}

export function CustomerNotes() {
  return (
    <div className="field customer-notes">
      <label htmlFor="notes">Customer notes</label>
      <textarea id="notes" rows={2} autoComplete="off" spellCheck={false} aria-describedby="notes-hint" />
      <small id="notes-hint">Optional. Notes stay on this form and clear on reload. They never affect the estimate or helper.</small>
    </div>
  )
}
