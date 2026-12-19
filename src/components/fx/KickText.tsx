import { Fragment } from 'react'
import { motion } from 'framer-motion'

type Tag = 'h1' | 'h2' | 'h3' | 'p' | 'span'

interface Props {
  text: string
  as?: Tag
  className?: string
  id?: string
  /** Seconds before the first letter is kicked in. */
  delay?: number
  /** Seconds between letters. */
  stagger?: number
  /** 'view' = when scrolled into view, 'mount' = immediately. */
  mode?: 'view' | 'mount'
  /** Class applied to every letter (e.g. colour). */
  letterClass?: string
}

const rot = (i: number) => ((i * 53) % 41) - 20

/**
 * Kinetic headline: every letter is "kicked" into place with a springy overshoot and a little spin.
 * Screen readers get the plain text (sr-only); the animated letters are aria-hidden.
 */
export function KickText({ text, as = 'h2', className = '', id, delay = 0, stagger = 0.03, mode = 'view', letterClass = '' }: Props) {
  const Tag = motion[as] as typeof motion.h2
  const words = text.split(' ')
  let n = 0
  const trigger = mode === 'view' ? { whileInView: 'show', viewport: { once: true, margin: '-60px' } } : { animate: 'show' }
  return (
    <Tag id={id} className={className} initial="hidden" variants={{ hidden: {}, show: {} }} {...trigger}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {words.map((w, wi) => (
          <Fragment key={wi}>
            <span className="inline-block whitespace-nowrap">
              {[...w].map((ch) => {
                const i = n++
                return (
                  <motion.span
                    key={i}
                    custom={i}
                    className={`inline-block will-change-transform ${letterClass}`}
                    variants={{
                      hidden: { opacity: 0, y: 80, x: -26, rotate: rot(i), scale: 0.5 },
                      show: (c: number) => ({
                        opacity: 1,
                        y: 0,
                        x: 0,
                        rotate: 0,
                        scale: 1,
                        transition: { type: 'spring', stiffness: 420, damping: 13, mass: 0.6, delay: delay + c * stagger },
                      }),
                    }}
                  >
                    {ch}
                  </motion.span>
                )
              })}
            </span>
            {wi < words.length - 1 && ' '}
          </Fragment>
        ))}
      </span>
    </Tag>
  )
}
