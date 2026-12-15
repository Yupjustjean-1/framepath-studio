import { clamp, end } from './model.js'

// Contiguous pieces of one source share a decoder, even when the cut changes
// the crop, mix, or grade. Gaps, overlaps and source jumps get separate players.
export function playbackRuns(clips) {
  const keys = new Map()
  const previous = new Map()
  for (const c of [...clips].sort((a, b) => a.at - b.at)) {
    const prev = previous.get(c.track)
    const contiguous =
      prev &&
      c.asset &&
      c.asset === prev.asset &&
      c.at === end(prev) &&
      Math.abs(prev.in + prev.length * prev.speed - c.in) < 0.0002
    keys.set(c.id, contiguous ? keys.get(prev.id) : c.id)
    previous.set(c.track, c)
  }
  return keys
}

// Only the leading media element drives playback. Let the decoder finish a
// pending seek before advancing. Empty space and stills use elapsed time.
export function playbackTime(leader, cursor, elapsed) {
  if (!leader || leader.video.error) return cursor + Math.max(0, elapsed)
  const { clip, video } = leader
  if (video.ended) return end(clip)
  if (video.seeking || video.readyState < 2) return cursor
  const time = clip.at + (video.currentTime - clip.in) / clip.speed
  return clamp(time, cursor, end(clip))
}

export function shouldSeek(video, target, speed, running, leader, started, now) {
  const drift = Math.abs(video.currentTime - target)
  if (!running) return drift > 0.008
  if (leader || video.seeking || video.readyState < 2 || video.ended) return false
  return now - started > 500 && drift > 0.14 * speed
}
