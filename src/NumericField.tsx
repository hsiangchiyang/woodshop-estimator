import { useId, useState, type ChangeEvent } from 'react'
import { decimal, quantityText } from './money'

export interface Field {
  label: string
  unit: string
  money?: boolean
  percentage?: boolean | 'deposit'
  wholeDays?: boolean
  validate?: (value: ReturnType<typeof decimal>, text: string) => string | undefined
}

interface Edit {
  text: string
  error?: string
}

// Keep raw edits, including malformed input, separate from the typed values.
// A field group can be reset with the schedule its inputs belong to.
export function useNumericFields() {
  const [edits, setEdits] = useState<Record<string, Edit>>({})
  return {
    invalid: Object.values(edits).some(edit => edit.error),
    reset: () => setEdits({}),
    field: (name: string) => ({
      edit: edits[name],
      onEdit: (edit: Edit) => setEdits(current => ({ ...current, [name]: edit })),
    }),
  }
}

interface NumericFieldProps extends Field {
  value: number | string | null
  edit?: Edit
  onEdit: (edit: Edit) => void
  onValue: (value: number, text: string) => void
  onEmpty?: () => void
  onBlur?: () => void
  maxHours?: number
  hint?: string
  validation?: string
}

function parseNumber(text: string, { money, percentage, wholeDays, validate, maxHours, onEmpty }: NumericFieldProps) {
  if (text === '' && onEmpty) return null
  const number = Number(text)
  if (wholeDays) {
    return /^\d+(?:\.0+)?$/.test(text) && Number.isSafeInteger(number)
      ? number : 'Enter a whole number of days, 0 or more.'
  }
  const typed = decimal(text)
  const error = validate?.(typed, text)
  if (error) return error
  if (!text) return 'Enter a value to update the estimate.'
  if (Number.isNaN(number) || /\.(?!\d)/.test(text)) return 'Enter a complete number.'
  const range = 'This number is outside the supported range.'
  if (!typed || !Number.isSafeInteger(Math.trunc(number))) return range
  if (number < 0) return 'Enter a non-negative number within range.'
  const { units, scale } = typed
  if (money) {
    if (units * 100n % scale !== 0n) return 'Enter a whole number of cents.'
    const cents = units * 100n / scale
    return cents > Number.MAX_SAFE_INTEGER ? 'Enter an amount within range.' : Number(cents)
  }
  if (percentage === 'deposit') return units > 100n * scale ? 'Enter a percentage from 0 to 100.' : number
  if (percentage) return units >= 100n * scale ? 'Enter a percentage below 100.' : number

  const stored = decimal(number)
  if (!stored || units * stored.scale !== stored.units * scale) {
    // Below the smallest normal number, even one significant digit may be lost.
    return number < 2 ** -1022 ? range : 'Use fewer significant digits.'
  }
  if (maxHours !== undefined && number > maxHours) return 'Enter no more than the free hours in Shop snapshot.'
  return number
}

export function NumericField(props: NumericFieldProps) {
  const { label, unit, money, value, edit, onEdit, onValue, onEmpty, maxHours } = props
  const id = useId()
  const text = edit?.text ?? (value === null ? '' : money
    ? quantityText({ units: BigInt(value), scale: 100n }) : String(value))
  const error = edit?.error ?? props.validation

  // A number input can present an incomplete edit as an empty string, which would select a quote.
  function update(event: ChangeEvent<HTMLInputElement>) {
    const text = event.currentTarget.value
    const parsed = parseNumber(text, props)
    onEdit({ text, error: typeof parsed === 'string' ? parsed : undefined })
    if (typeof parsed === 'number') onValue(parsed, text)
    else if (parsed === null || maxHours !== undefined) onEmpty?.()
  }

  const hint = error || props.hint
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="numeric-input">
        <input id={id} type="text" inputMode="decimal" value={text}
          onChange={update} onBlur={props.onBlur} aria-invalid={error ? true : undefined} aria-describedby={`${id}-unit${hint ? ` ${id}-hint` : ''}`} />
        <span id={`${id}-unit`}>{unit}</span>
      </div>
      {hint && <small id={`${id}-hint`} className={error ? 'field-error' : undefined}>{hint}</small>}
    </div>
  )
}
