import { useEffect } from 'react'
import { serveGameMic } from '@/lib/game-mic'

/** The page of the hidden window that records for Engclaw World. It shows nothing. */
export function GameMicPage() {
  useEffect(() => serveGameMic(window.engclaw.game3d), [])
  return null
}
