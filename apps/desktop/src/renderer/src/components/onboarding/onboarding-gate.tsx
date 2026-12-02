import { useEffect, useState, type ReactNode } from 'react'
import { Navigate } from 'react-router'

/** Sends the app to first-run setup while it is unfinished. */
export function OnboardingGate({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<boolean | null>(null)
  useEffect(() => {
    let live = true
    void window.engclaw.app
      .getSettings()
      .then((s) => live && setPending(s.onboarding !== null && !s.onboarding.done))
      // Setup must never stand between the user and the app.
      .catch(() => live && setPending(false))
    return () => {
      live = false
    }
  }, [])
  if (pending === null) return null
  return pending ? <Navigate to="/setup" replace /> : children
}
