import { expect, test } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { EditorFicha } from './EditorFicha'
import type { Exercicio, Ficha, FichaExercicio } from '../dados/modelos'

const base = { id: 'x', user_id: null, criado_em: '2026-11-01T10:00:00Z', atualizado_em: '2026-11-01T10:00:00Z', apagado_em: null }
const exercicios: Exercicio[] = ['Supino reto', 'Remada curvada'].map((nome, i) => ({ ...base, id: `e${i}`, nome, tipo: 'forca', grupo_muscular: 'Peito', equipamento: '', descanso_padrao_segundos: 90, modo_carga: 'total', peso_barra: 20, nota_fixa: '', como_fazer: '', musculos: '', origem: 'manual' }))
const ficha: Ficha = { ...base, id: 'f1', nome: 'A · Peito', ordem: 0 }
const itens: FichaExercicio[] = exercicios.map((ex, i) => ({ ...base, id: `i${i}`, ficha_id: 'f1', exercicio_id: ex.id, ordem: i, series_planejadas: 3, descanso_segundos: 90 }))

const html = () => renderToStaticMarkup(<EditorFicha ficha={ficha} iniciais={itens} exercicios={exercicios} fechar={() => {}} />)

test('a reordenação tem região live para anunciar a nova posição', () => {
  // Sem esta região, Subir/Descer/Retirar mudavam a ordem sem nenhum aviso: a
  // única pista era o número visível no cabeçalho do item.
  expect(html()).toContain('<p role="status" class="sr-only">')
})

test('os controles de ordem ficam num contêiner identificável, de onde o foco é recuperado', () => {
  const marcacao = html()
  // O efeito de foco procura os botões dentro de .acoes do item movido, porque o
  // botão acionado fica disabled nos extremos e o foco cairia no <body>.
  const caixas = marcacao.match(/<div class="acoes">.*?<\/div>/g) ?? []
  expect(caixas).toHaveLength(2)
  expect(caixas[0]).toContain('disabled="" aria-label="Mover exercício para cima"')
  expect(caixas[1]).toContain('disabled="" aria-label="Mover exercício para baixo"')
  for (const caixa of caixas) expect(caixa).toContain('Retirar')
})
