import { useEffect } from 'react'
import { serveLocalApiMic } from '@/lib/local-api-mic'

/** The page of the hidden window that records for the Local API. It shows nothing. */
export function LocalApiMicPage() {
  useEffect(() => serveLocalApiMic(window.engclaw.localApi), [])
  return null
}
