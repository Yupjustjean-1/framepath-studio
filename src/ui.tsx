import { memo, useState, useEffect, useRef } from 'react'
import {
  Upload,
  Music2,
  X,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Maximize2,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import { useStudio, fmt } from './api'
import { duration, end } from '../shared/model'
import type { Media } from './types'
export const ratios = ['16:9', '9:16', '1:1', '4:5', '2.39:1']
export const accept = 'video/*,audio/*,image/png,image/jpeg,image/webp'
export function Import({ children, append = false, reference = false, cls = '' }: any) {
  const s = useStudio(),
    ref = useRef<HTMLInputElement>(null)
  return (
    <>
      <button className={cls} onClick={() => ref.current?.click()}>
        {children || (
          <>
            <Upload /> Import
          </>
        )}
      </button>
      <input
        hidden
        ref={ref}
        type="file"
        multiple
        accept={reference ? 'image/*' : accept}
        onChange={(e) => {
          s.upload(Array.from(e.target.files || []), append, 'Import', reference)
          e.target.value = ''
        }}
      />
    </>
  )
}
export function Button({ icon: I, label, click, disabled, active, cls = '', children }: any) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={click}
      disabled={disabled}
      className={cls + (!children ? ' iconBtn' : '') + (active ? ' active' : '')}
    >
      {I && <I />}
      {children}
    </button>
  )
}
export function Field({
  value,
  onChange,
  cls = '',
  min,
  max,
  step = 1,
  type = 'number',
  label,
  placeholder,
  disabled,
}: any) {
  const [text, set] = useState(String(value ?? ''))
  useEffect(() => set(String(value ?? '')), [value])
  return (
    <input
      title={label}
      placeholder={placeholder}
      disabled={disabled}
      aria-label={label}
      type={type}
      value={text}
      step={step}
      min={min}
      max={max}
      className={cls}
      onChange={(e) => set(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
      }}
      onBlur={() => {
        if (text === String(value)) return
        if (!text.trim()) {
          set(String(value))
          return
        }
        const val =
          type === 'number' ? Math.min(max ?? Infinity, Math.max(min ?? -Infinity, Number(text))) : text
        set(String(val))
        onChange(val)
      }}
    />
  )
}
export function Range({ value, min, max, step = 0.01, onChange, label, unit = '', live = false }: any) {
  const [v, set] = useState(value)
  useEffect(() => set(value), [value])
  return (
    <label className="range">
      <span>{label}</span>
      <input
        aria-label={label}
        type="range"
        min={min}
        max={max}
        step={step}
        value={v}
        onChange={(e) => {
          set(+e.target.value)
          if (live) onChange(+e.target.value)
        }}
        onPointerUp={(e) => {
          if (!live) onChange(+e.currentTarget.value)
        }}
        onKeyUp={(e) => {
          if (!live) onChange(+e.currentTarget.value)
        }}
      />
      <output>
        {Math.round(v * 100) / 100}
        {unit}
      </output>
    </label>
  )
}
export function Color({ value, change, label = 'Color' }: any) {
  const [v, set] = useState(value)
  useEffect(() => set(value), [value])
  return (
    <label className="row between">
      {label}
      <input
        type="color"
        value={v}
        onChange={(e) => set(e.target.value)}
        onBlur={() => {
          if (v !== value) change(v)
        }}
      />
    </label>
  )
}
export function Thumb({ a }: { a: Media }) {
  return a.kind === 'audio' ? (
    <div className="audioThumb">
      <Music2 />
      <Wave a={a} />
    </div>
  ) : (
    <img draggable={false} src={a.thumb} alt="" />
  )
}
export const Wave = memo(function Wave({
  a,
  start = 0,
  length = 1,
}: {
  a: Media
  start?: number
  length?: number
}) {
  const bins = a.wave,
    offset = Math.floor(start * bins.length),
    w = Math.ceil(length * bins.length)
  return (
    <svg className="wave" viewBox={'0 0 ' + (w || 1) + ' 100'} preserveAspectRatio="none">
      <path
        stroke="currentColor"
        strokeWidth=".77"
        d={bins
          .slice(offset, offset + w)
          .map((v, i) => 'M' + i + ' ' + (50 - v / 2) + 'v' + v)
          .join(' ')}
      />
    </svg>
  )
})
export function Transport({ stage = false, fullscreen }: any) {
  const { p, st, t, setSt, seek, playing, stagePlay, setStagePlay, toggle } = useStudio()
  const at = stage ? st : t,
    len = stage ? p.scene.duration : duration(p),
    live = stage ? stagePlay : playing
  const step = (x: number) => {
    if (stage) {
      setStagePlay(false)
      setSt(Math.min(len, Math.max(0, x)))
    } else seek(x)
  }
  const points = stage ? p.scene.keys.map((k) => k.t) : p.clips.flatMap((c) => [c.at, end(c)])
  return (
    <div className="transport">
      <span className="tc">
        {fmt(at, p.fps)} <span>/ {fmt(len, p.fps)}</span>
      </span>
      <div className="row tight">
        <Button
          icon={SkipBack}
          label="Previous edit"
          click={() => step(Math.max(0, ...points.filter((n) => n < at - 0.01)))}
        />
        <Button icon={ChevronLeft} label="Previous frame" click={() => step(at - 1 / p.fps)} />
        <Button
          icon={live ? Pause : Play}
          label={live ? 'Pause' : 'Play'}
          cls="play"
          click={toggle}
          disabled={!len}
        />
        <Button icon={ChevronRight} label="Next frame" click={() => step(at + 1 / p.fps)} />
        <Button
          icon={SkipForward}
          label="Next edit"
          click={() => step(Math.min(len, ...points.filter((n) => n > at + 0.01)))}
        />
      </div>
      <div className="row right">
        <span className="muted mono">{p.fps} fps</span>
        <Button icon={Maximize2} label="Fullscreen" click={fullscreen} />
      </div>
    </div>
  )
}
export function Modal({ title, children, close, wide = false }: any) {
  const { setModal } = useStudio()
  const dismiss = close || (() => setModal(null))
  return (
    <div
      className="veil"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) dismiss()
      }}
    >
      <section role="dialog" aria-label={title} className={'dialog ' + (wide ? 'wide' : '')}>
        <div className="bar">
          <h2>{title}</h2>
          <Button label="Close" icon={X} click={dismiss} />
        </div>
        <div className="body">{children}</div>
      </section>
    </div>
  )
}
