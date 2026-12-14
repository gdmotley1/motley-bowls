import { useEffect, useState } from 'react'
import * as api from '../lib/api.js'
import { friendly } from '../lib/errors.js'
import { Avatar, Spinner } from '../components/ui.jsx'

/**
 * Admins only (Grant and James): everyone who has joined, with a way to set a new PIN for
 * someone who forgot theirs and to remove a junk or duplicate entry. The server checks
 * is_admin on both, so this screen being reachable is not what protects them.
 */
export default function Entries({ me }) {
  const [list, setList] = useState(() => api.peek('entries') ?? null)
  const [error, setError] = useState(null)
  const [open, setOpen] = useState(null) // { id, mode: 'pin' | 'remove' }
  const [pin, setPin] = useState('')
  const [note, setNote] = useState(null)

  const refresh = () => api.listEntries().then(setList).catch((e) => setError(friendly(e)))
  useEffect(() => {
    refresh()
  }, [])

  async function act(e) {
    setError(null)
    try {
      if (open.mode === 'remove') {
        await api.deleteEntry(e.id)
        setNote(`${e.name} was removed.`)
      } else {
        await api.resetPin(e.id, pin)
        setNote(`${e.name}'s PIN is now ${pin}. Tell them.`)
      }
      setOpen(null)
      setPin('')
      refresh()
    } catch (err) {
      setError(friendly(err))
    }
  }

  return (
    <>
      <h2 className="sheet__title">Entries</h2>
      <p className="sheet__sub">{list ? `${list.length} in the pool` : ' '}</p>
      {note && <p className="notice">{note}</p>}
      {error && <p className="err">{error}</p>}
      {!list && <Spinner />}
      <ul className="entries">
        {(list || []).map((e) => {
          const here = open?.id === e.id
          return (
            <li key={e.id} className="entries__row">
              <div className="entries__who">
                <Avatar name={e.name} color={e.color} teamId={e.team_id} size={32} />
                <b>{e.name}</b>
                {e.id !== me.id && !here && (
                  <span className="entries__btns">
                    <button className="rank__chip" onClick={() => { setOpen({ id: e.id, mode: 'pin' }); setPin('') }}>
                      New PIN
                    </button>
                    <button className="rank__chip" onClick={() => setOpen({ id: e.id, mode: 'remove' })}>
                      Remove
                    </button>
                  </span>
                )}
              </div>
              {here && (
                <div className="entries__act">
                  {open.mode === 'pin' ? (
                    <input
                      className="field"
                      inputMode="numeric"
                      maxLength={4}
                      placeholder="New 4-digit PIN"
                      value={pin}
                      onChange={(ev) => setPin(ev.target.value.replace(/\D/g, ''))}
                    />
                  ) : (
                    <p className="sheet__sub">Remove {e.name} and every pick they made?</p>
                  )}
                  <div className="entries__btns">
                    <button className="rank__chip" onClick={() => setOpen(null)}>Cancel</button>
                    <button
                      className="btn btn--led"
                      disabled={open.mode === 'pin' && pin.length !== 4}
                      onClick={() => act(e)}
                    >
                      {open.mode === 'pin' ? 'Set PIN' : 'Remove'}
                    </button>
                  </div>
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </>
  )
}
