import { afterEach, expect, it, vi } from 'vitest'
import { builtInInsteadOfBluetooth } from './devices'

const input = (deviceId: string, label: string) => ({ kind: 'audioinput', deviceId, label })
const withDevices = (...devices: ReturnType<typeof input>[]) =>
  vi.stubGlobal('navigator', { mediaDevices: { enumerateDevices: async () => devices } })

const builtIn = input('mac', 'MacBook Air Microphone (Built-in)')
const airpods = input('pods', 'AirPods Pro (Bluetooth)')

afterEach(() => vi.unstubAllGlobals())

it('records from the built-in mic when the default is Bluetooth', async () => {
  withDevices(input('default', 'Default - AirPods Pro (Bluetooth)'), airpods, builtIn)
  expect(await builtInInsteadOfBluetooth()).toBe('mac')
})

it('keeps the default when it is not Bluetooth', async () => {
  withDevices(input('default', 'Default - USB Mic'), airpods, builtIn)
  expect(await builtInInsteadOfBluetooth()).toBeUndefined()
})

it('keeps the Bluetooth mic when there is no built-in one', async () => {
  withDevices(input('default', 'Default - AirPods Pro (Bluetooth)'), airpods)
  expect(await builtInInsteadOfBluetooth()).toBeUndefined()
})
