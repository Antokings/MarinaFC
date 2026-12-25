#!/usr/bin/env node
/**
 * Sets up the sign-up / password-reset emails Supabase sends, so they come from the club (via Resend SMTP) with the
 * Marina FC look, and so the links point at the real website instead of an old (GitHub) address.
 *
 *   npm run setup:auth-emails            shows what would change (nothing is sent to Supabase)
 *   npm run setup:auth-emails -- --apply  applies it to the Supabase project (Management API)
 *
 * Reads .env (process env wins):
 *   SUPABASE_ACCESS_TOKEN  personal access token: supabase.com/dashboard/account/tokens
 *   SUPABASE_PROJECT_REF   the xxxx in https://xxxx.supabase.co
 *   SITE_URL               the public website incl. its path, e.g. https://antokings.github.io/MarinaFC   (no trailing slash)
 *   RESEND_API_KEY         Resend API key (it is the SMTP password); the sending domain must be verified in Resend
 *   MAIL_FROM_EMAIL        e.g. no-reply@marinafootballclub.com
 *   MAIL_FROM_NAME         default "Marina FC"
 *   EXTRA_REDIRECT_URLS    optional, comma separated (e.g. http://localhost:5173/**)
 */
import { readFileSync, existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const env = { ...Object.fromEntries((existsSync(resolve(root, '.env')) ? readFileSync(resolve(root, '.env'), 'utf8') : '').split(/\r?\n/)
  .map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/)).filter(Boolean).map((m) => [m[1], m[2].replace(/^["']|["']$/g, '')])), ...process.env }
const apply = process.argv.includes('--apply')
const need = ['SUPABASE_PROJECT_REF', 'SITE_URL']
const missing = need.filter((k) => !env[k]).concat(apply && !env.SUPABASE_ACCESS_TOKEN ? ['SUPABASE_ACCESS_TOKEN'] : [])
if (missing.length) { console.error(`Missing in .env: ${missing.join(', ')}`); process.exit(1) }
const site = env.SITE_URL.replace(/\/+$/, '')
if (!/^https:\/\/[^/\s]+(\/[^\s]*)?$/.test(site) && !/^http:\/\/localhost/.test(site)) { console.error('SITE_URL must look like https://antokings.github.io/MarinaFC (https, no trailing slash)'); process.exit(1) }
if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(env.MAIL_FROM_EMAIL)) { console.error('MAIL_FROM_EMAIL is not a valid email address'); process.exit(1) }
const tpl = (n) => readFileSync(resolve(root, 'supabase/auth-email-templates', n), 'utf8').replaceAll('{{ .SiteURL }}', site)
const api = `https://api.supabase.com/v1/projects/${env.SUPABASE_PROJECT_REF}/config/auth`
const auth = { Authorization: `Bearer ${env.SUPABASE_ACCESS_TOKEN}` }
// what the project already allows: new addresses are ADDED, nothing that works today is removed
let current = {}
if (env.SUPABASE_ACCESS_TOKEN) {
  const g = await fetch(api, { headers: auth })
  if (!g.ok) { console.error(`Could not read the current settings (${g.status}). Check the token and that it may read Auth configuration.`); process.exit(1) }
  current = await g.json()
}
const wanted = [`${site}/**`, ...(env.EXTRA_REDIRECT_URLS ? env.EXTRA_REDIRECT_URLS.split(',').map((x) => x.trim()).filter(Boolean) : [])]
// REDIRECT_URLS_MODE=replace: the list becomes exactly the addresses wanted (an old server is dropped); otherwise new ones are added to what exists
const keep = env.REDIRECT_URLS_MODE === 'replace' ? [] : (current.uri_allow_list ? String(current.uri_allow_list).split(',').map((x) => x.trim()).filter(Boolean) : [])
const allow = [...new Set([...keep, ...wanted])]
const sameSite = String(current.site_url ?? '').replace(/\/+$/, '') === site
const body = {
  ...(sameSite ? {} : { site_url: site }),
  uri_allow_list: allow.join(','),
  mailer_subjects_recovery: 'Reset your Marina FC password',
  mailer_templates_recovery_content: tpl('recovery.html'),
  mailer_subjects_confirmation: 'Confirm your Marina FC account',
  mailer_templates_confirmation_content: tpl('confirmation.html'),
}
// Supabase's free plan only lets the email wording be changed when a custom sender (SMTP) is set up; without one, only the addresses are updated.
const haveSmtp = !!(env.RESEND_API_KEY && env.MAIL_FROM_EMAIL) || !!current.smtp_host
if (!haveSmtp) {
  for (const k of ['mailer_subjects_recovery', 'mailer_templates_recovery_content', 'mailer_subjects_confirmation', 'mailer_templates_confirmation_content']) delete body[k]
  console.log('NOTE: no custom sender (Resend) yet, and Supabase only allows custom email wording with one. Updating the site address and redirect list only.\n')
}
if (env.RESEND_API_KEY && env.MAIL_FROM_EMAIL) {
  Object.assign(body, { smtp_host: 'smtp.resend.com', smtp_port: '465', smtp_user: 'resend', smtp_pass: env.RESEND_API_KEY, smtp_admin_email: env.MAIL_FROM_EMAIL, smtp_sender_name: env.MAIL_FROM_NAME || 'Marina FC' })
} else {
  console.log('NOTE: RESEND_API_KEY / MAIL_FROM_EMAIL not set, so the sender stays as it is now. Only the site address, redirect list and email wording are set.\n')
}
const show = Object.fromEntries(Object.entries(body).map(([k, v]) => [k, k === 'smtp_pass' ? '••••••••' : k.startsWith('mailer_templates') ? `(${String(v).length} chars of HTML)` : v]))
console.log(apply ? 'Applying to Supabase project ' + env.SUPABASE_PROJECT_REF : 'Dry run. Would set on project ' + env.SUPABASE_PROJECT_REF + ':')
console.log(JSON.stringify(show, null, 2))
if (!apply) { console.log('\nNothing was changed. Run again with --apply to make these changes.'); process.exit(0) }
const r = await fetch(api, { method: 'PATCH', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
if (!r.ok) { console.error(`Supabase refused it (${r.status}): ${(await r.text()).slice(0, 400)}`); process.exit(1) }
console.log('Done. Request a password reset on the site to see the new email.')
