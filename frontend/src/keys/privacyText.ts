// What the privacy page says. Every line is checked against the code; a line for something new goes in together with it.
// A new kind of data that leaves this computer also needs a higher PAGE in backend/app/own_keys.py, so that Aurora asks again.
export type Line = { what: string; more: string; strong?: boolean }
export type Part = { title: string; short: string; lines: Line[] }
export const PRIVACY: Part[] = [
  {
    title: 'What leaves this computer', short: 'To the company you choose, or to the shared models at Groq and Google Gemini.', lines: [
      { what: 'Your messages and quiz answers', more: 'With earlier messages of the same chat, and what the tutor knows about you from Personalization.' },
      { what: 'Passages from your files', more: 'The ones that may fit your question, and the contents of a board you ask from.' },
      { what: 'Your pictures', more: 'The ones you attach or upload, with everything that can be seen on them. Aurora cannot remove a password or a face.', strong: true },
      { what: 'What you say into the microphone', more: 'Each recording, to be written down. A password you say goes with it.', strong: true },
      { what: 'Web pages you ask about', more: 'Aurora opens them from this computer, so their sites see its address.' },
    ],
  },
  {
    title: 'When your own key does not answer', short: 'Then the shared models do, so that you still get an answer.', lines: [
      { what: 'The same question goes to Groq, Google Gemini or Ollama', more: 'This happens when your company is down, refuses, or your daily limit is reached. Ollama runs on this computer.', strong: true },
      { what: 'Without your agreement', more: 'Your own keys are not used. The shared models answer, as they do for everyone here.' },
    ],
  },
  {
    title: 'What stays here', short: 'Your chats, your files, the search in them and the reading voice.', lines: [
      { what: 'Search in your files', more: 'A model on this computer does it. It cannot be changed, because your files were prepared with it.' },
      { what: 'Uploaded audio and video', more: 'They are written down on this computer.' },
      { what: 'The natural voice', more: "It runs on this computer. The browser's own voice may use the maker of your browser." },
      { what: 'Your keys', more: 'A key goes only to the company it belongs to.' },
    ],
  },
  {
    title: 'What Aurora keeps', short: 'In the database of the computer that runs it.', lines: [
      { what: 'Your keys, encrypted', more: 'Until you remove them or delete your account. Nobody sees them again in the app, and your download leaves them out. Daily backups hold them encrypted, without what opens them.' },
      { what: 'Each call to a model', more: 'What was sent and what came back, the model, the time and the size, until you delete your account. It is in your download.' },
      { what: 'Who could read it', more: 'Other accounts cannot. Whoever runs this computer has the database and what opens the keys, so use a key of your own only where you trust them. They can also turn on a tracing service, LangSmith, which gets the questions and answers.', strong: true },
    ],
  },
]
export const RULES = 'Each company has its own rules for what it gets. On a free plan it may use it to improve its products, as Google does. OpenRouter passes it on to the company that runs the model.'
