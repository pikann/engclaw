import { useTranslation } from 'react-i18next'
import { HomeLauncher, type LauncherNotice } from '@/components/home/home-launcher'
import { AppShell, layoutOf } from '@/components/screens/shell'

export type LauncherState =
  'ready' | 'missing' | 'update' | 'downloading' | 'offline' | 'noProvider' | 'mandarin'

const SAMPLE_NOTICES: Partial<Record<LauncherState, LauncherNotice>> = {
  offline: { kind: 'offline' },
  downloading: { kind: 'downloading', percent: 62 },
  missing: { kind: 'missing', downloadBytes: 1_499_365_493 },
  update: { kind: 'update', downloadBytes: 235_348_275, freedBytes: 1_588_319_135 },
}

/** Gallery wrapper: the proposed Home inside the static shell, one state per frame. */
export function HomeLauncherScreen({
  width,
  state,
  dir,
}: {
  width: number
  state: LauncherState
  dir: 'ltr' | 'rtl'
}) {
  const { t } = useTranslation()
  const mandarin = state === 'mandarin'
  const notice = SAMPLE_NOTICES[state] ?? null
  return (
    <AppShell
      layout={layoutOf(width)}
      active="home"
      hidden={mandarin ? ['sounds', 'game'] : []}
      title={t('screens.shell.home')}
      modelsPercent={state === 'downloading' ? 62 : null}
      modelsMissing={state === 'missing'}
      modelsOutdated={state === 'update'}
      provider={state === 'noProvider' ? null : 'gpt-5-mini'}
    >
      {/* Only the new content mirrors: the shell gets right-to-left support in ENGC-141. */}
      <div dir={dir} className="h-full overflow-auto p-6" data-testid="launcher-scroll">
        <HomeLauncher
          data={{
            learning: mandarin ? 'zh' : 'en',
            notice,
            offline: state === 'offline',
            noProvider: state === 'noProvider',
          }}
        />
      </div>
    </AppShell>
  )
}
