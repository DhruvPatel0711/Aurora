// Generates from scene.schema.json, in src/engine/schema/: types.generated.ts, and check.generated.js
// (the schema already compiled by Ajv, so neither the page nor the scene checker does it at start-up).
// Run: npm run schema:types. A test fails if a committed file is out of date.
import Ajv2020 from 'ajv/dist/2020.js'
import standalone from 'ajv/dist/standalone/index.js'
import { compile } from 'json-schema-to-typescript'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'engine', 'schema')

export async function generate() {
  const schema = JSON.parse(readFileSync(join(dir, 'scene.schema.json'), 'utf8'))
  return compile(schema, 'Scene', {
    bannerComment:
      '/* Generated from scene.schema.json by scripts/gen-types.mjs. Do not edit; run npm run schema:types. */',
    unreachableDefinitions: true,
    ignoreMinAndMaxItems: true,
    additionalProperties: false,
    format: false,
    style: { singleQuote: true, semi: false, printWidth: 100 },
  })
}

export async function generateCheck() {
  const { build } = await import('esbuild') // here, because it cannot load inside a jsdom test
  const schema = JSON.parse(readFileSync(join(dir, 'scene.schema.json'), 'utf8'))
  const ajv = new Ajv2020({ allErrors: true, discriminator: true, strict: true, strictTypes: false, code: { source: true, esm: true } })
  // bundled, because Ajv's output still asks for its small helpers with require()
  const out = await build({
    stdin: { contents: standalone.default(ajv, ajv.compile(schema)), resolveDir: dir },
    bundle: true, write: false, format: 'esm', target: 'es2022', minifyWhitespace: true, minifySyntax: true, charset: 'utf8', legalComments: 'none',
  })
  return `/* eslint-disable */\n/* Generated from scene.schema.json by scripts/gen-types.mjs. Do not edit; run npm run schema:types. */\n${out.outputFiles[0].text}`
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(join(dir, 'types.generated.ts'), await generate())
  writeFileSync(join(dir, 'check.generated.js'), await generateCheck())
  console.log('wrote types.generated.ts and check.generated.js in src/engine/schema')
}
