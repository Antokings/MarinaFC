import type { ReactNode } from 'react'
import { Reveal } from './Reveal'
import { KickText } from '../fx/KickText'
import { Scramble } from '../fx/Scramble'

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
      <p className="eyebrow"><Scramble text={eyebrow} /></p>
      {typeof title === 'string' ? (
        <KickText as="h2" id={id} className="h-section" text={title} />
      ) : (
        <h2 id={id} className="h-section">
          {title}
        </h2>
      )}
      {intro && <p className="mt-6 text-lg leading-relaxed text-mist">{intro}</p>}
    </Reveal>
  )
}
