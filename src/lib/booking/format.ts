export const inr = (n: number) => (n === 0 ? 'FREE' : `₹${Number(n).toLocaleString('en-IN', { minimumFractionDigits: Number.isInteger(Number(n)) ? 0 : 2, maximumFractionDigits: 2 })}`)

/** '16:00' -> '4:00 PM' */
export function t12(hhmm: string): string {
  const [h, m] = hhmm.slice(0, 5).split(':').map(Number)
  const ap = h >= 12 && h < 24 ? 'PM' : 'AM'
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${ap}`
}

/** Today's date in India (the venue's time zone), as YYYY-MM-DD. */
export function istToday(): string {
  return new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10)
}

export function longDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
}

export function shortDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
}

export const addMinutes = (hhmm: string, mins: number) => {
  const [h, m] = hhmm.split(':').map(Number)
  const t = h * 60 + m + mins
  return `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
}

export const duration = (mins: number) => {
  if (mins < 60) return `${mins} min`
  const h = Math.floor(mins / 60), m = mins % 60
  return `${h} hr${h === 1 ? '' : 's'}${m ? ` ${m} min` : ''}`
}
export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2))
export const sportName = (s: string) => (s === 'football' ? 'Turf (Football / Cricket)' : 'Pickleball Court')
export const gameName = (g: string | undefined) => (g === 'cricket' ? 'Cricket' : g === 'pickleball' ? 'Pickleball' : 'Football')
/** Adds days to a YYYY-MM-DD date. */
export const addDays = (iso: string, n: number) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10)
/** 0 = Sunday ... 6 = Saturday, for a YYYY-MM-DD date. */
export const weekday = (iso: string) => new Date(iso + 'T00:00:00Z').getUTCDay()

/** '7v7' -> 'Full turf · 7v7' */
export const sizeName = (size?: string | null) => (size === '5v5' ? 'Half turf · 5v5' : size === '7v7' ? 'Full turf · 7v7' : '')
/** weekday/weekend by the calendar date (Saturday and Sunday are weekend) */
export const dayType = (iso: string): 'weekday' | 'weekend' => ([0, 6].includes(new Date(iso + 'T00:00:00Z').getUTCDay()) ? 'weekend' : 'weekday')
export const rupees = (n: number) => `₹${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const p2 = (n: number) => String(n).padStart(2, '0')
/** The site's one date style: 22-Dec-2026. Takes a date ("2026-12-22") or a timestamp (a timestamp with a time zone is shown as its India date). */
export function fmtDate(v: string | null | undefined): string {
  if (!v) return ''
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?))?(Z|[+-]\d{2}(?::?\d{2})?)?$/.exec(v.trim())
  if (!m) return v
  let y = +m[1], mo = +m[2], d = +m[3]
  if (m[4] && m[5]) { // an exact moment: use the date it is in India
    const parts = new Date(v).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).split('-').map(Number)
    if (parts.length === 3 && parts.every((n) => !Number.isNaN(n))) [y, mo, d] = parts
  }
  return `${p2(d)}-${MON[mo - 1]}-${y}`
}
/** Dec-2026, for a month. */
export function fmtMonth(v: string | null | undefined): string {
  const m = v ? /^(\d{4})-(\d{2})/.exec(v) : null
  return m ? `${MON[+m[2] - 1]}-${m[1]}` : (v ?? '')
}
