import type { PublicConfig, Slot, Sport } from './types'
import { addMinutes, istToday, weekday } from './format'

/**
 * PREVIEW ONLY: used while the booking database is not connected, so the owner can see how the
 * slot picker looks. It applies the opening hours and coaching windows but knows nothing about
 * real bookings, so every other slot shows as open and booking is switched off.
 */
export const previewConfig: PublicConfig = {
  football: {
    open_time: '00:00', close_time: '24:00', slot_minutes: 30, min_slots: 2, max_slots: 8, advance_days: 30, hold_minutes: 10,
    cancel_cutoff_hours: 24, refund_percent: 100, coaching: null, terms: '', court_name: 'Turf (Football / Cricket)', courts: 1,
    base_rate: 0, weekend_rate: null,
    coaching_windows: [1, 3, 5].map((d) => ({ weekday: d, start: '16:30', end: '19:30', label: 'Academy coaching' }))
      .concat([0, 2, 4, 6].map((d) => ({ weekday: d, start: '18:30', end: '19:30', label: 'Academy coaching' }))),
  },
  pickleball: {
    open_time: '00:00', close_time: '24:00', slot_minutes: 30, min_slots: 1, max_slots: 6, advance_days: 30, hold_minutes: 10,
    cancel_cutoff_hours: 2, refund_percent: 0, coaching: null, terms: '', court_name: 'Pickleball Court', courts: 1,
    base_rate: 0, weekend_rate: null, coaching_windows: [],
  },
}

const mins = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m }

export function previewSlots(sport: Sport, date: string): Slot[] {
  const cfg = previewConfig[sport]!
  const wins = (cfg.coaching_windows ?? []).filter((w) => w.weekday === weekday(date))
  const now = new Date(Date.now() + 5.5 * 3600e3)
  const nowMin = date === istToday() ? now.getUTCHours() * 60 + now.getUTCMinutes() : -1
  const out: Slot[] = []
  for (let t = mins(cfg.open_time); t + cfg.slot_minutes <= mins(cfg.close_time); t += cfg.slot_minutes) {
    const s = addMinutes('00:00', t)
    const coaching = wins.some((w) => t < mins(w.end) && t + cfg.slot_minutes > mins(w.start))
    const state = t <= nowMin ? 'past' : coaching ? 'coaching' : 'available'
    out.push({ slot_start: `${s}:00`, slot_end: `${addMinutes(s, cfg.slot_minutes)}:00`, state, label: state === 'coaching' ? 'Coaching – Unavailable' : state, free_courts: state === 'available' ? 1 : 0, price: 0 })
  }
  return out
}
