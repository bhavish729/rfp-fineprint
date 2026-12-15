import { useEffect, useState } from 'react'
import Proposals from './Proposals.tsx'
import BriefPage from './Brief.tsx'

// Two screens, addressed by hash so a phone can bookmark a brief:
//   #/            proposals + upload        #/proposals/7   same, with proposal 7's pipeline open
//   #/p/7         the brief for proposal 7
export default function App() {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const on = () => setHash(location.hash)
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])
  const brief = /^#\/p\/(\d+)/.exec(hash)
  const open = /^#\/proposals\/(\d+)/.exec(hash)
  return brief ? <BriefPage key={brief[1]} id={Number(brief[1])} /> : <Proposals openId={open ? Number(open[1]) : undefined} />
}
