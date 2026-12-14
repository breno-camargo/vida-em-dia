import { expect, test } from 'vitest'
import { criarRegistro } from '../dados/repositorio'
import type { Exercicio, SerieTreino, Treino } from '../dados/modelos'
import { resumoHistorico, repeticoesCorporais } from './resumoHistorico'
import { volumeSeries } from './treino'
import { efetivas, sessoesExercicio, resumosTreinos, exerciciosComHistorico, treinosDaSemana, normalizarBusca, type HistoricoEvolucao } from './evolucao'
import { inicioSemana } from '../dados/atividade'

// Cópia literal da montagem que vivia em src/telas/Evolucao.tsx:25-39 (map dos
// treinos chamando sessoesExercicio por exercício) e do filtro de busca e da
// lista "Por exercício" que rodavam a cada render. É a referência da
// equivalência: a correção só pode trocar o custo, nunca a saída.
function resumosAntigos(historico: HistoricoEvolucao) {
  return historico.treinos.map(t => {
    const series = historico.series.filter(s => s.treino_id === t.id && s.concluida_em)
    const contadas = efetivas(series)
    const aquecimentos = series.length - contadas.length
    const ids = [...new Set(series.map(s => s.exercicio_id))]
    const recordes = ids.flatMap(id => sessoesExercicio(historico.treinos, historico.series, id).find(s => s.treino.id === t.id)?.recordes ?? [])
    const grupos = [...new Set(ids.map(id => historico.exercicios.find(e => e.id === id)?.grupo_muscular).filter((g): g is string => !!g))]
    return { treino: t, dados: { repeticoesCorporais: repeticoesCorporais(series), volume: volumeSeries(series), exercicios: ids.length, series: contadas.length, recordes: recordes.length, grupos }, aquecimentos, series, resumo: resumoHistorico(series) }
  }).sort((a, b) => b.treino.inicio.localeCompare(a.treino.inicio))
}
function buscaAntiga(historico: HistoricoEvolucao, r: ReturnType<typeof resumosAntigos>[number]) {
  return `${r.treino.titulo} ${r.treino.data} ${new Date(`${r.treino.data}T12:00:00`).toLocaleDateString('pt-BR')} ${r.series.map(s => historico.exercicios.find(e => e.id === s.exercicio_id)?.nome).join(' ')}`.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}
function disponiveisAntigos(historico: HistoricoEvolucao) {
  return historico.exercicios.filter(ex => historico.series.some(s => s.exercicio_id === ex.id && s.concluida_em && historico.treinos.some(t => t.id === s.treino_id))).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
}

const exercicio = (id: string, nome: string, grupo: string): Exercicio => ({ ...criarRegistro(), id, nome, tipo: 'forca', grupo_muscular: grupo, equipamento: 'barra', descanso_padrao_segundos: 60, modo_carga: 'total', peso_barra: 20, nota_fixa: '', como_fazer: '', musculos: '', origem: 'manual' })
const treino = (id: string, inicio: string, extra: Partial<Treino> = {}): Treino => ({ ...criarRegistro(), id, inicio, fim: inicio, data: inicio.slice(0, 10), observacao: '', titulo: `Ficha ${id}`, ...extra })
const serie = (id: string, treino_id: string, exercicio_id: string, extra: Partial<SerieTreino> = {}): SerieTreino => ({ ...criarRegistro(), id, treino_id, exercicio_id, numero_serie: 1, tipo: 'normal', peso_digitado: 50, peso_total: 50, repeticoes: 10, concluida_em: `${treino_id}-fim`, recorde: false, ...extra })

// Histórico sintético com todas as bordas que a tela já encontrou em produção:
// aquecimento, série apagada, série não concluída, treino sem fim, treino
// apagado, exercício eliminado do catálogo e sessão só de aquecimento.
function historicoEspinhoso(): HistoricoEvolucao {
  // ex6 só tem série pendente: não pode aparecer na aba "Por exercício".
  const exercicios = [exercicio('ex1', 'Supino reto', 'Peito'), exercicio('ex2', 'Agachamento', 'Pernas'), exercicio('ex3', 'Remada', ''), exercicio('ex6', 'Elevação lateral', 'Ombro')]
  const treinos = [
    treino('t1', '2026-10-01T10:00:00Z'),
    treino('t2', '2026-10-03T10:00:00Z'),
    treino('t3', '2026-10-05T10:00:00Z', { titulo: undefined }),
    treino('t4', '2026-10-07T10:00:00Z', { fim: undefined }),
    treino('t5', '2026-10-09T10:00:00Z', { apagado_em: '2026-10-10T00:00:00Z' }),
    treino('t6', '2026-10-05T10:00:00Z'),
    // Último no array, mas o mais antigo no tempo: os recordes dependem da
    // ordem cronológica, não da ordem em que as séries chegam do Dexie.
    treino('t0', '2026-09-28T10:00:00Z'),
  ]
  const series = [
    serie('s1', 't1', 'ex1', { tipo: 'aquecimento', peso_total: 900 }),
    serie('s2', 't1', 'ex1', { peso_total: 50, numero_serie: 2 }),
    serie('s3', 't1', 'ex2', { peso_total: 80, modo_carga: 'peso_corporal', repeticoes: 15 }),
    serie('s4', 't2', 'ex1', { peso_total: 60 }),
    serie('s5', 't2', 'ex1', { peso_total: 1000, apagado_em: '2026-10-04T00:00:00Z' }),
    serie('s6', 't2', 'ex3', { peso_total: 40 }),
    serie('s7', 't2', 'ex9', { peso_total: 30 }),
    serie('s8', 't3', 'ex1', { tipo: 'aquecimento', peso_total: 999 }),
    serie('s9', 't3', 'ex2', { peso_total: 90, concluida_em: undefined }),
    serie('s10', 't4', 'ex1', { peso_total: 5000 }),
    serie('s11', 't5', 'ex1', { peso_total: 7000 }),
    serie('s12', 't6', 'ex1', { peso_total: 55, tipo: 'dropset', modo_carga: 'por_lado', peso_barra: 20, reducoes: [{ peso_digitado: 20, repeticoes: 5 }] }),
    serie('s13', 't6', 'ex2', { peso_total: 100, repeticoes: 12 }),
    serie('s14', 't0', 'ex1', { peso_total: 500 }),
    serie('s15', 't2', 'ex6', { peso_total: 12, concluida_em: undefined }),
  ]
  return { treinos, series, exercicios }
}

test('resumosTreinos mantém a saída da lógica antiga em histórico com aquecimentos, séries apagadas, treino sem fim e exercício eliminado', () => {
  const historico = historicoEspinhoso()
  const antigos = resumosAntigos(historico)
  const novos = resumosTreinos(historico)
  expect(novos.map(r => r.treino.id)).toEqual(antigos.map(r => r.treino.id))
  for (const [i, antigo] of antigos.entries()) {
    const novo = novos[i]
    expect({ dados: novo.dados, aquecimentos: novo.aquecimentos, resumo: novo.resumo, series: novo.series.map(s => s.id) })
      .toEqual({ dados: antigo.dados, aquecimentos: antigo.aquecimentos, resumo: antigo.resumo, series: antigo.series.map(s => s.id) })
    expect(novo.busca).toBe(buscaAntiga(historico, antigo))
  }
  // Guarda contra uma equivalência vazia: o conjunto tem de exercitar recorde,
  // aquecimento contado à parte e grupo muscular ausente.
  expect(antigos.some(r => r.dados.recordes > 0)).toBe(true)
  expect(antigos.some(r => r.aquecimentos > 0)).toBe(true)
})

test('resumosTreinos mantém a saída da lógica antiga em volume grande de treinos', () => {
  const exercicios = Array.from({ length: 12 }, (_, i) => exercicio(`ex${i}`, `Exercício ${i}`, `Grupo ${i % 4}`))
  const treinos: Treino[] = []
  const series: SerieTreino[] = []
  for (let i = 0; i < 40; i++) {
    const inicio = new Date(Date.UTC(2026, 0, 1) + i * 86400000).toISOString()
    treinos.push(treino(`t${i}`, inicio))
    for (let j = 0; j < 12; j++) {
      const ex = exercicios[(i * 3 + Math.floor(j / 3)) % exercicios.length]
      series.push(serie(`s${i}-${j}`, `t${i}`, ex.id, { numero_serie: (j % 3) + 1, tipo: j === 0 ? 'aquecimento' : 'normal', peso_total: 40 + ((i * 7) % 25), repeticoes: 8 + (j % 4), concluida_em: inicio }))
    }
  }
  const historico = { treinos, series, exercicios }
  const antigos = resumosAntigos(historico)
  const novos = resumosTreinos(historico)
  expect(novos.map(r => ({ id: r.treino.id, ...r.dados, aquecimentos: r.aquecimentos, resumo: r.resumo, busca: r.busca })))
    .toEqual(antigos.map(r => ({ id: r.treino.id, ...r.dados, aquecimentos: r.aquecimentos, resumo: r.resumo, busca: buscaAntiga(historico, r) })))
  expect(antigos.reduce((t, r) => t + r.dados.recordes, 0)).toBeGreaterThan(0)
  expect(exerciciosComHistorico(historico).map(e => e.id)).toEqual(disponiveisAntigos(historico).map(e => e.id))
})

test('exerciciosComHistorico mantém a lista da lógica antiga, inclusive a ordem pt-BR', () => {
  const historico = historicoEspinhoso()
  historico.exercicios.push(exercicio('ex4', 'Órbita de ombro', 'Ombro'), exercicio('ex5', 'Abdução', 'Ombro'))
  expect(exerciciosComHistorico(historico).map(e => e.id)).toEqual(disponiveisAntigos(historico).map(e => e.id))
  expect(exerciciosComHistorico(historico).map(e => e.id)).not.toContain('ex4')
  expect(exerciciosComHistorico(historico).map(e => e.id)).not.toContain('ex6')
})

test('normalizarBusca encontra o treino por ficha, data brasileira e nome de exercício com acento', () => {
  const resumos = resumosTreinos(historicoEspinhoso())
  const t2 = resumos.find(r => r.treino.id === 't2')!
  expect(t2.busca.includes(normalizarBusca('Supino'))).toBe(true)
  expect(t2.busca.includes(normalizarBusca('03/10/2026'))).toBe(true)
  expect(t2.busca.includes(normalizarBusca('agachamento'))).toBe(false)
  const t1 = resumos.find(r => r.treino.id === 't1')!
  expect(t1.busca.includes(normalizarBusca('AGACHAMENTO'))).toBe(true)
})

test('treinosDaSemana conta só treinos finalizados da semana corrente', () => {
  const inicio = inicioSemana('2026-10-07')
  expect(inicio).toBe('2026-10-05')
  const treinos = [
    treino('a', '2026-10-05T10:00:00Z'),
    treino('b', '2026-10-07T10:00:00Z'),
    treino('c', '2026-10-06T10:00:00Z', { fim: undefined }),
    treino('d', '2026-10-06T10:00:00Z', { apagado_em: '2026-10-06T12:00:00Z' }),
    treino('e', '2026-10-04T10:00:00Z'),
    treino('f', '2026-10-08T10:00:00Z'),
  ]
  expect(treinosDaSemana(treinos, inicio, '2026-10-07')).toBe(2)
  expect(treinosDaSemana([], inicio, '2026-10-07')).toBe(0)
})
