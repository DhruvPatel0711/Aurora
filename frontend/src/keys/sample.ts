import type { KeysState } from './api'

/** Made-up state for the tests and the showcase. */
export const KEYS: KeysState = {
  page: 1,
  agreed: true,
  companies: [
    { name: 'Groq', rules: 'https://console.groq.com/docs/your-data', speech: true },
    { name: 'Google Gemini', rules: 'https://ai.google.dev/gemini-api/terms', speech: false },
    { name: 'OpenAI', rules: 'https://developers.openai.com/api/docs/guides/your-data', speech: true },
  ],
  keys: [
    { id: 'g', name: 'Google Gemini', company: 'Google Gemini', host: 'generativelanguage.googleapis.com', day_limit: 100, used: 12, readable: true },
    { id: 'v', name: 'Voice', company: 'Groq', host: 'api.groq.com', day_limit: 20, used: 20, readable: true },
    { id: 'x', name: 'A company with quite a long name', company: null, host: 'models.a-company-with-a-long-name.example.com', day_limit: null, used: 1204, readable: false },
  ],
  choices: { answers: { key_id: 'g', model: 'gemini-3.5-flash' }, speech: { key_id: 'v', model: 'whisper-large-v3-turbo' } },
  tested: {
    answers: { Groq: 'openai/gpt-oss-120b', 'Google Gemini': 'gemini-3.5-flash' },
    visuals: { Groq: 'openai/gpt-oss-120b', 'Google Gemini': 'gemini-3.5-flash' },
    helpers: { Groq: 'openai/gpt-oss-20b', 'Google Gemini': 'gemini-3.5-flash' },
    pictures: { 'Google Gemini': 'gemini-3.5-flash' },
    speech: { Groq: 'whisper-large-v3-turbo' },
  },
}
