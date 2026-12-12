import type { EngclawErrorCode } from '@engclaw/ipc-contract'
import type { EngclawCloudConfig } from './config'
import { refusedAddressOf, type FetchLike, type Tokens } from './login-flow'
import { srpSignature, srpStart, srpTimestamp } from './srp'

/** The Cognito calls that need no AWS credentials: the app's public client id is the only identity. */
export type CognitoResult<T> = { ok: true; value: T } | { ok: false; code: EngclawErrorCode }

export interface CognitoApi {
  signInWithPassword(email: string, password: string): Promise<CognitoResult<Tokens>>
  signUp(email: string, password: string): Promise<CognitoResult<null>>
  confirmSignUp(email: string, code: string): Promise<CognitoResult<null>>
  resendCode(email: string): Promise<CognitoResult<null>>
  forgotPassword(email: string): Promise<CognitoResult<null>>
  resetPassword(email: string, code: string, password: string): Promise<CognitoResult<null>>
}

/** Maps a Cognito error (`__type` and message) to a code the form can word; nothing here is shown raw. */
export function errorCodeOf(type: string, message: string): EngclawErrorCode {
  const name = type.split('#').pop() ?? type
  switch (name) {
    case 'UsernameExistsException':
      return 'ACCOUNT_EXISTS'
    case 'UserNotConfirmedException':
      return 'UNCONFIRMED'
    case 'InvalidPasswordException':
      return 'WEAK_PASSWORD'
    case 'CodeMismatchException':
      return 'CODE_WRONG'
    case 'ExpiredCodeException':
      return 'CODE_EXPIRED'
    case 'TooManyRequestsException':
    case 'LimitExceededException':
    case 'TooManyFailedAttemptsException':
      return 'TOO_MANY'
    case 'InvalidParameterException':
      return 'INVALID_INPUT'
    case 'UserLambdaValidationException':
      return (
        refusedAddressOf(message) ??
        (/continue with google/i.test(message) ? 'USE_GOOGLE' : 'DENIED')
      )
    case 'NotAuthorizedException':
      return /attempts exceeded/i.test(message) ? 'TOO_MANY' : 'BAD_CREDENTIALS'
    case 'UserNotFoundException':
      return 'BAD_CREDENTIALS'
    default:
      return 'SERVER'
  }
}

export class CognitoClient implements CognitoApi {
  private readonly endpoint: string
  private readonly poolName: string

  constructor(
    private readonly config: EngclawCloudConfig & { userPoolId: string },
    private readonly fetchFn: FetchLike,
    private readonly now: () => Date = () => new Date(),
  ) {
    const [region, name] = config.userPoolId.split('_')
    this.endpoint = `https://cognito-idp.${region}.amazonaws.com/`
    this.poolName = name ?? ''
  }

  private async call(
    target: string,
    body: Record<string, unknown>,
  ): Promise<CognitoResult<Record<string, unknown>>> {
    let res: Response
    try {
      res = await this.fetchFn(this.endpoint, {
        method: 'POST',
        headers: {
          'content-type': 'application/x-amz-json-1.1',
          'x-amz-target': `AWSCognitoIdentityProviderService.${target}`,
        },
        body: JSON.stringify({ ClientId: this.config.clientId, ...body }),
        signal: AbortSignal.timeout(20_000),
      })
    } catch {
      return { ok: false, code: 'NETWORK' }
    }
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>
    if (res.ok) return { ok: true, value: json }
    const type = typeof json['__type'] === 'string' ? json['__type'] : ''
    const message = typeof json['message'] === 'string' ? json['message'] : ''
    return { ok: false, code: res.status >= 500 ? 'SERVER' : errorCodeOf(type, message) }
  }

  async signInWithPassword(email: string, password: string): Promise<CognitoResult<Tokens>> {
    const start = srpStart()
    const first = await this.call('InitiateAuth', {
      AuthFlow: 'USER_SRP_AUTH',
      AuthParameters: { USERNAME: email, SRP_A: start.srpA },
    })
    if (!first.ok) return first
    const p = first.value['ChallengeParameters'] as Record<string, string> | undefined
    if (first.value['ChallengeName'] !== 'PASSWORD_VERIFIER' || !p)
      return { ok: false, code: 'SERVER' }
    const timestamp = srpTimestamp(this.now())
    const userIdForSrp = p['USER_ID_FOR_SRP'] ?? email
    const signature = srpSignature(start, {
      poolName: this.poolName,
      userIdForSrp,
      password,
      srpB: p['SRP_B'] ?? '',
      salt: p['SALT'] ?? '',
      secretBlock: p['SECRET_BLOCK'] ?? '',
      timestamp,
    })
    if (!signature) return { ok: false, code: 'SERVER' }
    const second = await this.call('RespondToAuthChallenge', {
      ChallengeName: 'PASSWORD_VERIFIER',
      ChallengeResponses: {
        USERNAME: userIdForSrp,
        PASSWORD_CLAIM_SECRET_BLOCK: p['SECRET_BLOCK'] ?? '',
        PASSWORD_CLAIM_SIGNATURE: signature,
        TIMESTAMP: timestamp,
      },
    })
    if (!second.ok) return second
    const auth = second.value['AuthenticationResult'] as Record<string, unknown> | undefined
    // A further challenge (a required MFA or new password) is not offered by this pool.
    if (!auth) return { ok: false, code: 'SERVER' }
    const idToken = auth['IdToken']
    const refreshToken = auth['RefreshToken']
    const expiresIn = auth['ExpiresIn']
    if (typeof idToken !== 'string' || typeof refreshToken !== 'string')
      return { ok: false, code: 'SERVER' }
    return {
      ok: true,
      value: { idToken, refreshToken, expiresIn: typeof expiresIn === 'number' ? expiresIn : 3600 },
    }
  }

  private async plain(target: string, body: Record<string, unknown>): Promise<CognitoResult<null>> {
    const res = await this.call(target, body)
    return res.ok ? { ok: true, value: null } : res
  }

  signUp(email: string, password: string): Promise<CognitoResult<null>> {
    return this.plain('SignUp', {
      Username: email,
      Password: password,
      UserAttributes: [{ Name: 'email', Value: email }],
    })
  }
  confirmSignUp(email: string, code: string): Promise<CognitoResult<null>> {
    return this.plain('ConfirmSignUp', { Username: email, ConfirmationCode: code })
  }
  resendCode(email: string): Promise<CognitoResult<null>> {
    return this.plain('ResendConfirmationCode', { Username: email })
  }
  forgotPassword(email: string): Promise<CognitoResult<null>> {
    return this.plain('ForgotPassword', { Username: email })
  }
  resetPassword(email: string, code: string, password: string): Promise<CognitoResult<null>> {
    return this.plain('ConfirmForgotPassword', {
      Username: email,
      ConfirmationCode: code,
      Password: password,
    })
  }
}
