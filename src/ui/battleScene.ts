const spriteSheets = {
  heroIdle: { src: '/assets/sprites/10_hero_idle.png', frames: 4 },
  heroAttack: { src: '/assets/sprites/11_hero_attack.png', frames: 6 },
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

type SpriteKey = keyof typeof spriteSheets
export type BattleAnimation =
  | 'idle'
  | 'hero-attack'
  | 'monster-attack'
  | 'round-won'
  | 'victory'
  | 'defeat'

interface BattleScene {
  canvas: HTMLCanvasElement
  animation: BattleAnimation
  animationStartedAt: number
  frameRequest: number
}

const spriteImages = new Map<SpriteKey, HTMLImageElement>()
const spriteSize = 64
const characterSize = 192
const heroStartX = 46
const golemStartX = 322
let assetLoading: Promise<void> | undefined
let activeScene: BattleScene | undefined

export function preloadBattleAssets(): Promise<void> {
  if (!assetLoading) {
    assetLoading = Promise.all(
      (Object.entries(spriteSheets) as [SpriteKey, (typeof spriteSheets)[SpriteKey]][])
        .map(([key, sheet]) => new Promise<void>((resolve, reject) => {
          const image = new Image()
          image.onload = () => {
            spriteImages.set(key, image)
            resolve()
          }
          image.onerror = () => reject(new Error(`Impossible de charger le fichier ${sheet.src}.`))
          image.src = sheet.src
        })),
    ).then(() => undefined).catch((error: unknown) => {
      spriteImages.clear()
      assetLoading = undefined
      throw error
    })
  }
  return assetLoading
}

export function startBattleScene(
  canvas: HTMLCanvasElement,
  initialAnimation: BattleAnimation = 'idle',
): void {
  stopBattleScene()
  const scene: BattleScene = {
    canvas,
    animation: initialAnimation,
    animationStartedAt: performance.now(),
    frameRequest: 0,
  }
  activeScene = scene

  const renderFrame = (now: number) => {
    if (activeScene !== scene) return
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Impossible de créer le contexte graphique du combat.')
    drawBattleScene(context, canvas.width, canvas.height, scene, now)
    scene.frameRequest = requestAnimationFrame(renderFrame)
  }

  scene.frameRequest = requestAnimationFrame(renderFrame)
}

export function playBattleAnimation(animation: BattleAnimation): void {
  if (!activeScene) return
  activeScene.animation = animation
  activeScene.animationStartedAt = performance.now()
}

export function stopBattleScene(): void {
  if (activeScene) cancelAnimationFrame(activeScene.frameRequest)
  activeScene = undefined
}

function drawBattleScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  scene: BattleScene,
  now: number,
): void {
  const elapsed = now - scene.animationStartedAt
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

  const actionTime = now - scene.animationStartedAt
  let heroX = heroStartX
  let golemX = golemStartX
  let heroSprite: SpriteKey = 'heroIdle'
  let golemSprite: SpriteKey = 'golemIdle'
  let heroFrame = Math.floor(now / 220) % spriteSheets.heroIdle.frames
  let golemFrame = Math.floor(now / 250) % spriteSheets.golemIdle.frames

  if (scene.animation === 'hero-attack') {
    const progress = Math.min(1, actionTime / 420)
    heroX += Math.round(progress * 78)
    heroSprite = 'heroAttack'
    heroFrame = Math.min(5, Math.floor(actionTime / 105))
    if (actionTime >= 320) {
      golemSprite = 'golemHurt'
      golemFrame = Math.min(2, Math.floor((actionTime - 320) / 120))
      golemX += Math.min(15, Math.round((actionTime - 320) / 24))
      drawEffect(ctx, 'impact', Math.floor((actionTime - 320) / 75) % 6, 276, 58, 96)
    }
    if (actionTime >= 465) {
      drawEffect(ctx, 'sparkles', Math.floor((actionTime - 465) / 110) % 4, 288, 45, 80)
    }
  } else if (scene.animation === 'monster-attack') {
    const progress = Math.min(1, actionTime / 420)
    golemX -= Math.round(progress * 74)
    golemSprite = 'golemAttack'
    golemFrame = Math.min(5, Math.floor(actionTime / 105))
    if (actionTime >= 320) {
      heroSprite = 'heroHurt'
      heroFrame = Math.min(2, Math.floor((actionTime - 320) / 140))
      heroX -= Math.min(10, Math.round((actionTime - 320) / 30))
      drawEffect(ctx, 'impact', Math.floor((actionTime - 320) / 75) % 6, 174, 76, 88)
    }
    if (actionTime >= 465) {
      drawEffect(ctx, 'dust', Math.floor((actionTime - 465) / 110) % 4, 175, 125, 88)
    }
  } else if (scene.animation === 'round-won' || scene.animation === 'victory') {
    heroSprite = 'heroVictory'
    heroFrame = Math.floor(actionTime / 190) % spriteSheets.heroVictory.frames
    golemSprite = 'golemDefeat'
    golemFrame = Math.min(4, Math.floor(actionTime / 170))
    if (actionTime > 750) {
      drawEffect(ctx, 'sparkles', Math.floor(actionTime / 140) % 4, 275, 44, 80)
    }
  } else if (scene.animation === 'defeat') {
    heroSprite = 'heroKnockout'
    heroFrame = Math.min(2, Math.floor(actionTime / 220))
  }

  drawActorShadow(ctx, heroX, height - 33, 54)
  drawActorShadow(ctx, golemX, height - 33, 58)
  drawSprite(ctx, heroSprite, heroFrame, heroX, 15)
  drawSprite(ctx, golemSprite, golemFrame, golemX, 15)
}

function drawBackground(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  ctx.fillStyle = '#8bd5e8'
  ctx.fillRect(0, 0, width, height)

  ctx.fillStyle = '#eaf7f0'
  ctx.fillRect(42, 34, 69, 14)
  ctx.fillRect(59, 24, 39, 12)
  ctx.fillRect(405, 45, 93, 14)
  ctx.fillRect(424, 34, 51, 12)

  ctx.fillStyle = '#6aa65f'
  ctx.beginPath()
  ctx.moveTo(0, 150)
  ctx.lineTo(112, 86)
  ctx.lineTo(205, 143)
  ctx.lineTo(357, 79)
  ctx.lineTo(width, 143)
  ctx.lineTo(width, height)
  ctx.lineTo(0, height)
  ctx.fill()

  ctx.fillStyle = '#79b957'
  ctx.fillRect(0, 164, width, 16)
  ctx.fillStyle = '#76553d'
  ctx.fillRect(0, 180, width, height - 180)
  ctx.fillStyle = '#b28a5e'
  for (let x = 0; x < width; x += 38) {
    ctx.fillRect(x, 185 + (x % 3) * 3, 25, 4)
  }
}

function drawSprite(
  ctx: CanvasRenderingContext2D,
  key: SpriteKey,
  frame: number,
  x: number,
  y: number,
): void {
  const image = spriteImages.get(key)
  if (!image) throw new Error(`Le sprite « ${key} » n’a pas été chargé.`)
  ctx.drawImage(
    image,
    frame * spriteSize,
    0,
    spriteSize,
    spriteSize,
    x,
    y,
    characterSize,
    characterSize,
  )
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
  x: number,
  y: number,
  radius: number,
): void {
  ctx.fillStyle = 'rgb(35 43 42 / 25%)'
  ctx.beginPath()
  ctx.ellipse(x + characterSize / 2, y, radius, 10, 0, 0, Math.PI * 2)
  ctx.fill()
}
