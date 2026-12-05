const colors = {
  sky: '#8bd5e8',
  farHill: '#6aa65f',
  grass: '#79b957',
  ground: '#76553d',
  heroCape: '#c83e49',
  heroClothes: '#24a69a',
  heroSkin: '#f1bb8a',
  heroHair: '#573729',
  stone: '#7d8588',
  moss: '#63924e',
  eye: '#ffd45c',
}

export function drawBattleScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  action?: 'hero-attack' | 'monster-attack',
) {
  ctx.clearRect(0, 0, width, height)
  ctx.imageSmoothingEnabled = false

  ctx.fillStyle = colors.sky
  ctx.fillRect(0, 0, width, height)
  ctx.fillStyle = '#eaf7f0'
  ctx.fillRect(35, 38, 70, 18)
  ctx.fillRect(55, 27, 38, 12)
  ctx.fillRect(392, 48, 96, 16)
  ctx.fillRect(417, 35, 44, 13)
  ctx.fillStyle = colors.farHill
  ctx.beginPath()
  ctx.moveTo(0, 146)
  ctx.lineTo(115, 88)
  ctx.lineTo(208, 142)
  ctx.lineTo(360, 82)
  ctx.lineTo(560, 142)
  ctx.lineTo(560, 240)
  ctx.lineTo(0, 240)
  ctx.fill()
  ctx.fillStyle = colors.grass
  ctx.fillRect(0, 164, width, 15)
  ctx.fillStyle = colors.ground
  ctx.fillRect(0, 179, width, height - 179)
  ctx.fillStyle = '#b28a5e'
  for (let x = 0; x < width; x += 38) {
    ctx.fillRect(x, 185 + (x % 3) * 3, 25, 4)
  }

  const heroX = action === 'hero-attack' ? 156 : 100
  const monsterX = action === 'monster-attack' ? 344 : 392
  drawHero(ctx, heroX, 102)
  drawGolem(ctx, monsterX, 102)
}

function drawHero(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.fillStyle = 'rgb(35 43 42 / 25%)'
  ctx.fillRect(x + 2, y + 67, 52, 7)
  ctx.fillStyle = colors.heroCape
  ctx.fillRect(x + 5, y + 26, 17, 34)
  ctx.fillRect(x, y + 31, 12, 21)
  ctx.fillStyle = colors.heroClothes
  ctx.fillRect(x + 20, y + 29, 21, 29)
  ctx.fillRect(x + 16, y + 34, 8, 17)
  ctx.fillStyle = '#e9bd57'
  ctx.fillRect(x + 20, y + 43, 21, 4)
  ctx.fillStyle = colors.heroSkin
  ctx.fillRect(x + 35, y + 33, 12, 7)
  ctx.fillRect(x + 19, y + 9, 26, 22)
  ctx.fillStyle = colors.heroHair
  ctx.fillRect(x + 16, y + 6, 28, 12)
  ctx.fillRect(x + 14, y + 13, 9, 23)
  ctx.fillRect(x + 38, y + 13, 8, 10)
  ctx.fillStyle = '#292a30'
  ctx.fillRect(x + 36, y + 18, 3, 4)
  ctx.fillStyle = '#684533'
  ctx.fillRect(x + 20, y + 57, 8, 13)
  ctx.fillRect(x + 34, y + 57, 8, 13)
  ctx.fillStyle = '#dde7e9'
  ctx.fillRect(x + 46, y + 35, 28, 4)
  ctx.fillStyle = '#a96e3d'
  ctx.fillRect(x + 43, y + 33, 7, 8)
}

function drawGolem(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.fillStyle = 'rgb(35 43 42 / 25%)'
  ctx.fillRect(x + 1, y + 68, 61, 8)
  ctx.fillStyle = colors.stone
  ctx.fillRect(x + 13, y + 18, 42, 42)
  ctx.fillRect(x + 4, y + 25, 18, 23)
  ctx.fillRect(x + 47, y + 25, 20, 23)
  ctx.fillRect(x + 20, y + 56, 13, 13)
  ctx.fillRect(x + 42, y + 56, 13, 13)
  ctx.fillStyle = colors.moss
  ctx.fillRect(x + 15, y + 17, 15, 10)
  ctx.fillRect(x + 43, y + 37, 12, 14)
  ctx.fillRect(x + 6, y + 25, 10, 7)
  ctx.fillStyle = '#626b70'
  ctx.fillRect(x + 19, y + 4, 33, 21)
  ctx.fillStyle = colors.eye
  ctx.fillRect(x + 25, y + 13, 6, 6)
  ctx.fillRect(x + 40, y + 13, 6, 6)
  ctx.fillStyle = '#373c3d'
  ctx.fillRect(x + 29, y + 22, 14, 4)
}
