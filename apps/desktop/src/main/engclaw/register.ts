import { app, net, safeStorage, shell } from 'electron'
import { join } from 'node:path'
import { IPC } from '@engclaw/ipc-contract'
import { handle } from '../ipc'
import { isEngclawAuthUrl } from '../security-policy'
import { CognitoClient } from './cognito'
import { isLocale, localeDir } from '@engclaw/i18n'
import { mainLanguage, t } from '../i18n'
import type { CallbackKind, CallbackText } from './callback-page'
import { loadCloudConfig } from './config'
import { EngclawAccountService } from './service'
import { EngclawSessionStore } from './token-store'

/** `basic_text` on Linux means the "encryption" key sits in the clear, so it does not count. */
const secureAvailable = (): boolean =>
  safeStorage.isEncryptionAvailable() &&
  !(process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')

/** Registers the `engclaw:*` channels; returns the service so "delete all data" and the API client can use it. */
export function registerEngclawHandlers(): EngclawAccountService {
  const config = loadCloudConfig(process.env)
  const store = new EngclawSessionStore(join(app.getPath('userData'), 'engclaw-session.json'), {
    available: secureAvailable,
    encrypt: (plain) => safeStorage.encryptString(plain),
    decrypt: (blob) => safeStorage.decryptString(blob),
  })
  const pageText = (): CallbackText => {
    const lang = mainLanguage()
    const pair = (kind: CallbackKind) => ({
      title: t(`signInPage.${kind}.title`),
      body: t(`signInPage.${kind}.body`),
    })
    return {
      lang,
      dir: isLocale(lang) ? localeDir(lang) : 'ltr',
      signedIn: pair('signedIn'),
      notFinished: pair('notFinished'),
      failed: pair('failed'),
    }
  }
  const fetchFn = (url: string, init: RequestInit) => net.fetch(url, init)
  const service = new EngclawAccountService({
    config,
    store,
    cognito: config ? new CognitoClient(config, fetchFn) : undefined,
    fetch: fetchFn,
    pageText,
    openExternal: async (url) => {
      if (!config || !isEngclawAuthUrl(url, config.authBase)) throw new Error('refused URL')
      await shell.openExternal(url)
    },
  })
  handle(IPC.engclawStatus, () => service.status())
  handle(IPC.engclawSignIn, () => service.signIn())
  handle(IPC.engclawCancelSignIn, () => service.cancelSignIn())
  handle(IPC.engclawSignOut, () => service.signOut())
  handle(IPC.engclawRefresh, () => service.refresh())
  handle(IPC.engclawSignInPassword, ({ email, password }) =>
    service.signInPassword(email, password),
  )
  handle(IPC.engclawSignUp, ({ email, password }) => service.signUp(email, password))
  handle(IPC.engclawConfirmSignUp, ({ email, code, password }) =>
    service.confirmSignUp(email, code, password),
  )
  handle(IPC.engclawResendCode, ({ email }) => service.resendCode(email))
  handle(IPC.engclawForgotPassword, ({ email }) => service.forgotPassword(email))
  handle(IPC.engclawResetPassword, ({ email, code, password }) =>
    service.resetPassword(email, code, password),
  )
  return service
}
