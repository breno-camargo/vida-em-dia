import { expect, test } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { Descanso } from './Descanso'

const emCurso = () => renderToStaticMarkup(<Descanso fim={new Date(Date.now() + 90000).toISOString()} alterar={() => {}} />)

test('o descanso em curso oferece saída por teclado e um lugar para anunciar o fim', () => {
  const html = emCurso()
  // Com fechamentoLivre o onCancel do <dialog> chama fechar, que aqui equivale a
  // pular o descanso: antes o Esc era cancelado e não havia botão de fechar.
  expect(html).toContain('aria-label="Fechar painel"')
  expect(html).toContain('Pular descanso e continuar')
  expect(html).toContain('role="status"')
  // O painel é modal de propósito: a tela de treino continua bloqueada.
  expect(html).toContain('painel-centralizado')
})

test('a região de aviso continua montada quando não há descanso, para anunciar o término', () => {
  const html = renderToStaticMarkup(<Descanso fim={null} alterar={() => {}} />)
  expect(html).toContain('role="status"')
  expect(html).not.toContain('painel-modal')
})

test('o cronômetro não fica em região live, para não ser reanunciado a cada segundo', () => {
  const html = emCurso()
  const live = html.match(/<[^>]*(role="status"|aria-live)[^>]*>[^<]*/g) ?? []
  expect(live).toHaveLength(1)
  expect(live[0]).not.toMatch(/\d:\d\d/)
})
