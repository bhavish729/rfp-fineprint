// Demo persona picker: three Orbit account executives. No passwords; see README "Users and sign-in".
import { useEffect, useState } from 'react'
import { listUsers, signIn, type Persona } from './user.ts'
import './signin.css'

export default function SignIn() {
  const [users, setUsers] = useState<Persona[] | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    document.title = 'Orbit · RFP brief'
    listUsers().then(setUsers, () => setErr('Could not reach the server. Is it running?'))
  }, [])
  return (
    <main className="signin">
      <div className="brand">Orbit · RFP brief</div>
      <h1>Who are you?</h1>
      <p className="muted">Pick your name. Each account executive sees only their own deals and learned preferences.</p>
      {err && <div role="alert" className="pr-alert">{err}</div>}
      {!users && !err && <p className="muted">Loading…</p>}
      <ul className="signin-list">
        {users?.map((u) => (
          <li key={u.id}>
            <button type="button" className="card signin-card" onClick={() => signIn(u.id)}>
              <img src={u.photo_url} alt="" width="64" height="64" />
              <span className="grow">
                <b>{u.name}</b>
                <span className="muted small signin-title">{u.title}</span>
                <span className={'chip small ' + (u.deals ? 'blue' : 'grey')}>{u.deals ? `${u.deals} live deal${u.deals === 1 ? '' : 's'}` : 'No deals yet'}</span>
              </span>
              <span aria-hidden="true" className="muted">›</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="muted small">Demo picker, not a login: there are no passwords.</p>
    </main>
  )
}
