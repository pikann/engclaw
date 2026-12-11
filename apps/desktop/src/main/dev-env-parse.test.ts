import { describe, expect, it } from 'vitest'
import { parseDevEnv } from './dev-env-parse'

describe('parseDevEnv', () => {
  it('reads ENGCLAW_ values, quoted or not, and ignores comments and blanks', () => {
    const env = parseDevEnv(
      [
        '# staging',
        '',
        'ENGCLAW_CLIENT_ID=abc123',
        'export ENGCLAW_USER_POOL_ID="ap-southeast-1_x"',
        "ENGCLAW_AUTH_BASE='https://auth.example.test'",
        'ENGCLAW_API_BASE = https://api.example.test/v1   # the API',
      ].join('\r\n'),
    )
    expect(env).toEqual({
      ENGCLAW_CLIENT_ID: 'abc123',
      ENGCLAW_USER_POOL_ID: 'ap-southeast-1_x',
      ENGCLAW_AUTH_BASE: 'https://auth.example.test',
      ENGCLAW_API_BASE: 'https://api.example.test/v1',
    })
  })

  it('treats an empty value as not set', () => {
    expect(parseDevEnv('ENGCLAW_CLIENT_ID=\nENGCLAW_API_BASE=""')).toEqual({})
  })

  it('takes nothing but ENGCLAW_ names', () => {
    expect(parseDevEnv('PATH=/evil\nNODE_OPTIONS=--inspect\nENGCLAW_X=1\nXENGCLAW_Y=2')).toEqual({
      ENGCLAW_X: '1',
    })
  })
})
