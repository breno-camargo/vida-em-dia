import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { SelecionarDistancia } from './SelecionarDistancia'
// Fechar o painel apagava a distância registrada, porque o único caminho para
// "sem valor" era o próprio fechamento. Agora o descarte é um botão explícito e
// fechar não altera nada.
describe('SelecionarDistancia', () => {
  const html = renderToStaticMarkup(<SelecionarDistancia valor={5} fechar={() => {}} confirmar={() => {}} />)
  it('oferece um caminho explícito para deixar sem informar', () => {
    expect(html).toContain('Deixar sem informar')
  })
  it('dá papel ao grupo do alternador, para o aria-label não ser descartado', () => {
    expect(html).toContain('<div class="alternador-seletor" role="group" aria-label="Modo de seleção">')
  })
  it('todos os botões do painel declaram type, para não darem submit dentro de um form', () => {
    const botoes = html.match(/<button[^>]*>/g) ?? []
    expect(botoes.length).toBeGreaterThan(4)
    expect(botoes.filter(b => !b.includes('type="button"') && !b.includes('type="submit"'))).toEqual([])
  })
})
