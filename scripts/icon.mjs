import { createCanvas, Path2D } from '@napi-rs/canvas'
import fs from 'node:fs'
fs.mkdirSync('.local/Framepath.iconset', { recursive: true })
for (const n of [16, 32, 128, 256, 512])
  for (const scale of [1, 2]) {
    const size = n * scale
    const c = createCanvas(size, size),
      ctx = c.getContext('2d')
    ctx.scale(size / 48, size / 48)
    ctx.fillStyle = '#17191d'
    ctx.beginPath()
    ctx.roundRect(3, 3, 42, 42, 10)
    ctx.fill()
    ctx.translate(8, 7)
    ctx.fillStyle = '#d0fc78'
    ctx.fill(new Path2D('M2 4H31L25 11H10V27L2 31ZM13 14H25L19 21H13Z'))
    fs.writeFileSync(
      '.local/Framepath.iconset/icon_' + n + 'x' + n + (scale === 2 ? '@2x' : '') + '.png',
      c.toBuffer('image/png'),
    )
  }
