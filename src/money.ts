// Keep the digits typed by the owner. A float can erase a fractional floor
// or move an offer by a cent near the upper end of the supported range.
export function decimal(value: string | number) {
  const text = String(value).toLowerCase()
  if (!/^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/.test(text) || !Number.isFinite(Number(value))) return null
  const [mantissa, exponent = '0'] = text.split('e')
  const [whole, fraction = ''] = mantissa.split('.')
  const digits = BigInt(whole + fraction)
  if (digits === 0n) return { units: 0n, scale: 1n }
  // Reject underflow before raising 10 to an unbounded exponent.
  if (Number(value) === 0) return null
  const places = fraction.length - Number(exponent)
  return places >= 0
    ? { units: digits, scale: 10n ** BigInt(places) }
    : { units: digits * 10n ** BigInt(-places), scale: 1n }
}

export const wholeDollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })

export function dollars(cents: number) {
  const amount = Math.abs(cents)
  const whole = Math.floor(amount / 100).toLocaleString('en-US')
  return `${cents < 0 ? '-' : ''}$${whole}.${String(amount % 100).padStart(2, '0')}`
}

export function floorText(floor: number | string) {
  return `${decimal(floor)?.units === 0n ? 0 : floor}%`
}

// Round the magnitude once, then restore the sign only for a nonzero result.
export function percentText(units: bigint, scale: bigint) {
  const magnitude = units < 0n ? -units : units
  const hundredths = (magnitude * 100n + scale / 2n) / scale
  const sign = units < 0n && hundredths !== 0n ? '-' : ''
  const whole = (hundredths / 100n).toLocaleString('en-US')
  return `${sign}${whole}.${String(hundredths % 100n).padStart(2, '0')}%`
}

export function quantity(value: number) {
  const amount = decimal(value)
  if (!amount) throw new RangeError()
  return amount
}

export function addQuantities(left: number, right: number) {
  const a = quantity(left)
  const b = quantity(right)
  const scale = a.scale > b.scale ? a.scale : b.scale
  const units = a.units * (scale / a.scale) + b.units * (scale / b.scale)
  return { units, scale }
}

// Keep nonnegative differences exact, even when the decimal scale exceeds Number.MAX_VALUE.
export function quantityText({ units, scale }: ReturnType<typeof quantity>) {
  const places = String(scale).length - 1
  const fraction = String(units % scale).padStart(places, '0').replace(/0+$/, '')
  const whole = units / scale
  return fraction ? `${whole}.${fraction}` : String(whole)
}

export function lineCost(amount: ReturnType<typeof quantity>, rateCents: number, divisor = 1n) {
  const scale = amount.scale * divisor
  const cents = (amount.units * BigInt(rateCents) + scale / 2n) / scale
  if (cents < 0n || cents > Number.MAX_SAFE_INTEGER) throw new RangeError()
  return Number(cents)
}
