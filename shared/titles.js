import { drawGlyph } from 'tegaki/core'
import caveat from 'tegaki/fonts/caveat'

const clamp = (x) => Math.min(1, Math.max(0, x))
const ease = (x) => {
  const p = clamp(x)
  return p * p * (3 - 2 * p)
}
function writing(c, text, t, color, w, h) {
  const { glyphData, ascender, descender, unitsPerEm } = caveat
  const glyphs = Array.from(text.normalize('NFC'), (char) => ({ char, g: glyphData[char] }))
  const span = glyphs.reduce((n, { g, char }) => n + (g?.w ?? (char === ' ' ? 255 : 1000)), 0)
  const time = glyphs.reduce((n, { g }) => n + (g?.t || 0.12), 0)
  const fontSize = Math.min(0.43 * h, (w * 0.8 * unitsPerEm) / span)
  const scale = fontSize / unitsPerEm
  const bg = c.createLinearGradient(0, 0, w, h)
  bg.addColorStop(0, '#132c31')
  bg.addColorStop(1, '#082020')
  c.fillStyle = bg
  c.fillRect(0, 0, w, h)
  c.lineWidth = 1
  c.strokeStyle = 'rgba(160,230,223,.075)'
  for (let i = 0; i < h; i += 42) {
    c.beginPath()
    c.moveTo(0, i)
    c.lineTo(w, i)
    c.stroke()
  }
  let x = (w - span * scale) / 2
  let at = clamp((t - 0.025) / 0.76) * time
  const y = h * 0.49 - ascender * scale * 0.69
  c.fillStyle = color
  c.font = fontSize + 'px serif'
  for (const { g, char } of glyphs) {
    if (at < 0) break
    if (g) drawGlyph(c, g, { x, y, fontSize, unitsPerEm, ascender, descender }, Math.min(g.t, at), { color })
    else if (char !== ' ') c.fillText(char, x, y + ascender * scale, fontSize)
    x += (g?.w ?? (char === ' ' ? 255 : 1000)) * scale
    at -= g?.t || 0.12
  }
  const f = ease((t - 0.71) / 0.19)
  c.translate(w / 2, h * 0.5 + fontSize * 0.48)
  c.rotate(-0.03)
  c.beginPath()
  c.lineCap = 'round'
  c.strokeStyle = '#ee986a'
  c.lineWidth = Math.max(1, fontSize * 0.019)
  const extent = Math.min(span * scale * 0.44, w * 0.36)
  for (let i = 0; i <= Math.round(f * 90); i++)
    c.lineTo(extent * (i / 45 - 1), -fontSize * 0.05 * Math.sin(i * 0.032))
  c.stroke()
}
function launch(c, text, t, color, w, h) {
  const focus = ease((t - 0.15) / 0.36) - ease((t - 0.62) / 0.28)
  const click = ease((t - 0.45) / 0.045) - ease((t - 0.495) / 0.08)
  const active = ease((t - 0.48) / 0.12)
  const zoom = 1 + focus * 0.18
  c.fillStyle = '#101114'
  c.fillRect(0, 0, w, h)
  c.translate(w / 2, h / 2)
  c.scale(zoom, zoom)
  c.fillStyle = '#282a2f'
  for (let i = -780; i <= 780; i += 30) for (let j = -h * 0.55; j < h * 0.55; j += 30) c.fillRect(i, j, 2, 2)
  const size = Math.min(116, h * 0.22)
  c.font = '800 ' + size + 'px "Inter Variable",sans-serif'
  const width = Math.min(w * 0.74, c.measureText(text).width + size * 1.6)
  c.translate(0, (1 - ease(t / 0.24)) * h * 0.24)
  c.globalAlpha = ease(t / 0.18)
  c.save()
  const shrink = 1 - 0.06 * click
  c.scale(shrink, shrink)
  c.fillStyle = active > 0.4 ? color : '#f5f5f1'
  c.beginPath()
  c.roundRect(-width / 2, -size * 0.88, width, size * 1.76, size * 0.45)
  c.fill()
  c.textBaseline = 'middle'
  c.textAlign = 'center'
  c.fillStyle = '#121416'
  c.fillText(text, 0, 0, width - size * 0.78)
  c.restore()
  const x = width * 0.34,
    y = size * 0.59
  if (active > 0 && active < 1) {
    c.strokeStyle = color
    c.globalAlpha = 1 - active
    c.lineWidth = 3
    c.beginPath()
    c.arc(x, y, size * (0.1 + active * 0.95), 0, 2 * Math.PI)
    c.stroke()
  }
  const travel = ease((t - 0.14) / 0.32)
  c.globalAlpha = travel * (1 - ease((t - 0.68) / 0.18))
  c.translate(x + (1 - travel) * w * 0.32, y + (1 - travel) * h * 0.27)
  c.rotate(-0.25)
  c.scale(size * 0.007, size * 0.007)
  c.strokeStyle = '#121416'
  c.lineWidth = 6
  c.fillStyle = 'white'
  c.lineJoin = 'round'
  c.beginPath()
  c.moveTo(0, 0)
  for (const [a, b] of [
    [5, 118],
    [36, 90],
    [58, 132],
    [81, 120],
    [58, 78],
    [100, 73],
  ])
    c.lineTo(a, b)
  c.closePath()
  c.fill()
  c.stroke()
}
export function drawTitle(c, style, frame, total, text, color) {
  const w = 1200,
    h = (w * c.canvas.height) / c.canvas.width
  c.save()
  try {
    c.scale(c.canvas.width / w, c.canvas.width / w)
    const t = frame / total
    if (style === 'Write-on') writing(c, text.trim() || 'Framepath', t, color, w, h)
    else launch(c, text.trim() || 'Framepath', t, color, w, h)
  } finally {
    c.restore()
  }
}
