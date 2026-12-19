import type { ReactNode } from 'react'
import { Reveal } from './Reveal'

export function SectionHeading({
  eyebrow,
  title,
  intro,
  align = 'left',
  id,
}: {
  eyebrow: string
  title: ReactNode
  intro?: ReactNode
  align?: 'left' | 'center'
  id?: string
}) {
  return (
    <Reveal className={align === 'center' ? 'mx-auto max-w-3xl text-center' : 'max-w-3xl'}>
      <p className="eyebrow">{eyebrow}</p>
      <h2 id={id} className="h-section">
        {title}
      </h2>
      {intro && <p className="mt-6 text-lg leading-relaxed text-mist">{intro}</p>}
    </Reveal>
  )
}
