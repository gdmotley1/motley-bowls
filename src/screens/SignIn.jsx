import { useEffect, useRef, useState } from 'react'
import * as api from '../lib/api.js'
import { NO_SESSION, friendly } from '../lib/errors.js'
import { Avatar, Sheet, Spinner } from '../components/ui.jsx'

const PIN_LENGTH = 4

/**
 * Open entries. Anyone with the link taps Join, types their name and a PIN, and is in;
 * after that their name is a tile and only needs the PIN. No account, no email. The
 * family app's four fixed seats became an open list here (Grant, 2026-12-10), because the
 * extended family is an unknown number of people.
 */
export default function SignIn({ onSignedIn }) {
  const [seats, setSeats] = useState(() => api.peek('entries') ?? null)
  const [active, setActive] = useState(null)
  const [error, setError] = useState(null)
  // Keep the last opened seat around while the sheet slides out, so it does not go
  // blank mid-animation.
  const shown = useRef(null)
  if (active) shown.current = active

  const refresh = () => api.listSeats().then(setSeats)

  useEffect(() => {
    refresh().catch((e) => setError(friendly(e, { atSignIn: true })))
  }, [])

  async function finish() {
    try {
      const me = await api.whoami()
      if (me) onSignedIn(me)
      else setError(NO_SESSION)
    } catch (e) {
      setError(friendly(e, { atSignIn: true }))
    }
  }

  return (
    <div className="signin">
      <p className="signin__kicker">College Football Postseason</p>
      <h1 className="signin__title">
          Motley<span className="wm-slash">/</span>
          <br />
          Posada
        </h1>
      <p className="signin__sub">Every bowl game, confidence points, plus a Playoff bracket.</p>

      {seats && (
        <button className="btn btn--led signin__join" onClick={() => setActive({ id: 'new', claimed: false })}>
          Join the pool
        </button>
      )}
      {seats && seats.length > 0 && (
        <p className="signin__or">Already in? Tap your name.</p>
      )}

      {!seats && !error && <Spinner />}
      {/* Shown whether or not the seats loaded. Gating this on !seats hid a real
          failure: claiming a seat worked, whoami then died, and the screen just sat
          there with no explanation. */}
      {error && <p className="err">{error}</p>}

      {seats && (
        <div className="seats">
          {seats.map((s) => (
            <SeatTile key={s.id} seat={s} onClick={() => setActive(s)} />
          ))}
        </div>
      )}

      {seats && (
        <p className="signin__hint">
          Your phone stays signed in. Forgot your PIN? Ask Grant or James to reset it.
        </p>
      )}

      <Sheet open={!!active} onClose={() => setActive(null)} label="Sign in">
        {shown.current && (
          <SeatForm
            key={shown.current.id}
            seat={shown.current}
            onClose={() => setActive(null)}
            onDone={finish}
            onClaimed={refresh}
          />
        )}
      </Sheet>
    </div>
  )
}

function SeatTile({ seat, onClick }) {
  // Open entries, so names run up to 24 letters ("Cousin Jake", "Uncle Rick Jr"). The
  // size steps down so a long one wraps onto two lines at most, by word.
  const n = (seat.name || '').length
  const longest = Math.max(0, ...(seat.name || '').split(/\s+/).map((w) => w.length))
  const fit = longest > 11 ? ' is-longest' : n > 16 || longest > 9 ? ' is-longer' : n > 9 || longest > 7 ? ' is-long' : ''
  return (
    <button
      className={`seat${seat.claimed ? '' : ' is-empty'}`}
      onClick={onClick}
      aria-label={seat.claimed ? `Sign in as ${seat.name}` : `Claim seat ${seat.id}`}
    >
      <Avatar name={seat.name} color={seat.color} teamId={seat.team_id} size={64} />
      <span className={`seat__name${fit}`}>{seat.name}</span>
    </button>
  )
}

function SeatForm({ seat, onClose, onDone, onClaimed }) {
  const claiming = !seat.claimed
  const [name, setName] = useState('')
  const [pin, setPin] = useState('')
  const [confirm, setConfirm] = useState('')
  const [stage, setStage] = useState(claiming ? 'name' : 'pin')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const nameRef = useRef(null)

  useEffect(() => {
    if (stage === 'name') setTimeout(() => nameRef.current?.focus(), 240)
  }, [stage])

  const onConfirmStage = stage === 'confirm'
  const target = onConfirmStage ? confirm : pin
  const setTarget = onConfirmStage ? setConfirm : setPin

  // Submitting on the fourth digit is what makes this feel instant rather than
  // "type four digits, then hunt for a button".
  useEffect(() => {
    if (target.length !== PIN_LENGTH || busy) return
    if (stage === 'pin' && claiming) {
      setStage('confirm')
      return
    }
    submit()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target])

  async function submit() {
    setBusy(true)
    setError(null)
    try {
      if (claiming) {
        if (pin !== confirm) throw new Error('Those PINs did not match')
        await api.join(name.trim(), pin)
        onClaimed?.()
      } else {
        await api.signIn(seat.id, pin)
      }
      await onDone()
    } catch (e) {
      setError(friendly(e, { atSignIn: true }))
      setPin('')
      setConfirm('')
      setStage('pin')
    } finally {
      setBusy(false)
    }
  }

  // Functional updates, and the length cap inside them: two taps that land in one React
  // batch both read the same `target` through the closure, so the first digit is lost.
  // A thumb does not usually manage that, but a dropped PIN digit is the kind of thing
  // nobody in this family would ever be able to report.
  const press = (d) => {
    if (busy) return
    setError(null)
    setTarget((t) => (t.length >= PIN_LENGTH ? t : t + d))
    navigator.vibrate?.(8)
  }

  const back = () => {
    setError(null)
    if (stage === 'confirm') {
      setConfirm('')
      setStage('pin')
    } else if (stage === 'pin' && claiming) {
      setPin('')
      setStage('name')
    } else {
      onClose()
    }
  }

  const heading =
    stage === 'name'
      ? 'Who are you?'
      : stage === 'confirm'
        ? 'Confirm your PIN'
        : claiming
          ? 'Pick a 4-digit PIN'
          : `Hi, ${seat.name}`

  const sub =
    stage === 'name'
      ? 'This is how everyone sees you on the leaderboard.'
      : stage === 'confirm'
        ? 'Once more, so a typo cannot lock you out.'
        : claiming
          ? 'You will use this on any new phone.'
          : 'Enter your PIN to continue'

  return (
    <>
      <h2 className="sheet__title">{heading}</h2>
        <p className="sheet__sub">{sub}</p>

        {stage === 'name' ? (
          <>
            <label className="label" htmlFor="seat-name">
              Your name
            </label>
            <input
              id="seat-name"
              ref={nameRef}
              className="field"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="First name"
              maxLength={24}
              autoComplete="off"
              enterKeyHint="next"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && name.trim()) setStage('pin')
              }}
            />
            <div style={{ height: 16 }} />
            <button className="btn btn--led" disabled={!name.trim()} onClick={() => setStage('pin')}>
              Continue
            </button>
          </>
        ) : (
          <>
            <div className={`pin${error ? ' shake' : ''}`}>
              {Array.from({ length: PIN_LENGTH }).map((_, i) => (
                <span
                  key={i}
                  className={`pin__dot${
                    error ? ' is-bad' : i < target.length ? ' is-on' : ''
                  }`}
                />
              ))}
            </div>

            <div className="keypad">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
                <button key={d} className="key" onClick={() => press(String(d))}>
                  {d}
                </button>
              ))}
              <button className="key key--ghost" onClick={back}>
                Back
              </button>
              <button className="key" onClick={() => press('0')}>
                0
              </button>
              <button
                className="key key--ghost"
                onClick={() => {
                  setError(null)
                  setTarget((t) => t.slice(0, -1))
                }}
                aria-label="Delete last digit"
              >
                ⌫
              </button>
            </div>
          </>
        )}

        {error && <p className="err">{error}</p>}

      <button className="btn btn--ghost" onClick={onClose}>
        {claiming ? 'Cancel' : 'Not you? Pick another name'}
      </button>
    </>
  )
}
