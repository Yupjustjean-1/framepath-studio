export const themes = ['classic-orange', 'paper-editorial', 'sketch-notes', 'bold-geometry']
export const cards = [
  {
    id: 'bar-chart-grow',
    seconds: 6.0,
    fields: {
      title: 'Audience growth',
      subtitle: 'Weekly views',
      labels: 'Mon,Tue,Wed,Thu,Fri',
      values: '45,72,58,91,85',
    },
  },
  {
    id: 'number-counter',
    seconds: 5.0,
    fields: {
      title: 'Total views',
      targetValue: 1285000,
      prefix: '',
      suffix: '',
      note: 'Across all channels',
    },
  },
  {
    id: 'line-chart-draw',
    seconds: 7.0,
    fields: {
      title: 'Watch time',
      subtitle: 'Hours per day',
      labels: 'Mon,Tue,Wed,Thu,Fri',
      values: '15,23,21,36,48',
    },
  },
  {
    id: 'metric-pulse',
    seconds: 6.0,
    fields: {
      headline: 'New followers',
      value: 286,
      unit: '',
      note: 'This week',
    },
  },
  {
    id: 'big-number-card',
    seconds: 5.0,
    fields: {
      eyebrow: 'Playback speed',
      prefix: '',
      value: 3.2,
      unit: '×',
      caption: 'Preview a new cut',
    },
  },
  {
    id: 'before-after-stat',
    seconds: 5.5,
    fields: {
      label: 'Render time',
      beforeLabel: 'Before',
      beforeValue: 12,
      afterLabel: 'After',
      afterValue: 3,
      unit: 'min',
      conclusion: 'More time for ideas',
    },
  },
  {
    id: 'horizontal-bar-compare',
    seconds: 5.5,
    fields: {
      title: 'Retention',
      itemA: 'Cut A',
      valueA: 42,
      itemB: 'Cut B',
      valueB: 86,
      unit: '%',
      caption: 'First 10 seconds',
    },
  },
  {
    id: 'top-rank-list',
    seconds: 5.5,
    fields: {
      title: 'Top sources',
      rank1: 'Search',
      value1: 48,
      rank2: 'Shares',
      value2: 31,
      rank3: 'Feed',
      value3: 21,
      unit: '%',
      caption: 'Last seven days',
    },
  },
  {
    id: 'turning-point-line',
    seconds: 6.0,
    fields: {
      title: 'A change of pace',
      subtitle: 'Watch time',
      pointLabel: 'New intro',
      caption: 'A stronger opening',
    },
  },
  {
    id: 'source-citation-card',
    seconds: 5.0,
    fields: {
      source: 'Weekly report',
      date: 'Week 01',
      claim: 'Completion rate',
      value: 68,
      unit: '%',
      note: 'Sample data',
    },
  },
  {
    id: 'stat-duel',
    seconds: 5.0,
    fields: {
      leftLabel: 'Cut A',
      leftValue: 92,
      leftUnit: '%',
      rightLabel: 'Cut B',
      rightValue: 90,
      rightUnit: '%',
      operator: '>',
      verdict: 'Completion rate',
    },
  },
  {
    id: 'status-split',
    seconds: 5.0,
    fields: {
      leftTitle: 'Draft',
      leftTag: 'Review',
      rightTitle: 'Final',
      rightTag: 'Ready',
      connector: 'to',
    },
  },
  {
    id: 'number-impact',
    seconds: 5.0,
    fields: {
      hero: '01',
      label: 'Keyframes',
      value: 100,
      unit: '',
      caption: 'One smooth move',
    },
  },
  {
    id: 'concept-spotlight',
    seconds: 5.0,
    fields: {
      label: 'Focus',
      term: 'Blocking',
      definition: 'Plan the action in space',
      note: 'Before rolling',
    },
  },
  {
    id: 'three-step-flow',
    seconds: 6.0,
    fields: {
      title: 'From idea to film',
      step1: 'Plan',
      desc1: 'Sketch the shot',
      step2: 'Block',
      desc2: 'Place the camera',
      step3: 'Edit',
      desc3: 'Find the rhythm',
    },
  },
  {
    id: 'myth-fact-swap',
    seconds: 5.5,
    fields: {
      mythLabel: 'Myth',
      myth: 'More cuts',
      factLabel: 'Fact',
      fact: 'Better timing',
      caption: 'Let the moment breathe',
    },
  },
  {
    id: 'key-point-marker',
    seconds: 4.5,
    fields: {
      kicker: 'Remember',
      point: 'Cut on action',
      source: 'Editing notes',
    },
  },
  {
    id: 'checklist-pop',
    seconds: 5.0,
    fields: {
      title: 'Ready to publish',
      item1: 'Check framing',
      item2: 'Mix audio',
      item3: 'Export the film',
    },
  },
  {
    id: 'timeline-scan',
    seconds: 5.5,
    fields: {
      title: 'Production',
      time1: '01',
      label1: 'Scout',
      time2: '02',
      label2: 'Shoot',
      time3: '03',
      label3: 'Edit',
    },
  },
  {
    id: 'cause-chain',
    seconds: 5.5,
    fields: {
      title: 'A clear path',
      cause: 'Idea',
      mechanism: 'Camera',
      result: 'Film',
    },
  },
  {
    id: 'compact-number-callout',
    seconds: 3.2,
    fields: {
      eyebrow: 'Milestone',
      context: 'Plays',
      value: 1000,
      unit: '',
      note: 'First week',
      position: 'left',
    },
  },
  {
    id: 'mode-choice-compare',
    seconds: 3.6,
    fields: {
      title: 'Choose your cut',
      leftTitle: 'Wide',
      leftDetail: 'Show the scene',
      rightTitle: 'Close',
      rightDetail: 'Show emotion',
      connector: 'or',
    },
  },
  {
    id: 'iteration-loop',
    seconds: 4.2,
    fields: {
      title: 'The edit loop',
      step1: 'Plan',
      step2: 'Shoot',
      step3: 'Edit',
      step4: 'Review',
      takeaway: 'One more pass',
    },
  },
  {
    id: 'keyword-blast',
    seconds: 5.0,
    fields: {
      kicker: 'On set',
      keyword: 'Action',
      subtitle: 'Take one',
      note: 'Scene 01',
    },
  },
  {
    id: 'chapter-title',
    seconds: 4.5,
    fields: {
      sectionNumber: '01',
      title: 'First light',
      subtitle: 'A new perspective',
      note: 'Chapter one',
    },
  },
  {
    id: 'donut-progress',
    seconds: 5.5,
    fields: {
      title: 'Progress',
      value: 68,
      unit: '%',
      desc: 'Scenes finished',
      note: 'Production',
    },
  },
  {
    id: 'quote-card',
    seconds: 5.0,
    fields: {
      kicker: 'On rhythm',
      quote: 'Let the moment breathe.',
      author: 'Editing notes',
      note: 'Take 01',
    },
  },
]

export function soundSamples(events, seconds) {
  // One stereo signal for both audition and export. A larger gesture gets a lower note.
  const samples = new Int16Array(Math.ceil(48000 * seconds) * 2)
  let last = -1
  for (const e of events) {
    if (e.at < 0 || e.at - last < 0.105 || e.at >= seconds) continue
    last = e.at
    const offset = Math.round(e.at * 48000)
    const base = 290 + 720 * (1 - Math.min(1, e.width / 1100))
    const pan = Math.min(1, Math.max(0, e.x / 1920))
    for (let i = 0; i < 5000 && 2 * (i + offset) < samples.length; i++) {
      const t = i / 48000
      const envelope = Math.min(1, i / 70) * Math.exp(-t * 55) * (1 - i / 5000)
      const v =
        4900 *
        envelope *
        (Math.sin(2 * Math.PI * base * t * (1.2 - 2 * t)) + 0.23 * Math.sin(3 * Math.PI * base * t))
      samples[2 * (i + offset)] += v * Math.sqrt(1 - pan)
      samples[2 * (i + offset) + 1] += v * Math.sqrt(pan)
    }
  }
  return samples
}

export function cardSize(card, ratio) {
  const portrait = ratio === '9:16' && ['chapter-title', 'donut-progress'].includes(card.id)
  return {
    portrait,
    width: portrait ? 1080 : 1920,
    height: portrait ? 1920 : 1080,
    seconds: card.seconds + (portrait ? 0.5 : 0),
  }
}

export function motionDraft(op) {
  const card = cards.find((c) => c.id === op.template)
  if (!card) throw Error('Choose a known motion template')
  const fields = {}
  for (const [k, v] of Object.entries(op.fields || {})) {
    if (!Object.hasOwn(card.fields, k) || typeof v !== typeof card.fields[k] || String(v).length > 120)
      throw Error('Incorrect motion field ' + k)
    fields[k] = v
  }
  return { template: card.id, fields, theme: themes.includes(op.theme) ? op.theme : themes[0] }
}
