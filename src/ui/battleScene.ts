const spriteSheets = {
  heroIdle: { src: '/assets/sprites/10_hero_idle.png', frames: 4 },
  heroAttack: { src: '/assets/sprites/11_hero_attack.png', frames: 7 },
  heroHurt: { src: '/assets/sprites/12_hero_hurt.png', frames: 3 },
  heroVictory: { src: '/assets/sprites/13_hero_victory.png', frames: 4 },
  heroKnockout: { src: '/assets/sprites/14_hero_ko.png', frames: 3 },
  golemIdle: { src: '/assets/sprites/20_golem_idle.png', frames: 4 },
  golemAttack: { src: '/assets/sprites/21_golem_attack.png', frames: 6 },
  golemHurt: { src: '/assets/sprites/22_golem_hurt.png', frames: 3 },
  golemDefeat: { src: '/assets/sprites/23_golem_defeat.png', frames: 5 },
  impact: { src: '/assets/effects/30_fx_impact.png', frames: 6 },
  sparkles: { src: '/assets/effects/31_fx_sparkles.png', frames: 4 },
  dust: { src: '/assets/effects/32_fx_dust.png', frames: 4 },
} as const

const battleBackgroundSrc = '/assets/backgrounds/battle-arena.png'

type SpriteKey = keyof typeof spriteSheets
export type BattleAnimation =
  | 'idle'
  | 'hero-attack'
  | 'monster-attack'
  | 'round-won'
  | 'victory'
  | 'bonus-victory'
  | 'defeat'

interface BattleScene {
  canvas: HTMLCanvasElement
  animation: BattleAnimation
  animationStartedAt: number
  frameRequest: number
  bonusLevel: boolean
}

interface SpriteFrameGeometry {
  bottom: number
  footAnchorX: number
}

const spriteImages = new Map<SpriteKey, HTMLImageElement>()
const spriteFrameGeometry = new Map<SpriteKey, SpriteFrameGeometry[]>()
let battleBackground: HTMLImageElement | undefined
const characterSpriteKeys = new Set<SpriteKey>([
  'heroIdle',
  'heroAttack',
  'heroHurt',
  'heroVictory',
  'heroKnockout',
  'golemIdle',
  'golemAttack',
  'golemHurt',
  'golemDefeat',
])
const spriteSize = 64
const spriteScale = 3
const characterSize = spriteSize * spriteScale
const groundY = 190
// The supplied attack strip packs seven poses with uneven spacing and overlapping bounds.
const heroAttackFrameBounds = [0, 60, 112, 168, 230, 280, 335, 384]
const heroStartX = 142
const golemStartX = 418
let assetLoading: Promise<void> | undefined
let activeScene: BattleScene | undefined

export function preloadBattleAssets(): Promise<void> {
  if (!assetLoading) {
    assetLoading = Promise.all(
      [
        ...(Object.entries(spriteSheets) as [SpriteKey, (typeof spriteSheets)[SpriteKey]][])
          .map(([key, sheet]) => new Promise<void>((resolve, reject) => {
            const image = new Image()
            image.onload = () => {
              try {
                spriteImages.set(key, image)
                if (characterSpriteKeys.has(key)) {
                  spriteFrameGeometry.set(key, measureSpriteFrames(key, image, sheet.frames))
                }
                resolve()
              } catch (error) {
                reject(error)
              }
            }
            image.onerror = () => reject(new Error(`Impossible de charger le fichier ${sheet.src}.`))
            image.src = sheet.src
          })),
        new Promise<void>((resolve, reject) => {
          const image = new Image()
          image.onload = () => {
            battleBackground = image
            resolve()
          }
          image.onerror = () => reject(new Error(`Impossible de charger le fichier ${battleBackgroundSrc}.`))
          image.src = battleBackgroundSrc
        }),
      ],
    ).then(() => {
      normalizeCharacterPivots()
    }).catch((error: unknown) => {
      spriteImages.clear()
      spriteFrameGeometry.clear()
      battleBackground = undefined
      assetLoading = undefined
      throw error
    })
  }
  return assetLoading
}

export function startBattleScene(
  canvas: HTMLCanvasElement,
  initialAnimation: BattleAnimation = 'idle',
  bonusLevel = false,
): void {
  stopBattleScene()
  const scene: BattleScene = {
    canvas,
    animation: initialAnimation,
    animationStartedAt: performance.now(),
    frameRequest: 0,
    bonusLevel,
  }
  activeScene = scene

  renderScene(scene, performance.now())
}

export function playBattleAnimation(animation: BattleAnimation): void {
  if (!activeScene) return
  cancelAnimationFrame(activeScene.frameRequest)
  activeScene.animation = animation
  activeScene.animationStartedAt = performance.now()
  renderScene(activeScene, activeScene.animationStartedAt)
}

export function stopBattleScene(): void {
  if (activeScene) cancelAnimationFrame(activeScene.frameRequest)
  activeScene = undefined
}

function renderScene(scene: BattleScene, now: number): void {
  if (activeScene !== scene) return
  const context = scene.canvas.getContext('2d')
  if (!context) throw new Error('Impossible de créer le contexte graphique du combat.')
  drawBattleScene(context, scene.canvas.width, scene.canvas.height, scene, now)
  scene.frameRequest = scene.animation === 'idle'
    ? 0
    : requestAnimationFrame((nextFrame) => renderScene(scene, nextFrame))
}

function drawBattleScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  scene: BattleScene,
  now: number,
): void {
  const elapsed = Math.max(0, now - scene.animationStartedAt)
  if (
    (scene.animation === 'hero-attack' || scene.animation === 'monster-attack')
    && elapsed >= 850
  ) {
    scene.animation = 'idle'
    scene.animationStartedAt = now
  }

  ctx.clearRect(0, 0, width, height)
  ctx.imageSmoothingEnabled = false
  drawBackground(ctx, width, height)

  const actionTime = Math.max(0, now - scene.animationStartedAt)
  let heroX = heroStartX
  let golemX = golemStartX
  let heroSprite: SpriteKey = 'heroIdle'
  let golemSprite: SpriteKey = 'golemIdle'
  let heroFrame = 0
  let golemFrame = 0

  if (scene.bonusLevel) {
    const bossPresence = scene.animation === 'bonus-victory' ? Math.max(0, 1 - actionTime / 1000) : 1
    drawBossAura(ctx, golemX, now, bossPresence)
  }

  if (scene.animation === 'hero-attack') {
    heroX += lungeOffset(actionTime, 52, 340, 470, 850)
    heroSprite = 'heroAttack'
    heroFrame = Math.min(
      spriteSheets.heroAttack.frames - 1,
      Math.floor(actionTime / (850 / spriteSheets.heroAttack.frames)),
    )
    if (actionTime >= 320) {
      golemSprite = 'golemHurt'
      golemFrame = Math.min(2, Math.floor((actionTime - 320) / 120))
      golemX += lungeOffset(actionTime - 320, 15, 90, 160, 500)
      drawEffect(ctx, 'impact', Math.floor((actionTime - 320) / 75) % 6, 276, 58, 96)
    }
    if (actionTime >= 465) {
      drawEffect(ctx, 'sparkles', Math.floor((actionTime - 465) / 110) % 4, 288, 45, 80)
    }
  } else if (scene.animation === 'monster-attack') {
    golemX -= lungeOffset(actionTime, 52, 340, 470, 850)
    golemSprite = 'golemAttack'
    golemFrame = Math.min(
      spriteSheets.golemAttack.frames - 1,
      Math.floor(actionTime / (850 / spriteSheets.golemAttack.frames)),
    )
    if (actionTime >= 320) {
      heroSprite = 'heroHurt'
      heroFrame = Math.min(2, Math.floor((actionTime - 320) / 140))
      heroX -= lungeOffset(actionTime - 320, 10, 110, 180, 520)
      drawEffect(ctx, 'impact', Math.floor((actionTime - 320) / 75) % 6, 174, 76, 88)
    }
    if (actionTime >= 465) {
      drawEffect(ctx, 'dust', Math.floor((actionTime - 465) / 110) % 4, 175, 125, 88)
    }
  } else if (
    scene.animation === 'round-won'
    || scene.animation === 'victory'
    || scene.animation === 'bonus-victory'
  ) {
    heroSprite = 'heroVictory'
    heroFrame = Math.floor(actionTime / 190) % spriteSheets.heroVictory.frames
    golemSprite = 'golemDefeat'
    golemFrame = Math.min(4, Math.floor(actionTime / 170))
    if (actionTime > 750) {
      drawEffect(ctx, 'sparkles', Math.floor(actionTime / 140) % 4, 275, 44, 80)
    }
    if (scene.animation === 'bonus-victory') {
      drawEpicBurst(ctx, actionTime, width, height)
    }
  } else if (scene.animation === 'defeat') {
    heroSprite = 'heroKnockout'
    heroFrame = Math.min(2, Math.floor(actionTime / 220))
  }

  drawActorShadow(ctx, heroX, groundY + 2, 54)
  drawActorShadow(ctx, golemX, groundY + 2, 58)
  drawSprite(ctx, heroSprite, heroFrame, heroX)
  const golemPosition = drawSprite(ctx, golemSprite, golemFrame, golemX, scene.bonusLevel)
  if (scene.bonusLevel && (scene.animation !== 'bonus-victory' || actionTime < 500)) {
    drawBossEyes(ctx, golemPosition, now)
  }
}

function lungeOffset(
  time: number,
  distance: number,
  approachEnd: number,
  holdEnd: number,
  returnEnd: number,
): number {
  if (time <= 0) return 0
  if (time < approachEnd) return distance * easeInOut(time / approachEnd)
  if (time < holdEnd) return distance
  if (time < returnEnd) {
    return distance * (1 - easeInOut((time - holdEnd) / (returnEnd - holdEnd)))
  }
  return 0
}

function easeInOut(progress: number): number {
  const clamped = Math.max(0, Math.min(1, progress))
  return clamped * clamped * (3 - 2 * clamped)
}

function drawBackground(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  if (!battleBackground) throw new Error('Le décor du combat n’a pas été chargé.')
  const scale = Math.max(width / battleBackground.naturalWidth, height / battleBackground.naturalHeight)
  const drawWidth = battleBackground.naturalWidth * scale
  const drawHeight = battleBackground.naturalHeight * scale
  ctx.drawImage(
    battleBackground,
    (width - drawWidth) / 2,
    (height - drawHeight) / 2,
    drawWidth,
    drawHeight,
  )
}

function drawSprite(
  ctx: CanvasRenderingContext2D,
  key: SpriteKey,
  frame: number,
  footAnchorX: number,
  boss = false,
): { x: number; y: number } {
  const image = spriteImages.get(key)
  const frames = spriteFrameGeometry.get(key)
  const geometry = frames?.[frame]
  if (!image || !geometry) {
    throw new Error(
      `Le sprite « ${key} » n’a pas été chargé correctement (frame ${frame}, image ${Boolean(image)}, géométrie ${frames?.length ?? 0}).`,
    )
  }
  const mirrored = key.startsWith('golem')
  const x = Math.round(mirrored
    ? footAnchorX + geometry.footAnchorX * spriteScale - characterSize
    : footAnchorX - geometry.footAnchorX * spriteScale)
  const y = groundY - (geometry.bottom + 1) * spriteScale
  const { x: sourceX, width: sourceWidth } = getFrameCrop(key, image, frame)
  ctx.save()
  if (boss) ctx.filter = 'brightness(0.16) saturate(1.6) sepia(0.9) hue-rotate(295deg)'
  if (mirrored) {
    ctx.translate(x + characterSize, y)
    ctx.scale(-1, 1)
    ctx.drawImage(image, sourceX, 0, sourceWidth, image.naturalHeight, 0, 0, characterSize, characterSize)
  } else {
    ctx.drawImage(
      image,
      sourceX,
      0,
      sourceWidth,
      image.naturalHeight,
      x,
      y,
      characterSize,
      characterSize,
    )
  }
  ctx.restore()
  return { x, y }
}

function drawBossAura(
  ctx: CanvasRenderingContext2D,
  footAnchorX: number,
  now: number,
  presence: number,
): void {
  const pulse = (0.18 + (Math.sin(now / 170) + 1) * 0.08) * presence
  const aura = ctx.createRadialGradient(footAnchorX - 18, groundY - 38, 6, footAnchorX - 18, groundY - 38, 110)
  aura.addColorStop(0, `rgb(255 0 42 / ${pulse})`)
  aura.addColorStop(1, 'rgb(255 0 42 / 0)')
  ctx.save()
  ctx.fillStyle = aura
  ctx.fillRect(footAnchorX - 145, groundY - 165, 260, 175)
  ctx.restore()
}

function drawBossEyes(
  ctx: CanvasRenderingContext2D,
  position: { x: number; y: number },
  now: number,
): void {
  const flicker = 0.75 + (Math.sin(now / 75) + 1) * 0.12
  ctx.save()
  ctx.globalAlpha = flicker
  ctx.shadowColor = '#ff123d'
  ctx.shadowBlur = 18
  ctx.fillStyle = '#ff2448'
  for (const offset of [102, 128]) {
    ctx.beginPath()
    ctx.ellipse(position.x + offset, position.y + 82, 5, 3.5, 0, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}

function drawEpicBurst(
  ctx: CanvasRenderingContext2D,
  elapsed: number,
  width: number,
  height: number,
): void {
  const progress = Math.min(1, elapsed / 1300)
  if (progress >= 1) return
  const radius = 18 + progress * Math.max(width, height) * 0.8
  ctx.save()
  ctx.globalAlpha = 1 - progress
  ctx.strokeStyle = progress < 0.55 ? '#ffd54f' : '#ff496c'
  ctx.lineWidth = 12 * (1 - progress) + 2
  ctx.beginPath()
  ctx.arc(width * 0.68, height * 0.45, radius, 0, Math.PI * 2)
  ctx.stroke()
  ctx.restore()
}

function drawEffect(
  ctx: CanvasRenderingContext2D,
  key: 'impact' | 'sparkles' | 'dust',
  frame: number,
  x: number,
  y: number,
  size: number,
): void {
  const image = spriteImages.get(key)
  if (!image) throw new Error(`L’effet « ${key} » n’a pas été chargé.`)
  ctx.drawImage(image, frame * spriteSize, 0, spriteSize, spriteSize, x, y, size, size)
}

function drawActorShadow(
  ctx: CanvasRenderingContext2D,
  footAnchorX: number,
  y: number,
  radius: number,
): void {
  ctx.fillStyle = 'rgb(35 43 42 / 25%)'
  ctx.beginPath()
  ctx.ellipse(footAnchorX, y, radius, 7, 0, 0, Math.PI * 2)
  ctx.fill()
}

function measureSpriteFrames(
  key: SpriteKey,
  image: HTMLImageElement,
  frameCount: number,
): SpriteFrameGeometry[] {
  const canvas = document.createElement('canvas')
  canvas.width = spriteSize
  canvas.height = spriteSize
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('Impossible de mesurer les frames des personnages.')

  return Array.from({ length: frameCount }, (_, frame) => {
    context.clearRect(0, 0, spriteSize, spriteSize)
    const { x, width } = getFrameCrop(key, image, frame)
    context.drawImage(
      image,
      x,
      0,
      width,
      image.naturalHeight,
      0,
      0,
      spriteSize,
      spriteSize,
    )
    const { data } = context.getImageData(0, 0, spriteSize, spriteSize)
    let bottom = -1

    for (let y = spriteSize - 1; y >= 0 && bottom < 0; y -= 1) {
      for (let x = 0; x < spriteSize; x += 1) {
        if (data[(y * spriteSize + x) * 4 + 3] > 0) {
          bottom = y
          break
        }
      }
    }

    if (bottom < 0) throw new Error(`La frame ${frame} d’un personnage est vide.`)

    let weightedX = 0
    let totalAlpha = 0
    for (let y = Math.max(0, bottom - 7); y <= bottom; y += 1) {
      for (let x = 0; x < spriteSize; x += 1) {
        const alpha = data[(y * spriteSize + x) * 4 + 3]
        weightedX += (x + 0.5) * alpha
        totalAlpha += alpha
      }
    }

    return { bottom, footAnchorX: weightedX / totalAlpha }
  })
}

function getFrameCrop(
  key: SpriteKey,
  image: HTMLImageElement,
  frame: number,
): { x: number; width: number } {
  if (key === 'heroAttack') {
    const x = heroAttackFrameBounds[frame]
    const nextX = heroAttackFrameBounds[frame + 1]
    if (x === undefined || nextX === undefined) {
      throw new Error(`La frame ${frame} du sprite « ${key} » n’existe pas.`)
    }
    return { x, width: nextX - x }
  }

  const width = image.naturalWidth / spriteSheets[key].frames
  return { x: frame * width, width }
}

function normalizeCharacterPivots(): void {
  const idlePivots = {
    hero: 'heroIdle',
    golem: 'golemIdle',
  } as const

  for (const [actor, idleKey] of Object.entries(idlePivots) as [keyof typeof idlePivots, SpriteKey][]) {
    const idleFrames = spriteFrameGeometry.get(idleKey)
    if (!idleFrames?.length) throw new Error(`Impossible de calculer le pivot « ${actor} ».`)
    const pivotX = idleFrames.reduce((sum, frame) => sum + frame.footAnchorX, 0) / idleFrames.length

    for (const key of characterSpriteKeys) {
      if ((actor === 'hero' && key.startsWith('hero')) || (actor === 'golem' && key.startsWith('golem'))) {
        const frames = spriteFrameGeometry.get(key)
        if (frames) {
          spriteFrameGeometry.set(key, frames.map((frame) => ({ ...frame, footAnchorX: pivotX })))
        }
      }
    }
  }
}
