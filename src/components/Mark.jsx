import { useCallback, useState } from 'react'
import { logoSrc } from '../lib/logoSrc.js'

/**
 * A school's mark on a dark ground, with no disc behind it.
 *
 * Tries the drawing made for a dark background first, which every FBS school has, then the
 * plain one, then the abbreviation, so an FCS opponent missing from the library still gets
 * something readable rather than a broken image. Shared by the Week tab's recap and the
 * Board's jumbotron.
 *
 * Loads at once, never lazily: the files are about 10 KB since 2026-12-14, and lazy
 * loading left empty squares on a fast scroll. Until it arrives the spot holds a faint
 * circle (.wf-mark.is-loading), so a slow logo reads as part of the layout, not a gap.
 */
export default function Mark({ id, abbr, size = 34, className = '' }) {
  const [step, setStep] = useState(0)
  // Which file has finished, not a flag, so a Mark handed a new school starts over.
  const [loaded, setLoaded] = useState(null)
  const src = id ? logoSrc(`${id}${step === 0 ? '-dark' : ''}`) : null
  // An image already in the memory cache can finish before React attaches onLoad.
  const seen = useCallback((el) => {
    if (el && el.complete && el.naturalWidth) setLoaded(el.getAttribute('src'))
  }, [])
  if (!id || step > 1) {
    return (
      <span className={`wf-mark wf-mark--text ${className}`} style={{ width: size, height: size }} aria-hidden="true">
        {(abbr || '?').slice(0, 4)}
      </span>
    )
  }
  return (
    <img
      ref={seen}
      className={`wf-mark${loaded === src ? '' : ' is-loading'} ${className}`}
      src={src}
      width={size}
      height={size}
      alt=""
      decoding="async"
      onLoad={() => setLoaded(src)}
      onError={() => setStep((s) => s + 1)}
    />
  )
}
