// The source excerpt never crosses a selected trim, even at non-unit playback speed.
export function reviewWindow(asset, clip, at) {
  if (!asset?.audio || !(asset.duration > 0)) return null
  const cut = clip?.asset === asset.id ? clip : null
  const lo = cut?.in ?? 0
  const hi = Math.min(asset.duration, cut ? lo + cut.length * cut.speed : asset.duration)
  const length = Math.min(12, hi - lo)
  if (!(length > 0)) return null
  const center = cut ? lo + (at - cut.at) * cut.speed : lo
  const start = Math.min(hi - length, Math.max(lo, center - length / 2))
  return {
    source: asset.id,
    start,
    length,
    clip: cut?.id,
    timelineStart: cut ? cut.at + (start - lo) / cut.speed : null,
    speed: cut?.speed ?? 1,
  }
}
