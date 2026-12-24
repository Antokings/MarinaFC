/**
 * Email drafts. These open in the visitor's own mail app (mailto:), which only takes plain text, so the layout
 * is plain text too: a greeting, short capitalised sections, one "Label: value" per line and a sign-off.
 */
const RULE = '----------------------------------------'

const nice = (iso: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim())
  if (!m) return iso
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
}

const section = (title: string, rows: [string, string | undefined][]) => {
  const lines = rows.filter(([, v]) => v && v.trim()).map(([k, v]) => `${k}: ${v!.trim()}`)
  return lines.length ? [title.toUpperCase(), ...lines, ''] : []
}

export interface MailDraft { subject: string; body: string }

export function registrationEmail(v: (k: string) => string): MailDraft {
  const trial = !!v('trial')
  const phone = [v('phone'), v('whatsapp') && v('whatsapp') !== v('phone') ? `${v('whatsapp')} (WhatsApp)` : ''].filter(Boolean).join(' / ')
  const body = [
    'Hello Marina FC team,',
    '',
    `I would like to register ${v('player') || 'my child'} at the Marina FC academy${trial ? ' and book a free trial session' : ''}. The details are below.`,
    '',
    RULE,
    '',
    ...section('Player', [['Name', v('player')], ['Date of birth', nice(v('dob'))], ['Gender', v('gender')], ['Football experience', v('experience')]]),
    ...section('Programme', [['Programme', v('program')], ['Preferred batch', v('batch')], ['Preferred slot', v('slot')]]),
    ...section('Parent / guardian', [['Name', v('parent')], ['Phone', phone], ['Email', v('email')], ['Area', v('area')]]),
    ...section('Other information', [['Medical notes', v('medical')], ['How I heard about Marina FC', v('heard')], ['Notes', v('notes')]]),
    RULE,
    '',
    'Please let me know the next steps and the best time for the trial.',
    '',
    'Thank you,',
    v('parent'),
    v('phone'),
  ].join('\n')
  return { subject: `${trial ? 'Free trial request' : 'Academy registration'}: ${v('player')}${v('program') ? ` (${v('program')})` : ''}`, body }
}

export function enquiryEmail(v: (k: string) => string): MailDraft {
  const body = [
    'Hello Marina FC team,',
    '',
    v('message') || `I would like to know more about: ${v('subject')}.`,
    '',
    RULE,
    ...section('My details', [['Name', v('name')], ['Phone', v('phone')], ['Email', v('email')], ['Topic', v('subject')]]),
    'Thank you,',
    v('name'),
  ].join('\n')
  return { subject: `Enquiry: ${v('subject')}${v('name') ? ` (${v('name')})` : ''}`, body }
}

/** Staff replying to someone from Admin → Enquiries. */
export function replyEmail(o: { name: string; ref?: string | null; about?: string | null }): MailDraft {
  const first = o.name.trim().split(/\s+/)[0] || 'there'
  return {
    subject: `Marina FC${o.about ? `: ${o.about}` : ''}${o.ref ? ` [${o.ref}]` : ''}`,
    body: [`Hello ${first},`, '', 'Thank you for contacting Marina FC.', '', '', '', 'Warm regards,', 'Marina FC', 'Mugalivakkam, Chennai'].join('\n'),
  }
}

export const mailto = (to: string, d: MailDraft) => `mailto:${to}?subject=${encodeURIComponent(d.subject)}&body=${encodeURIComponent(d.body)}`
