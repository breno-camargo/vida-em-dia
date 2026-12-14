import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { Painel } from './Painel'
// Descoberta verificada no Chrome headless: o React não emite o atributo
// autofocus, ele chama focus() no commit — e nesse momento o <dialog> ainda está
// fechado (display:none), então o foco não vai a lugar nenhum e o painel assume
// o foco. Por isso o pedido de foco inicial é explícito. Estes testes prendem as
// duas pontas do contrato, que nenhum teste de unidade consegue observar no DOM.
describe('Painel', () => {
  // renderToStaticMarkup EMITE autofocus; quem não emite é o renderizador de
  // cliente. Então a ausência do atributo no navegador não é observável aqui — foi
  // conferida no Chrome headless — e este teste só prende o atributo explícito.
  it('repassa data-foco-inicial ao DOM', () => {
    const html = renderToStaticMarkup(<Painel titulo="Prova" fechar={() => {}}><input autoFocus data-foco-inicial /></Painel>)
    expect(html).toContain('data-foco-inicial')
  })
  it('procura o foco inicial por data-foco-inicial, não por [autofocus]', () => {
    const fonte = readFileSync(new URL('./Painel.tsx', import.meta.url), 'utf8')
    expect(fonte).toContain("querySelector<HTMLElement>('[data-foco-inicial]')")
    expect(fonte).not.toContain("'[autofocus]'")
  })
  it('devolve o foco a quem abriu o painel ao desmontar', () => {
    const fonte = readFileSync(new URL('./Painel.tsx', import.meta.url), 'utf8')
    // As etapas de remoção do <dialog> não devolvem o foco; só as de close.
    expect(fonte).toContain('dialogo?.close()')
    expect(fonte).toContain('anterior?.isConnected')
  })
  // O preventDefault() do evento cancel do <dialog> só é honrado pelo Chrome
  // enquanto houver ativação do usuário. Sem ela o diálogo fecha por baixo do
  // React, que segue montado, e o painel vira uma tela em branco sem saída —
  // alcançável desde que fechar() passou a poder recusar fechar (confirmação de
  // descarte). Tratar o Esc no keydown impede o pedido de fechamento de nascer.
  it('trata o Esc no keydown, não só no cancel do dialogo', () => {
    const fonte = readFileSync(new URL('./Painel.tsx', import.meta.url), 'utf8')
    expect(fonte).toMatch(/onKeyDown=\{e => \{ if \(e\.key !== 'Escape'/)
    expect(fonte).toContain('e.stopPropagation()')
    // O onCancel continua, para os outros pedidos de fechamento (voltar do Android).
    expect(fonte).toContain('onCancel={e => { e.preventDefault(); pedirFechamento() }}')
  })
  it('a alça de arraste é decoração, fora da ordem de tabulação', () => {
    const html = renderToStaticMarkup(<Painel titulo="Prova" fechar={() => {}}><p>conteúdo</p></Painel>)
    expect(html).toContain('<div class="alca-painel" aria-hidden="true">')
  })
  // Painéis cujo campo monta junto com o diálogo precisam do atributo: sem ele o
  // foco fica no diálogo e quem digita precisa tabular antes de escrever.
  it.each([
    ['src/hooks/useConfirmacao.tsx', 'autoFocus data-foco-inicial'],
    ['src/telas/ModoTreino.tsx', 'autoFocus data-foco-inicial'],
    ['src/componentes/EditorRefeicao.tsx', 'autoFocus data-foco-inicial'],
  ])('%s marca o foco inicial do painel', (arquivo, trecho) => {
    expect(readFileSync(new URL('../../' + arquivo, import.meta.url), 'utf8')).toContain(trecho)
  })
})
