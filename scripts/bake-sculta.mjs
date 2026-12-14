// Optional offline authoring step. Requires the separate Sculta 0.4.7 CLI.
// All recipes are original Framepath sets. Never evaluate user or model text here.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const box = (x, y, z) => 'box(' + [x, z, y] + ')'
const cut = (shape, ...positions) =>
  ' | cut(' + shape + ', at=[' + positions.map(([x, y, z = 0]) => '(' + [x, z, y] + ')').join(',') + '])'
const hole = (r) => 'cyl(' + r + ',2) | rot(90,0,0)'
const bevel = ' | bevel("all",0.035)'
const span = [-2, 0, 2]
const recipes = {
  portal: box(5, 4.4, 0.48) + bevel + cut(hole(1.72), [0, 0]),
  doorway: box(4, 3.4, 0.32) + bevel + cut(box(1.6, 2.7, 1), [0, -0.5]),
  loft:
    box(6, 3.6, 0.23) +
    cut(
      box(1.22, 1.16, 1),
      ...[-2.16, -0.72, 0.72, 2.16].flatMap((x) => [
        [x, 0.88],
        [x, -0.44],
      ]),
    ),
  arcade:
    box(6.6, 4, 0.55) +
    span.map((x) => cut(hole(0.83), [x, 0.26]) + cut(box(1.66, 2.5, 1), [x, -0.96])).join(''),
  parapet:
    box(4, 1.05, 0.28) +
    bevel +
    cut(box(0.25, 0.65, 1), ...Array.from({ length: 9 }, (_, i) => [(i - 4) * 0.42, 0])),
  bleachers:
    box(4, 1.6, 3.2) +
    Array.from({ length: 7 }, (_, i) => cut(box(5, 2, 0.46), [0, 1.6 - (i + 1) * 0.2, -1.44 + i * 0.4])).join(
      '',
    ),
  roadcase:
    box(1.55, 0.98, 0.88) +
    bevel +
    cut(box(1.29, 0.65, 0.2), [0, 0, -0.5], [0, 0, 0.5]) +
    cut(box(0.26, 0.15, 0.46), [-0.84, 0.16], [0.84, 0.16]),
  plinth: 'cyl(.87,1.05) | bevel("all",0.055)' + cut('cyl(.64,.17)', [0, 0.545]),
  skylight: box(5, 0.2, 5) + cut('cyl(1.9,1)', [0, 0]),
  tunnel: box(4, 3.5, 4) + cut('cyl(1.5,6) | rot(90,0,0)', [0, 0.03]) + cut(box(3, 2, 6), [0, -0.955]),
}
const temp = mkdtempSync(join(tmpdir(), 'framepath-mesh-'))
const out = {}
try {
  for (const [name, recipe] of Object.entries(recipes)) {
    const target = join(temp, name + '.glb')
    const info = JSON.parse(
      execFileSync(
        process.env.SCULTA_BIN || 'sculta',
        ['eval', '--no-fs', '--pivot', 'base', '--json', '--out', target],
        { input: 'part = ' + recipe + '\n', timeout: 6000, encoding: 'utf8' },
      ),
    )
    const part = info.parts.part
    console.log(name, part.tris, info.elapsed_ms.toFixed(2) + 'ms', part.watertight)
    if (!part.watertight || part.degenerate_faces || !part.consistent_winding || part.tris > 4000)
      throw Error('Mesh QA failed: ' + name)
    const data = readFileSync(target),
      end = 20 + data.readUInt32LE(12)
    const gltf = JSON.parse(data.subarray(20, end))
    if (gltf.meshes.length !== 1 || gltf.asset.extras.sculta_version !== '0.4.7')
      throw Error('Use Sculta 0.4.7')
    const prim = gltf.meshes[0].primitives[0]
    function read(id, kind) {
      const a = gltf.accessors[id],
        v = gltf.bufferViews[a.bufferView]
      if (v.byteStride || a.componentType !== kind) throw Error('Unexpected accessor')
      return end + 8 + (v.byteOffset || 0) + (a.byteOffset || 0)
    }
    // Bake centered XZ, Y-up, floor origin. Rebuild hard face normals on the GPU side.
    const p = read(prim.attributes.POSITION, 5126),
      ix = read(prim.indices, 5123)
    const pts = [],
      remap = new Map(),
      indices = []
    for (let i = 0; i < part.tris * 3; i++) {
      const offset = p + 12 * data.readUInt16LE(ix + 2 * i)
      const v = [0, 4, 8].map((k) => Math.round(100000 * data.readFloatLE(offset + k)) / 100000)
      const key = v.join(',')
      if (!remap.has(key)) {
        remap.set(key, pts.length / 3)
        pts.push(...v)
      }
      indices.push(remap.get(key))
    }
    const ys = pts.filter((_, i) => i % 3 === 1)
    if (Math.min(...ys) !== 0) throw Error('Bad pivot ' + name)
    out[name] = { pts, indices }
  }
  writeFileSync(new URL('../src/setpieces.json', import.meta.url), JSON.stringify(out) + '\n')
} finally {
  rmSync(temp, { recursive: true, force: true })
}
