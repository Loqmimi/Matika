import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  advanceToBonusLevel,
  advanceToRoundTwo,
  answerQuestion,
  createSession,
  nextQuestion,
} from '../src/game/session.ts'

function answerCorrectlyAndAdvance(session: ReturnType<typeof createSession>): void {
  answerQuestion(session, session.question.answer)
  nextQuestion(session)
}

test('generates questions across base tables without table 1', () => {
  const tables = new Set<number>()
  for (let index = 0; index < 1000; index += 1) {
    const session = createSession(false)
    assert.ok(session.question.left >= 2 && session.question.left <= 9)
    assert.ok(session.question.right >= 2 && session.question.right <= 9)
    tables.add(session.question.left)
  }
  assert.deepEqual([...tables].sort(), [2, 3, 4, 5, 6, 7, 8, 9])
})

test('repeats a missed question after two correct answers, then after five and ten questions', () => {
  const session = createSession(false)
  session.monsterHp = 10000
  session.maxMonsterHp = 10000
  const missed = { left: session.question.left, right: session.question.right }

  answerQuestion(session, session.question.answer + 1)
  nextQuestion(session)
  answerCorrectlyAndAdvance(session)
  answerCorrectlyAndAdvance(session)
  assert.deepEqual(
    { left: session.question.left, right: session.question.right },
    missed,
  )
  assert.equal(session.question.assisted, true)

  answerCorrectlyAndAdvance(session)
  for (let index = 0; index < 5; index += 1) answerCorrectlyAndAdvance(session)
  assert.deepEqual(
    { left: session.question.left, right: session.question.right },
    missed,
  )
  assert.equal(session.question.reviewStage, 1)

  answerCorrectlyAndAdvance(session)
  for (let index = 0; index < 10; index += 1) answerCorrectlyAndAdvance(session)
  assert.deepEqual(
    { left: session.question.left, right: session.question.right },
    missed,
  )
  assert.equal(session.question.reviewStage, 2)
})

test('scheduled review facts remain distinct from assisted corrections', () => {
  const session = createSession(false, [{ left: 4, right: 7 }])
  assert.equal(session.question.scheduledForReview, true)
  assert.equal(session.question.assisted, false)

  answerQuestion(session, session.question.answer + 1)
  assert.equal(session.question.assisted, true)
  assert.equal(session.question.scheduledForReview, true)
})

test('tracks mistakes across both rounds for perfect-series results', () => {
  const session = createSession(false)
  session.monsterHp = 20

  assert.equal(session.mistakeCount, 0)
  answerQuestion(session, session.question.answer)
  assert.equal(session.status, 'round-won')
  assert.equal(session.roundMistakeCount, 0)
})

test('resets the round mistake count while preserving the series total', () => {
  const session = createSession(false)
  session.monsterHp = 20
  answerQuestion(session, session.question.answer + 1)
  assert.equal(session.mistakeCount, 1)
  answerQuestion(session, session.question.answer)
  assert.equal(session.status, 'round-won')

  advanceToRoundTwo(session)
  assert.equal(session.mistakeCount, 1)
  assert.equal(session.roundMistakeCount, 0)
})

test('awards more timed points for faster correct answers', () => {
  const slowSession = createSession(true)
  const fastSession = createSession(true)
  for (const game of [slowSession, fastSession]) {
    game.monsterHp = 1000
    game.question.answer = 6
  }

  answerQuestion(slowSession, 6, 0)
  answerQuestion(fastSession, 6, 1)

  assert.equal(slowSession.score, 4)
  assert.equal(fastSession.score, 6)
})

test('unlocks the bonus level after victory and covers multipliers 13 through 20', () => {
  const session = createSession(false)
  advanceToBonusLevel(session)
  assert.equal(session.round, 1)

  session.round = 2
  session.status = 'victory'
  advanceToBonusLevel(session)

  assert.equal(session.round, 3)
  assert.equal(session.maxMonsterHp, 600)
  assert.equal(session.question.right, 13)

  session.monsterHp = 10000
  for (let multiplier = 14; multiplier <= 20; multiplier += 1) {
    nextQuestion(session)
    assert.equal(session.question.right, multiplier)
  }
  nextQuestion(session)
  assert.ok(session.question.right >= 13 && session.question.right <= 20)
})

test('finishing the bonus boss has its own victory status', () => {
  const session = createSession(false)
  session.round = 2
  session.status = 'victory'
  advanceToBonusLevel(session)
  session.monsterHp = 20

  answerQuestion(session, session.question.answer)

  assert.equal(session.status, 'bonus-victory')
})
