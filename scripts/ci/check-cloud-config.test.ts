import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const script = resolve(__dirname, 'check-cloud-config.ts')
const valid = {
  ENGCLAW_CLIENT_ID: 'abcdefghij1234567890',
  ENGCLAW_USER_POOL_ID: 'ap-southeast-1_AbC123',
}

/** Runs the release step with only the given identifiers, whatever the developer's shell has set. */
const check = (identifiers: Record<string, string>) => {
  const run = spawnSync('bun', ['--no-env-file', script], {
    env: { PATH: process.env['PATH'], ...identifiers },
    encoding: 'utf8',
  })
  return { status: run.status, output: run.stdout + run.stderr }
}

describe('release cloud config check', () => {
  it('passes with both identifiers', () => {
    expect(check(valid).status).toBe(0)
  })

  it.each(['ENGCLAW_CLIENT_ID', 'ENGCLAW_USER_POOL_ID'] as const)(
    'fails naming %s when it is missing',
    (name) => {
      // GitHub passes an unset repository variable as an empty string.
      const { status, output } = check({ ...valid, [name]: '' })
      expect(status).toBe(1)
      expect(output).toContain(`::error::${name} is not set`)
      expect(output.match(/::error::/g)).toHaveLength(1)
    },
  )

  it('names both when both are missing', () => {
    const { status, output } = check({})
    expect(status).toBe(1)
    expect(output).toContain('::error::ENGCLAW_CLIENT_ID is not set')
    expect(output).toContain('::error::ENGCLAW_USER_POOL_ID is not set')
  })

  it.each([
    ['ENGCLAW_CLIENT_ID', 'short'],
    ['ENGCLAW_CLIENT_ID', 'has-dashes-in-the-client-id'],
    ['ENGCLAW_USER_POOL_ID', 'AuthStack-UserPool'],
  ])('fails naming %s when it is %s', (name, value) => {
    const { status, output } = check({ ...valid, [name]: value })
    expect(status).toBe(1)
    expect(output).toContain(`::error::${name} has the wrong shape`)
  })
})
