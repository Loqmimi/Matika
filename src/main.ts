import './styles/base.css'
import './styles/app.css'
import {
  advanceToBonusLevel,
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
const MUSIC_TRACKS = {
  intro: '/assets/effects/01 Dragon Quest 1 - Intro ~ Overture.mp3',
  battle: '/assets/effects/04 Dragon Quest 1 - Peaceful Village.mp3',
  victory: '/assets/effects/18 Dragon Quest - Victory!.mp3',
  improvement: '/assets/effects/19 Dragon Quest - Improvement.mp3',
} as const
let session: Session | undefined
let timerId: number | undefined
let questionStartedAt = 0
let nextRoundId: number | undefined
let homeMusicCountdownId: number | undefined
let soundEnabled = true
let audioContext: AudioContext | undefined
let audioContextErrorReported = false
let currentMusic: HTMLAudioElement | undefined

function stopTimers() {
  window.clearInterval(timerId)
  window.clearTimeout(nextRoundId)
}

function stopHomeMusicCountdown() {
  window.clearTimeout(homeMusicCountdownId)
  homeMusicCountdownId = undefined
}

function renderSetup() {
  stopTimers()
  stopBattleScene()
  stopMusic()
  stopHomeMusicCountdown()
  session = undefined
  app!.innerHTML = `
    <main class="setup-screen">
      <header class="brand brand--large"><span class="brand-name">Matika</span></header>
      <section class="setup-card" aria-labelledby="setup-title">
        <p class="eyebrow">Prêt·e pour l’aventure ?</p>
        <h1 id="setup-title">Les tables<br>à l’épreuve !</h1>
        <p class="setup-copy">Révise automatiquement les tables de 2 à 9 avec Tessnym.</p>
        <label class="timer-choice">
          <input id="timed-mode" type="checkbox" checked>
          <span class="toggle-indicator" aria-hidden="true"></span>
          <span><strong>Défi chrono</strong><small>7 secondes par question · points doublés + bonus de rapidité</small></span>
        </label>
        <button class="primary-button" id="start-game" type="button">Commencer le combat <span aria-hidden="true">›</span></button>
        <button class="sound-button" id="sound-toggle" type="button" aria-pressed="${soundEnabled}">${soundEnabled ? 'Son activé' : 'Activer le son'}</button>
        <p class="music-countdown" id="music-countdown" aria-live="polite"></p>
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

  bindSoundToggle()
  if (soundEnabled) startHomeMusicCountdown()

  document.querySelector<HTMLButtonElement>('#start-game')?.addEventListener('click', async (event) => {
    stopHomeMusicCountdown()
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
      if (soundEnabled && !currentMusic) startHomeMusicCountdown()
      return
    }
    const timed = document.querySelector<HTMLInputElement>('#timed-mode')?.checked ?? true
    session = createSession(timed, beginReviewSession())
    renderBattle()
    void audioReady.then(() => {
      if (!soundEnabled || session?.status !== 'playing') return
      playMusic('battle')
    })
  })
}

function renderBattle() {
  if (!session) return
  stopTimers()
  const isEnd = session.status !== 'playing'
  const isRoundWon = session.status === 'round-won'
  const isBonusLevel = session.round === 3
  const isEpicVictory = session.status === 'bonus-victory'
  const savedBestScore = Number(localStorage.getItem('matika-best-score') ?? 0)
  const bestScore = Number.isFinite(savedBestScore) ? savedBestScore : 0
  const isNewRecord = (session.status === 'victory' || isEpicVictory) && session.score > bestScore
  const isPerfect = (isRoundWon || session.status === 'victory') && session.roundMistakeCount === 0
  app!.innerHTML = `
    <main class="game-screen">
      <header class="game-header">
        <button class="icon-button" id="leave-game" type="button" aria-label="Quitter le combat">←</button>
        <div class="brand"><span class="brand-name">Matika</span></div>
        <div class="score-pill" aria-label="Score">${session.score}<span> pts</span></div>
      </header>
      <section class="battle-card ${isBonusLevel ? 'battle-card--bonus' : ''}" aria-label="Arène de combat">
        <canvas id="battle-scene" width="560" height="240" role="img" aria-label="${isBonusLevel ? 'Tessnym affronte le golem du néant' : 'Tessnym affronte un golem de pierre'}"></canvas>
        <div class="combatants ${isBonusLevel ? 'combatants--bonus' : ''}">
          <div class="health-panel hero-health">
            <div class="health-label"><span>TESSNYM</span><span id="hero-hp-label"></span></div>
            <div class="health-track" role="meter" aria-label="Vie de Tessnym" aria-valuemin="0" aria-valuemax="${session.maxHeroHp}"><span id="hero-hp"></span></div>
          </div>
          <div class="health-panel monster-health ${isBonusLevel ? 'boss-health' : ''}">
            <div class="health-label"><span>${isBonusLevel ? 'GOLEM DU NÉANT' : 'GOLEM'}</span><span id="monster-hp-label"></span></div>
            <div class="health-track" role="meter" aria-label="Vie du ${isBonusLevel ? 'Golem du Néant' : 'golem'}" aria-valuemin="0" aria-valuemax="${session.maxMonsterHp}"><span id="monster-hp"></span></div>
          </div>
        </div>
      </section>
      <section class="quiz-card" aria-labelledby="question">
        <div class="quiz-topline">
          <span class="round-label" id="round-label">${isBonusLevel ? 'NIVEAU BONUS' : `ROUND ${session.round}`}</span>
          <span class="combo-label" id="combo-label"></span>
        </div>
        <div class="timer-track ${session.timed ? '' : 'timer-hidden'}" aria-label="Temps restant"><span id="timer-bar"></span></div>
        <p class="question" id="question"></p>
        <p class="feedback" id="feedback" aria-live="polite" hidden></p>
        <div class="answer-grid" id="answer-grid" role="group" aria-label="Choisis la bonne réponse"></div>
      </section>
      <button class="sound-button" id="sound-toggle" type="button" aria-pressed="${soundEnabled}">${soundEnabled ? 'Son activé' : 'Activer le son'}</button>
      ${isEnd ? `<div class="result-overlay" role="dialog" aria-modal="true" aria-labelledby="result-title">
        ${isNewRecord || isPerfect || isEpicVictory ? renderConfetti(isEpicVictory ? 140 : 40) : ''}
        ${isEpicVictory ? renderBossFireworks() : ''}
        ${isPerfect ? '<span class="perfect-splash" aria-hidden="true">PERFECT !!</span>' : ''}
        ${isEpicVictory ? '<span class="boss-victory-splash" aria-hidden="true">BOSS VAINCU !!</span>' : ''}
        <section class="result-card ${isEpicVictory ? 'result-card--boss-victory' : ''}">
          <p class="eyebrow">${isRoundWon ? 'Premier duel remporté !' : isPerfect ? 'Série parfaite !' : isNewRecord ? 'Nouveau record !' : isEpicVictory ? 'LE GOLEM DU NÉANT EST VAINCU !' : session.status === 'victory' ? 'Quel talent !' : 'Courage, aventurier·ère !'}</p>
          <h2 id="result-title" class="${isPerfect ? 'perfect-title' : ''}">${isPerfect ? 'PERFECT !!' : isRoundWon ? 'ROUND 1 GAGNÉ !' : isEpicVictory ? 'Victoire légendaire !' : session.status === 'victory' ? 'Victoire de Tessnym !' : 'Fin du combat'}</h2>
          <p>${isRoundWon
            ? 'Le round 2 t’attend avec les multiplicateurs jusqu’à 12 !'
            : `Tu as obtenu ${session.score} points.`}</p>
          ${session.status === 'victory' ? `<section class="bonus-card" aria-labelledby="bonus-card-title">
            <span class="bonus-card__badge">NOUVEAU NIVEAU DÉBLOQUÉ</span>
            <h3 id="bonus-card-title">CARTE BONUS</h3>
            <p>Défie le Golem du Néant (600 PV) avec les multiplicateurs de 13 à 20 !</p>
            <button class="bonus-card__button" id="start-bonus" type="button">Entrer dans le niveau spécial <span aria-hidden="true">›</span></button>
          </section>` : ''}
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
    : session.status === 'victory' || session.status === 'bonus-victory' || session.status === 'defeat'
      ? session.status
      : 'idle'
  const canvas = document.querySelector<HTMLCanvasElement>('#battle-scene')
  if (canvas) startBattleScene(canvas, initialAnimation, isBonusLevel)
  bindBattleControls()
  if (!isEnd && session.timed) startTimer()

  if (session.status === 'victory' || session.status === 'bonus-victory' || session.status === 'defeat') {
    const best = Math.max(bestScore, session.score)
    localStorage.setItem('matika-best-score', String(best))
  }
}

function renderConfetti(count = 40): string {
  const colors = ['#f2b84b', '#e27b58', '#168a83', '#8ccf73', '#9b7ede', '#ff4f79', '#53d7ed', '#fff176']
  const pieces = Array.from({ length: count }, (_, index) => {
    const left = (index * 37) % 100
    const delay = ((index * 7) % 12) * 0.08
    const duration = 2.4 + (index % 4) * 0.25
    const drift = ((index * 41) % 121) - 60
    const rotation = (index * 67) % 360
    const color = colors[index % colors.length]!
    return `<span class="confetti-piece" style="--confetti-x:${left}%;--confetti-delay:${delay}s;--confetti-duration:${duration}s;--confetti-drift:${drift}px;--confetti-rotation:${rotation}deg;--confetti-color:${color}"></span>`
  }).join('')
  return `<div class="confetti ${count > 40 ? 'confetti--epic' : ''}" aria-hidden="true">${pieces}</div>`
}

function renderBossFireworks(): string {
  return `<div class="boss-fireworks" aria-hidden="true">
    <span class="boss-firework boss-firework--one"></span>
    <span class="boss-firework boss-firework--two"></span>
    <span class="boss-firework boss-firework--three"></span>
  </div>`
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
    `${session.round === 3 ? 'NIVEAU BONUS' : `ROUND ${session.round}`} · QUESTION ${session.questionNumber}`
  document.querySelector('#combo-label')!.textContent = session.combo > 1 ? `🔥 ${session.combo} d’affilée` : 'À toi de jouer'
  document.querySelector('#question')!.textContent = `${session.question.left} × ${session.question.right} = ?`

  const grid = document.querySelector<HTMLDivElement>('#answer-grid')!
  grid.innerHTML = session.question.choices.map((choice) => `
    <button class="answer-button" type="button" data-answer="${choice}" aria-label="Réponse ${choice}">
      <span class="answer-value">${choice}</span>
      <span class="answer-badge" aria-hidden="true"></span>
    </button>
  `).join('')
  grid.querySelectorAll<HTMLButtonElement>('.answer-button').forEach((button) => {
    button.classList.remove('is-correct', 'is-wrong')
    button.addEventListener('click', (event) => {
      if (event.detail > 0) button.blur()
      submitAnswer(Number(button.dataset.answer))
    })
  })
  const feedback = document.querySelector<HTMLParagraphElement>('#feedback')!
  feedback.textContent = ''
  feedback.hidden = true
  feedback.classList.remove('is-good', 'is-bad')
}

function startTimer() {
  questionStartedAt = performance.now()
  const bar = document.querySelector<HTMLSpanElement>('#timer-bar')
  timerId = window.setInterval(() => {
    const remaining = Math.max(0, ROUND_SECONDS * 1000 - (performance.now() - questionStartedAt))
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
  const elapsedSeconds = (performance.now() - questionStartedAt) / 1000
  const remainingRatio = session.timed
    ? Math.max(0, Math.min(1, (ROUND_SECONDS - elapsedSeconds) / ROUND_SECONDS))
    : 0
  const result = answerQuestion(session, value, remainingRatio)
  if (result.correct) {
    if (session.question.scheduledForReview) {
      resolveReviewFact(session.question, !session.question.assisted)
    }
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
      button.setAttribute('aria-label', `Réponse ${button.dataset.answer}, bonne réponse`)
      button.querySelector('.answer-badge')!.textContent = '✓'
    }
    if (value !== null && Number(button.dataset.answer) === value && !result.correct) {
      button.classList.add('is-wrong')
      button.setAttribute('aria-label', `Réponse ${button.dataset.answer}, incorrecte`)
      button.querySelector('.answer-badge')!.textContent = '✕'
    }
  })
  const feedback = document.querySelector<HTMLParagraphElement>('#feedback')
  if (feedback) {
    feedback.textContent = result.correct
      ? `Bonne réponse : ${session.question.answer} !`
      : value === null
        ? `Temps écoulé · la bonne réponse était ${session.question.answer}.`
        : `La bonne réponse était ${session.question.answer}.`
    feedback.classList.toggle('is-good', result.correct)
    feedback.classList.toggle('is-bad', !result.correct)
    feedback.hidden = false
  }
  playBattleAnimation(getBattleAnimation(session, result.correct))
  if (session.status === 'playing') playTone(result.correct)

  if (session.status !== 'playing') {
    if (session.status === 'defeat') stopMusic()
    else playMusic('victory')
    nextRoundId = window.setTimeout(renderBattle, 1100)
    return
  }
  nextRoundId = window.setTimeout(() => {
    if (!session) return
    nextQuestion(session)
    renderBattle()
  }, session.timed ? 1150 : 2000)
}

function getBattleAnimation(game: Session, correct: boolean): BattleAnimation {
  if (
    game.status === 'round-won'
    || game.status === 'victory'
    || game.status === 'bonus-victory'
    || game.status === 'defeat'
  ) {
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
      playMusic('battle')
    })
  })
  document.querySelector<HTMLButtonElement>('#start-bonus')?.addEventListener('click', () => {
    if (!session) return
    advanceToBonusLevel(session)
    renderBattle()
    void resumeAudio().then(() => {
      if (!soundEnabled || session?.status !== 'playing') return
      playMusic('battle')
    })
  })
  bindSoundToggle()
}

function bindSoundToggle() {
  document.querySelector<HTMLButtonElement>('#sound-toggle')?.addEventListener('click', () => {
    soundEnabled = !soundEnabled
    const button = document.querySelector<HTMLButtonElement>('#sound-toggle')
    if (button) {
      button.textContent = soundEnabled ? 'Son activé' : 'Activer le son'
      button.setAttribute('aria-pressed', String(soundEnabled))
    }

    if (!soundEnabled) {
      stopHomeMusicCountdown()
      stopMusic()
      const countdown = document.querySelector<HTMLParagraphElement>('#music-countdown')
      if (countdown) countdown.textContent = 'Son désactivé.'
      return
    }

    if (session?.status === 'playing') playMusic('battle')
    else if (!session) playMusic('intro')
    else if (
      session.status === 'round-won'
      || session.status === 'victory'
      || session.status === 'bonus-victory'
    ) playMusic('victory')
  })
}

function renderStatistics() {
  const card = document.querySelector<HTMLElement>('.result-card')
  if (!card) return
  const recommendations = getTableRecommendations().filter(({ mistakes }) => mistakes > 0)
  const totalMistakes = recommendations.reduce((total, { mistakes }) => total + mistakes, 0)
  const hasMistakes = recommendations.length > 0
  card.innerHTML = `
    <p class="eyebrow">Pour progresser</p>
    <h2 id="result-title">Tables à réviser</h2>
    <p class="statistics-copy">${hasMistakes
      ? `${totalMistakes} erreur${totalMistakes === 1 ? '' : 's'} cumulée${totalMistakes === 1 ? '' : 's'} sur toutes tes parties jouées sur ce navigateur.`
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
  if (!currentMusic) return
  currentMusic.pause()
  currentMusic.currentTime = 0
  currentMusic = undefined
}

function playMusic(theme: 'intro' | 'battle' | 'victory') {
  if (!soundEnabled) return
  stopMusic()

  if (theme === 'victory') {
    playVictorySequence()
    return
  }
  playTrack(MUSIC_TRACKS[theme], true)
}

function playVictorySequence() {
  const victory = new Audio(encodeURI(MUSIC_TRACKS.victory))
  victory.loop = false
  currentMusic = victory

  let improvementStarted = false
  victory.addEventListener('timeupdate', () => {
    if (improvementStarted || !Number.isFinite(victory.duration)) return
    if (victory.duration - victory.currentTime > 0.8) return

    improvementStarted = true
    const improvement = new Audio(encodeURI(MUSIC_TRACKS.improvement))
    improvement.loop = false
    improvement.volume = 0
    currentMusic = improvement

    void improvement.play().catch((error: unknown) => handleMusicPlaybackError(improvement, error))

    const fadeStartedAt = performance.now()
    const crossfade = window.setInterval(() => {
      const progress = Math.min(1, (performance.now() - fadeStartedAt) / 600)
      victory.volume = 1 - progress
      improvement.volume = progress

      if (progress < 1) return
      window.clearInterval(crossfade)
      victory.pause()
      victory.currentTime = 0
    }, 16)

    improvement.addEventListener('ended', () => {
      if (currentMusic !== improvement) return
      currentMusic = undefined
    }, { once: true })
  })

  victory.addEventListener('ended', () => {
    if (currentMusic !== victory && improvementStarted) return
    if (!improvementStarted) playTrack(MUSIC_TRACKS.improvement, false)
  }, { once: true })

  victory.addEventListener('error', () => {
    handleMusicPlaybackError(victory, victory.error ?? new Error('Erreur de chargement audio.'))
  }, { once: true })

  void victory.play().catch((error: unknown) => handleMusicPlaybackError(victory, error))
}

function playTrack(src: string, loop: boolean, onEnded?: () => void) {
  const audio = new Audio(encodeURI(src))
  audio.loop = loop
  currentMusic = audio
  audio.addEventListener('ended', () => {
    if (currentMusic !== audio) return
    if (onEnded) onEnded()
    else currentMusic = undefined
  }, { once: true })
  audio.addEventListener('error', () => {
    handleMusicPlaybackError(audio, audio.error ?? new Error('Erreur de chargement audio.'))
  }, { once: true })
  void audio.play().catch((error: unknown) => handleMusicPlaybackError(audio, error))
}

function handleMusicPlaybackError(audio: HTMLAudioElement, error: unknown) {
  if (currentMusic !== audio) return
  currentMusic = undefined
  if (error instanceof DOMException && error.name === 'NotAllowedError') {
    soundEnabled = false
    const button = document.querySelector<HTMLButtonElement>('#sound-toggle')
    if (button) {
      button.textContent = 'Activer le son'
      button.setAttribute('aria-pressed', 'false')
    }
    const countdown = document.querySelector<HTMLParagraphElement>('#music-countdown')
    if (countdown) countdown.textContent = 'Lecture automatique bloquée. Clique sur « Activer le son ».'
    return
  }
  console.error('Échec de lecture de la piste audio.', error)
}

function startHomeMusicCountdown() {
  stopHomeMusicCountdown()
  const countdown = document.querySelector<HTMLParagraphElement>('#music-countdown')
  if (!countdown || !soundEnabled) return

  let secondsRemaining = 3
  const tick = () => {
    if (!soundEnabled || session) return
    if (secondsRemaining === 0) {
      homeMusicCountdownId = undefined
      countdown.textContent = ''
      playMusic('intro')
      return
    }
    countdown.textContent = `L’intro démarre dans ${secondsRemaining}...`
    secondsRemaining -= 1
    homeMusicCountdownId = window.setTimeout(tick, 1000)
  }
  tick()
}

function getAudioContext(): AudioContext | undefined {
  if (audioContext) return audioContext
  const AudioContextConstructor = window.AudioContext
    ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext

  if (!AudioContextConstructor) {
    if (!audioContextErrorReported) {
      console.error('Les effets sonores ne sont pas disponibles : ce navigateur ne prend pas en charge Web Audio.')
      audioContextErrorReported = true
    }
    return undefined
  }

  try {
    audioContext = new AudioContextConstructor()
  } catch (error) {
    if (!audioContextErrorReported) {
      console.error('Impossible d’initialiser les effets sonores.', error)
      audioContextErrorReported = true
    }
  }
  return audioContext
}

function resumeAudio(): Promise<AudioContext | undefined> {
  const context = getAudioContext()
  if (!context || context.state === 'running') return Promise.resolve(context)
  return context.resume().then(() => context).catch((error: unknown) => {
    console.error('Impossible d’activer les effets sonores.', error)
    return undefined
  })
}

function playTone(correct: boolean) {
  if (!soundEnabled) return
  const context = getAudioContext()
  if (!context) return
  if (context.state === 'suspended') {
    void context.resume().catch((error: unknown) => {
      console.error('Impossible d’activer les effets sonores.', error)
    })
  }
  const oscillator = context.createOscillator()
  const gain = context.createGain()
  const now = context.currentTime
  oscillator.type = 'triangle'
  oscillator.frequency.setValueAtTime(correct ? 523 : 165, now)
  oscillator.frequency.exponentialRampToValueAtTime(correct ? 659 : 131, now + 0.1)
  gain.gain.setValueAtTime(0.055, now)
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11)
  oscillator.connect(gain)
  gain.connect(context.destination)
  oscillator.start(now)
  oscillator.stop(now + 0.12)
}

renderSetup()
