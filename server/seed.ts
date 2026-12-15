// Builds seed/ for the hosted image: a clean single-file copy of the local database plus the uploaded files.
// Usage: pnpm seed
import { cpSync, rmSync, mkdirSync, existsSync, readdirSync } from 'node:fs'
import { db, DATA_DIR } from './db.ts'

rmSync('seed', { recursive: true, force: true })
mkdirSync('seed')
db.exec("VACUUM INTO 'seed/app.db'") // a consistent snapshot, including rows still in the write-ahead log
cpSync(`${DATA_DIR}/uploads`, 'seed/uploads', { recursive: true })
// the metrics page's numbers: the hosted image has no ../rfp-rag, so it ships this snapshot (read via RAG_OUT)
const rag = new URL('../../rfp-rag/out/', import.meta.url).pathname
if (existsSync(rag)) for (const f of readdirSync(rag).filter((f) => /^results-[a-z0-9-]+\.json$/.test(f))) cpSync(rag + f, `seed/rag-out/${f}`)
console.log('seed/ written')
