import type { Order as BuffetOrder } from './catering'
import { useState } from 'react'
import { NumericField, useNumericFields } from './NumericField'
import { walnutOrder, type PaymentError, type PaymentTerms } from './payments'
import { seededJob, seededShop } from './seed'
import type { Job, Shop } from './types'

export const sampleTerms: PaymentTerms = {
  deposit: { percent: 40 }, depositDay: 0, balanceDelay: 7,
  walnut: walnutOrder(seededShop, seededJob, 'credit', { invoiceDay: 1, paymentDay: 1 }),
  otherMaterialsInvoiceDay: 1, otherMaterialsDay: 1, payrollDay: 21,
}

type Order = PaymentTerms['walnut']
type Day = number | null

export function usePaymentInputs<T extends PaymentTerms | BuffetOrder['terms']>(initial: T, available: number | null) {
  const [funds, setFunds] = useState(available)
  const [terms, setTerms] = useState(initial)
  const fields = useNumericFields()
  const deposit = useNumericFields()
  function change(patch: Partial<T>) {
    setTerms(current => ({ ...current, ...patch }))
  }
  return { terms, funds, setFunds, fields, deposit, change, invalid: fields.invalid || deposit.invalid }
}

export function usePayments(shop: Shop, job: Job, resetHours: () => void, initial: PaymentTerms, funds: number | null) {
  const payments = usePaymentInputs(initial, funds)
  const supplier = useNumericFields()
  const { terms: { walnut }, change } = payments

  // Discard raw edits as well as parsed dates, even when returning to a prior order.
  function checkOrder(nextShop: Shop, nextJob: Job, mode = walnut.mode, stockEntryOrder: Order | null = null) {
    const next = walnutOrder(nextShop, nextJob, mode)
    if (next.key !== walnut.key) {
      supplier.reset()
      change({ walnut: next.key === stockEntryOrder?.key ? stockEntryOrder : next })
      resetHours()
    }
  }

  function updateOrder(details: Order['details']) {
    const next = walnutOrder(shop, job, walnut.mode, details)
    const release = (order: Order) => order.details?.confirmedFree ? order.details.releaseDay
      : order.mode === 'prepayment' ? order.details?.paymentDay : null
    if (release(next) !== release(walnut)) resetHours()
    if (details?.confirmedFree !== walnut.details?.confirmedFree) supplier.reset()
    change({ walnut: next })
  }

  return {
    ...payments, supplier, checkOrder, updateOrder,
    invalid: payments.invalid || supplier.invalid,
  }
}

type Payments = ReturnType<typeof usePayments>

function SupplierFields({ payments, shop, job, charge, dateError }: {
  payments: Payments, shop: Shop, job: Job, charge: number | undefined, dateError?: string
}) {
  const { terms: { walnut: { mode, details } }, supplier, updateOrder, checkOrder } = payments
  if (job.walnutBf <= shop.walnutOnHandBf) return <p>Full stock · No walnut shipment, payment or wait.</p>
  if (charge === undefined) return null
  const free = details?.confirmedFree
  const paid = free ? null : details
  const release = (releaseDay: Day) => updateOrder({ confirmedFree: true, releaseDay })
  const pay = (paymentDay: Day) => updateOrder({ ...paid, paymentDay })
  const invoice = (invoiceDay: Day) => updateOrder({ paymentDay: paid?.paymentDay ?? null, invoiceDay })
  return <>
    <div className="field">
      <label htmlFor="supplier">Walnut supplier terms</label>
      <select id="supplier" value={mode ?? ''} onChange={event =>
        checkOrder(shop, job, event.currentTarget.value as Order['mode'] || null)}>
        <option value="credit">Supplier credit</option>
        <option value="prepayment">Prepayment required</option>
        <option value="">Unknown</option>
      </select>
    </div>
    {charge === 0 ? <>
      <p>Recheck usable stock, including offcuts. Verify the supplier minimum and freight. If the unit price cannot cover the charge, leave it unconfirmed.</p>
      <label className="replacement">
        <input type="checkbox" checked={!!free} onChange={event =>
          event.currentTarget.checked ? release(null) : updateOrder(null)} />
        I verified the shortage and a no-charge shipment, including freight.
      </label>
      {free && <NumericField {...supplier.field('release')} label="Release day" unit="day" wholeDays
        validation={dateError} value={details.releaseDay} onValue={release} onEmpty={() => release(null)}
        hint="When the replacement leaves the supplier. No payment is due." />}
    </> : <>
      <p>{mode === 'credit' ? 'Ordered on day 0. Payment does not delay delivery.'
        : mode === 'prepayment' ? 'Transit starts on the prepayment day.'
        : 'Confirm supplier terms to check arrival.'}</p>
      <div className="job-fields">
        <NumericField {...supplier.field('invoice')} label="Walnut invoice day" unit="day" wholeDays
          value={paid?.invoiceDay ?? null} onValue={invoice} onEmpty={() => invoice(null)} />
        <NumericField {...supplier.field('pay')} label={mode === 'prepayment' ? 'Walnut prepayment day' : 'Walnut payment day'}
          unit="day" wholeDays validation={mode === 'prepayment' ? dateError : undefined} value={paid?.paymentDay ?? null} onValue={pay} onEmpty={() => pay(null)} />
      </div>
    </>}
  </>
}

type PaymentProps = { error?: PaymentError, reopened: boolean } & (
  | { payments: Payments, shop: Shop, job: Job, charge?: number, stockMissing: boolean }
  | { payments: ReturnType<typeof usePaymentInputs<BuffetOrder['terms']>> }
)

export function PaymentFields(props: PaymentProps) {
  const { payments, error } = props
  const { terms, funds, setFunds, change, fields, deposit } = payments
  const woodworking = 'shop' in props
  const fixed = terms.deposit.cents !== undefined
  const overhead = terms.overhead ?? { cents: 0, day: null }

  type DateField = 'depositDay' | 'balanceDelay' | 'payrollDay' | 'ingredientDay' | 'otherMaterialsDay' | 'otherMaterialsInvoiceDay'
  function day(key: DateField, label: string) {
    const dates: Partial<Record<DateField, Day>> = terms
    return <NumericField {...fields.field(key)} label={label} unit={key === 'balanceDelay' ? 'days' : 'day'}
      wholeDays value={dates[key] ?? null} onValue={value => change({ [key]: value })} onEmpty={() => change({ [key]: null })}
      validation={error?.field === key ? error.message : undefined} />
  }

  return (
    <section className="panel terms" aria-labelledby="terms-title" id="terms">
      <h2 id="terms-title">Payment terms</h2>
      <p>Day 0 is acceptance. Blank payment dates are unknown. {props.reopened
        ? 'Check the dates and enter funds available now.'
        : woodworking ? 'Start with sample terms and $9,000 available.' : 'The sample has $380 available.'}{' '}
        {woodworking ? 'Invoice dates are for reference only.' : 'Ingredients are ordered on day 0. Payment does not delay arrival.'}</p>
      <NumericField {...fields.field('funds')} label="Available funds" money unit="$" value={funds}
        onValue={setFunds} onEmpty={() => setFunds(null)}
        hint="Include only cash and committed credit left for this job. Leave blank if unknown." />
      <h3>Client receipts</h3>
      <div className="job-fields">
        <div className="field">
          <label htmlFor="deposit-type">Deposit type</label>
          <select id="deposit-type" value={fixed ? 'fixed' : 'percent'} onChange={event => {
            deposit.reset()
            change({ deposit: event.currentTarget.value === 'fixed' ? { cents: 0 } : { percent: 0 } })
          }}>
            <option value="percent">Percentage</option>
            <option value="fixed">Fixed amount</option>
          </select>
        </div>
        {fixed ? <NumericField {...deposit.field('amount')} label="Deposit amount" unit="$" money
          value={terms.deposit.cents ?? 0} onValue={cents => change({ deposit: { cents } })} validation={error?.field === 'deposit' ? error.message : undefined} />
          : <NumericField {...deposit.field('rate')} label="Deposit percentage" unit="%" percentage="deposit"
            value={terms.deposit.percent ?? 0} onValue={(_, percent) => change({ deposit: { percent } })} />}
        {day('depositDay', 'Deposit day')}
        {day('balanceDelay', woodworking ? 'Balance delay after delivery' : 'Balance delay after event')}
      </div>
      {woodworking && <>
        <h3>Walnut order</h3>
        {props.stockMissing ? <p>Enter current walnut stock first.</p>
          : <SupplierFields payments={props.payments} shop={props.shop} job={props.job} charge={props.charge}
          dateError={error?.field === 'walnut' ? error.message : undefined} />}
      </>}
      <h3>Other payments</h3>
      <div className="job-fields">
        {woodworking ? <>
          {day('otherMaterialsInvoiceDay', 'Materials invoice day')}
          {day('otherMaterialsDay', 'Materials payment day')}
        </> : day('ingredientDay', 'Ingredient payment day')}
        {day('payrollDay', 'Payroll day')}
        <NumericField {...fields.field('overhead')} label="Overhead paid" unit="$" money value={overhead.cents}
          onValue={cents => change({ overhead: { ...overhead, cents } })} hint="Cash only. Leave at zero if unpaid." />
        <NumericField {...fields.field('overheadDay')} label="Overhead payment day" unit="day" wholeDays value={overhead.day}
          onValue={day => change({ overhead: { ...overhead, day } })}
          onEmpty={() => change({ overhead: { ...overhead, day: null } })} />
      </div>
    </section>
  )
}
