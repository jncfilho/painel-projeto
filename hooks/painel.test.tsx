import { expect, test } from 'claude-code/testing'
import type { On, SessionUsage } from 'claude-code'

const PAINEL = {
  plugin: 'painel-projeto',
  component: 'Pane',
  requestId: 'painel-projeto',
  props: {
    title: 'Projeto',
    isFocused: false,
    bodyColumns: 40,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 30 },
    view: {},
  },
} as const

const AGORA = Date.parse('2026-12-10T12:00:00Z')

const USO_PADRAO: SessionUsage = {
  startedAt: AGORA,
  context: { tokens: 84_000, window: 200_000, percent: 42 },
  rateLimits: [
    { kind: 'five_hour', percentUsed: 23.5, resetsAt: '2026-12-10T14:10:00Z' },
    { kind: 'seven_day', percentUsed: 91, resetsAt: '2026-12-13T16:00:00Z' },
  ],
}

function motorFicticio(
  on: On,
  uso: SessionUsage = USO_PADRAO,
) {
  on('command.register', () => ({ value: { command: 'painel' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('clock.now', () => ({ value: AGORA }))
  on('clock.every', () => ({ value: undefined }))
  on('session.cwd', () => ({ value: '/projetos/meu-app' }))
  on('session.usage', () => ({ value: uso }))
  on('vcs.detect', () => ({
    vcs: 'git',
    root: '/projetos/meu-app',
    mainRoot: null,
    revision: 'abc123',
    branch: 'feature/painel',
    defaultBranch: 'main',
    remote: null,
  }))
  on('vcs.status', () => ({
    changes: [
      { path: 'src/app.ts', state: 'modified' },
      { path: 'src/novo.ts', state: 'untracked' },
    ],
    unpublished: 0,
  }))
  on('vcs.diff', () => ({
    base: 'HEAD',
    files: [
      {
        path: 'src/app.ts',
        renamedFrom: null,
        added: 5,
        removed: 2,
        isBinary: false,
        isUntracked: false,
      },
    ],
  }))
}

test('o painel mostra projeto, branch, contexto, limites e arquivos', async ($, on) => {
  motorFicticio(on)
  await $.session.start({ cwd: '/projetos/meu-app', surface: 'terminal', isInteractive: true })

  for (const surface of ['terminal', 'desktop', 'vscode'] as const) {
    const ui = await $.ui.mount({ ...PAINEL, surface })

    expect((await ui.find({ type: 'Text', text: /^meu-app$/ }))?.text).toBe('meu-app')
    expect(await ui.find({ type: 'Text', text: /feature\/painel/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /84k de 200k tokens/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /23\.5%/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /renova em 2h10/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /91%/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /renova em 3d 4h/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Arquivos modificados \(2\)/ })).toBeDefined()
    expect((await ui.find({ type: 'Text', text: /src\/app\.ts/ }))?.text).toBe('M src/app.ts +5 −2')
    expect((await ui.find({ type: 'Text', text: /src\/novo\.ts/ }))?.text).toBe('? src/novo.ts')
    await ui.unmount()
  }
})

test('sem leitura de limite, o painel diz por quê', async ($, on) => {
  motorFicticio(on, { startedAt: AGORA, context: { window: 200_000 }, rateLimits: [] })
  await $.session.start({ cwd: '/projetos/meu-app', surface: 'terminal', isInteractive: true })

  const ui = await $.ui.mount({ ...PAINEL, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /sem leitura/ })).toBeDefined()
  await ui.unmount()
})
