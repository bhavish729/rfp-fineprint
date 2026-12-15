// Demo persona picker: three Orbit account executives. No passwords; see README "Users and sign-in".
import { useEffect, useState } from 'react'
import { listUsers, signIn, type Persona } from './user.ts'
import { Chip } from './ui.tsx'
import { Alert, AlertDescription } from '@/components/ui/alert'

export default function SignIn() {
  const [users, setUsers] = useState<Persona[] | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    document.title = 'Orbit · RFP brief'
    listUsers().then(setUsers, () => setErr('Could not reach the server. Is it running?'))
  }, [])
  return (
    <main className="mx-auto flex max-w-lg flex-col gap-3 px-4 py-8">
      <div className="flex items-center gap-2 font-bold"><span aria-hidden="true" className="size-6 rounded-md bg-primary" />Orbit · RFP brief</div>
      <h1 className="text-2xl font-bold tracking-tight">Who are you?</h1>
      <p className="text-muted-foreground">Pick your name. Each account executive sees only their own deals and learned preferences.</p>
      {err && <Alert variant="destructive" role="alert"><AlertDescription>{err}</AlertDescription></Alert>}
      {!users && !err && <p className="text-muted-foreground">Loading…</p>}
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {users?.map((u) => (
          <li key={u.id}>
            <button type="button" onClick={() => signIn(u.id)}
              className="flex min-h-22 w-full items-center gap-3.5 rounded-xl border bg-card px-4 py-3 text-left shadow-sm hover:border-primary">
                <img src={u.photo_url} alt="" width="64" height="64" className="flex-none rounded-2xl" />
                <span className="flex min-w-0 flex-1 flex-col items-start gap-1">
                  <b className="text-base">{u.name}</b>
                  <span className="text-xs text-muted-foreground">{u.title}</span>
                  <Chip tone={u.deals ? 'blue' : 'grey'}>{u.deals ? `${u.deals} live deal${u.deals === 1 ? '' : 's'}` : 'No deals yet'}</Chip>
                </span>
                <span aria-hidden="true" className="text-xl text-muted-foreground">›</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">Demo picker, not a login: there are no passwords.</p>
    </main>
  )
}
