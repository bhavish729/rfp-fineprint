import { useEffect, useState } from 'react'
import SignIn from './SignIn.tsx'
import { userId } from './user.ts'
import Dashboard from './Dashboard.tsx'
import Proposals from './Proposals.tsx'
import BriefPage from './Brief.tsx'
import MetricsPage from './Metrics.tsx'

// #/signin  who are you (also the landing page until someone is picked)
// Three screens, addressed by hash so a phone can bookmark a brief:
//   #/            the deal dashboard (home)  #/new          drop a whole package
//   #/proposals/7 proposal 7's pipeline      #/p/7          the brief for proposal 7
export default function App() {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const on = () => setHash(location.hash)
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])
  if (hash === '#/signin' || !userId()) return <SignIn />
  if (hash === '#/rag-metrics') return <MetricsPage />
  const brief = /^#\/p\/(\d+)/.exec(hash)
  const open = /^#\/proposals\/(\d+)/.exec(hash)
  if (brief) return <BriefPage key={brief[1]} id={Number(brief[1])} />
  if (open) return <Proposals openId={Number(open[1])} />
  return hash === '#/new' ? <Proposals /> : <Dashboard />
}
