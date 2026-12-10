import type { ReviewFact } from '../storage/reviewDeck'

export interface Question {
  left: number
  right: number
  answer: number
  choices: number[]
  scheduledForReview: boolean
  assisted: boolean
  reviewStage: number
  reviewDelay: number
  delayRequiresCorrectAnswers: boolean
}

export interface Session {
  timed: boolean
  heroHp: number
  maxHeroHp: number
  monsterHp: number
  maxMonsterHp: number
  combo: number
  score: number
  mistakeCount: number
  roundMistakeCount: number
  round: 1 | 2 | 3
  questionNumber: number
  question: Question
  status: 'playing' | 'round-won' | 'victory' | 'bonus-victory' | 'defeat'
  scheduledReviews: Question[]
  pendingAdvancedReviewFacts: ReviewFact[]
  nextAdvancedMultiplier: number | null
  nextBonusMultiplier: number | null
}

const BASE_TABLES = Array.from({ length: 8 }, (_, index) => index + 2)
const BONUS_MONSTER_HP = 600

function makeQuestion(left: number, right: number, maxProduct = 108): Question {
  const answer = left * right
  const choices = new Set([answer])
  while (choices.size < 4) {
    const offset = Math.floor(Math.random() * 11) + 1
    const candidate = Math.random() < 0.5 ? answer + offset : answer - offset
    const distractor = Math.min(maxProduct, Math.max(1, candidate))
    choices.add(distractor)
  }
  return {
    left,
    right,
    answer,
    choices: [...choices].sort(() => Math.random() - 0.5),
    scheduledForReview: false,
    assisted: false,
    reviewStage: 0,
    reviewDelay: 0,
    delayRequiresCorrectAnswers: false,
  }
}

function makeRandomQuestion(maxMultiplier = 9, requiredMultiplier?: number): Question {
  const left = BASE_TABLES[Math.floor(Math.random() * BASE_TABLES.length)]!
  const right = requiredMultiplier ?? Math.floor(Math.random() * (maxMultiplier - 1)) + 2
  return makeQuestion(left, right, 9 * maxMultiplier)
}

function makeBonusQuestion(requiredMultiplier?: number): Question {
  const left = BASE_TABLES[Math.floor(Math.random() * BASE_TABLES.length)]!
  const right = requiredMultiplier ?? Math.floor(Math.random() * 8) + 13
  return makeQuestion(left, right, 180)
}

function scheduleReviewFacts(session: Session, facts: ReviewFact[]): void {
  facts.forEach(({ left, right }, index) => {
    const question = makeQuestion(left, right, right <= 9 ? 81 : 108)
    question.scheduledForReview = true
    question.reviewDelay = 2 + index * 3
    question.delayRequiresCorrectAnswers = true
    session.scheduledReviews.push(question)
  })
}

export function createSession(timed: boolean, reviewFacts: ReviewFact[] = []): Session {
  const selectedReviewFacts = reviewFacts.filter(
    ({ left, right }) => BASE_TABLES.includes(left) && right >= 2 && right <= 12,
  )
  const regularReviewFacts = selectedReviewFacts.filter(({ right }) => right <= 9)
  const pendingAdvancedReviewFacts = selectedReviewFacts.filter(({ right }) => right > 9)
  const session: Session = {
    timed,
    heroHp: 160,
    maxHeroHp: 160,
    monsterHp: 240,
    maxMonsterHp: 240,
    combo: 0,
    score: 0,
    mistakeCount: 0,
    roundMistakeCount: 0,
    round: 1,
    questionNumber: 1,
    question: makeRandomQuestion(),
    status: 'playing',
    scheduledReviews: [],
    pendingAdvancedReviewFacts,
    nextAdvancedMultiplier: null,
    nextBonusMultiplier: null,
  }
  scheduleReviewFacts(session, regularReviewFacts)
  session.question = session.scheduledReviews.shift() ?? makeRandomQuestion()
  return session
}

export function answerQuestion(
  session: Session,
  givenAnswer: number | null,
  speedBonusRatio = 0,
): { correct: boolean } {
  if (session.status !== 'playing') return { correct: false }
  const correct = givenAnswer === session.question.answer

  session.scheduledReviews.forEach((question) => {
    if (!question.delayRequiresCorrectAnswers || correct) question.reviewDelay -= 1
  })

  if (correct) {
    session.combo += 1
    const difficultyPoints = Math.max(2, Math.ceil(session.question.answer / 10))
    const comboBonus = Math.min(session.combo - 1, 10) * 2
    const points = difficultyPoints + comboBonus
    const speedBonus = Math.round(points * Math.min(1, Math.max(0, speedBonusRatio)))
    session.score += session.timed ? points * 2 + speedBonus : points
    session.monsterHp = Math.max(0, session.monsterHp - 20)
    if (session.question.assisted && session.question.reviewStage < 2) {
      session.question.reviewStage += 1
      session.question.reviewDelay = session.question.reviewStage === 1 ? 5 : 10
      session.question.delayRequiresCorrectAnswers = false
      session.scheduledReviews.push(session.question)
    }
    if (session.monsterHp === 0) {
      session.status = session.round === 1
        ? 'round-won'
        : session.round === 2
          ? 'victory'
          : 'bonus-victory'
    }
  } else {
    session.mistakeCount += 1
    session.roundMistakeCount += 1
    session.combo = 0
    session.heroHp = Math.max(0, session.heroHp - 20)
    session.question.assisted = true
    session.question.reviewStage = 0
    session.question.reviewDelay = 2
    session.question.delayRequiresCorrectAnswers = true
    session.scheduledReviews.push(session.question)
    if (session.heroHp === 0) session.status = 'defeat'
  }
  return { correct }
}

export function nextQuestion(session: Session): void {
  if (session.status !== 'playing') return
  session.questionNumber += 1

  if (session.round === 2 && session.nextAdvancedMultiplier !== null) {
    session.question = makeRandomQuestion(12, session.nextAdvancedMultiplier)
    session.nextAdvancedMultiplier =
      session.nextAdvancedMultiplier === 12 ? null : session.nextAdvancedMultiplier + 1
    return
  }

  if (session.round === 3) {
    if (session.nextBonusMultiplier !== null) {
      session.question = makeBonusQuestion(session.nextBonusMultiplier)
      session.nextBonusMultiplier =
        session.nextBonusMultiplier === 20 ? null : session.nextBonusMultiplier + 1
      return
    }
    session.question = makeBonusQuestion()
    return
  }

  const dueReviewIndex = session.scheduledReviews.findIndex(({ reviewDelay }) => reviewDelay <= 0)
  if (dueReviewIndex !== -1) {
    session.question = session.scheduledReviews.splice(dueReviewIndex, 1)[0]!
    return
  }

  session.question = makeRandomQuestion(session.round === 2 ? 12 : 9)
}

export function advanceToRoundTwo(session: Session): void {
  if (session.status !== 'round-won') return
  session.round = 2
  session.status = 'playing'
  session.heroHp = session.maxHeroHp
  session.monsterHp = session.maxMonsterHp
  session.combo = 0
  session.roundMistakeCount = 0
  session.questionNumber = 1
  scheduleReviewFacts(session, session.pendingAdvancedReviewFacts)
  session.pendingAdvancedReviewFacts = []
  session.question = makeRandomQuestion(12, 10)
  session.nextAdvancedMultiplier = 11
}

export function advanceToBonusLevel(session: Session): void {
  if (session.status !== 'victory') return
  session.round = 3
  session.status = 'playing'
  session.heroHp = session.maxHeroHp
  session.monsterHp = BONUS_MONSTER_HP
  session.maxMonsterHp = BONUS_MONSTER_HP
  session.combo = 0
  session.roundMistakeCount = 0
  session.questionNumber = 1
  session.question = makeBonusQuestion(13)
  session.nextAdvancedMultiplier = null
  session.nextBonusMultiplier = 14
}
