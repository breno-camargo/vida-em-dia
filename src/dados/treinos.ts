import { formatarNomeFicha } from './fichas'
import { banco, tabela } from './banco'
import { criarRegistro, repositorio } from './repositorio'
import type { Exercicio, SerieTreino, Treino, TreinoExercicio } from './modelos'
import { dataLocal } from '../utilitarios/data'
import { fimPelaUltimaSerie, treinoDeOutroDia } from '../utilitarios/fimTreino'
import { cargaTotal, validarSerie, caloriasDoTreino } from '../utilitarios/treino'
import { desempenho, efetivas } from '../utilitarios/evolucao'

export async function treinoAtivo() { return tabela('treinos').filter(t => !t.fim && !t.apagado_em).first() }
export async function treinoSemAtividade(treino: Treino) {
  if (treino.fim || treino.apagado_em || treino.observacao.trim()) return false
  const concluidas = await tabela('series_treino').where('treino_id').equals(treino.id).filter(s => !s.apagado_em && !!s.concluida_em).count()
  const cardio = await tabela('cardio_sessoes').where('treino_id').equals(treino.id).filter(c => !c.apagado_em).count()
  return concluidas === 0 && cardio === 0
}
export async function cancelarTreino(id: string) {
  return banco.transaction('rw', tabela('treinos'), tabela('treino_exercicios'), tabela('series_treino'), tabela('cardio_sessoes'), async () => {
    const treino = await tabela('treinos').get(id)
    if (!treino || treino.apagado_em) return
    if (treino.fim) throw new Error('Este treino já foi finalizado. Remova-o pelo histórico.')
    const agora = new Date().toISOString()
    const exclusao = { apagado_em: agora, atualizado_em: agora }
    await tabela('treinos').update(id, { ...exclusao, descanso_fim: null })
    await tabela('treino_exercicios').where('treino_id').equals(id).filter(i => !i.apagado_em).modify(exclusao)
    await tabela('series_treino').where('treino_id').equals(id).filter(s => !s.apagado_em).modify(exclusao)
    await tabela('cardio_sessoes').where('treino_id').equals(id).filter(c => !c.apagado_em).modify(exclusao)
  })
}
export async function descartarTreinoLivreVazio(id: string) {
  return banco.transaction('rw', tabela('treinos'), tabela('treino_exercicios'), tabela('series_treino'), async () => {
    const treino = await tabela('treinos').get(id)
    if (!treino || treino.ficha_id || treino.fim || treino.apagado_em) return
    const itens = await tabela('treino_exercicios').where('treino_id').equals(id).filter(i => !i.apagado_em).count()
    const series = await tabela('series_treino').where('treino_id').equals(id).filter(s => !s.apagado_em).count()
    if (itens || series) return
    const agora = new Date().toISOString()
    await tabela('treinos').update(id, { apagado_em: agora, atualizado_em: agora })
  })
}
export async function ultimasSeries(exercicio_id: string) {
  const treinos = await tabela('treinos').filter(t => Boolean(t.fim) && !t.apagado_em).toArray()
  // Sem excluir o aquecimento — o mesmo recorte que maiorCarga já usa logo
  // abaixo —, a carga leve do aquecimento era sugerida como série normal da
  // próxima sessão, por índice, e o painel "Último treino" contradizia a
  // "Maior carga" exibida ao lado dele.
  const series = await tabela('series_treino').where('exercicio_id').equals(exercicio_id).filter(s => Boolean(s.concluida_em) && !s.apagado_em && s.tipo !== 'aquecimento' && treinos.some(t => t.id === s.treino_id)).toArray()
  series.sort((a, b) => (b.concluida_em ?? '').localeCompare(a.concluida_em ?? ''))
  return series.filter(s => s.treino_id === series[0]?.treino_id).sort((a, b) => a.numero_serie - b.numero_serie)
}
export async function maiorCarga(exercicio_id: string) {
  const treinos = await tabela('treinos').filter(t => !t.apagado_em).toArray()
  const treinosAtivos = new Set(treinos.map(t => t.id))
  const todas = await tabela('series_treino').where('exercicio_id').equals(exercicio_id).filter(s => Boolean(s.concluida_em) && !s.apagado_em && s.tipo !== 'aquecimento' && treinosAtivos.has(s.treino_id)).toArray()
  return Math.max(0, ...todas.map(s => s.peso_total))
}
export async function montarExercicio(treino: Treino, ex: Exercicio, quantidade: number, ordem: number, descanso = ex.descanso_padrao_segundos, origem_ficha = false) {
  const ultimas = await ultimasSeries(ex.id)
  const item: TreinoExercicio = { ...criarRegistro(treino.user_id), treino_id: treino.id, exercicio_id: ex.id, nome: ex.nome, ordem, descanso_segundos: descanso, tipo: ex.tipo, origem_ficha }
  await tabela('treino_exercicios').add(item)
  if (ex.tipo === 'cardio') return
  const series: SerieTreino[] = Array.from({ length: quantidade }, (_, indice) => {
    const anterior = ultimas[indice] ?? ultimas.at(-1)
    // A série anterior só carrega a preferência que é DELA: total x por lado,
    // escolhido série por série em Serie.tsx. Peso corporal é do cadastro, e só
    // a mudança PARA ele se propagava: quem corrigia o cadastro de peso_corporal
    // para total ficava preso, a coluna de carga não voltava a aparecer e o
    // volume do exercício era zero para sempre, sem saída pela interface.
    const modo = ex.modo_carga === 'peso_corporal' || !anterior?.modo_carga || anterior.modo_carga === 'peso_corporal' ? ex.modo_carga : anterior.modo_carga
    // A barra é do CADASTRO, não da série anterior. O seletor "Peso da barra" do
    // EditorExercicio e o texto "Por lado: o app soma os dois lados e o peso da
    // barra" prometiam um valor que série nenhuma lia: Exercicio.peso_barra era
    // escrito pela interface e nunca consumido, então toda primeira execução
    // nascia com barra 0 e era preciso reabrir o seletor de CADA série para
    // repetir o que já estava cadastrado. A série anterior segue com precedência
    // — inclusive o 0 explícito, que em Serie.tsx significa "não somar barra" —
    // porque ela registra a barra que a pessoa de fato usou. Fora do por lado a
    // barra não entra na conta, e o cadastro só oferece o seletor nesse modo.
    const barra = anterior?.peso_barra ?? (modo === 'por_lado' ? ex.peso_barra : 0)
    const peso = modo === 'peso_corporal' ? 0 : anterior?.peso_digitado ?? 0
    // Sem carga digitada não há carga a anunciar: somar só a barra aqui faria a
    // série nascer declarando 20 kg que ninguém levantou. Ao concluir ou editar,
    // cargaTotal volta a somar a barra, porque treinar só com a barra é carga de
    // verdade. Série pendente não entra em volumeSeries, que exige concluida_em.
    return { ...criarRegistro(treino.user_id), treino_id: treino.id, exercicio_id: ex.id, numero_serie: indice + 1, tipo: 'normal', peso_digitado: peso, peso_total: peso > 0 ? cargaTotal(peso, modo, barra) : 0, repeticoes: anterior?.repeticoes ?? 10, recorde: false, modo_carga: modo, peso_barra: barra }
  })
  await tabela('series_treino').bulkAdd(series)
}
export async function completarCardioDaFicha(id: string) {
  await banco.transaction('rw', banco.tables, async () => {
    const treino = await tabela('treinos').get(id)
    if (!treino?.ficha_id || treino.fim || treino.apagado_em) return
    const ficha = await tabela('fichas').get(treino.ficha_id)
    if (!ficha || ficha.apagado_em) return
    const planoCompleto = await tabela('ficha_exercicios').where('ficha_id').equals(treino.ficha_id).sortBy('ordem')
    const planejamento = planoCompleto.filter(i => !i.apagado_em)
    // Inclua removidos na verificação para respeitar retiradas feitas só neste treino.
    const existentes = await tabela('treino_exercicios').where('treino_id').equals(id).toArray()
    const cardioRegistrado = await tabela('cardio_sessoes').where('treino_id').equals(id).filter(c => !c.apagado_em).toArray()
    const agora = new Date().toISOString()
    for (const item of existentes) {
      const veioDaFicha = item.origem_ficha === true || (item.origem_ficha === undefined && planoCompleto.some(p => p.exercicio_id === item.exercicio_id))
      if (item.tipo === 'cardio' && !item.apagado_em && veioDaFicha && !planejamento.some(p => p.exercicio_id === item.exercicio_id) && !cardioRegistrado.some(c => c.exercicio_id === item.exercicio_id)) {
        await tabela('treino_exercicios').update(item.id, { apagado_em: agora, atualizado_em: agora, retirado_da_ficha: true })
      }
    }
    let ordem = Math.max(-1, ...existentes.map(i => i.ordem)) + 1
    for (const item of planejamento) {
      const existente = existentes.find(i => i.exercicio_id === item.exercicio_id)
      if (existente) {
        if (existente.apagado_em && existente.retirado_da_ficha) await tabela('treino_exercicios').update(existente.id, { apagado_em: null, retirado_da_ficha: false, atualizado_em: agora })
        continue
      }
      const ex = await tabela('exercicios').get(item.exercicio_id)
      if (ex?.tipo === 'cardio' && !ex.apagado_em) await montarExercicio(treino, ex, 0, ordem++, item.descanso_segundos, true)
    }
  })
}
export async function iniciarTreino(ficha_id?: string, encerrarAtual: boolean | 'cancelar' = false) {
  return banco.transaction('rw', banco.tables, async () => {
    const ativo = await treinoAtivo()
    if (ativo) {
      if (ativo.ficha_id === ficha_id && !encerrarAtual) { await completarCardioDaFicha(ativo.id); return ativo.id }
      if (!encerrarAtual && await treinoSemAtividade(ativo)) {
        await cancelarTreino(ativo.id)
      } else if (encerrarAtual === 'cancelar') {
        await cancelarTreino(ativo.id)
      } else if (encerrarAtual) {
        const agora = new Date().toISOString()
        const series = await tabela('series_treino').where('treino_id').equals(ativo.id).toArray()
        const fim = treinoDeOutroDia(ativo) ? fimPelaUltimaSerie(ativo, series) : agora
        const minutosReais = Math.max(0, (Date.parse(fim) - Date.parse(ativo.inicio)) / 60000)
        const minutos = Math.round(minutosReais)
        const medidas = await tabela('medidas_corporais').filter(m => !m.apagado_em && Boolean(m.peso)).sortBy('data')
        const peso = medidas.at(-1)?.peso
        // O recorte era a contagem de EXERCÍCIOS de força do treino, não o
        // esforço: a ficha aberta e abandonada cobrava o relógio inteiro sem
        // uma única série concluída. caloriasDoTreino usa o mesmo critério do
        // volume, desconta o cardio feito dentro do treino e limita a duração.
        const minutosCardio = (await tabela('cardio_sessoes').where('treino_id').equals(ativo.id).filter(c => !c.apagado_em).toArray()).reduce((total, c) => total + c.duracao_minutos, 0)
        await tabela('treinos').update(ativo.id, { fim, duracao_minutos: minutos, peso_corporal: peso, calorias: caloriasDoTreino(peso, minutosReais, minutosCardio, series), descanso_fim: null, atualizado_em: agora })
      } else {
        throw new Error(`Há um treino em andamento: ${ativo.titulo ?? 'Treino anterior'}. Use “Continuar treino” e finalize-o antes de iniciar outro.`)
      }
    }
    const ficha = ficha_id ? await tabela('fichas').get(ficha_id) : undefined
    if (ficha_id && (!ficha || ficha.apagado_em)) throw new Error('Esta ficha não está disponível.')
    const novo: Treino = { ...criarRegistro(ficha?.user_id), titulo: formatarNomeFicha(ficha?.nome ?? 'Treino livre'), ficha_id, data: dataLocal(), inicio: new Date().toISOString(), observacao: '' }
    await tabela('treinos').add(novo)
    if (ficha_id) {
      const itens = await tabela('ficha_exercicios').where('ficha_id').equals(ficha_id).filter(i => !i.apagado_em).sortBy('ordem')
      let ordem = 0
      for (const item of itens) {
        const ex = await tabela('exercicios').get(item.exercicio_id)
        if (ex && !ex.apagado_em) await montarExercicio(novo, ex, item.series_planejadas, ordem++, item.descanso_segundos, true)
      }
      if (ordem === 0) throw new Error('Adicione um exercício à ficha.')
    }
    return novo.id
  })
}
// A marca de recorde da série, extraída de concluirSerie porque a conclusão não é
// o único momento em que ela pode mudar: editar uma série JÁ concluída recomputava
// peso_total e deixava recorde como estava, então quem concluiu 100 kg e depois
// corrigiu para 50 kg seguia com recorde: true gravado, sincronizado e dentro do
// backup, numa série que não é recorde de nada. O recorte é o mesmo de sempre:
// comparar com as séries concluídas de treinos FINALIZADOS mais as do treino em
// andamento, e só marcar quando existe histórico de outro treino — a primeira vez
// que um exercício é feito não é recorde.
export async function recordeDaSerie(serie: SerieTreino, treino: Treino) {
  if (serie.tipo === 'aquecimento') return false
  // Ela própria fica fora: na conclusão ainda não está gravada como concluída, mas
  // na edição está, e comparar a série com ela mesma nunca daria recorde nenhum.
  const concluidas = (await tabela('series_treino').where('exercicio_id').equals(serie.exercicio_id).filter(s => !s.apagado_em && !!s.concluida_em).toArray()).filter(s => s.id !== serie.id)
  const idsAnteriores = [...new Set(concluidas.filter(s => s.treino_id !== treino.id).map(s => s.treino_id))]
  const anteriores = await tabela('treinos').bulkGet(idsAnteriores)
  const finalizados = new Set(anteriores.filter(t => t && !!t.fim && !t.apagado_em).map(t => t!.id))
  const anterioresSeries = concluidas.filter(s => finalizados.has(s.treino_id) || s.treino_id === treino.id)
  if (!efetivas(anterioresSeries.filter(s => s.treino_id !== treino.id)).length) return false
  const melhor = desempenho(anterioresSeries), atual = desempenho([serie])
  return atual.pesoCorporal ? atual.reps > melhor.reps : atual.carga > melhor.carga || atual.rm > melhor.rm
}
// A gravação de uma série em andamento, trazida de ModoTreino.tsx para cá: ela
// recomputa carga e recorde, e isso é regra de domínio, não de tela — enquanto
// morava no componente não havia como testá-la sem renderizador de DOM, que este
// projeto não tem.
export async function salvarSerieDoTreino(dados: SerieTreino, treino_id: string) {
  if (dados.concluida_em) validarSerie(dados)
  await banco.transaction('rw', tabela('series_treino'), tabela('treinos'), async () => {
    const atual = await tabela('series_treino').get(dados.id)
    const sessao = await tabela('treinos').get(treino_id)
    // O return silencioso deixava a alteração otimista de Serie.tsx na tela sem
    // nada no banco: o valor mostrado não existia. Lançar é o que
    // adicionarExercicio já faz, e Serie.tsx tem onde mostrar a mensagem.
    if (sessao?.fim) throw new Error('O treino já foi finalizado.')
    if (!atual || atual.apagado_em || (atual.concluida_em && !dados.concluida_em)) return
    const serie = { ...dados, peso_total: cargaTotal(dados.peso_digitado, dados.modo_carga, dados.peso_barra) }
    // A carga já era recomputada aqui; a marca de recorde, não. Corrigir para
    // baixo uma série concluída deixava o recorde antigo gravado, sincronizado e
    // no backup numa série que não é mais recorde. Série pendente nunca é recorde.
    await repositorio('series_treino').salvar({ ...serie, recorde: serie.concluida_em && sessao ? await recordeDaSerie(serie, sessao) : false })
  })
}
export async function concluirSerie(dados: SerieTreino) {
  validarSerie(dados)
  await banco.transaction('rw', tabela('series_treino'), tabela('treinos'), tabela('treino_exercicios'), async () => {
    const treino = await tabela('treinos').get(dados.treino_id)
    const salva = await tabela('series_treino').get(dados.id)
    if (!treino || treino.fim || !salva || salva.apagado_em) throw new Error('Esta série não está disponível.')
    if (salva.concluida_em) return
    const agora = new Date().toISOString()
    const serie = { ...dados, peso_total: cargaTotal(dados.peso_digitado, dados.modo_carga, dados.peso_barra), concluida_em: agora, atualizado_em: agora }
    serie.recorde = await recordeDaSerie(serie, treino)
    await tabela('series_treino').put(serie)
    const pendentes = await tabela('series_treino').where('[treino_id+exercicio_id]').equals([dados.treino_id, dados.exercicio_id]).filter(s => !s.concluida_em && !s.apagado_em).count()
    const pendentesTreino = pendentes || await tabela('series_treino').where('treino_id').equals(dados.treino_id).filter(s => !s.concluida_em && !s.apagado_em).count()
    const exercicio = await tabela('treino_exercicios').where('treino_id').equals(dados.treino_id).filter(e => e.exercicio_id === dados.exercicio_id && !e.apagado_em).first()
    const segundos = dados.tipo === 'aquecimento' ? Math.min(30, exercicio?.descanso_segundos ?? 30) : exercicio?.descanso_segundos ?? 90
    await tabela('treinos').update(dados.treino_id, { descanso_fim: pendentesTreino && segundos > 0 ? new Date(Date.now() + segundos * 1000).toISOString() : null, atualizado_em: agora })
  })
}
export async function adicionarExercicio(treino: Treino, ex: Exercicio) {
  await banco.transaction('rw', banco.tables, async () => {
    const salvo = await tabela('treinos').get(treino.id)
    if (!salvo || salvo.fim) throw new Error('O treino já foi finalizado.')
    const itens = await tabela('treino_exercicios').where('treino_id').equals(treino.id).filter(i => !i.apagado_em).toArray()
    if (itens.some(i => i.exercicio_id === ex.id)) throw new Error('Este exercício já está no treino.')
    await montarExercicio(treino, ex, 3, Math.max(-1, ...itens.map(i => i.ordem)) + 1)
  })
}
export async function aplicarValoresProximas(dados: SerieTreino) {
  validarSerie(dados)
  await banco.transaction('rw', tabela('series_treino'), tabela('treinos'), async () => {
    const sessao = await tabela('treinos').get(dados.treino_id)
    const atual = await tabela('series_treino').get(dados.id)
    if (!sessao || sessao.fim || !atual || atual.apagado_em || atual.concluida_em) throw new Error('Esta série não está mais pendente.')
    const seguintes = await tabela('series_treino').where('[treino_id+exercicio_id]').equals([dados.treino_id, dados.exercicio_id]).filter(s => !s.apagado_em && !s.concluida_em && s.numero_serie > dados.numero_serie).toArray()
    const agora = new Date().toISOString()
    const valores = { peso_digitado: dados.peso_digitado, repeticoes: dados.repeticoes, modo_carga: dados.modo_carga, peso_barra: dados.peso_barra, peso_total: cargaTotal(dados.peso_digitado, dados.modo_carga, dados.peso_barra), atualizado_em: agora }
    await tabela('series_treino').bulkPut([{ ...dados, ...valores }, ...seguintes.map(s => ({ ...s, ...valores }))])
  })
}
