export interface ReviewFact {
  left: number
  right: number
}

const STORAGE_KEY = 'matika-review-deck'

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

export function loadReviewDeck(): ReviewFact[] {
  const stored = localStorage.getItem(STORAGE_KEY)
  if (stored === null) return []

  const deck: unknown = JSON.parse(stored)
  if (!Array.isArray(deck) || !deck.every(isStoredReviewFact)) {
    throw new Error('Les questions à réviser enregistrées sont invalides.')
  }
  const supportedFacts = deck.filter(
    (fact) => fact.left <= 9 && fact.right <= 12,
  )
  if (supportedFacts.length !== deck.length) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(supportedFacts))
  }
  return supportedFacts
}

export function recordReviewFact(fact: ReviewFact): void {
  const deck = loadReviewDeck()
  if (!deck.some((item) => item.left === fact.left && item.right === fact.right)) {
    deck.push({ left: fact.left, right: fact.right })
    localStorage.setItem(STORAGE_KEY, JSON.stringify(deck))
  }
}

export function resolveReviewFact(fact: ReviewFact): void {
  const deck = loadReviewDeck().filter(
    (item) => item.left !== fact.left || item.right !== fact.right,
  )
  localStorage.setItem(STORAGE_KEY, JSON.stringify(deck))
}
