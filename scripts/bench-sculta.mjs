import { build } from 'vite'
import { chromium } from 'playwright'
import { resolve } from 'node:path'
import fs from 'node:fs'
const dst = resolve('.local/sculta-benchmark')
await build({
  configFile: false,
  logLevel: 'error',
  build: {
    outDir: dst,
    emptyOutDir: false,
    lib: {
      entry: resolve('src/world.ts'),
      name: 'StageTest',
      formats: ['iife'],
      fileName: () => 'teststage.js',
    },
  },
})
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const p = await browser.newPage()
  await p.addScriptTag({ path: resolve(dst, 'teststage.js') })
  const sc = JSON.parse(fs.readFileSync('src/midnight.json'))
  const r = await p.evaluate((sc) => {
    const canvas = document.createElement('canvas')
    const renderer = StageTest.renderer(canvas)
    renderer.setSize(640, 360)
    const gl = renderer.getContext()
    const scratch = new Uint8Array(4)
    const results = []
    for (const old of [true, false, false, true, true, false, false, true]) {
      const actors = sc.actors
        .flatMap((a) =>
          a.shape === 'arcade' && old
            ? [-2, 0, 2].map((x) => ({
                ...a,
                shape: 'arch',
                scale: [0.72, 1.1, 0.76],
                pos: [x, 0, a.pos[2]],
              }))
            : [a],
        )
        .map((a, i) => ({ keys: [], rotation: [0, 0, 0], visible: true, scale: [1, 1, 1], ...a, id: '' + i }))
      const start = performance.now()
      const w = StageTest.world({ ...sc, actors })
      const setup = performance.now() - start
      const loop = (n) => {
        for (let i = 0; i < n; i++) {
          w.apply((i * 4) / n)
          renderer.render(w.scene, w.camera)
          gl.readPixels(10, 10, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, scratch)
        }
      }
      loop(3)
      const t = performance.now()
      loop(96)
      results.push([
        old ? 'arch' : 'arcade',
        performance.now() - t,
        setup,
        renderer.info.render.triangles,
        renderer.info.render.calls,
      ])
      w.dispose()
    }
    renderer.dispose()
    return results
  }, sc)
  for (const kind of ['arch', 'arcade']) {
    const rows = r.filter((row) => row[0] === kind)
    console.log(kind, '96 frames at 640x360, times in ms')
    console.table(rows.map(([, elapsed, setup, triangles, calls]) => ({ elapsed, setup, triangles, calls })))
  }
} finally {
  await browser.close()
}
