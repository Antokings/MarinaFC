import { useCallback, useEffect, useMemo, useState } from 'react'
import { Modal } from '../ui/Modal'
import { fmtDate } from '../../lib/booking/format'
import { Download, FileText, Trash2, Upload } from 'lucide-react'
import { deleteMedia, fileUrl, fileUrls, listMedia, listMediaTags, listPrograms, listStudents, setMediaTags, uploadMedia, type Media, type MediaTag, type Program, type Student } from '../../lib/academy/admin'
import { Card, Msg } from './ui'
import { DateField } from '../ui/DateField'

const quarter = () => { const d = new Date(); const q = Math.floor(d.getMonth() / 3); const m = ['Jan–Mar', 'Apr–Jun', 'Jul–Sep', 'Oct–Dec'][q]; return `${m} ${d.getFullYear()}` }

export function MediaTab({ kind }: { kind: 'photo' | 'document' }) {
  const isPhoto = kind === 'photo'
  const [items, setItems] = useState<Media[]>([])
  const [tags, setTags] = useState<MediaTag[]>([])
  const [st, setSt] = useState<Student[]>([])
  const [pr, setPr] = useState<Program[]>([])
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [msg, setMsg] = useState<{ k: 'ok' | 'err'; t: string } | null>(null)
  const [files, setFiles] = useState<File[]>([])
  const [meta, setMeta] = useState({ title: '', description: '', period: isPhoto ? '' : quarter(), taken_on: new Date().toISOString().slice(0, 10) })
  const [pick, setPick] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState('')
  const [filter, setFilter] = useState('')
  const [editing, setEditing] = useState<Media | null>(null)

  const load = useCallback(async () => {
    try {
      const [m, t, s, p] = await Promise.all([listMedia(kind), listMediaTags(), listStudents(), listPrograms()])
      setItems(m); setTags(t); setSt(s.filter((x) => x.status !== 'left')); setPr(p)
      if (isPhoto) setUrls(await fileUrls(m.slice(0, 120).map((x) => x.file_path)).catch(() => ({})))
    } catch (e) { setMsg({ k: 'err', t: (e as Error).message }) }
  }, [kind, isPhoto])
  useEffect(() => { void load() }, [load])
  const tagsOf = (id: string) => tags.filter((t) => t.media_id === id).map((t) => t.student_id)
  const nameOf = (id: string) => st.find((s) => s.id === id)?.name ?? '—'
  const view = useMemo(() => (filter ? items.filter((m) => tagsOf(m.id).includes(filter)) : items), [items, tags, filter]) // eslint-disable-line react-hooks/exhaustive-deps

  async function upload(e: React.FormEvent) {
    e.preventDefault()
    if (!files.length) return setMsg({ k: 'err', t: 'Choose at least one file.' })
    if (!pick.size) return setMsg({ k: 'err', t: `Pick which children this ${kind} is for. Only their parents will see it.` })
    setMsg(null)
    try {
      let i = 0
      for (const f of files) {
        i++; setBusy(`Uploading ${i} of ${files.length}…`)
        await uploadMedia(f, { kind, title: meta.title || f.name.replace(/\.[^.]+$/, ''), description: meta.description, period: meta.period, taken_on: meta.taken_on }, [...pick])
      }
      setMsg({ k: 'ok', t: `${files.length} ${kind}${files.length > 1 ? 's' : ''} uploaded and shared with ${pick.size} child${pick.size > 1 ? 'ren' : ''}'s parents.` })
      setFiles([]); setMeta((m) => ({ ...m, title: '', description: '' })); (document.getElementById(`file-${kind}`) as HTMLInputElement | null)?.value && ((document.getElementById(`file-${kind}`) as HTMLInputElement).value = '')
      await load()
    } catch (x) { setMsg({ k: 'err', t: (x as Error).message }) } finally { setBusy('') }
  }

  return (
    <div className="space-y-5">
      {msg && <Msg kind={msg.k} toast={msg}>{msg.t}</Msg>}
      <Card title={isPhoto ? 'Upload photos' : 'Share a progress document'}>
        <form onSubmit={upload} className="grid gap-4 lg:grid-cols-2" data-testid={`upload-${kind}`}>
          <div className="space-y-4">
            <label className="block"><span className="label">{isPhoto ? 'Photos (you can pick many)' : 'File (PDF, Word, image)'}</span>
              <input id={`file-${kind}`} className="field file:mr-3 file:rounded-lg file:border-0 file:bg-lime file:px-3 file:py-1.5 file:font-semibold file:text-ink" type="file" multiple={isPhoto}
                accept={isPhoto ? 'image/*' : '.pdf,.doc,.docx'} onChange={(e) => setFiles([...(e.target.files ?? [])])} /></label>
            <label className="block"><span className="label">Title {isPhoto && files.length > 1 ? '(optional, file names used otherwise)' : ''}</span><input className="field" required={!isPhoto} placeholder={isPhoto ? 'e.g. Saturday match vs Chennai Stars' : 'e.g. Progress report'} value={meta.title} onChange={(e) => setMeta({ ...meta, title: e.target.value })} /></label>
            <div className="grid grid-cols-1 gap-3 min-[440px]:grid-cols-2">
              {isPhoto ? <label><span className="label">Taken on</span><DateField className="field" value={meta.taken_on} onChange={(v) => setMeta({ ...meta, taken_on: v })} /></label>
                : <label><span className="label">Period</span><input className="field" value={meta.period} onChange={(e) => setMeta({ ...meta, period: e.target.value })} /></label>}
              <label><span className="label">Note (optional)</span><input className="field" value={meta.description} onChange={(e) => setMeta({ ...meta, description: e.target.value })} /></label>
            </div>
            <button className="btn-primary !py-2.5" disabled={!!busy}><Upload size={16} /> {busy || 'Upload & share'}</button>
          </div>
          <StudentPicker students={st} programs={pr} pick={pick} setPick={setPick} single={!isPhoto} />
        </form>
      </Card>

      <Modal show={!!editing} onClose={() => setEditing(null)}>{editing && (
        <Card title={`Who can see “${editing.title}”`} right={<button type="button" className="text-sm text-mist hover:text-lime" onClick={() => setEditing(null)}>Close</button>}>
          <TagEditor m={editing} initial={tagsOf(editing.id)} students={st} programs={pr} onSave={async (ids) => { try { await setMediaTags(editing.id, ids); setMsg({ k: 'ok', t: 'Sharing updated.' }); setEditing(null); await load() } catch (e) { setMsg({ k: 'err', t: (e as Error).message }) } }} />
        </Card>
      )}
</Modal>

      <Card title={`${isPhoto ? 'Photos' : 'Documents'} (${view.length})`} right={<select className="field !w-auto !py-2" value={filter} onChange={(e) => setFilter(e.target.value)}><option value="">All children</option>{st.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}>
        {view.length === 0 ? <p className="text-mist">Nothing uploaded yet.</p> : isPhoto ? (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
            {view.map((m) => (
              <li key={m.id} className="overflow-hidden rounded-xl border border-white/10 bg-white/[0.02]">
                <div className="aspect-square bg-black/40">{urls[m.file_path] ? <img src={urls[m.file_path]} alt={m.title} loading="lazy" className="h-full w-full object-cover" /> : null}</div>
                <div className="p-3 text-xs">
                  <p className="truncate font-semibold text-white">{m.title}</p>
                  <p className="truncate text-mist">{tagsOf(m.id).map(nameOf).join(', ') || 'not shared'}</p>
                  <Actions m={m} onTag={() => setEditing(m)} onDone={load} onMsg={setMsg} />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <ul className="divide-y divide-white/10">
            {view.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-3 py-3">
                <FileText className="text-lime" size={22} />
                <span className="min-w-0 flex-1"><b>{m.title}</b>{m.period && <span className="text-mist"> · {m.period}</span>}<span className="block text-sm text-mist">For {tagsOf(m.id).map(nameOf).join(', ') || 'nobody yet'} · {fmtDate(m.created_at)}</span></span>
                <Actions m={m} onTag={() => setEditing(m)} onDone={load} onMsg={setMsg} />
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}

function Actions({ m, onTag, onDone, onMsg }: { m: Media; onTag: () => void; onDone: () => void; onMsg: (x: { k: 'ok' | 'err'; t: string }) => void }) {
  return (
    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 whitespace-nowrap text-xs">
      <button type="button" className="text-lime hover:underline" onClick={async () => { try { window.open(await fileUrl(m.file_path, m.file_path.split('/').pop()), '_blank') } catch (e) { onMsg({ k: 'err', t: (e as Error).message }) } }}><Download size={12} className="inline" /> Open</button>
      <button type="button" className="text-white/70 hover:underline" onClick={onTag}>Share with…</button>
      <button type="button" className="text-red-300 hover:underline" onClick={async () => { if (!confirm(`Delete “${m.title}”? Parents will no longer see it.`)) return; try { await deleteMedia(m); onMsg({ k: 'ok', t: 'Deleted.' }); onDone() } catch (e) { onMsg({ k: 'err', t: (e as Error).message }) } }}><Trash2 size={12} className="inline" /> Delete</button>
    </div>
  )
}

function TagEditor({ initial, students, programs, onSave }: { m: Media; initial: string[]; students: Student[]; programs: Program[]; onSave: (ids: string[]) => void }) {
  const [pick, setPick] = useState(new Set(initial))
  return <div className="space-y-4"><StudentPicker students={students} programs={programs} pick={pick} setPick={setPick} /><button type="button" className="btn-primary !py-2.5" onClick={() => onSave([...pick])}>Save sharing</button></div>
}

function StudentPicker({ students, programs, pick, setPick, single }: { students: Student[]; programs: Program[]; pick: Set<string>; setPick: (s: Set<string>) => void; single?: boolean }) {
  const [q, setQ] = useState('')
  const list = students.filter((s) => !q || s.name.toLowerCase().includes(q.toLowerCase()))
  const toggle = (id: string) => { const n = new Set(single ? [] : pick); if (pick.has(id)) n.delete(id); else n.add(id); setPick(n) }
  return (
    <div>
      <p className="label">{single ? 'For which child? (only their parents will see it)' : `Children in these photos (${pick.size} picked). Only their parents will see them.`}</p>
      {!single && <div className="mb-2 flex flex-wrap gap-2 text-xs">
        {programs.map((p) => <button key={p.id} type="button" className="rounded-full border border-white/15 px-3 py-1 hover:border-lime" onClick={() => setPick(new Set([...pick, ...students.filter((s) => s.program_id === p.id).map((s) => s.id)]))}>+ all {p.name}</button>)}
        <button type="button" className="rounded-full border border-white/15 px-3 py-1 hover:border-lime" onClick={() => setPick(new Set())}>clear</button>
      </div>}
      <input className="field mb-2 !py-2" placeholder="Search child" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="max-h-64 overflow-y-auto rounded-xl border border-white/10 p-2">
        {list.length === 0 && <p className="p-2 text-sm text-mist">Add students first (Students & parents).</p>}
        {list.map((s) => (
          <label key={s.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-white/5">
            <input type={single ? 'radio' : 'checkbox'} name="pick-student" checked={pick.has(s.id)} onChange={() => toggle(s.id)} className="accent-lime" />
            {s.name} <span className="text-xs text-mist">{programs.find((p) => p.id === s.program_id)?.name}</span>
          </label>
        ))}
      </div>
    </div>
  )
}
