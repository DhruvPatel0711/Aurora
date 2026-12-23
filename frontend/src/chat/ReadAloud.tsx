import { useState } from 'react'
import { spokenText } from './spoken'
import { Button } from '../ui/Button'

const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined'

/** Reads one answer aloud with the browser's own voice; nothing is spoken until pressed. */
export function ReadAloud({ text }: { text: string }) {
  const [speaking, setSpeaking] = useState(false)
  if (!canSpeak()) return null
  const toggle = () => {
    speechSynthesis.cancel()
    if (speaking) return setSpeaking(false)
    const u = new SpeechSynthesisUtterance(spokenText(text))
    u.onend = u.onerror = () => setSpeaking(false)
    setSpeaking(true)
    speechSynthesis.speak(u)
  }
  return (
    <Button variant="link" size="sm" onClick={toggle} aria-pressed={speaking}>
      {speaking ? 'Stop reading' : 'Read aloud'}
    </Button>
  )
}
