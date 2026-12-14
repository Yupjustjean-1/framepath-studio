import { z } from 'zod'
import { Project, Clip, Scene, Camera, Actor } from '../shared/model'
export type Doc = z.infer<typeof Project>
export type Cut = z.infer<typeof Clip>
export type Stage = z.infer<typeof Scene>
export type Key = z.infer<typeof Camera>
export type Prop = z.infer<typeof Actor>
export type V3 = [number, number, number]
export type Media = {
  id: string
  name: string
  kind: 'video' | 'audio' | 'image'
  width: number
  height: number
  duration: number
  audio: boolean
  wave: number[]
  origin: string
  src: string
  thumb: string
  sheet?: string
  transcript?: { start: number; end: number; text: string }[]
}
export type Edit = (label: string, fn: (p: Doc) => void) => void
export type Snapshot = {
  id: string
  rev: number
  doc: Doc
  assets: Media[]
  history: { rev: number; at: string; label: string }[]
  projects: { id: string; name: string }[]
  undo: boolean
  redo: boolean
}
