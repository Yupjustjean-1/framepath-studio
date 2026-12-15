import { drawTitle } from './titles.js'
import { interpolate, spring } from 'remotion'

export function paint(c, frame, fps, seconds, title, style, color, bpm = 120) {
  if (style === 'Write-on' || style === 'Launch')
    return drawTitle(c, style, frame, fps * seconds, title, color)
  const { width: w, height: h } = c.canvas
  if (['Showreel', 'Pulse'].includes(style))
    return motif(c, frame, fps, seconds, title, style, color, bpm, w, h)
  const t = frame / fps,
    aspect = w / h
  const ramp = (t, a, b) =>
    interpolate(t, [a, b], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  const intro = spring({ fps, frame, config: { damping: 17, stiffness: 180 } })
  const ease = (x) => 1 - (1 - x) ** 4
  const dark = '#0c0d0f',
    paper = '#f6f5f0'
  c.save()
  c.scale(w / 1200, w / 1200)
  const H = 1200 / aspect
  c.fillStyle = dark
  c.fillRect(0, 0, 1200, H)
  c.translate(600, H / 2)
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  const ink = style === 'Undertow',
    rush = style === 'Punch'
  const font = ink ? 'Georgia,serif' : '"Inter Variable",Arial,sans-serif'
  const word = title.trim() || 'Framepath'
  const measure = (size) => {
    c.font = (ink ? '400 ' : '900 ') + size + 'px ' + font
    return c.measureText(word).width
  }
  const fs = Math.min(ink ? 112 : 198, H * 0.55, (100 * 1010) / measure(100))
  const tw = measure(fs),
    out = ramp(t, seconds - 0.35, seconds)
  if (ink) {
    const gl = c.createRadialGradient(0, -H * 0.56, 0, 0, -H * 0.5, H * 1.13)
    gl.addColorStop(0, color)
    gl.addColorStop(1, '#021018')
    c.globalAlpha = 0.51
    c.fillStyle = gl
    c.fillRect(-600, -H / 2, 1200, H)
    for (let i = 0; i < 230; i++) {
      const x = 600 * Math.sin(i * 79.3) + 15 * Math.sin(i + t),
        y = H * (((i * 0.761 + t * (0.025 + 0.001 * (i % 30))) % 1) - 0.5)
      c.globalAlpha = 0.28 * (1 - out)
      c.fillStyle = paper
      c.beginPath()
      c.arc(x, -y, 0.5 + (i % 4) * 0.37, 0, 7)
      c.fill()
    }
    const start = ease(ramp(t, 0, 0.95))
    c.globalAlpha = start * (1 - out)
    c.fillStyle = paper
    const scale = 0.88 + 0.12 * start + t * 0.009
    c.scale(scale, scale)
    for (let i = 0; i < 28; i++) {
      const band = (fs * 1.6) / 28
      c.save()
      c.beginPath()
      c.rect(-600, -fs * 0.8 + i * band, 1200, band + 0.65)
      c.clip()
      c.fillText(word, Math.sin(i * 0.44 - 6 * t) * (32 * (1 - start) + out * 17), 0)
      c.restore()
    }
  } else if (rush) {
    const k = 1 + 1.2 * (1 - intro) + out ** 3
    c.scale(k, k)
    c.fillStyle = color
    c.fillRect(-tw * 0.52 - 18, -fs * 0.64, tw * 1.04 + 36, fs * 1.28)
    c.fillStyle = dark
    c.fillText(word, 0, 0)
    c.globalAlpha = 0.45 * (1 - intro) ** 2
    c.fillStyle = paper
    c.fillText(word, 0, -fs * 0.2)
  } else {
    const k = ease(ramp(t, 0, 0.57)),
      y = fs * 0.68
    c.save()
    c.beginPath()
    c.rect(-585, -y, 1170, 2 * y)
    c.clip()
    c.fillStyle = paper
    c.fillText(word, 0, (1 - k) * fs * 1.45 - out * out * fs * 1.45)
    c.restore()
    c.fillStyle = color
    c.fillRect(-tw / 2, y, tw * ease(ramp(t, 0, 0.65)) * (1 - out), Math.max(4, fs * 0.052))
  }
  c.restore()
}

function motif(c, frame, fps, seconds, title, style, color, bpm, w, h) {
  const p = frame / fps,
    beat = (p * bpm) / 60,
    left = ((seconds - p) * bpm) / 60
  const words = title.trim().split(/\s+/).filter(Boolean)
  if (!words.length) words.push('Framepath')
  const dark = '#101119',
    paper = '#faf5e9'
  const phase = Math.floor(beat),
    frac = beat - phase
  const hold = left <= 1.4 || phase >= words.length
  const reel = style === 'Showreel'
  const group = Math.max(1, Math.ceil(words.length / Math.max(1, Math.floor((seconds * bpm) / 60 - 1.4))))
  const start = phase * group
  const lock = hold || start >= words.length
  const current = lock ? words.join(' ') : words.slice(start, start + group).join(' ')
  const bg = reel && phase % 2 === 1 && !lock ? color : dark
  const fg = bg === dark ? paper : dark
  c.save()
  c.scale(w / 1200, w / 1200)
  const H = (1200 * h) / w
  c.fillStyle = bg
  c.fillRect(0, 0, 1200, H)
  c.translate(600, H / 2)
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  const progress = 1 - (1 - Math.min(1, frac * 1.65)) ** 4
  if (reel) {
    c.lineWidth = 3
    c.strokeStyle = bg === dark ? color : dark
    for (let i = 0; i < 18; i++) {
      c.beginPath()
      const a = beat * 0.19 + i * 0.096 + 0.17 * progress
      c.ellipse(0, 0, Math.min(455, H * 0.65) + i * 9, H * 0.14 + i * 5, a, 0, Math.PI * 2)
      c.globalAlpha = 0.18 + (0.32 * i) / 18
      c.stroke()
    }
    c.globalAlpha = 1
    for (let i = 0; i < 4; i++) {
      c.fillStyle = i <= phase % 4 ? fg : '#88888877'
      c.fillRect(-543 + i * 29, 50 - H / 2, 21, 9)
    }
    c.fillStyle = fg
    c.fillRect(-542, H / 2 - 55, (1084 * p) / seconds, 4)
    c.font = '600 21px Menlo,monospace'
    c.fillText(String(phase + 1).padStart(2, '0') + ' / ' + Math.ceil((seconds * bpm) / 60), 485, 58 - H / 2)
  } else {
    const r = Math.min(490, H * 0.36)
    for (let i = 0; i < 56; i++) {
      c.save()
      c.rotate((i * Math.PI) / 28 + beat * 0.17)
      c.fillStyle = i % 7 === 0 ? paper : color
      c.fillRect(-3, r + 20 * (1 - progress), 6, 14 + 26 * (1 + Math.sin(i * 0.45 + beat * 3)))
      c.restore()
    }
  }
  const type = '"Inter Variable",Arial,sans-serif'
  c.font = '900 100px ' + type
  const size = Math.min(325, H * 0.46, 102000 / c.measureText(current).width)
  c.font = '900 ' + size + 'px ' + type
  if (!lock) {
    c.translate(0, (1 - progress) * size * (phase % 2 ? -0.31 : 0.31))
    const z = 0.9 + 0.1 * progress
    c.scale(z, z)
  } else if (!reel) {
    c.fillStyle = color
    c.fillRect(
      -c.measureText(current).width / 2 - 18,
      -size * 0.64,
      c.measureText(current).width + 36,
      size * 1.28,
    )
  }
  c.fillStyle = !reel && lock ? dark : fg
  c.fillText(current, 0, 0)
  c.restore()
}
