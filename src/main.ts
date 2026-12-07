import './styles/base.css'
import './styles/app.css'
import {
  advanceToRoundTwo,
  createSession,
  answerQuestion,
  nextQuestion,
  type Session,
} from './game/session'
import {
  beginReviewSession,
  loadReviewDeck,
  recordReviewFact,
  resolveReviewFact,
} from './storage/reviewDeck'
import { getTableRecommendations, recordTableMistake } from './storage/tableStats'
import {
  playBattleAnimation,
  preloadBattleAssets,
  startBattleScene,
  stopBattleScene,
  type BattleAnimation,
} from './ui/battleScene'

const app = document.querySelector<HTMLDivElement>('#app')

if (!app) {
  throw new Error('Élément racine #app introuvable.')
}

const ROUND_SECONDS = 7
let session: Session | undefined
let timerId: number | undefined
let nextRoundId: number | undefined
let soundEnabled = false
let audioContext: AudioContext | undefined
const musicOscillators = new Set<OscillatorNode>()
const musicNoiseSources = new Set<AudioBufferSourceNode>()
let musicLoopId: number | undefined

function stopTimers() {
  window.clearInterval(timerId)
  window.clearTimeout(nextRoundId)
}

function renderSetup() {
  stopTimers()
  stopBattleScene()
  session = undefined
  app!.innerHTML = `
    <main class="setup-screen">
      <header class="brand brand--large"><span class="brand-name">Matika</span></header>
      <section class="setup-card" aria-labelledby="setup-title">
        <p class="eyebrow">Prêt·e pour l’aventure ?</p>
        <h1 id="setup-title">Les tables<br>à l’épreuve !</h1>
        <p class="setup-copy">Choisis les tables à réviser, puis aide Tessnym à vaincre le golem.</p>
        <fieldset class="table-picker">
          <legend>Choisis tes tables</legend>
          <div class="table-grid">
            ${Array.from({ length: 8 }, (_, i) => i + 2).map((table) => `
              <label class="table-choice">
                <input type="checkbox" name="table" value="${table}" ${table <= 5 ? 'checked' : ''}>
                <span>${table}</span>
              </label>
            `).join('')}
          </div>
        </fieldset>
        <label class="timer-choice">
          <input id="timed-mode" type="checkbox" checked>
          <span class="toggle-indicator" aria-hidden="true"></span>
          <span><strong>Défi chrono</strong><small>7 secondes par question · points doublés</small></span>
        </label>
        <button class="primary-button" id="start-game" type="button">Commencer le combat <span aria-hidden="true">›</span></button>
        <p class="best-score" id="best-score"></p>
        <button class="reset-score-button" id="reset-best-score" type="button" hidden>Réinitialiser le record</button>
      </section>
    </main>
  `

  const bestScore = Number(localStorage.getItem('matika-best-score') ?? 0)
  const reviewCount = loadReviewDeck().length
  const bestScoreElement = document.querySelector<HTMLParagraphElement>('#best-score')
  const resetScoreButton = document.querySelector<HTMLButtonElement>('#reset-best-score')
  const updateBestScoreNotes = (score: number) => {
    if (!bestScoreElement) return
    const notes = []
    if (score > 0) notes.push(`Meilleur score : ${score} points`)
    if (reviewCount > 0) {
      notes.push(`${reviewCount} question${reviewCount === 1 ? '' : 's'} en suivi adaptatif`)
    }
    bestScoreElement.textContent = notes.join(' · ')
  }
  updateBestScoreNotes(bestScore)
  if (resetScoreButton) {
    resetScoreButton.hidden = bestScore <= 0
    resetScoreButton.addEventListener('click', () => {
      if (!window.confirm('Réinitialiser le meilleur score enregistré ?')) return
      localStorage.removeItem('matika-best-score')
      updateBestScoreNotes(0)
      resetScoreButton.hidden = true
    })
  }

  document.querySelector<HTMLButtonElement>('#start-game')?.addEventListener('click', async (event) => {
    const tables = Array.from(document.querySelectorAll<HTMLInputElement>('input[name="table"]:checked'))
      .map((input) => Number(input.value))
    if (tables.length === 0) {
      document.querySelector<HTMLFieldSetElement>('.table-picker')?.classList.add('has-error')
      return
    }
    const startButton = event.currentTarget as HTMLButtonElement
    startButton.disabled = true
    startButton.textContent = 'Chargement des sprites…'
    const audioReady = resumeAudio()
    try {
      await preloadBattleAssets()
    } catch (error) {
      console.error('Échec du chargement des ressources du combat.', error)
      startButton.disabled = false
      startButton.innerHTML = 'Commencer le combat <span aria-hidden="true">›</span>'
      const bestScoreElement = document.querySelector<HTMLParagraphElement>('#best-score')
      if (bestScoreElement) {
        bestScoreElement.textContent = 'Les images du combat n’ont pas pu être chargées. Vérifie ta connexion et réessaie.'
      }
      return
    }
    const timed = document.querySelector<HTMLInputElement>('#timed-mode')?.checked ?? true
    session = createSession(tables, timed, beginReviewSession())
    soundEnabled = true
    renderBattle()
    void audioReady.then(() => {
      if (!soundEnabled || session?.status !== 'playing') return
      playMusic('start')
      startBattleMusic()
    })
  })
}

function renderBattle() {
  if (!session) return
  stopTimers()
  const isEnd = session.status !== 'playing'
  const isRoundWon = session.status === 'round-won'
  const savedBestScore = Number(localStorage.getItem('matika-best-score') ?? 0)
  const bestScore = Number.isFinite(savedBestScore) ? savedBestScore : 0
  const isNewRecord = session.status === 'victory' && session.score > bestScore
  app!.innerHTML = `
    <main class="game-screen">
      <header class="game-header">
        <button class="icon-button" id="leave-game" type="button" aria-label="Quitter le combat">←</button>
        <div class="brand"><span class="brand-name">Matika</span></div>
        <div class="score-pill" aria-label="Score">${session.score}<span> pts</span></div>
      </header>
      <section class="battle-card" aria-label="Arène de combat">
        <canvas id="battle-scene" width="560" height="240" role="img" aria-label="Tessnym affronte un golem de pierre"></canvas>
        <div class="combatants">
          <div class="health-panel hero-health">
            <div class="health-label"><span>TESSNYM</span><span id="hero-hp-label"></span></div>
            <div class="health-track" role="meter" aria-label="Vie de Tessnym" aria-valuemin="0" aria-valuemax="${session.maxHeroHp}"><span id="hero-hp"></span></div>
          </div>
          <div class="health-panel monster-health">
            <div class="health-label"><span>GOLEM</span><span id="monster-hp-label"></span></div>
            <div class="health-track" role="meter" aria-label="Vie du golem" aria-valuemin="0" aria-valuemax="${session.maxMonsterHp}"><span id="monster-hp"></span></div>
          </div>
        </div>
      </section>
      <section class="quiz-card" aria-labelledby="question">
        <div class="quiz-topline">
          <span class="round-label" id="round-label">ROUND ${session.round}</span>
          <span class="combo-label" id="combo-label"></span>
        </div>
        <div class="timer-track ${session.timed ? '' : 'timer-hidden'}" aria-label="Temps restant"><span id="timer-bar"></span></div>
        <p class="question" id="question"></p>
        <div class="answer-grid" id="answer-grid" role="group" aria-label="Choisis la bonne réponse"></div>
        <p class="feedback" id="feedback" aria-live="polite"></p>
      </section>
      <button class="sound-button" id="sound-toggle" type="button" aria-pressed="${soundEnabled}">${soundEnabled ? 'Son activé' : 'Son désactivé'}</button>
      ${isEnd ? `<div class="result-overlay" role="dialog" aria-modal="true" aria-labelledby="result-title">
        ${isNewRecord ? renderConfetti() : ''}
        <section class="result-card">
          <p class="eyebrow">${isRoundWon ? 'Premier duel remporté !' : isNewRecord ? 'Nouveau record !' : session.status === 'victory' ? 'Quel talent !' : 'Courage, aventurier·ère !'}</p>
          <h2 id="result-title">${isRoundWon ? 'ROUND 1 GAGNÉ !' : session.status === 'victory' ? 'Victoire de Tessnym !' : 'Fin du combat'}</h2>
          <p>${isRoundWon
            ? 'Le round 2 t’attend avec les multiplicateurs jusqu’à 12 !'
            : `Tu as obtenu ${session.score} points.`}</p>
          ${isRoundWon
            ? '<button class="primary-button" id="next-round" type="button">Lancer le round 2</button>'
            : `<div class="result-actions">
              <button class="primary-button" id="play-again" type="button">Nouvelle partie</button>
              <button class="secondary-button" id="show-statistics" type="button">Statistiques</button>
            </div>`}
        </section>
      </div>` : ''}
    </main>
  `

  updateBattleUi()
  const initialAnimation: BattleAnimation = session.status === 'round-won'
    ? 'round-won'
    : session.status === 'victory' || session.status === 'defeat'
      ? session.status
      : 'idle'
  const canvas = document.querySelector<HTMLCanvasElement>('#battle-scene')
  if (canvas) startBattleScene(canvas, initialAnimation)
  bindBattleControls()
  if (!isEnd && session.timed) startTimer()

  if (session.status === 'victory' || session.status === 'defeat') {
    const best = Math.max(bestScore, session.score)
    localStorage.setItem('matika-best-score', String(best))
  }
}

function renderConfetti(): string {
  const colors = ['#f2b84b', '#e27b58', '#168a83', '#8ccf73', '#9b7ede']
  const pieces = Array.from({ length: 40 }, (_, index) => {
    const left = (index * 37) % 100
    const delay = ((index * 7) % 12) * 0.08
    const duration = 2.4 + (index % 4) * 0.25
    const drift = ((index * 41) % 121) - 60
    const rotation = (index * 67) % 360
    const color = colors[index % colors.length]!
    return `<span class="confetti-piece" style="--confetti-x:${left}%;--confetti-delay:${delay}s;--confetti-duration:${duration}s;--confetti-drift:${drift}px;--confetti-rotation:${rotation}deg;--confetti-color:${color}"></span>`
  }).join('')
  return `<div class="confetti" aria-hidden="true">${pieces}</div>`
}

function updateBattleUi() {
  if (!session) return
  const heroBar = document.querySelector<HTMLSpanElement>('#hero-hp')
  const monsterBar = document.querySelector<HTMLSpanElement>('#monster-hp')
  const heroTrack = heroBar?.parentElement
  const monsterTrack = monsterBar?.parentElement
  if (heroBar) heroBar.style.width = `${Math.max(0, (session.heroHp / session.maxHeroHp) * 100)}%`
  if (monsterBar) monsterBar.style.width = `${Math.max(0, (session.monsterHp / session.maxMonsterHp) * 100)}%`
  heroTrack?.setAttribute('aria-valuenow', String(session.heroHp))
  monsterTrack?.setAttribute('aria-valuenow', String(session.monsterHp))
  document.querySelector('#hero-hp-label')!.textContent = `${session.heroHp}/${session.maxHeroHp}`
  document.querySelector('#monster-hp-label')!.textContent = `${session.monsterHp}/${session.maxMonsterHp}`
  document.querySelector('#round-label')!.textContent =
    `ROUND ${session.round} · QUESTION ${session.questionNumber}`
  document.querySelector('#combo-label')!.textContent = session.combo > 1 ? `🔥 ${session.combo} d’affilée` : 'À toi de jouer'
  document.querySelector('#question')!.textContent = `${session.question.left} × ${session.question.right} = ?`

  const grid = document.querySelector<HTMLDivElement>('#answer-grid')!
  grid.innerHTML = session.question.choices.map((choice) => `
    <button class="answer-button" type="button" data-answer="${choice}" aria-label="Réponse ${choice}">
      ${choice}
    </button>
  `).join('')
  grid.querySelectorAll<HTMLButtonElement>('.answer-button').forEach((button) => {
    button.classList.remove('is-correct', 'is-wrong')
    button.style.backgroundColor = '#fff'
    button.addEventListener('click', (event) => {
      if (event.detail > 0) button.blur()
      submitAnswer(Number(button.dataset.answer))
    })
  })
  document.querySelector('#feedback')!.textContent = ''
}

function startTimer() {
  const startedAt = performance.now()
  const bar = document.querySelector<HTMLSpanElement>('#timer-bar')
  timerId = window.setInterval(() => {
    const remaining = Math.max(0, ROUND_SECONDS * 1000 - (performance.now() - startedAt))
    const fraction = remaining / (ROUND_SECONDS * 1000)
    if (bar) {
      bar.style.transform = `scaleX(${fraction})`
      bar.classList.toggle('is-low', fraction < 0.3)
    }
    if (remaining <= 0) submitAnswer(null)
  }, 50)
}

function submitAnswer(value: number | null) {
  if (!session || session.status !== 'playing') return
  window.clearInterval(timerId)
  const result = answerQuestion(session, value)
  if (result.correct) {
    resolveReviewFact(session.question)
  } else {
    recordReviewFact(session.question)
    recordTableMistake(session.question.left)
  }
  updateBattleUi()
  const buttons = document.querySelectorAll<HTMLButtonElement>('.answer-button')
  buttons.forEach((button) => {
    button.disabled = true
    if (Number(button.dataset.answer) === session!.question.answer) {
      button.classList.add('is-correct')
      button.style.backgroundColor = '#d8f0df'
    }
    if (value !== null && Number(button.dataset.answer) === value && !result.correct) {
      button.classList.add('is-wrong')
      button.style.backgroundColor = '#f8d9d3'
    }
  })
  const feedback = document.querySelector<HTMLParagraphElement>('#feedback')
  if (feedback) {
    feedback.textContent = result.correct
      ? 'Bien joué ! Tessnym frappe le golem !'
      : value === null
        ? `Temps écoulé ! La bonne réponse était ${session.question.answer}.`
        : `Presque ! La bonne réponse était ${session.question.answer}.`
    feedback.classList.toggle('is-good', result.correct)
    feedback.classList.toggle('is-bad', !result.correct)
  }
  playBattleAnimation(getBattleAnimation(session, result.correct))
  if (session.status === 'playing') playTone(result.correct)

  if (session.status !== 'playing') {
    const theme = session.status === 'defeat'
      ? 'defeat'
      : session.status === 'victory'
        ? 'final-victory'
        : 'victory'
    playMusic(theme)
    nextRoundId = window.setTimeout(renderBattle, 1100)
    return
  }
  nextRoundId = window.setTimeout(() => {
    if (!session) return
    nextQuestion(session)
    renderBattle()
  }, 1150)
}

function getBattleAnimation(game: Session, correct: boolean): BattleAnimation {
  if (game.status === 'round-won' || game.status === 'victory' || game.status === 'defeat') {
    return game.status
  }
  return correct ? 'hero-attack' : 'monster-attack'
}

function bindBattleControls() {
  document.querySelector<HTMLButtonElement>('#leave-game')?.addEventListener('click', renderSetup)
  document.querySelector<HTMLButtonElement>('#play-again')?.addEventListener('click', renderSetup)
  document.querySelector<HTMLButtonElement>('#show-statistics')?.addEventListener('click', renderStatistics)
  document.querySelector<HTMLButtonElement>('#next-round')?.addEventListener('click', () => {
    if (!session) return
    advanceToRoundTwo(session)
    renderBattle()
    void resumeAudio().then(() => {
      if (!soundEnabled || session?.status !== 'playing') return
      playMusic('start')
      startBattleMusic()
    })
  })
  document.querySelector<HTMLButtonElement>('#sound-toggle')?.addEventListener('click', (event) => {
    soundEnabled = !soundEnabled
    const button = event.currentTarget as HTMLButtonElement
    button.textContent = soundEnabled ? 'Son activé' : 'Son désactivé'
    button.setAttribute('aria-pressed', String(soundEnabled))
    if (soundEnabled) {
      void resumeAudio().then(() => {
        if (soundEnabled && session?.status === 'playing') startBattleMusic()
      })
    } else {
      stopMusic()
    }
  })
}

function renderStatistics() {
  const card = document.querySelector<HTMLElement>('.result-card')
  if (!card) return
  const recommendations = getTableRecommendations()
  const hasMistakes = recommendations.some(({ mistakes }) => mistakes > 0)
  card.innerHTML = `
    <p class="eyebrow">Pour progresser</p>
    <h2 id="result-title">Tables à réviser</h2>
    <p class="statistics-copy">${hasMistakes
      ? 'Les tables sont classées selon tes erreurs enregistrées, de la plus urgente à revoir.'
      : 'Pas encore d’erreur enregistrée : continue à t’entraîner pour établir ton classement !'}</p>
    <ol class="table-ranking">
      ${recommendations.map(({ table, mistakes }, index) => `
        <li>
          <span class="table-ranking__position">${index + 1}</span>
          <strong>Table de ${table}</strong>
          <span class="table-ranking__mistakes">${mistakes} erreur${mistakes === 1 ? '' : 's'}</span>
        </li>
      `).join('')}
    </ol>
    <button class="primary-button" id="back-to-result" type="button">Retour au résultat</button>
  `
  document.querySelector<HTMLButtonElement>('#back-to-result')?.addEventListener('click', renderBattle)
}

function stopMusic() {
  window.clearInterval(musicLoopId)
  musicLoopId = undefined
  for (const oscillator of musicOscillators) {
    oscillator.stop()
  }
  musicOscillators.clear()
  for (const source of musicNoiseSources) {
    source.stop()
  }
  musicNoiseSources.clear()
}

function playMusic(theme: 'start' | 'victory' | 'final-victory' | 'defeat') {
  if (!soundEnabled) return
  audioContext ??= new AudioContext()
  if (audioContext.state !== 'running') return
  stopMusic()

  type Note = readonly [midi: number | null, eighths: number]
  const tracks: Record<typeof theme, { melody: Note[]; chords: number[][] }> = {
    start: {
      melody: [[60,1],[64,1],[67,1],[72,2],[67,1],[69,1],[72,1]],
      chords: [[48,52,55]],
    },
    victory: {
      melody: [[64,1],[67,1],[72,2],[76,1],[74,1],[72,1],[76,1]],
      chords: [[48,52,55]],
    },
    'final-victory': {
      melody: [[72,1],[76,1],[79,1],[84,2],[83,1],[84,1],[79,1],[76,1],[79,1],[84,1],[88,2],[86,1],[84,2]],
      chords: [[48,52,55],[53,57,60]],
    },
    defeat: {
      melody: [[64,1],[62,1],[60,2],[57,1],[60,1],[57,1],[52,1]],
      chords: [[45,48,52]],
    },
  }
  const beat = 60 / 144
  const eighth = beat / 2
  const startAt = audioContext.currentTime + 0.04

  let slot = 0
  for (const [midi, eighths] of tracks[theme].melody) {
    if (midi !== null) {
      const at = startAt + slot * eighth
      const duration = eighths * eighth * 0.88
      scheduleMusicNote(midi, at, duration, 'triangle', 0.065)
    }
    slot += eighths
  }

  const chordDuration = beat * 1.5
  tracks[theme].chords.forEach((chord, bar) => {
    const barStart = startAt + bar * beat * 4
    chord.forEach((midi) => scheduleMusicNote(midi, barStart, chordDuration, 'triangle', 0.015))
    for (let beatIndex = 0; beatIndex < 4; beatIndex += 1) {
      const bassAt = barStart + beatIndex * beat
      scheduleMusicNote(chord[0]! - 12, bassAt, beat * 0.72, 'triangle', 0.04)
    }
  })
}

function scheduleMusicNote(
  midi: number,
  at: number,
  duration: number,
  waveform: OscillatorType,
  volume: number,
) {
  if (!audioContext) return
  const oscillator = audioContext.createOscillator()
  const filter = audioContext.createBiquadFilter()
  const gain = audioContext.createGain()
  const releaseAt = at + Math.max(0.04, duration - 0.07)
  oscillator.type = waveform
  oscillator.frequency.setValueAtTime(440 * 2 ** ((midi - 69) / 12), at)
  filter.type = 'lowpass'
  filter.frequency.setValueAtTime(1700, at)
  filter.Q.setValueAtTime(0.6, at)
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.linearRampToValueAtTime(volume, at + 0.025)
  gain.gain.setValueAtTime(volume * 0.72, releaseAt)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + duration)
  oscillator.connect(filter)
  filter.connect(gain)
  gain.connect(audioContext.destination)
  oscillator.onended = () => musicOscillators.delete(oscillator)
  musicOscillators.add(oscillator)
  oscillator.start(at)
  oscillator.stop(at + duration + 0.01)
}

function scheduleMusicKick(at: number): void {
  if (!audioContext) return
  const oscillator = audioContext.createOscillator()
  const gain = audioContext.createGain()
  oscillator.type = 'sine'
  oscillator.frequency.setValueAtTime(110, at)
  oscillator.frequency.exponentialRampToValueAtTime(42, at + 0.14)
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.linearRampToValueAtTime(0.09, at + 0.005)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.16)
  oscillator.connect(gain)
  gain.connect(audioContext.destination)
  oscillator.onended = () => musicOscillators.delete(oscillator)
  musicOscillators.add(oscillator)
  oscillator.start(at)
  oscillator.stop(at + 0.17)
}

function scheduleMusicNoise(at: number, kind: 'snare' | 'hat'): void {
  if (!audioContext) return
  const duration = kind === 'snare' ? 0.14 : 0.045
  const sampleRate = audioContext.sampleRate
  const buffer = audioContext.createBuffer(1, Math.ceil(sampleRate * duration), sampleRate)
  const samples = buffer.getChannelData(0)
  for (let index = 0; index < samples.length; index += 1) {
    samples[index] = (Math.random() * 2 - 1) * (1 - index / samples.length)
  }

  const source = audioContext.createBufferSource()
  const filter = audioContext.createBiquadFilter()
  const gain = audioContext.createGain()
  source.buffer = buffer
  filter.type = 'highpass'
  filter.frequency.setValueAtTime(kind === 'snare' ? 1500 : 6500, at)
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.linearRampToValueAtTime(kind === 'snare' ? 0.038 : 0.012, at + 0.004)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + duration)
  source.connect(filter)
  filter.connect(gain)
  gain.connect(audioContext.destination)
  source.onended = () => musicNoiseSources.delete(source)
  musicNoiseSources.add(source)
  source.start(at)
  source.stop(at + duration + 0.01)
}

function startBattleMusic() {
  if (!soundEnabled || musicLoopId !== undefined) return
  audioContext ??= new AudioContext()
  if (audioContext.state !== 'running') return

  type Bar = {
    chord: number[]
    melody: (number | null)[]
    counter: (number | null)[]
    arpeggio: number[]
    bass: number[]
  }
  const bars: Bar[] = [
    {
      chord: [62, 65, 69, 72],
      melody: [74, null, 69, 74, 77, null, 76, 74],
      counter: [null, 65, null, 69, null, 72, null, 69],
      arpeggio: [62, 69, 65, 72, 69, 65, 62, 65],
      bass: [50, 57, 53, 57],
    },
    {
      chord: [58, 62, 65, 69],
      melody: [77, 74, 77, null, 81, 79, 77, 74],
      counter: [null, 62, null, 65, null, 69, null, 65],
      arpeggio: [58, 65, 62, 69, 65, 62, 58, 62],
      bass: [46, 53, 50, 53],
    },
    {
      chord: [60, 64, 67, 70],
      melody: [72, 76, null, 79, 77, 76, 74, 72],
      counter: [null, 64, null, 67, null, 70, null, 67],
      arpeggio: [60, 67, 64, 70, 67, 64, 60, 64],
      bass: [48, 55, 52, 55],
    },
    {
      chord: [57, 61, 64, 67],
      melody: [73, 76, 79, 81, null, 79, 76, 73],
      counter: [null, 61, null, 64, null, 67, null, 64],
      arpeggio: [57, 64, 61, 67, 64, 61, 57, 61],
      bass: [45, 52, 49, 52],
    },
    {
      chord: [62, 65, 69, 72],
      melody: [69, 74, 77, 81, 79, 77, 74, null],
      counter: [null, 69, null, 65, null, 72, null, 69],
      arpeggio: [62, 69, 72, 65, 69, 72, 65, 62],
      bass: [50, 57, 53, 57],
    },
    {
      chord: [58, 62, 65, 68],
      melody: [70, 74, null, 77, 81, 79, 77, 74],
      counter: [null, 68, null, 65, null, 62, null, 65],
      arpeggio: [58, 65, 68, 62, 65, 68, 62, 58],
      bass: [46, 53, 50, 53],
    },
    {
      chord: [57, 61, 64, 67],
      melody: [73, 76, 79, 81, 84, 81, 79, 76],
      counter: [null, 67, null, 64, null, 61, null, 64],
      arpeggio: [57, 64, 67, 61, 64, 67, 61, 57],
      bass: [45, 52, 49, 52],
    },
    {
      chord: [62, 65, 69, 74],
      melody: [74, 77, 81, 79, 77, 74, 69, 74],
      counter: [null, 69, null, 65, null, 62, null, 65],
      arpeggio: [62, 69, 65, 74, 69, 65, 62, 69],
      bass: [50, 57, 53, 50],
    },
  ]
  const beat = 60 / 124
  const eighth = beat / 2
  const barDuration = beat * 4
  let barIndex = 0

  const playBar = () => {
    if (!audioContext || !soundEnabled) return
    const bar = bars[barIndex % bars.length]!
    const startAt = audioContext.currentTime + 0.04
    bar.chord.forEach((midi) => {
      scheduleMusicNote(midi, startAt, barDuration * 0.92, 'triangle', 0.014)
    })
    bar.melody.forEach((midi, step) => {
      if (midi !== null) {
        scheduleMusicNote(midi, startAt + step * eighth, eighth * 0.84, 'sawtooth', 0.032)
      }
    })
    bar.counter.forEach((midi, step) => {
      if (midi !== null) {
        scheduleMusicNote(midi, startAt + step * eighth, eighth * 0.8, 'square', 0.014)
      }
    })
    bar.arpeggio.forEach((midi, step) => {
      scheduleMusicNote(midi, startAt + step * eighth, eighth * 0.58, 'triangle', 0.012)
    })
    bar.bass.forEach((midi, index) => {
      scheduleMusicNote(midi - 12, startAt + index * beat, beat * 0.78, 'triangle', 0.045)
    })
    scheduleMusicKick(startAt)
    scheduleMusicNoise(startAt + beat, 'snare')
    scheduleMusicKick(startAt + beat * 2)
    scheduleMusicNoise(startAt + beat * 3, 'snare')
    for (const step of [1, 3, 5, 7]) {
      scheduleMusicNoise(startAt + step * eighth, 'hat')
    }
    if (barIndex % 4 === 3) scheduleMusicKick(startAt + beat * 3.5)
    barIndex += 1
  }

  playBar()
  musicLoopId = window.setInterval(playBar, barDuration * 1000)
}

function resumeAudio(): Promise<AudioContext> {
  audioContext ??= new AudioContext()
  if (audioContext.state === 'running') return Promise.resolve(audioContext)
  return audioContext.resume().then(() => audioContext!)
}

function playTone(correct: boolean) {
  if (!soundEnabled) return
  audioContext ??= new AudioContext()
  if (audioContext.state === 'suspended') void audioContext.resume()
  const oscillator = audioContext.createOscillator()
  const gain = audioContext.createGain()
  const now = audioContext.currentTime
  oscillator.type = 'triangle'
  oscillator.frequency.setValueAtTime(correct ? 523 : 165, now)
  oscillator.frequency.exponentialRampToValueAtTime(correct ? 659 : 131, now + 0.1)
  gain.gain.setValueAtTime(0.055, now)
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11)
  oscillator.connect(gain)
  gain.connect(audioContext.destination)
  oscillator.start(now)
  oscillator.stop(now + 0.12)
}

renderSetup()
