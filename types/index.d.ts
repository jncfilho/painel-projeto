/** Um arquivo alterado no repositório, comparado com o que está no HEAD. */
export type Arquivo = {
  caminho: string
  /** M modificado, A novo, D removido, ? fora do git, ! em conflito. */
  estado: 'M' | 'A' | 'D' | '?' | '!'
  adicionadas: number
  removidas: number
}

/** O que o painel sabe do repositório onde a sessão roda. */
export type Repositorio = {
  projeto: string
  /** Nulo fora de um repositório ou com HEAD destacado. */
  branch: string | null
  emRepositorio: boolean
  arquivos: Arquivo[]
}

export type Limite = {
  /** `five_hour`, `seven_day` ou outro que a conta informe. */
  tipo: string
  percentual: number
  /** Milissegundos desde a época; nulo quando a API não informa. */
  renovaEm: number | null
}

/** Janela de contexto e limites de uso, como a linha de status os tem. */
export type Uso = {
  tokens: number | null
  janela: number
  percentual: number | null
  limites: Limite[]
}

declare module 'claude-code' {
  interface PluginState {
    'painel-projeto': {
      repositorio: Shaped<Repositorio | null>
      uso: Shaped<Uso | null>
    }
  }
}
