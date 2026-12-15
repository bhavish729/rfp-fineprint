// Builds seed/ for the hosted image: a clean single-file copy of the local database plus the uploaded files.
// Usage: pnpm seed
import { cpSync, rmSync, mkdirSync } from 'node:fs'
import { db, DATA_DIR } from './db.ts'

rmSync('seed', { recursive: true, force: true })
mkdirSync('seed')
db.exec("VACUUM INTO 'seed/app.db'") // a consistent snapshot, including rows still in the write-ahead log
cpSync(`${DATA_DIR}/uploads`, 'seed/uploads', { recursive: true })
console.log('seed/ written')
