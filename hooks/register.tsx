import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Arquivo, Limite, Repositorio, Uso } from '../types'

const PAINEL = 'painel-projeto'
const TITULO = 'Projeto'
/** De quanto em quanto tempo o git é relido, para pegar edições feitas fora do Claude. */
const INTERVALO_GIT_MS = 15_000
/** Ferramentas que costumam mexer em arquivo: o git é relido logo depois delas. */
const FERRAMENTAS_QUE_ESCREVEM = new Set(['Edit', 'Write', 'NotebookEdit', 'Bash', 'PowerShell'])

// Troque a etiqueta quando o formato mudar: ela recusa o que uma versão anterior guardou.
const repositorio = atom({ plugin: 'painel-projeto', key: 'repositorio' } as const, null, {
  shape: 'repositorio-1',
})
const uso = atom({ plugin: 'painel-projeto', key: 'uso' } as const, null, { shape: 'uso-1' })

type Contexto = { tokens?: number; window: number; percent?: number }
type LimiteDoMotor = { kind: string; percentUsed: number; resetsAt?: string }

function montarUso(context: Contexto, rateLimits: readonly LimiteDoMotor[]): Uso {
  const limites: Limite[] = rateLimits.map(l => {
    const renova = l.resetsAt ? Date.parse(l.resetsAt) : Number.NaN
    return { tipo: l.kind, percentual: l.percentUsed, renovaEm: Number.isNaN(renova) ? null : renova }
  })
  return {
    tokens: context.tokens ?? null,
    janela: context.window,
    percentual: context.percent ?? null,
    limites,
  }
}

const ESTADO: Record<string, Arquivo['estado']> = {
  modified: 'M',
  added: 'A',
  deleted: 'D',
  untracked: '?',
  conflict: '!',
}

function nomeDaPasta(caminho: string): string {
  const partes = caminho.split(/[\\/]+/).filter(Boolean)
  return partes[partes.length - 1] ?? caminho
}

let lendoGit = false

async function lerRepositorio($: EngineInterface) {
  if (lendoGit) return
  lendoGit = true
  try {
    const cwd = await $.session.cwd()
    const copia = await $.vcs.detect({ path: cwd }).catch(() => null)
    if (copia === null) {
      await update($, repositorio, () => ({
        projeto: nomeDaPasta(cwd),
        branch: null,
        emRepositorio: false,
        arquivos: [],
      }))
      return
    }

    const raiz = copia.mainRoot ?? copia.root
    const [situacao, diferenca] = await Promise.all([
      $.vcs.status({ path: copia.root, vcs: copia.vcs }).catch(() => null),
      $.vcs
        .diff({ path: copia.root, vcs: copia.vcs, base: 'head', isStatOnly: true })
        .catch(() => null),
    ])

    const linhas = new Map<string, { adicionadas: number; removidas: number }>()
    for (const f of diferenca?.files ?? []) {
      linhas.set(f.path, { adicionadas: f.added, removidas: f.removed })
    }

    let arquivos: Arquivo[]
    if (situacao?.changes) {
      arquivos = situacao.changes.map(c => ({
        caminho: c.path,
        estado: ESTADO[c.state] ?? 'M',
        adicionadas: linhas.get(c.path)?.adicionadas ?? 0,
        removidas: linhas.get(c.path)?.removidas ?? 0,
      }))
    } else {
      arquivos = (diferenca?.files ?? []).map(f => ({
        caminho: f.path,
        estado: f.isUntracked ? '?' : 'M',
        adicionadas: f.added,
        removidas: f.removed,
      }))
    }
    arquivos.sort((a, b) => a.caminho.localeCompare(b.caminho))

    await update($, repositorio, () => ({
      projeto: nomeDaPasta(raiz),
      branch: copia.branch,
      emRepositorio: true,
      arquivos,
    }))
  } finally {
    lendoGit = false
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const resultado = await next(e)

    await $.command.register({
      name: 'painel',
      description: 'Abre o painel do projeto (branch, contexto, limites e arquivos modificados)',
    })
    void $.ui.open({ id: PAINEL, title: TITULO })

    const atual = await $.session.usage().catch(() => null)
    if (atual) await update($, uso, () => montarUso(atual.context, atual.rateLimits))
    await lerRepositorio($).catch(() => undefined)

    $.clock.every(INTERVALO_GIT_MS, () => {
      void lerRepositorio($).catch(() => undefined)
    })

    return resultado
  })

  on('command.run', { command: 'painel' }, async $ => {
    await $.ui.open({ id: PAINEL, title: TITULO })
    await lerRepositorio($).catch(() => undefined)
    return { text: 'Painel do projeto aberto.' }
  })

  // Contexto e limites chegam empurrados pelo motor a cada turno e a cada ponto que um limite anda.
  on('session.measure', async ($, e, next) => {
    await update($, uso, () => montarUso(e.context, e.rateLimits))
    return next(e)
  })

  on('tool.call', async ($, e, next) => {
    const resultado = await next(e)
    if (FERRAMENTAS_QUE_ESCREVEM.has(e.tool)) await lerRepositorio($).catch(() => undefined)
    return resultado
  }).catch(($, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    const resultado = await next(e)
    await lerRepositorio($).catch(() => undefined)
    return resultado
  })

  on('ui.render', { component: 'Pane', requestId: PAINEL }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const repo = await read($, repositorio)
    const medida = await read($, uso)
    const agora = await $.clock.now()

    const largura = Math.max(16, e.props.bodyColumns ?? e.viewport?.columns ?? 40)
    const larguraBarra = Math.max(8, Math.min(30, largura - 7))
    const linhasTotais = e.viewport?.rows ?? 30

    const cinco = medida?.limites.find(l => l.tipo === 'five_hour')
    const sete = medida?.limites.find(l => l.tipo === 'seven_day')
    const outros = medida?.limites.filter(l => l.tipo !== 'five_hour' && l.tipo !== 'seven_day') ?? []

    // Cabeçalho, contexto e limites ocupam ~16 linhas; o resto fica para os arquivos.
    const arquivos = repo?.arquivos ?? []
    const vagas = Math.max(3, linhasTotais - 17 - outros.length * 3)
    const visiveis = arquivos.slice(0, vagas)
    const escondidos = arquivos.length - visiveis.length

    const Secao = (props: { titulo: string }) => (
      <Text bold color="claude">
        {props.titulo}
      </Text>
    )

    const Barra = (props: { percentual: number | null }) => {
      const p = props.percentual
      if (p === null) return <Text dimColor>{'░'.repeat(larguraBarra)} —</Text>
      const cheio = Math.round((Math.min(100, Math.max(0, p)) / 100) * larguraBarra)
      return (
        <Text>
          <Text color={corDoPercentual(p)}>{'█'.repeat(cheio)}</Text>
          <Text dimColor>{'░'.repeat(larguraBarra - cheio)}</Text>
          <Text bold color={corDoPercentual(p)}>
            {' '}
            {formatarPercentual(p)}
          </Text>
        </Text>
      )
    }

    const BlocoLimite = (props: { titulo: string; limite: Limite | undefined }) => (
      <Box flexDirection="column" marginTop={1}>
        <Secao titulo={props.titulo} />
        {props.limite ? (
          <>
            <Barra percentual={props.limite.percentual} />
            <Text dimColor>
              {props.limite.renovaEm === null
                ? 'renovação não informada'
                : `renova ${formatarRenovacao(props.limite.renovaEm, agora)}`}
            </Text>
          </>
        ) : (
          <Text dimColor>sem leitura (aparece após a 1ª resposta; só em assinatura)</Text>
        )}
      </Box>
    )

    return (
      <Box flexDirection="column">
        <Secao titulo="Projeto" />
        <Text bold wrap="truncate-end">
          {repo?.projeto ?? '…'}
        </Text>
        <Text wrap="truncate-end">
          <Text dimColor>branch </Text>
          <Text color="suggestion">
            {repo === null ? '…' : repo.emRepositorio ? (repo.branch ?? '(HEAD destacado)') : '(fora do git)'}
          </Text>
        </Text>

        <Box flexDirection="column" marginTop={1}>
          <Secao titulo="Janela de contexto" />
          <Barra percentual={medida?.percentual ?? null} />
          <Text dimColor>
            {medida
              ? `${medida.tokens === null ? '—' : formatarTokens(medida.tokens)} de ${formatarTokens(medida.janela)} tokens`
              : 'aguardando a 1ª resposta'}
          </Text>
        </Box>

        <BlocoLimite titulo="Limite de 5 horas" limite={cinco} />
        <BlocoLimite titulo="Limite de 7 dias" limite={sete} />
        {outros.map(l => (
          <BlocoLimite titulo={`Limite ${l.tipo}`} limite={l} />
        ))}

        <Box flexDirection="column" marginTop={1}>
          <Secao titulo={`Arquivos modificados (${arquivos.length})`} />
          {repo !== null && !repo.emRepositorio && <Text dimColor>a pasta não está num repositório</Text>}
          {repo?.emRepositorio && arquivos.length === 0 && <Text dimColor>nada alterado</Text>}
          {visiveis.map(a => (
            <Text wrap="truncate-start">
              <Text color={corDoEstado(a.estado)}>{a.estado} </Text>
              <Text>{a.caminho}</Text>
              {a.adicionadas > 0 && <Text color="diffAdded"> +{a.adicionadas}</Text>}
              {a.removidas > 0 && <Text color="diffRemoved"> −{a.removidas}</Text>}
            </Text>
          ))}
          {escondidos > 0 && <Text dimColor>… e mais {escondidos}</Text>}
        </Box>
      </Box>
    )
  })
}

function corDoPercentual(p: number): string {
  if (p >= 90) return 'error'
  if (p >= 70) return 'warning'
  return 'success'
}

function corDoEstado(estado: Arquivo['estado']): string {
  switch (estado) {
    case 'A':
      return 'diffAdded'
    case 'D':
      return 'diffRemoved'
    case '?':
      return 'inactive'
    case '!':
      return 'error'
    default:
      return 'warning'
  }
}

function formatarPercentual(p: number): string {
  return `${Number.isInteger(p) ? p : p.toFixed(1)}%`
}

function formatarTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1)}M`
  if (n >= 1_000) return `${Math.round(n / 1_000)}k`
  return String(n)
}

function formatarRenovacao(quando: number, agora: number): string {
  const minutos = Math.max(0, Math.round((quando - agora) / 60_000))
  if (minutos < 1) return 'agora'
  if (minutos < 60) return `em ${minutos} min`
  const horas = Math.floor(minutos / 60)
  if (horas < 24) {
    const resto = minutos % 60
    return `em ${horas}h${resto > 0 ? String(resto).padStart(2, '0') : ''}`
  }
  const dias = Math.floor(horas / 24)
  const restoH = horas % 24
  return `em ${dias}d${restoH > 0 ? ` ${restoH}h` : ''}`
}
