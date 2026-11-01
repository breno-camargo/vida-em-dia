import { describe, expect, test } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { EscolherOpcao } from './EscolherOpcao'
import { SelecionarData } from './SelecionarData'
import { SelecionarValores } from './SelecionarValores'
import { SelecionarDescanso } from './SelecionarDescanso'
import { EditorExercicio } from './EditorExercicio'
import { EditorFicha } from './EditorFicha'
import { EditorMedida } from './EditorMedida'
import { EditorAtividade } from './EditorAtividade'
import { EditorCardio } from './EditorCardio'
import type { CardioSessao, Exercicio, Ficha, FichaExercicio, MedidaCorporal } from '../dados/modelos'

const base = { id: 'x', user_id: null, criado_em: '2026-11-01T10:00:00Z', atualizado_em: '2026-11-01T10:00:00Z', apagado_em: null }
const exercicio: Exercicio = { ...base, id: 'e1', nome: 'Supino reto', tipo: 'forca', grupo_muscular: 'Peito', equipamento: 'barra', descanso_padrao_segundos: 90, modo_carga: 'total', peso_barra: 20, nota_fixa: '', como_fazer: '', musculos: '', origem: 'manual' }
const ficha: Ficha = { ...base, id: 'f1', nome: 'A · Peito', ordem: 0 }
const item: FichaExercicio = { ...base, id: 'i1', ficha_id: 'f1', exercicio_id: 'e1', ordem: 0, series_planejadas: 3, descanso_segundos: 90 }
const sessao: CardioSessao = { ...base, id: 'c1', data: '2026-11-01', tipo: 'corrida', duracao_minutos: 30, observacao: '' }
const medida: MedidaCorporal = { ...base, id: 'm1', data: '2026-11-01', peso: 70 }

const semTipo = (html: string) => html.match(/<button(?![^>]*\stype=)[^>]*>/g) ?? []
const submits = (html: string) => html.match(/<button[^>]*type="submit"[^>]*>/g) ?? []

// Nenhum destes painéis está dentro de um <form> hoje, mas SelecionarDescanso e
// SelecionarSeries já são renderizados dentro do formulário de EditorExercicio e
// EditorFicha: basta reposicionar um painel para que um botão sem type passe a
// enviar o formulário ao ser tocado.
describe('botões de painel não fazem submit implícito', () => {
  const painéis: [string, string][] = [
    ['EscolherOpcao', renderToStaticMarkup(<EscolherOpcao titulo="Refeição" opcoes={['Almoço', 'Jantar']} inicial={0} fechar={() => {}} confirmar={() => {}} />)],
    ['SelecionarData', renderToStaticMarkup(<SelecionarData valor="2026-11-01" fechar={() => {}} confirmar={() => {}} />)],
    ['SelecionarValores', renderToStaticMarkup(<SelecionarValores reps={8} peso={40.5} titulo="Série 1" permitirProximas fechar={() => {}} confirmar={async () => {}} />)],
    ['SelecionarDescanso', renderToStaticMarkup(<SelecionarDescanso valor={90} confirmar={async () => {}} />)],
  ]
  for (const [nome, html] of painéis) test(`${nome} declara type em todos os botões`, () => {
    expect(html).toContain('<button')
    expect(semTipo(html)).toEqual([])
    expect(submits(html)).toEqual([])
  })
})

// Nos editores o único submit legítimo é o Salvar do cabeçalho, ligado ao
// formulário por form=; qualquer outro botão sem type enviaria o formulário.
describe('editores mantêm um único botão de submit', () => {
  const editores: [string, string][] = [
    ['EditorExercicio', renderToStaticMarkup(<EditorExercicio exercicio={exercicio} fechar={() => {}} />)],
    ['EditorFicha', renderToStaticMarkup(<EditorFicha ficha={ficha} iniciais={[item, { ...item, id: 'i2' }]} exercicios={[exercicio]} fechar={() => {}} />)],
    ['EditorMedida', renderToStaticMarkup(<EditorMedida medida={medida} fechar={() => {}} />)],
    ['EditorAtividade', renderToStaticMarkup(<EditorAtividade data="2026-11-01" modo="soma" fechar={() => {}} />)],
    ['EditorCardio', renderToStaticMarkup(<EditorCardio sessao={sessao} fechar={() => {}} />)],
  ]
  for (const [nome, html] of editores) test(`${nome} não tem botão sem type`, () => {
    expect(semTipo(html)).toEqual([])
    expect(submits(html)).toHaveLength(1)
    expect(submits(html)[0]).toContain('form=')
  })
})
