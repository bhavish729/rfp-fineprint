import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'suggest-')) // a throwaway database
const { logChat, topSuggestions, clearChat, STARTERS, all } = await import('./db.ts')

test('empty history gives the three defaults', () => {
  assert.deepEqual(topSuggestions(), { suggestions: STARTERS, learned: 0 })
})

test('counts, dedupes similar wording, ranks by count then recency, fills with defaults', () => {
  for (const t of ['Who is the security contact?', 'who is the security contact', 'Who is the security contact ?!', 'What are the payment terms?', 'When is the Q&A deadline?']) logChat(1, t)
  logChat(2, 'What are the payment terms?')
  const { suggestions, learned } = topSuggestions()
  assert.equal(learned, 3)
  assert.equal(suggestions[0], 'Who is the security contact ?!') // 3 asks, latest wording
  assert.equal(suggestions[1], 'What are the payment terms?')
  assert.equal(suggestions[2], 'When is the Q&A deadline?')
  assert.equal(topSuggestions(5).suggestions.length, 5) // 3 learned + 2 defaults
})

test('same count: the proposal being viewed wins; observations are derived on record', () => {
  clearChat()
  logChat(1, 'What are the payment terms?')
  logChat(2, 'Who owns the security questionnaire?')
  assert.equal(topSuggestions(3, 2).suggestions[0], 'Who owns the security questionnaire?')
  assert.equal(topSuggestions(3, 1).suggestions[0], 'What are the payment terms?')
  assert.equal(all<{ n: number }>('SELECT COUNT(*) n FROM chat_obs')[0].n, 2)
})

test('learned chips are padded with only the defaults not already asked', () => {
  clearChat()
  logChat(1, STARTERS[0].toLowerCase())
  const { suggestions } = topSuggestions()
  assert.equal(suggestions.length, 3)
  assert.equal(suggestions.filter((s) => s.toLowerCase().startsWith('what could knock')).length, 1)
})

test('short and tool-ish messages are skipped; long ones are capped; clear empties', () => {
  clearChat()
  assert.equal(logChat(1, 'ok'), false)
  assert.equal(logChat(1, 'thanks a lot'), true) // 3 words, long enough: kept (dumb on purpose)
  assert.equal(logChat(1, '{"tool":"show_cards"}'), false)
  assert.equal(logChat(1, 'word '.repeat(100)), true)
  assert.ok(all<{ text: string }>('SELECT text FROM chat_log').every((r) => r.text.length <= 200))
  clearChat()
  assert.equal(topSuggestions().learned, 0)
})
