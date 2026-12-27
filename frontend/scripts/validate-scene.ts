// Command-line scene checker. The Python backend runs this so it applies exactly the same
// rules as the browser (one implementation, not two).
//
//   echo '{...scene json...}' | node dist-validator/validate-scene.mjs
//
// With --many, reads a JSON list of scenes and prints a list of results in the same order.
//
// Reads a scene (JSON text) from standard input and prints one JSON line:
//   { "ok": true|false, "issues": [ { code, severity, message, path, targetId?, suggestion? } ] }
// The exit code is 0 whenever the check ran, even if the scene is invalid; it is non-zero
// only if this program itself failed.
import { validateScene } from '../src/engine/validate/validate'

const chunks: Buffer[] = []
for await (const chunk of process.stdin) chunks.push(chunk as Buffer)
const text = Buffer.concat(chunks).toString('utf8')
const check = (scene: unknown) => {
  const { ok, issues } = validateScene(scene)
  return { ok, issues }
}
const result = process.argv.includes('--many') ? (JSON.parse(text) as unknown[]).map(check) : check(text)
process.stdout.write(JSON.stringify(result) + '\n')
