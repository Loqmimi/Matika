import type { ReviewFact } from '../storage/reviewDeck'

export interface Question {
  left: number
  right: number
  answer: number
  choices: number[]
  isReview: boolean
}

export interface Session {
  tables: number[]
  timed: boolean
  heroHp: number
  maxHeroHp: number
  monsterHp: number
  maxMonsterHp: number
  combo: number
  score: number
  round: 1 | 2
  questionNumber: number
  question: Question
  status: 'playing' | 'round-won' | 'victory' | 'defeat'
  missedQuestions: Question[]
  pendingReviewQuestions: Question[]
  pendingAdvancedReviewQuestions: Question[]
  nextAdvancedMultiplier: number | null
  answeredSinceMistake: number
}

function makeQuestion(
  left: number,
  right: number,
  isReview = false,
  maxProduct = 108,
): Question {
  const answer = left * right
  const choices = new Set([answer])
  while (choices.size < 4) {
    const offset = Math.floor(Math.random() * 11) + 1
    const candidate = Math.random() < 0.5 ? answer + offset : answer - offset
    const distractor = Math.min(maxProduct, Math.max(1, candidate))
    choices.add(distractor)
  }
  return { left, right, answer, choices: [...choices].sort(() => Math.random() - 0.5), isReview }
}

function makeRandomQuestion(
  tables: number[],
  maxMultiplier = 9,
  requiredMultiplier?: number,
): Question {
  const left = tables[Math.floor(Math.random() * tables.length)]!
  const right = requiredMultiplier ?? Math.floor(Math.random() * (maxMultiplier - 1)) + 2
  return makeQuestion(left, right, false, 9 * maxMultiplier)
}

export function createSession(
  tables: number[],
  timed: boolean,
  reviewFacts: ReviewFact[] = [],
): Session {
  const selectedTables = [...new Set(tables)].filter((table) => table >= 2 && table <= 9)
  if (selectedTables.length === 0) {
    throw new Error('Sélectionne au moins une table entre 2 et 9.')
  }
  const selectedReviewFacts = reviewFacts.filter(
    ({ left, right }) => selectedTables.includes(left) && right >= 2 && right <= 12,
  )
  const pendingReviewQuestions = selectedReviewFacts
    .filter(({ right }) => right <= 9)
    .map(({ left, right }) => makeQuestion(left, right, true, 81))
  const pendingAdvancedReviewQuestions = selectedReviewFacts
    .filter(({ right }) => right > 9)
    .map(({ left, right }) => makeQuestion(left, right, true, 108))
  return {
    tables: selectedTables,
    timed,
    heroHp: 160,
    maxHeroHp: 160,
    monsterHp: 240,
    maxMonsterHp: 240,
    combo: 0,
    score: 0,
    round: 1,
    questionNumber: 1,
    question: pendingReviewQuestions.shift() ?? makeRandomQuestion(selectedTables),
    status: 'playing',
    missedQuestions: [],
    pendingReviewQuestions,
    pendingAdvancedReviewQuestions,
    nextAdvancedMultiplier: null,
    answeredSinceMistake: 0,
  }
}

export function answerQuestion(
  session: Session,
  givenAnswer: number | null,
): { correct: boolean } {
  if (session.status !== 'playing') return { correct: false }
  const correct = givenAnswer === session.question.answer
  if (correct) {
    session.combo += 1
    const difficultyPoints = Math.max(2, Math.ceil(session.question.answer / 10))
    const comboBonus = Math.min(session.combo - 1, 10) * 2
    const points = difficultyPoints + comboBonus
    session.score += session.timed ? points * 2 : points
    session.monsterHp = Math.max(0, session.monsterHp - 20)
    session.answeredSinceMistake += 1
    if (session.monsterHp === 0) {
      session.status = session.round === 1 ? 'round-won' : 'victory'
    }
  } else {
    session.combo = 0
    session.heroHp = Math.max(0, session.heroHp - 20)
    session.question.isReview = true
    session.missedQuestions.push(session.question)
    session.answeredSinceMistake = 0
    if (session.heroHp === 0) session.status = 'defeat'
  }
  return { correct }
}

export function nextQuestion(session: Session): void {
  if (session.status !== 'playing') return
  session.questionNumber += 1
  if (session.round === 2 && session.nextAdvancedMultiplier !== null) {
    session.question = makeRandomQuestion(
      session.tables,
      12,
      session.nextAdvancedMultiplier,
    )
    session.nextAdvancedMultiplier =
      session.nextAdvancedMultiplier === 12 ? null : session.nextAdvancedMultiplier + 1
    return
  }
  if (session.missedQuestions.length > 0 && session.answeredSinceMistake >= 2) {
    session.question = session.missedQuestions.shift()!
    session.answeredSinceMistake = 0
    return
  }
  if (session.pendingReviewQuestions.length > 0 && session.answeredSinceMistake >= 2) {
    session.question = session.pendingReviewQuestions.shift()!
    session.answeredSinceMistake = 0
    return
  }
  session.question = makeRandomQuestion(session.tables, session.round === 2 ? 12 : 9)
}

export function advanceToRoundTwo(session: Session): void {
  if (session.status !== 'round-won') return
  session.round = 2
  session.status = 'playing'
  session.heroHp = session.maxHeroHp
  session.monsterHp = session.maxMonsterHp
  session.combo = 0
  session.questionNumber = 1
  session.answeredSinceMistake = 0
  session.pendingReviewQuestions.push(...session.pendingAdvancedReviewQuestions)
  session.pendingAdvancedReviewQuestions = []
  session.question = makeRandomQuestion(session.tables, 12, 10)
  session.nextAdvancedMultiplier = 11
}
