// Builds showcase/aurora-showcase.html: the component showcase with its styles and fonts inside, so it opens by itself.
import { build } from 'esbuild'
import { readFileSync, writeFileSync } from 'node:fs'

const out = await build({
  entryPoints: ['showcase/main.tsx'],
  bundle: true,
  minify: true,
  write: false,
  outdir: 'showcase',
  format: 'iife',
  target: 'es2022',
  jsx: 'automatic',
  loader: { '.woff2': 'dataurl' },
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'warning',
})
const file = (ext) => out.outputFiles.find((f) => f.path.endsWith(ext)).text
const js = file('.js').replaceAll('</script', '<\\/script')
const html = readFileSync('showcase/index.html', 'utf8')
  .replace('<!--style-->', () => `<style>${file('.css')}</style>`)
  .replace('<script type="module" src="./main.tsx"></script>', () => `<script>${js}</script>`)
writeFileSync('showcase/aurora-showcase.html', html)
console.log(`showcase/aurora-showcase.html ${(html.length / 1024).toFixed(0)} KB`)
