import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  beginReviewSession,
  recordReviewFact,
  resolveReviewFact,
} from '../src/storage/reviewDeck.ts'

class MemoryStorage {
  private values = new Map<string, string>()

  getItem(key: string): string | null {
    return this.values.get(key) ?? null
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value)
  }
}

test('assisted correction does not count as mastery; autonomous success spaces reviews', () => {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: new MemoryStorage(),
  })
  const fact = { left: 3, right: 4 }

  beginReviewSession()
  recordReviewFact(fact)
  assert.deepEqual(beginReviewSession(), [fact])

  resolveReviewFact(fact, false)
  assert.deepEqual(beginReviewSession(), [fact])

  resolveReviewFact(fact, true)
  assert.deepEqual(beginReviewSession(), [fact])
  resolveReviewFact(fact, true)
  assert.deepEqual(beginReviewSession(), [])
  assert.deepEqual(beginReviewSession(), [fact])
})

test('keeps mastered facts due for occasional review', () => {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: new MemoryStorage(),
  })
  const fact = { left: 6, right: 8 }
  beginReviewSession()
  recordReviewFact(fact)

  for (let success = 0; success < 6; success += 1) {
    let dueFacts
    do {
      dueFacts = beginReviewSession()
      if (!dueFacts.some(({ left, right }) => left === fact.left && right === fact.right)) {
        assert.deepEqual(dueFacts, [])
      }
    } while (!dueFacts.some(({ left, right }) => left === fact.left && right === fact.right))
    resolveReviewFact(fact, true)
  }

  for (let session = 0; session < 23; session += 1) {
    assert.deepEqual(beginReviewSession(), [])
  }
  assert.deepEqual(beginReviewSession(), [fact])
})

test('keeps difficult facts on shorter review intervals', () => {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: new MemoryStorage(),
  })
  const fact = { left: 8, right: 7 }
  beginReviewSession()
  for (let mistake = 0; mistake < 4; mistake += 1) recordReviewFact(fact)

  assert.deepEqual(beginReviewSession(), [fact])
  resolveReviewFact(fact, true)
  assert.deepEqual(beginReviewSession(), [fact])
  resolveReviewFact(fact, true)
  assert.deepEqual(beginReviewSession(), [])
  assert.deepEqual(beginReviewSession(), [fact])
})
