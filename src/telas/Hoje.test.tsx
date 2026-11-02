import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, test, vi } from 'vitest'
import { criarRegistro } from '../dados/repositorio'
import { dataMedida } from '../dados/medidas'

// Sem jsdom o useLiveQuery não resolve na renderização estática: a consulta é
// respondida aqui pelo nome da tabela que ela pede. Os cartões vizinhos são
// substituídos por vazios para o teste falar só do cartão de alimentação.
const { dados } = vi.hoisted(() => ({ dados: {} as Record<string, unknown> }))
vi.mock('dexie-react-hooks', () => ({
  useLiveQuery: (consulta: () => unknown, _deps?: unknown[], inicial?: unknown) => {
    const fonte = String(consulta)
    for (const tabela of Object.keys(dados)) if (fonte.includes(tabela)) return dados[tabela]
    return inicial
  },
}))
vi.mock('../componentes/AguaHoje', () => ({ AguaHoje: () => null }))
vi.mock('../componentes/AtividadeHoje', () => ({ AtividadeHoje: () => null }))
vi.mock('../componentes/LembreteBackup', () => ({ LembreteBackup: () => null }))
vi.mock('../componentes/LembreteMedidas', () => ({ LembreteMedidas: () => null }))
vi.mock('../componentes/ContaConfiguracoes', () => ({ BotaoSincronizar: () => null }))

const { Hoje } = await import('./Hoje')

describe('Hoje (cartão de alimentação)', () => {
  test('mostra as calorias do dia com as mesmas casas decimais da tela Comida', () => {
    // 151,2 kcal é o resultado de 63 g a partir de um rótulo de 50 g.
    dados.refeicoes_dia = [{ ...criarRegistro(), data: dataMedida(), refeicao: 'Lanche', horario: '12:00', descricao: 'Pão sintético', precisao: 'exato' as const, quantidade_g: 63, kcal: 151.2 }]
    const html = renderToStaticMarkup(<Hoje abrir={() => {}} registrarMedida={() => {}} abrirBackup={() => {}} abrirConta={() => {}} configurarAgua={() => {}} />)
    expect(html).toContain('<strong>151 <small>kcal</small></strong>')
    expect(html).not.toContain('151,2')
  })
})
