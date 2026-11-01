import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactElement } from 'react'
import { LimiteErro } from './LimiteErro'
// renderToStaticMarkup não aciona limites de erro: no servidor o React propaga a
// exceção. Então o contrato do limite é exercitado direto na instância.
describe('LimiteErro', () => {
  it('entrega o conteúdo enquanto não há falha', () => {
    const limite = new LimiteErro({ children: <p>conteúdo da tela</p> })
    expect(renderToStaticMarkup(limite.render() as ReactElement)).toContain('conteúdo da tela')
  })
  it('troca a tela branca por um aviso com caminho de volta quando o render falha', () => {
    const limite = new LimiteErro({ children: <p>conteúdo da tela</p> })
    limite.state = LimiteErro.getDerivedStateFromError()
    const html = renderToStaticMarkup(limite.render() as ReactElement)
    expect(limite.state.falhou).toBe(true)
    expect(html).not.toContain('conteúdo da tela')
    expect(html).toContain('role="alert"')
    expect(html).toContain('Recarregar o app')
  })
})
