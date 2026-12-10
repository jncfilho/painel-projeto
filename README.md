# painel-projeto

Mod do Claude Code que abre um painel lateral, à direita do chat, com o essencial do projeto em que você está trabalhando:

- **Projeto**: nome da pasta raiz do repositório (ou da pasta, fora do git)
- **Branch** atual
- **Janela de contexto**: tokens usados sobre o tamanho da janela do modelo, com barra e percentual
- **Limite de 5 horas** e **limite de 7 dias** da assinatura, com o percentual usado e quando renovam
- **Arquivos modificados** em relação ao `HEAD`, com o estado (M, A, D, ?, !) e as linhas somadas e removidas

O painel se atualiza sozinho: contexto e limites a cada resposta do Claude; o git depois de cada edição, ao fim de cada turno e a cada 15 segundos (para pegar mudanças feitas fora do Claude).

## Instalação

No prompt de uma sessão do Claude Code no terminal:

```
/plugin install painel-projeto --marketplace jncfilho/painel-projeto
```

Responda `y` para adicionar o marketplace e escolha o escopo (o de usuário vem primeiro, com Enter).

Pelo shell:

```
claude plugin install painel-projeto --marketplace jncfilho/painel-projeto
```

No app desktop, onde `/plugin` não roda: clique em **+** ao lado da caixa do prompt, depois **Plugins**, **Add marketplace** com `jncfilho/painel-projeto` e então **Add plugin**.

## Uso

O painel abre sozinho no início da sessão. Se você o fechar, `/painel` abre de novo.

- No terminal, ele fica acoplado à direita quando a sessão está em tela cheia e o terminal tem ao menos 110 colunas (sem ter sido pedido, a partir de 144). Mais estreito, aparece acima do prompt.
- No VS Code e no app desktop, aparece como painel ao lado da conversa.

Os limites de 5 horas e 7 dias só existem em conta de assinatura (Pro/Max) e aparecem depois da primeira resposta da sessão. Com chave de API, o painel diz que não há leitura.

## Requisitos

Claude Code com suporte a mods (testado na 2.1.340).

## Desenvolvimento

```
claude plugin validate .
claude plugin test .
```

## Licença

MIT
