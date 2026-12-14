export const happyWan = (model) => /^happy[ _-]?wan$/i.test(model.trim())
export function videoOptions(d, medias) {
  const happy = d.kind === 'video' && happyWan(d.model || '')
  return {
    model: happy ? 'happy_wan' : d.model || 'auto',
    prompt: d.prompt,
    aspect_ratio: d.ratio,
    medias: happy ? medias.map((m) => ({ ...m, role: m.role + '_references' })) : medias,
    ...(d.kind === 'video' ? { duration: d.duration } : {}),
    ...(happy ? { resolution: d.resolution || '480p', generate_audio: d.sound ?? true } : {}),
    use_unlim: d.payment === 'unlimited',
  }
}
export function shotPrompt(idea, seconds, roles, scene) {
  const a = Math.round(seconds * 0.33 * 10) / 10,
    b = Math.round(seconds * 0.6 * 10) / 10
  const count = {}
  const refs = roles.map((role) => {
    const n = (count[role] = (count[role] || 0) + 1)
    const roleName = {
      video: 'camera path, screen direction and staging only. Replace proxy geometry with finished materials',
      image: 'match visible subject, light and surface details',
      audio: 'sound and rhythm',
    }[role]
    return role + ' ' + n + ' — ' + roleName + '.'
  })
  if (scene && Math.abs(scene.duration - seconds) < 0.05 && scene.keys.length) {
    const keys = scene.keys
    const cuts = keys
      .slice(1)
      .filter(
        (k, i) => k.t - keys[i].t <= 0.021 && Math.hypot(...k.pos.map((v, j) => v - keys[i].pos[j])) > 0.45,
      )
    const points = [0, ...cuts.map((k) => Math.round(k.t * 100) / 100), seconds]
    const beats = points.slice(0, -1).map((start, i) => {
      const last = points[i + 1]
      const range = keys.filter(
        (k) => k.t >= start - 0.001 && (k.t < last - 0.001 || (last === seconds && k.t === seconds)),
      )
      const k = range[0] || keys[0],
        end = range.at(-1) || k
      const delta = end.pos[1] - k.pos[1],
        tilt = end.target[1] - k.target[1]
      const move = [
        delta > 0.4 ? 'rise' : delta < -0.4 ? 'descend' : '',
        tilt > 0.4 ? 'tilt up' : tilt < -0.4 ? 'tilt down' : '',
      ].filter(Boolean)
      return (
        start +
        '–' +
        last +
        's • ' +
        (i ? 'Cut to' : 'Open at') +
        ' camera height ' +
        k.pos[1].toFixed(2) +
        ' m, ' +
        Math.round(k.fov) +
        '° field of view. Follow the reference movement' +
        (move.length ? ', ' + move.join(' and ') : '') +
        '.'
      )
    })
    return [
      idea.trim(),
      ...refs,
      'Keep the same subject, scale, wardrobe, geography and key light. Preserve the timing in the blocking video.',
      ...beats,
      'Keep all contact shadows and motion physically grounded. Hold the closing composition.',
    ].join('\n')
  }
  return [
    idea.trim(),
    ...refs,
    'Keep the same subject, scale, wardrobe, geography and key light. Three shots in ' +
      seconds +
      ' seconds with hard cuts.',
    '0–' +
      a +
      's • Wide, 32mm. Start mid-action. Push from waist height past a foreground edge to establish the subject.',
    a +
      '–' +
      b +
      's • Tight, 75mm. Track the smallest change that reveals what is happening. Let the subject react.',
    b +
      '–' +
      seconds +
      's • Reverse low angle, 24mm. Tilt up from the reaction to reveal the consequence. Hold the final composition.',
    'Use physical contact, shadows and directional sound. No extra subjects, unplanned cuts, lettering or dialogue.',
  ]
    .filter(Boolean)
    .join('\n')
}
