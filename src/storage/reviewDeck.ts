export interface ReviewFact {
  left: number
  right: number
}

interface StoredReviewFact extends ReviewFact {
  correctStreak: number
  difficulty: number
  nextReviewSession: number
}

interface StoredReviewDeck {
  version: 2
  session: number
  facts: StoredReviewFact[]
}

const STORAGE_KEY = 'matika-review-deck'
const REVIEW_INTERVALS = [1, 2, 4, 8, 16, 24]
const MAX_INTERVAL_INDEX_BY_DIFFICULTY = [5, 4, 3, 2, 1, 0]
const MAX_DIFFICULTY = 5

function isStoredReviewFact(value: unknown): value is ReviewFact {
  if (typeof value !== 'object' || value === null) return false
  const fact = value as Record<string, unknown>
  return Number.isInteger(fact.left)
    && Number(fact.left) >= 2
    && Number(fact.left) <= 12
    && Number.isInteger(fact.right)
    && Number(fact.right) >= 1
    && Number(fact.right) <= 12
}

function isSupportedReviewFact(fact: ReviewFact): boolean {
  return fact.left <= 9 && fact.right >= 2 && fact.right <= 12
}

function isStoredReviewEntry(value: unknown): value is StoredReviewFact {
  if (typeof value !== 'object' || value === null) return false
  const fact = value as Record<string, unknown>
  return isStoredReviewFact(value)
    && Number.isInteger(fact.correctStreak)
    && Number(fact.correctStreak) >= 0
    && Number.isInteger(fact.difficulty)
    && Number(fact.difficulty) >= 0
    && Number(fact.difficulty) <= MAX_DIFFICULTY
    && Number.isInteger(fact.nextReviewSession)
    && Number(fact.nextReviewSession) >= 0
}

function isStoredReviewDeck(value: unknown): value is StoredReviewDeck {
  if (typeof value !== 'object' || value === null) return false
  const deck = value as Record<string, unknown>
  return deck.version === 2
    && Number.isInteger(deck.session)
    && Number(deck.session) >= 0
    && Array.isArray(deck.facts)
    && deck.facts.every(isStoredReviewEntry)
}

function saveReviewDeck(deck: StoredReviewDeck): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(deck))
}

function readReviewDeck(): StoredReviewDeck {
  const stored = localStorage.getItem(STORAGE_KEY)
  if (stored === null) return { version: 2, session: 0, facts: [] }

  const deck: unknown = JSON.parse(stored)
  if (Array.isArray(deck)) {
    if (!deck.every(isStoredReviewFact)) {
      throw new Error('Les questions à réviser enregistrées sont invalides.')
    }
    const migratedDeck: StoredReviewDeck = {
      version: 2,
      session: 0,
      facts: deck
        .filter(isSupportedReviewFact)
        .map((fact) => ({
          ...fact,
          correctStreak: 0,
          difficulty: 1,
          nextReviewSession: 0,
        })),
    }
    saveReviewDeck(migratedDeck)
    return migratedDeck
  }
  if (!isStoredReviewDeck(deck)) {
    throw new Error('Les questions à réviser enregistrées sont invalides.')
  }

  const supportedFacts = deck.facts.filter(isSupportedReviewFact)
  if (supportedFacts.length !== deck.facts.length) {
    const supportedDeck = { ...deck, facts: supportedFacts }
    saveReviewDeck(supportedDeck)
    return supportedDeck
  }
  return deck
}

export function loadReviewDeck(): ReviewFact[] {
  return readReviewDeck().facts.map(({ left, right }) => ({ left, right }))
}

export function beginReviewSession(): ReviewFact[] {
  const deck = readReviewDeck()
  deck.session += 1
  saveReviewDeck(deck)
  return deck.facts
    .filter((fact) => fact.nextReviewSession <= deck.session)
    .sort((a, b) => b.difficulty - a.difficulty || a.correctStreak - b.correctStreak)
    .map(({ left, right }) => ({ left, right }))
}

export function recordReviewFact(fact: ReviewFact): void {
  const deck = readReviewDeck()
  const storedFact = deck.facts.find(
    (item) => item.left === fact.left && item.right === fact.right,
  )
  if (storedFact) {
    storedFact.correctStreak = 0
    storedFact.difficulty = Math.min(MAX_DIFFICULTY, storedFact.difficulty + 1)
    storedFact.nextReviewSession = deck.session + 1
  } else {
    deck.facts.push({
      ...fact,
      correctStreak: 0,
      difficulty: 1,
      nextReviewSession: deck.session + 1,
    })
  }
  saveReviewDeck(deck)
}

export function resolveReviewFact(fact: ReviewFact, autonomous: boolean): void {
  if (!autonomous) return

  const deck = readReviewDeck()
  const storedFact = deck.facts.find(
    (item) => item.left === fact.left && item.right === fact.right,
  )
  if (!storedFact) return

  storedFact.correctStreak += 1
  storedFact.difficulty = Math.max(0, storedFact.difficulty - 1)
  const intervalIndex = Math.min(storedFact.correctStreak - 1, REVIEW_INTERVALS.length - 1)
  const difficultyLimit = MAX_INTERVAL_INDEX_BY_DIFFICULTY[storedFact.difficulty]!
  storedFact.nextReviewSession = deck.session
    + REVIEW_INTERVALS[Math.min(intervalIndex, difficultyLimit)]!
  saveReviewDeck(deck)
}
