import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, test, vi } from 'vitest'
import { criarRegistro } from '../dados/repositorio'

// Sem jsdom o useLiveQuery não resolve na renderização estática: a consulta é
// respondida aqui pelo nome da tabela que ela pede.
const { dados } = vi.hoisted(() => ({ dados: {} as Record<string, unknown> }))
vi.mock('dexie-react-hooks', () => ({
  useLiveQuery: (consulta: () => unknown, _deps?: unknown[], inicial?: unknown) => {
    const fonte = String(consulta)
    for (const tabela of Object.keys(dados)) if (fonte.includes(tabela)) return dados[tabela]
    return inicial
  },
}))

const { EditorRefeicao } = await import('./EditorRefeicao')

const alimento = (indice: number) => ({ ...criarRegistro(), nome: `Alimento ${String(indice).padStart(2, '0')}`, porcao: '50 g', base_quantidade_g: 50, vezes_usado: indice - 1, kcal: 100 })

describe('EditorRefeicao (lista de alimentos)', () => {
  test('mostra os mais usados entre os 12 primeiros, em ordem de uso', () => {
    // Cadastro em ordem crescente de nome e de uso: sem ordenar, os 12 primeiros
    // seriam justamente os menos usados (Alimento 01 a Alimento 12).
    dados.alimentos_favoritos = Array.from({ length: 14 }, (_, i) => alimento(i + 1))
    const html = renderToStaticMarkup(<EditorRefeicao data="2026-10-25" fechar={() => {}} cadastrar={() => {}} />)
    const resultados = html.slice(html.indexOf('class="comida-resultados"'))
    const nomes = [...resultados.matchAll(/comida-resultado"><span><strong>([^<]+)</g)].map(m => m[1])
    expect(nomes).toEqual(['Alimento 14', 'Alimento 13', 'Alimento 12', 'Alimento 11', 'Alimento 10', 'Alimento 09', 'Alimento 08', 'Alimento 07', 'Alimento 06', 'Alimento 05', 'Alimento 04', 'Alimento 03'])
  })
})
