import { useId, useState } from 'react'
import { actualCosts, type compareActual, futureCompletion, provisionalReason, validDate, type Actual } from './actuals'
import { dollars } from './money'
import { NumericField, useNumericFields } from './NumericField'
import type { Saved } from './snapshots'

export const lines: Record<string, string> = {
  stock: 'Stock', walnut: 'Imported walnut', otherMaterials: 'Other materials',
  ingredients: 'Ingredients', labour: 'Labour', overhead: 'Overhead',
}

interface Props {
  estimate: NonNullable<Saved['estimate']>
  actual?: Actual
  comparison?: ReturnType<typeof compareActual> | null
  busy: boolean
  save: (next: Actual) => Promise<boolean>
  remove: () => void
}

function signed(cents: number) {
  return (cents > 0 ? '+' : '') + dollars(cents)
}

function variance(provisional: boolean, difference: number, percent: string | null) {
  const label = provisional ? 'Difference from provisional estimate'
    : difference > 0 ? 'Overrun' : difference < 0 ? 'Underrun' : 'On estimate'
  const percentage = percent === null ? 'percentage unavailable' : (difference > 0 ? '+' : '') + percent
  return <strong>{label} {signed(difference)} ({percentage})</strong>
}

function comparison(estimate: Props['estimate'], actual: Actual, result: ReturnType<typeof compareActual>) {
  const { exclusions, total, difference, percent } = result
  return <>
    <p>{actual.completionDate ? (total === null ? 'Recorded date ' : 'Completed ') + actual.completionDate : 'In progress'}
      {' · '}{actual.scopeChanged === null ? 'Scope unconfirmed' : actual.scopeChanged ? 'Scope changed' : 'Original scope'}</p>
    <p><strong>{exclusions.length ? 'Excluded from comparable jobs · ' + exclusions.join(', ') : 'Comparable'}</strong></p>
    {difference === null
      ? <p>Final variance needs a completion date of today or earlier and every cost.</p>
      : <p>{variance(estimate.provisional, difference, percent)}</p>}
    <div className="cost-table" role="region" tabIndex={0} aria-label="Cost comparison">
      <table aria-label="Original and actual costs">
        <thead><tr><th>Cost</th><th>Original</th><th>Actual</th><th>Change</th></tr></thead>
        <tbody>{estimate.costs.map(({ id, cents }, index) => {
          const value = actual.costs[index].cents
          return <tr key={id}><th scope="row">{lines[id]}</th><td>{dollars(cents)}</td>
            <td>{value === null ? 'Missing' : dollars(value)}</td>
            <td>{value === null ? '—' : signed(value - cents)}</td></tr>
        })}</tbody>
        <tfoot><tr><th scope="row">Total</th><td>{dollars(estimate.costCents)}</td>
          <td>{total === null ? '—' : dollars(total)}</td><td>{difference === null ? '—' : signed(difference)}</td></tr></tfoot>
      </table>
    </div>
  </>
}

function Editor({ estimate, actual, busy, save, cancel }: Props & { cancel: () => void }) {
  const [date, setDate] = useState(actual?.completionDate ?? '')
  const [scope, setScope] = useState(actual?.scopeChanged ?? null)
  const [amounts, setAmounts] = useState<Record<string, number | null>>(
    () => Object.fromEntries(actual?.costs.map(({ id, cents }) => [id, cents]) ?? []))
  const inputs = useNumericFields()
  const errorId = useId()
  const dateError = date && !validDate(date) ? 'Enter a valid calendar date as YYYY-MM-DD.'
    : futureCompletion(date) ? 'Enter today or earlier. Leave the date blank for unfinished work.' : undefined
  let draft: Actual | undefined
  let error = dateError
  if (!dateError && !inputs.invalid) {
    try {
      draft = actualCosts(estimate, date || null, scope, amounts)
    } catch {
      error = 'The actual total is outside the supported range.'
    }
  }
  const overhead = draft?.costs.find(line => line.id === 'overhead')?.cents
  return <fieldset disabled={busy}>
    <legend>{actual ? 'Edit actual costs' : 'Record actual costs'}</legend>
    <p>Leave the date blank for unfinished work. Blank costs are missing. Enter 0 for no cost.</p>
    <div className="job-fields">
      <label>Completion date
        <input type="text" placeholder="YYYY-MM-DD" value={date} aria-invalid={!!dateError}
          aria-describedby={dateError ? errorId : undefined}
          onChange={event => setDate(event.target.value)} />
      </label>
      <label>Scope changed?
        <select value={scope === null ? '' : scope ? 'yes' : 'no'}
          onChange={event => setScope(event.target.value === '' ? null : event.target.value === 'yes')}>
          <option value="">Unknown</option><option value="no">No</option><option value="yes">Yes</option>
        </select>
      </label>
      {estimate.costs.filter(line => line.id !== 'overhead').map(({ id, cents }) =>
        <NumericField key={id} {...inputs.field(id)} label={'Actual ' + lines[id].toLowerCase()} unit="$" money
          hint={'Original ' + dollars(cents)} value={amounts[id] ?? null}
          onEmpty={() => setAmounts({ ...amounts, [id]: null })}
          onValue={value => setAmounts({ ...amounts, [id]: value })} />)}
    </div>
    <p>Overhead is 18% of actual labour{overhead != null && ' · ' + dollars(overhead)}.
      {estimate.costs.some(line => line.id === 'stock') && ' Include the value of stock used even if already paid for.'}</p>
    {error && <p id={errorId} role="alert">{error}</p>}
    <button disabled={!draft} onClick={async () => {
      if (draft && await save(draft)) cancel()
    }}>{actual ? 'Save changes' : 'Save actual costs'}</button>
    <button onClick={cancel}>Cancel</button>
  </fieldset>
}

function ActualActions(props: Props) {
  const { actual, busy, remove } = props
  const [editing, setEditing] = useState(false)
  if (editing) return <Editor {...props} cancel={() => setEditing(false)} />
  return <>
    <button disabled={busy} onClick={() => setEditing(true)}>{actual ? 'Edit actual costs' : 'Record actual costs'}</button>
    {actual && <button disabled={busy} onClick={remove}>Delete actual costs</button>}
  </>
}

export function ActualCosts(props: Props) {
  const { estimate, actual, comparison: result } = props
  if (result === null) return <>
    <p>Excluded · Incompatible or unreadable actual costs. Original kept.</p>
    {estimate.provisional && <p>Provisional estimate · {provisionalReason}</p>}
  </>
  const summary = actual && result && comparison(estimate, actual, result)
  return <div className="actuals">
    {summary ?? <p>Original cost {dollars(estimate.costCents)} · {estimate.provisional
      ? 'Excluded from comparable jobs · ' + provisionalReason : 'Excluded until actual costs are recorded.'}</p>}
    {/* A refresh from another tab must never rebind a draft to a newer saved amount. */}
    <ActualActions key={JSON.stringify(actual)} {...props} />
  </div>
}
