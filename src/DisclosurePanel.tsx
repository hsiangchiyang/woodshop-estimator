import { createContext, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { checkOutcomes, demoRequests, tradeTopics } from './disclosure'
import type { Estimate } from './decision'
import { explainChecks } from './explain'
import { suggestTrade, type Suggestion, type Trade } from './suggest'

type Purpose = 'Suggest a trade' | 'Explain checks'
type Attempt = { time: Date, purpose: Purpose, payload: string, result: 'Completed' | 'Failed' }
type ApplyTemplate = (trade: Trade) => void

// Only the local activity survives replacing a template.
const Activity = createContext<{
  history: Attempt[], record: (attempt: Attempt) => void, applyTemplate: ApplyTemplate
} | null>(null)

export function ActivitySession({ children, applyTemplate }: { children: ReactNode, applyTemplate: ApplyTemplate }) {
  const [history, setHistory] = useState<Attempt[]>([])
  function record(attempt: Attempt) {
    setHistory(previous => [attempt, ...previous])
  }
  return <Activity.Provider value={{ history, record, applyTemplate }}>{children}</Activity.Provider>
}

// Bind the confirmation and its result to the exact preview revision, even if the bytes repeat.
function useApproval<Input, Output>(purpose: Purpose, input: Input | null, run: (input: Input) => Output) {
  const { record } = useContext(Activity)!
  const [action, setAction] = useState<{ input: Input, output?: Output | null } | null>(null)
  const payload = input ? JSON.stringify(input, null, purpose === 'Explain checks' ? 2 : undefined) : ''
  if (action && action.input !== input) setAction(null)
  const pending = !!action && action.output === undefined
  const confirmation = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (pending) confirmation.current?.scrollIntoView({ block: 'nearest' })
  }, [pending])

  function approve() {
    if (!pending || !payload || !input || action.input !== input) return
    const time = new Date()
    let output: Output | null
    try {
      output = run(input)
    } catch {
      output = null
    }
    setAction({ input, output })
    record({ time, purpose, payload, result: output === null ? 'Failed' : 'Completed' })
  }

  function controls(busy: boolean) {
    const trade = purpose === 'Suggest a trade'
    const title = trade ? 'confirm-trade' : 'confirm-checks'
    return (
      <div ref={confirmation} role={pending ? 'group' : undefined} aria-labelledby={pending ? title : undefined}>
        {pending && <>
          <h3 id={title}>{trade ? 'Confirm trade suggestion' : 'Confirm explanation'}</h3>
          <p>Use only these {trade ? 'topics' : 'outcomes'} once? This browser keeps a copy in Local activity until reload.</p>
        </>}
        <pre data-testid={trade ? 'topics' : 'preview'}>{payload}</pre>
        <div className="approval-actions">
          {pending ? <>
            <button type="button" autoFocus onClick={() => setAction(null)}>Cancel</button>
            <button type="button" className="primary" onClick={approve}>Approve once</button>
          </> : (
            <button type="button" className="primary" disabled={!payload || busy}
              onClick={() => input && setAction({ input })}>{purpose}</button>
          )}
        </div>
      </div>
    )
  }

  return { pending, controls, output: action?.output }
}

function ManualChoice() {
  return <p>Continue with the manual estimate or <a href="#choose-trade">switch trades at the top</a>.</p>
}

function TradeResult({ suggestion }: { suggestion: Suggestion }) {
  const { applyTemplate } = useContext(Activity)!
  const [choice, setChoice] = useState<Trade | 'skip' | null>(suggestion.trade)
  if (choice === 'skip') return <><p>Your estimate is unchanged.</p><ManualChoice /></>
  if (!choice) return (
    <>
      <h3>Is this furniture or food service?</h3>
      <p>Simulation · {suggestion.reason}</p>
      <button type="button" onClick={() => setChoice('woodworking')}>Furniture</button>
      <button type="button" onClick={() => setChoice('catering')}>Food service</button>
      <button type="button" onClick={() => setChoice('skip')}>Skip</button>
    </>
  )
  return (
    <>
      {suggestion.trade
        ? <h3>Simulated suggestion · {suggestion.trade}</h3>
        : <h3>Your choice for this simulation</h3>}
      <p>{suggestion.reason} Applying a template starts a fresh sample with its own values.</p>
      <label htmlFor="template">Template to apply</label>
      <select id="template" value={choice}
        onChange={event => setChoice(event.currentTarget.value === 'catering' ? 'catering' : 'woodworking')}>
        <option value="woodworking">Woodworking · Walnut media console</option>
        <option value="catering">Catering · Buffet</option>
      </select>
      <button type="button" className="primary" onClick={() => applyTemplate(choice)}>Apply {choice}</button>
      <button type="button" onClick={() => setChoice('skip')}>Keep current estimate</button>
    </>
  )
}

export function DisclosurePanel({ current }: { current: Estimate | null }) {
  const [trade, setTrade] = useState(false)
  const [checks, setChecks] = useState(false)
  const [exampleId, setExampleId] = useState<string>(demoRequests[0].id)
  const { history } = useContext(Activity)!

  const topics = useMemo(() => {
    if (!trade || !current) return null
    const list = tradeTopics(exampleId)
    return list.length ? Object.freeze([...list]) : null
  }, [trade, current, exampleId])
  const outcomes = useMemo(() => checks && current
    ? checkOutcomes(current.verdict.checks, current.cash.pass, current.noDay)
    : null, [checks, current])
  const suggestion = useApproval('Suggest a trade', topics, suggestTrade)
  const explanation = useApproval('Explain checks', outcomes && Object.keys(outcomes).length ? outcomes : null, explainChecks)

  return (
    <section className="panel disclosure" aria-labelledby="helper-title">
      <h2 id="helper-title" tabIndex={-1}>Optional helper</h2>
      <p>You can edit the estimate and test terms with both previews off. Each action runs locally only with your approval.</p>
      {!current && <p>Correct the highlighted fields to see previews.</p>}
      <div className="disclosure-body">
        <div>
          <label>
            <input type="checkbox" checked={trade} onChange={event => setTrade(event.target.checked)} />
            Preview trade topics
          </label>
          <p>This simulation uses a fixed example. Choosing one leaves your job unchanged. A topic can reveal a trade.</p>
          {trade && (
            <div className="demo-request">
              <label htmlFor="example">Demo request</label>
              <select id="example" value={exampleId} disabled={!current}
                onChange={event => setExampleId(event.currentTarget.value)}>
                {demoRequests.map(example => <option key={example.id} value={example.id}>{example.label}</option>)}
              </select>
            </div>
          )}
          {suggestion.controls(explanation.pending)}
          <div className="trade-result" aria-live="polite">
            {trade && current && !topics && <>
              <p>{exampleId === 'plumbing' ? 'Unsupported trade. No estimate was created for this example.' : 'No trade topics for this example.'}</p>
              <ManualChoice />
            </>}
            {suggestion.output === null && <><p>Simulation unavailable. Your estimate is unchanged.</p><ManualChoice /></>}
            {suggestion.output && <TradeResult suggestion={suggestion.output} />}
          </div>
        </div>
        <div>
          <label>
            <input type="checkbox" checked={checks} onChange={event => setChecks(event.target.checked)} />
            Preview check outcomes
          </label>
          <p>These true or false values come from your current estimate. An unknown check shows its known flag as false and leaves out the result.</p>
          {explanation.controls(suggestion.pending)}
          <p role="status">{explanation.output === null
            ? 'Explanation unavailable. You can still use the checks on the estimate.'
            : explanation.output}</p>
        </div>
      </div>
      <div className="activity">
        <h3>Local activity</h3>
        <p>{history.length === 0 && 'No actions taken. '}Nothing left this browser. Reload to clear this history.</p>
        {history.length > 0 && <ol>
          {history.map(({ time, purpose, payload, result }, index) => (
            <li key={history.length - index}>
              <details>
                <summary>{purpose} · {result} · <time dateTime={time.toISOString()}>{time.toLocaleTimeString()}</time></summary>
                <pre>{payload}</pre>
              </details>
            </li>
          ))}
        </ol>}
      </div>
    </section>
  )
}
