export interface InputDevice {
  deviceId: string
  label: string
}

/** Labels are empty until mic permission is granted; call after a successful getUserMedia. */
export async function listInputDevices(): Promise<InputDevice[]> {
  const all = await navigator.mediaDevices.enumerateDevices()
  return all
    .filter((d) => d.kind === 'audioinput')
    .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Microphone ${i + 1}` }))
}

/**
 * Recording from a Bluetooth headset moves it into its low-quality call mode, and switching back and
 * forth between takes and playback can drop the connection. When the system default microphone is a
 * Bluetooth one, returns the built-in microphone to record from instead; otherwise undefined.
 * Chromium suffixes macOS device labels with the transport, e.g. "(Bluetooth)" and "(Built-in)".
 */
export async function builtInInsteadOfBluetooth(): Promise<string | undefined> {
  const all = await navigator.mediaDevices.enumerateDevices()
  const inputs = all.filter((d) => d.kind === 'audioinput')
  const fallback = inputs.find((d) => d.deviceId === 'default')
  if (!fallback?.label.endsWith('(Bluetooth)')) return undefined
  return inputs.find((d) => d.deviceId !== 'default' && d.label.endsWith('(Built-in)'))?.deviceId
}
