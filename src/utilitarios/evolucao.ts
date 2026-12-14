import type { Exercicio, SerieTreino, Treino } from '../dados/modelos'
import { volumeSeries, cargaTotal } from './treino'
import { resumoHistorico, repeticoesCorporais } from './resumoHistorico'
export type Recordes = { carga: number; volume: number; rm: number; reps: number; pesoCorporal?: boolean }
export function epley(peso: number, reps: number) { return peso > 0 && reps > 0 ? peso * (1 + reps / 30) : 0 }
export function efetivas(series: SerieTreino[]) { return series.filter(s => !s.apagado_em && s.concluida_em && s.tipo !== 'aquecimento') }
export function desempenho(series: SerieTreino[]): Recordes {
  const validas = efetivas(series)
  const cargas = validas.flatMap(s => [{ peso: s.peso_total, reps: s.repeticoes }, ...(s.tipo === 'dropset' ? (s.reducoes ?? []).map(r => ({ peso: cargaTotal(r.peso_digitado, s.modo_carga, s.peso_barra), reps: r.repeticoes })) : [])])
  return { reps: Math.max(0, ...validas.map(s => s.repeticoes)), pesoCorporal: validas.length > 0 && validas.every(s => s.modo_carga === 'peso_corporal'), carga: Math.max(0, ...cargas.map(s => s.peso)), volume: volumeSeries(validas), rm: Math.max(0, ...cargas.map(s => epley(s.peso, s.reps))) }
}
export function superados(atual: Recordes, anteriores: Recordes[]) {
  if (!anteriores.length) return []
  const chaves: (keyof Pick<Recordes, 'carga' | 'volume' | 'rm' | 'reps'>)[] = atual.pesoCorporal ? ['reps'] : ['carga', 'volume', 'rm']
  return chaves.filter(chave => atual[chave] > Math.max(...anteriores.map(a => a[chave])))
}
export function sessoesExercicio(treinos: Treino[], series: SerieTreino[], exercicioId: string) {
  const anteriores: Recordes[] = []
  return treinos.filter(t => t.fim && !t.apagado_em).sort((a, b) => a.inicio.localeCompare(b.inicio) || a.id.localeCompare(b.id)).flatMap(treino => {
    const grupo = series.filter(s => s.treino_id === treino.id && s.exercicio_id === exercicioId && !s.apagado_em && s.concluida_em)
    if (!grupo.length) return []
    const metricas = desempenho(grupo)
    const recordes = efetivas(grupo).length ? superados(metricas, anteriores) : []
    if (efetivas(grupo).length) anteriores.push(metricas)
    return [{ treino, series: grupo.sort((a,b) => a.numero_serie - b.numero_serie), ...metricas, recordes }]
  })
}
export function sugestao(series: SerieTreino[], alvo: number) {
  const normais = series.filter(s => !s.apagado_em && s.tipo === 'normal')
  return normais.length > 0 && normais.every(s => s.concluida_em && s.repeticoes >= alvo)
}
// Daqui para baixo: a montagem da lista da tela Evolução, extraída do .tsx para
// poder ser medida e comparada em teste — o mesmo motivo que tirou
// carregarHistorico do hook em src/dados/historico.ts.
export type HistoricoEvolucao = { treinos: Treino[]; series: SerieTreino[]; exercicios: Exercicio[] }
// \u0000 não aparece em id gerado por crypto.randomUUID, então serve de
// separador sem risco de dois pares diferentes colidirem na mesma chave.
const par = (treinoId: string, exercicioId: string) => `${treinoId}\u0000${exercicioId}`
// Uma passada pelas séries em vez de uma varredura de treinos × séries por
// exercício por treino: a tela chamava sessoesExercicio dentro do map dos
// treinos, e com 300 treinos de 12 séries a lista levava ~3,6 s para montar —
// recomputada inteira a cada mutação do Dexie. O resultado por par
// treino+exercício é o mesmo que sessoesExercicio(...).find(...)?.recordes.
export function indiceRecordes(treinos: Treino[], series: SerieTreino[]) {
  // A ordem cronológica é a mesma de sessoesExercicio, inclusive o desempate
  // por id: os recordes dependem de quais sessões vieram antes.
  const ordem = new Map<string, number>()
  treinos.filter(t => t.fim && !t.apagado_em).sort((a, b) => a.inicio.localeCompare(b.inicio) || a.id.localeCompare(b.id)).forEach((t, i) => ordem.set(t.id, i))
  const porExercicio = new Map<string, Map<string, SerieTreino[]>>()
  for (const s of series) {
    if (s.apagado_em || !s.concluida_em || !ordem.has(s.treino_id)) continue
    let treinosDoExercicio = porExercicio.get(s.exercicio_id)
    if (!treinosDoExercicio) { treinosDoExercicio = new Map(); porExercicio.set(s.exercicio_id, treinosDoExercicio) }
    const grupo = treinosDoExercicio.get(s.treino_id)
    if (grupo) grupo.push(s); else treinosDoExercicio.set(s.treino_id, [s])
  }
  const indice = new Map<string, string[]>()
  for (const [exercicioId, treinosDoExercicio] of porExercicio) {
    const anteriores: Recordes[] = []
    for (const treinoId of [...treinosDoExercicio.keys()].sort((a, b) => ordem.get(a)! - ordem.get(b)!)) {
      const grupo = treinosDoExercicio.get(treinoId)!
      const metricas = desempenho(grupo)
      // Sessão só de aquecimento não vira referência nem ganha recorde, igual
      // ao recorte de sessoesExercicio.
      const conta = efetivas(grupo).length > 0
      indice.set(par(treinoId, exercicioId), conta ? superados(metricas, anteriores) : [])
      if (conta) anteriores.push(metricas)
    }
  }
  return indice
}
export function normalizarBusca(s: string) { return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase() }
export function resumosTreinos(historico: HistoricoEvolucao) {
  const indice = indiceRecordes(historico.treinos, historico.series)
  const exerciciosPorId = new Map(historico.exercicios.map(e => [e.id, e]))
  // Agrupar na ordem original do array preserva a ordem que volumeSeries,
  // repeticoesCorporais e resumoHistorico recebiam do filter antigo.
  const seriesPorTreino = new Map<string, SerieTreino[]>()
  for (const s of historico.series) {
    if (!s.concluida_em) continue
    const grupo = seriesPorTreino.get(s.treino_id)
    if (grupo) grupo.push(s); else seriesPorTreino.set(s.treino_id, [s])
  }
  return historico.treinos.map(t => {
    const series = seriesPorTreino.get(t.id) ?? []
    // A contagem de séries usa o mesmo recorte do volume e das repetições de
    // peso corporal (efetivas): sem isso, "12 séries" aparecia ao lado de um
    // volume de 9. Os aquecimentos continuam contados, em campo próprio.
    const contadas = efetivas(series)
    const aquecimentos = series.length - contadas.length
    const ids = [...new Set(series.map(s => s.exercicio_id))]
    const recordes = ids.flatMap(id => indice.get(par(t.id, id)) ?? [])
    const grupos = [...new Set(ids.map(id => exerciciosPorId.get(id)?.grupo_muscular).filter((g): g is string => !!g))]
    // O texto da busca sai pré-normalizado: montá-lo no filter custava um find
    // por série em cada tecla digitada no campo de busca.
    const busca = normalizarBusca(`${t.titulo} ${t.data} ${new Date(`${t.data}T12:00:00`).toLocaleDateString('pt-BR')} ${series.map(s => exerciciosPorId.get(s.exercicio_id)?.nome).join(' ')}`)
    return { treino: t, dados: { repeticoesCorporais: repeticoesCorporais(series), volume: volumeSeries(series), exercicios: ids.length, series: contadas.length, recordes: recordes.length, grupos }, aquecimentos, series, resumo: resumoHistorico(series), busca }
  }).sort((a, b) => b.treino.inicio.localeCompare(a.treino.inicio))
}
// Mesmo recorte de antes (série concluída de um treino da lista), mas por
// conjunto: o some dentro do some dentro do filter era exercícios × séries ×
// treinos e rodava a cada render da tela, inclusive na aba Meus treinos.
export function exerciciosComHistorico(historico: HistoricoEvolucao) {
  const treinos = new Set(historico.treinos.map(t => t.id))
  const comSerie = new Set<string>()
  for (const s of historico.series) if (s.concluida_em && treinos.has(s.treino_id)) comSerie.add(s.exercicio_id)
  return historico.exercicios.filter(ex => comSerie.has(ex.id)).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
}
// A meta de treinos por semana estava salva, validada e no backup sem nenhuma
// tela lendo: o contador precisa do mesmo recorte de finalizado que o resto do
// histórico usa, para um treino em andamento não entrar no progresso.
export function treinosDaSemana(treinos: Treino[], inicio: string, fim: string) {
  return treinos.filter(t => !!t.fim && !t.apagado_em && t.data >= inicio && t.data <= fim).length
}
export function estagnado(sessoes: { treino: Treino; carga: number }[], agora = Date.now()) {
  const validas = sessoes.filter(s => s.carga > 0)
  if (validas.length < 2) return false
  let melhor = 0; let ultimaMelhora = 0
  for (const s of validas) { if (s.carga > melhor) { melhor = s.carga; ultimaMelhora = Date.parse(s.treino.inicio) } }
  const ultima = validas.at(-1)!
  return Date.parse(ultima.treino.inicio) - ultimaMelhora >= 28 * 86400000 && agora - Date.parse(ultima.treino.inicio) < 14 * 86400000
}

