import { useEffect, useState } from 'react'
import { ArrowUpRight, CalendarDays, Pin } from 'lucide-react'
import { backend, backendReady } from '../../config/backend'
import { Reveal } from '../ui/Reveal'
import { SectionHeading } from '../ui/SectionHeading'

export interface Post { id: string; title: string; body: string | null; kind: string; image_url: string | null; link_url: string | null; starts_on: string | null; ends_on: string | null; pinned: boolean }
const KIND: Record<string, string> = { tournament: 'Tournament', corporate: 'Corporate', offer: 'Offer', event: 'Event', news: 'News' }
const d = (iso: string) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' })

/** Public posts (tournaments, offers, news) that the admin publishes. Light: one REST call, no extra library. */
export async function fetchPublicPosts(): Promise<Post[]> {
  if (!backendReady) return []
  const r = await fetch(`${backend.supabaseUrl}/rest/v1/rpc/get_announcements`, {
    method: 'POST', headers: { apikey: backend.supabaseAnonKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_audience: 'website' }),
  })
  if (!r.ok) return []
  const j = await r.json()
  return Array.isArray(j) ? j : []
}

export function PostCard({ p }: { p: Post }) {
  return (
    <article className="card card-hover flex h-full flex-col overflow-hidden">
      {p.image_url && <img src={p.image_url} alt="" loading="lazy" className="aspect-[16/10] w-full object-cover" />}
      <div className="flex flex-1 flex-col p-6">
        <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-lime">{p.pinned && <Pin size={12} aria-label="Pinned" />}{KIND[p.kind] ?? p.kind}
          {(p.starts_on || p.ends_on) && <span className="flex items-center gap-1 font-semibold tracking-wider text-mist"><CalendarDays size={12} />{p.starts_on ? d(p.starts_on) : ''}{p.ends_on ? ` – ${d(p.ends_on)}` : ''}</span>}</p>
        <h3 className="mt-3 font-display text-2xl font-bold uppercase leading-tight">{p.title}</h3>
        {p.body && <p className="mt-2 whitespace-pre-line text-mist">{p.body}</p>}
        {p.link_url && <a href={p.link_url} target="_blank" rel="noopener noreferrer" className="mt-auto inline-flex items-center gap-1 pt-5 font-semibold text-lime hover:underline">Find out more <ArrowUpRight size={16} /></a>}
      </div>
    </article>
  )
}

export function Announcements({ kinds, eyebrow = 'What’s on', title = 'Latest at Marina FC', limit = 6 }: { kinds?: string[]; eyebrow?: string; title?: string; limit?: number }) {
  const [posts, setPosts] = useState<Post[]>([])
  useEffect(() => { fetchPublicPosts().then(setPosts).catch(() => setPosts([])) }, [])
  const list = posts.filter((p) => !kinds || kinds.includes(p.kind)).slice(0, limit)
  if (!list.length) return null
  return (
    <section className="section-pad" aria-labelledby="news-title" data-testid="announcements">
      <div className="container-x">
        <SectionHeading eyebrow={eyebrow} title={title} id="news-title" />
        <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((p, i) => <Reveal as="li" key={p.id} delay={0.05 * i} className="list-none"><PostCard p={p} /></Reveal>)}
        </ul>
      </div>
    </section>
  )
}
