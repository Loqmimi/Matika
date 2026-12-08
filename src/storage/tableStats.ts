export interface TableRecommendation {
  table: number
  mistakes: number
}

const STORAGE_KEY = 'matika-table-mistakes'
const TABLES = Array.from({ length: 8 }, (_, index) => index + 2)

function isMistakeCounts(value: unknown): value is Record<string, number> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  return Object.entries(value).every(([table, count]) =>
    /^[2-9]$/.test(table) && Number.isInteger(count) && count >= 0,
  )
}

function loadMistakeCounts(): Record<string, number> {
  const stored = localStorage.getItem(STORAGE_KEY)
  if (stored === null) return {}

  const counts: unknown = JSON.parse(stored)
  if (!isMistakeCounts(counts)) {
    throw new Error('Les statistiques des tables enregistrées sont invalides.')
  }
  return counts
}

export function recordTableMistake(table: number): void {
  if (!Number.isInteger(table) || table < 2 || table > 9) {
    throw new Error('La table à enregistrer doit être comprise entre 2 et 9.')
  }

  const counts = loadMistakeCounts()
  counts[String(table)] = (counts[String(table)] ?? 0) + 1
  localStorage.setItem(STORAGE_KEY, JSON.stringify(counts))
}

export function getTableRecommendations(limit = TABLES.length): TableRecommendation[] {
  if (!Number.isInteger(limit) || limit < 1) {
    throw new Error('Le nombre de tables à recommander doit être positif.')
  }

  const counts = loadMistakeCounts()
  return TABLES
    .map((table) => ({ table, mistakes: counts[String(table)] ?? 0 }))
    .sort((a, b) => b.mistakes - a.mistakes || a.table - b.table)
    .slice(0, limit)
}
