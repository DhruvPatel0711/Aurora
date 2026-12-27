// Not part of the app build (scripts/ is outside tsconfig): checks the committed generated
// files match what the generator would write now.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { generate } from './gen-types.mjs'

test('the generated types are up to date with the schema', async () => {
  const onDisk = readFileSync(join(__dirname, '../src/engine/schema/types.generated.ts'), 'utf8')
  expect(onDisk).toBe(await generate())
})

test('the compiled schema check is up to date with the schema', () => {
  const onDisk = readFileSync(join(__dirname, '../src/engine/schema/check.generated.js'), 'utf8').replaceAll('\r\n', '\n') // Windows checkouts
  // its own process: esbuild refuses to run beside jsdom
  const now = execFileSync(process.execPath, ['--input-type=module', '-e', "process.stdout.write(await (await import('./scripts/gen-types.mjs')).generateCheck())"], { cwd: join(__dirname, '..'), encoding: 'utf8' })
  expect(onDisk === now).toBe(true) // no 250 KB diff when it is not
})
