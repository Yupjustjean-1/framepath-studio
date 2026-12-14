// Lossless, bounded-memory ISO BMFF assembly for Framepath's CFR stage takes.
// Enforce a narrow profile, then write a single moov followed by sequential AVC data.
import fs from 'node:fs/promises'
const requireProfile = (ok) => {
  if (!ok) throw Error('Needs video compositor')
}
const u = (b, i) => b.readUInt32BE(i)
function put(...values) {
  const b = Buffer.alloc(values.length * 4)
  values.forEach((v, i) => b.writeUInt32BE(v, i * 4))
  return b
}
function box(type, ...parts) {
  const length = parts.reduce((size, b) => size + b.length, 8)
  return Buffer.concat([put(length), Buffer.from(type), ...parts])
}
function children(buffer, parent = true) {
  const parts = {}
  for (let off = parent ? 8 : 0; off < buffer.length;) {
    const n = u(buffer, off),
      type = buffer.toString('ascii', off + 4, off + 8)
    requireProfile(n >= 8 && n <= buffer.length - off && !Object.hasOwn(parts, type))
    parts[type] = buffer.subarray(off, off + n)
    off += n
  }
  return parts
}
async function read(src, b, offset) {
  let n = 0
  while (n < b.length) {
    const r = await src.read(b, n, b.length - n, offset + n)
    requireProfile(r.bytesRead > 0)
    n += r.bytesRead
  }
}
export async function metadata(file) {
  const handle = await fs.open(file, 'r')
  try {
    const size = (await handle.stat()).size
    const front = Buffer.alloc(Math.min(size, 4096))
    await read(handle, front, 0)
    const ft = u(front, 0),
      ml = u(front, ft),
      start = ft + ml + 8
    requireProfile(
      front.toString('ascii', 4, 8) === 'ftyp' &&
        front.toString('ascii', ft + 4, ft + 8) === 'moov' &&
        ml < 16 * 1024 * 1024 &&
        start <= size,
    )
    const header = start <= front.length ? front.subarray(0, start) : Buffer.alloc(start)
    if (start > front.length) await read(handle, header, 0)
    requireProfile(
      header.toString('ascii', start - 4, start) === 'mdat' && u(header, start - 8) === size - start + 8,
    )
    const moov = children(header.subarray(ft, start - 8)),
      trak = children(moov.trak),
      mdia = children(trak.mdia),
      minf = children(mdia.minf),
      stbl = children(minf.stbl)
    const { stss, stsz, stsd, stts, stco, stsc } = stbl
    requireProfile(
      !trak.edts &&
        Object.keys(moov).length === 2 &&
        Object.keys(stbl).length === 6 &&
        stsd.toString('ascii', 20, 24) === 'avc1' &&
        u(stsd, 12) === 1 &&
        u(stts, 12) === 1 &&
        u(stsz, 12) === 0,
    )
    const count = u(stsz, 16),
      delta = u(stts, 20),
      timescale = u(mdia.mdhd, 20),
      fps = timescale / delta
    requireProfile(
      count < 2000000 &&
        count === u(stts, 16) &&
        count * 4 === stsz.length - 20 &&
        u(stco, 16) === start &&
        u(stsc, 16) === 1 &&
        u(stsc, 24) === 1 &&
        [moov.mvhd, mdia.mdhd, trak.tkhd].every((b) => b[8] === 0),
    )
    const sizes = stsz.subarray(20),
      offsets = new Uint32Array(count + 1)
    let off = start
    for (let j = 0; j < count; j++) {
      offsets[j] = off
      off += u(sizes, j * 4)
    }
    requireProfile(off === size && size < 4294967296)
    offsets[count] = off
    const sync = new Set()
    requireProfile(u(stss, 12) * 4 === stss.length - 16)
    for (let j = 16; j < stss.length; j += 4) sync.add(u(stss, j) - 1)
    return {
      ftyp: header.subarray(0, ft),
      moov,
      trak,
      mdia,
      minf,
      stsd,
      sizes,
      offsets,
      sync,
      count,
      delta,
      timescale,
      fps,
    }
  } finally {
    await handle.close()
  }
}
export async function splice(segments, dest, fps, signal, media = new Map()) {
  requireProfile(segments.length > 0 && !segments.some((a) => a.audio))
  for (const { file } of segments) if (!media.has(file)) media.set(file, await metadata(file))
  const { ftyp, moov, trak, mdia, minf, stsd, delta, timescale } = media.values().next().value
  const ranges = [],
    sizes = [],
    sync = []
  let count = 0,
    bytes = 0
  for (const s of segments) {
    const meta = media.get(s.file),
      i = Math.round(s.start * fps),
      n = Math.round(s.length * fps)
    requireProfile(
      meta.stsd.equals(stsd) &&
        meta.delta === delta &&
        meta.timescale === timescale &&
        meta.fps === fps &&
        Math.abs(i - s.start * fps) < 0.01 &&
        Math.abs(n - s.length * fps) < 0.01 &&
        meta.sync.has(i) &&
        i + n <= meta.count &&
        n > 0,
    )
    for (const frame of meta.sync) if (frame >= i && frame < i + n) sync.push(count + frame - i + 1)
    sizes.push(meta.sizes.subarray(i * 4, (i + n) * 4))
    const len = meta.offsets[i + n] - meta.offsets[i]
    ranges.push({ file: s.file, pos: meta.offsets[i], len })
    count += n
    bytes += len
    requireProfile(bytes < 4200000000 && count < 2000000 && sync.length < 50000)
  }
  const duration = Math.round((count * u(moov.mvhd, 20)) / fps)
  moov.mvhd.writeUInt32BE(duration, 24)
  trak.tkhd.writeUInt32BE(duration, 28)
  mdia.mdhd.writeUInt32BE(count * delta, 24)
  function assemble(offset) {
    const stbl = box(
      'stbl',
      stsd,
      box('stts', put(0, 1, count, delta)),
      box('stss', put(0, sync.length, ...sync)),
      box('stsc', put(0, 1, 1, count, 1)),
      box('stsz', put(0, 0, count), ...sizes),
      box('stco', put(0, 1, offset)),
    )
    const md = box('mdia', mdia.mdhd, mdia.hdlr, box('minf', minf.vmhd, minf.dinf, stbl))
    return Buffer.concat([
      ftyp,
      box('moov', moov.mvhd, box('trak', trak.tkhd, md)),
      put(bytes + 8),
      Buffer.from('mdat'),
    ])
  }
  const head = assemble(assemble(0).length),
    buf = Buffer.allocUnsafe(Math.min(4 * 1024 * 1024, bytes))
  const output = await fs.open(dest, 'wx')
  try {
    await output.writeFile(head)
    for (const { file, pos, len } of ranges) {
      const src = await fs.open(file, 'r')
      try {
        for (let i = 0; i < len; i += buf.length) {
          signal?.throwIfAborted()
          const part = buf.subarray(0, Math.min(buf.length, len - i))
          await read(src, part, pos + i)
          await output.writeFile(part)
        }
      } finally {
        await src.close()
      }
    }
    requireProfile((await output.stat()).size === head.length + bytes)
  } finally {
    await output.close()
  }
  return { frames: count, bytes: bytes + head.length }
}
