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
  questionNumber: number
  question: Question
  status: 'playing' | 'victory' | 'defeat'
  missedQuestions: Question[]
  pendingReviewQuestions: Question[]
  answeredSinceMistake: number
}

function makeQuestion(left: number, right: number, isReview = false): Question {
  const answer = left * right
  const choices = new Set([answer])
  while (choices.size < 4) {
    const offset = Math.floor(Math.random() * 11) + 1
    const candidate = Math.random() < 0.5 ? answer + offset : answer - offset
    const distractor = candidate > 81 || candidate < 1
      ? answer + (candidate > 81 ? -offset : offset)
      : candidate
    choices.add(distractor)
  }
  return { left, right, answer, choices: [...choices].sort(() => Math.random() - 0.5), isReview }
}

function makeRandomQuestion(tables: number[]): Question {
  const left = tables[Math.floor(Math.random() * tables.length)]!
  const right = Math.floor(Math.random() * 9) + 1
  return makeQuestion(left, right)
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
  const pendingReviewQuestions = reviewFacts
    .filter(({ left, right }) => left >= 2 && left <= 9 && right >= 1 && right <= 9)
    .map(
    ({ left, right }) => makeQuestion(left, right, true),
    )
  return {
    tables: selectedTables,
    timed,
    heroHp: 160,
    maxHeroHp: 160,
    monsterHp: 240,
    maxMonsterHp: 240,
    combo: 0,
    score: 0,
    questionNumber: 1,
    question: pendingReviewQuestions.shift() ?? makeRandomQuestion(selectedTables),
    status: 'playing',
    missedQuestions: [],
    pendingReviewQuestions,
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
    session.score += 10 + Math.min(session.combo - 1, 10) * 2
    session.monsterHp = Math.max(0, session.monsterHp - 20)
    session.answeredSinceMistake += 1
    if (session.monsterHp === 0) session.status = 'victory'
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
  session.question = makeRandomQuestion(session.tables)
}
