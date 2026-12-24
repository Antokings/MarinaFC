import { useCallback, useEffect, useState } from 'react'
import { Modal } from '../ui/Modal'
import { ImagePlus, Pin, Plus } from 'lucide-react'
import { deleteAnnouncement, listAnnouncements, saveAnnouncement, uploadNewsImage, type Announcement } from '../../lib/academy/admin'
import { Card, Msg } from './ui'
import { DateField } from '../ui/DateField'

const KINDS = [['tournament', 'Tournament'], ['corporate', 'Corporate booking offer'], ['offer', 'Offer / discount'], ['event', 'Event / camp'], ['news', 'News']] as const
const AUD = [['both', 'Website + parent portal'], ['website', 'Website only'], ['parents', 'Parent portal only']] as const
const blank: Partial<Announcement> = { title: '', body: '', kind: 'tournament', audience: 'both', is_published: true, pinned: false }

export function NewsTab() {
  const [rows, setRows] = useState<Announcement[]>([])
  const [edit, setEdit] = useState<Partial<Announcement> | null>(null)
  const openKey = edit ? (edit.id ?? "new") : null
  useEffect(() => { if (openKey) window.scrollTo({ top: 0, behavior: 'smooth' }) }, [openKey])
  const [msg, setMsg] = useState<{ k: 'ok' | 'err'; t: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => { try { setRows(await listAnnouncements()) } catch (e) { setMsg({ k: 'err', t: (e as Error).message }) } }, [])
  useEffect(() => { void load() }, [load])
  const set = (k: keyof Announcement, v: unknown) => setEdit((x) => ({ ...x, [k]: v === '' ? null : v }))
  const today = new Date().toISOString().slice(0, 10)

  async function save(e: React.FormEvent) {
    e.preventDefault(); if (!edit) return
    try { await saveAnnouncement(edit as Announcement); setMsg({ k: 'ok', t: edit.is_published ? 'Saved and published.' : 'Saved as draft (not shown yet).' }); setEdit(null); await load() } catch (x) { setMsg({ k: 'err', t: (x as Error).message }) }
  }
  return (
    <div className="space-y-5">
      {msg && <Msg kind={msg.k} toast={msg}>{msg.t}</Msg>}
      <Modal show={!!edit} wide dismissOnBackdrop={false} onClose={() => setEdit(null)}>{edit ? (
        <Card title={edit.id ? 'Edit post' : 'New post'} right={<button type="button" className="text-sm text-mist hover:text-lime" onClick={() => setEdit(null)}>Close</button>}>
          <form onSubmit={save} className="grid gap-4 lg:grid-cols-2" data-testid="news-form">
            <div className="space-y-4">
              <label className="block"><span className="label">Title</span><input className="field" required value={edit.title ?? ''} onChange={(e) => set('title', e.target.value)} placeholder="e.g. U-12 Winter Cup – entries open" /></label>
              <label className="block"><span className="label">Details</span><textarea className="field" rows={5} value={edit.body ?? ''} onChange={(e) => set('body', e.target.value)} placeholder="Dates, fee, who can join, how to register…" /></label>
              <div className="grid grid-cols-1 gap-3 min-[440px]:grid-cols-2">
                <label><span className="label">Type</span><select className="field" value={edit.kind} onChange={(e) => set('kind', e.target.value)}>{KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
                <label><span className="label">Show on</span><select className="field" value={edit.audience} onChange={(e) => set('audience', e.target.value)}>{AUD.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
                <label><span className="label">Show from</span><DateField className="field" value={edit.starts_on ?? ''} onChange={(v) => set('starts_on', v)} /></label>
                <label><span className="label">Hide after</span><DateField className="field" value={edit.ends_on ?? ''} onChange={(v) => set('ends_on', v)} /></label>
              </div>
              <label className="block"><span className="label">Button link (optional: form, WhatsApp, booking page)</span><input className="field" type="url" value={edit.link_url ?? ''} onChange={(e) => set('link_url', e.target.value)} placeholder="https://" /></label>
              <div className="flex flex-wrap gap-5 text-sm">
                <label className="flex items-center gap-2"><input type="checkbox" className="accent-lime" checked={!!edit.is_published} onChange={(e) => set('is_published', e.target.checked)} /> Published</label>
                <label className="flex items-center gap-2"><input type="checkbox" className="accent-lime" checked={!!edit.pinned} onChange={(e) => set('pinned', e.target.checked)} /> Pin to top</label>
              </div>
            </div>
            <div>
              <p className="label">Poster / photo</p>
              <div className="overflow-hidden rounded-xl border border-dashed border-white/20 bg-black/30">
                {edit.image_url ? <img src={edit.image_url} alt="" className="max-h-80 w-full object-contain" /> : <div className="grid h-48 place-items-center text-sm text-mist">No image</div>}
              </div>
              <label className="btn-ghost mt-3 inline-flex cursor-pointer !px-4 !py-2 text-sm"><ImagePlus size={16} /> {busy ? 'Uploading…' : 'Upload image'}
                <input type="file" accept="image/*" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; setBusy(true); try { set('image_url', await uploadNewsImage(f)) } catch (x) { setMsg({ k: 'err', t: (x as Error).message }) } finally { setBusy(false) } }} /></label>
              {edit.image_url && <button type="button" className="ml-3 text-sm text-red-300 hover:underline" onClick={() => set('image_url', null)}>Remove</button>}
              <div className="mt-6"><button className="btn-primary !py-2.5">Save</button></div>
            </div>
          </form>
        </Card>
      ) : null}
</Modal>
      <Card title="Tournaments, offers & news" right={<button type="button" className="btn-primary !px-4 !py-2 text-sm" onClick={() => setEdit({ ...blank })} data-testid="add-news"><Plus size={16} /> New post</button>}>
        <p className="mb-4 text-sm text-mist">Posts show on the website's home and Tournaments pages and/or in the parent portal, from the “show from” date until the “hide after” date.</p>
        {rows.length === 0 ? <p className="text-mist">Nothing posted yet.</p> : (
          <ul className="grid gap-3 md:grid-cols-2">
            {rows.map((a) => {
              const live = a.is_published && (!a.starts_on || a.starts_on <= today) && (!a.ends_on || a.ends_on >= today)
              return (
                <li key={a.id} className="flex gap-4 rounded-xl border border-white/10 p-4">
                  {a.image_url && <img src={a.image_url} alt="" className="h-20 w-20 shrink-0 rounded-lg object-cover" />}
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{a.pinned && <Pin size={14} className="mr-1 inline text-lime" />}{a.title}</p>
                    <p className="text-xs uppercase tracking-wider text-mist">{KINDS.find((k) => k[0] === a.kind)?.[1]} · {AUD.find((k) => k[0] === a.audience)?.[1]}</p>
                    <p className={`mt-1 text-xs font-semibold ${live ? 'text-lime' : 'text-orange-300'}`}>{live ? 'Live now' : !a.is_published ? 'Draft' : a.starts_on && a.starts_on > today ? `Starts ${a.starts_on}` : 'Ended'}{a.ends_on ? ` · until ${a.ends_on}` : ''}</p>
                    <div className="mt-2 flex gap-3 text-xs"><button type="button" className="text-lime hover:underline" onClick={() => setEdit(a)}>Edit</button>
                      <button type="button" className="text-red-300 hover:underline" onClick={async () => { if (!confirm(`Delete “${a.title}”?`)) return; try { await deleteAnnouncement(a.id); await load() } catch (e) { setMsg({ k: 'err', t: (e as Error).message }) } }}>Delete</button></div>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </Card>
    </div>
  )
}
