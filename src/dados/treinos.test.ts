import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { beforeEach, expect, test } from 'vitest'
import { banco, tabela } from './banco'
import { iniciarBanco } from './configuracoes'
import { iniciarBiblioteca } from './biblioteca'
import { cancelarTreino, descartarTreinoLivreVazio, adicionarExercicio, iniciarTreino, treinoAtivo, concluirSerie, salvarSerieDoTreino, aplicarValoresProximas, maiorCarga } from './treinos'
import { removerTreino, restaurarTreino } from './historico'
import { criarRegistro } from './repositorio'
import { salvarFicha } from './fichas'
import { cargaTotal, volumeSeries, segundosRestantes } from '../utilitarios/treino'

beforeEach(async () => { await banco.delete(); await banco.open(); await iniciarBanco(); await iniciarBiblioteca() })
test('biblioteca inicia com barra zero e preserva peso explicitamente salvo', async () => {
  const exercicios = await tabela('exercicios').toArray()
  expect(exercicios.every(e => e.peso_barra === 0)).toBe(true)
  const ex = exercicios.find(e => e.tipo === 'forca' && e.modo_carga !== 'peso_corporal')!
  await tabela('exercicios').update(ex.id, { peso_barra: 2 })
  await iniciarBiblioteca()
  expect((await tabela('exercicios').get(ex.id))?.peso_barra).toBe(2)
  expect(cargaTotal(30, 'por_lado')).toBe(60)
  expect(cargaTotal(30, 'por_lado', 2)).toBe(62)
})
async function preparar() {
  const ex = (await tabela('exercicios').toArray()).find(e => e.tipo === 'forca' && e.modo_carga !== 'peso_corporal')!
  const ficha = { ...criarRegistro(), nome: 'A', ordem: 0 }
  await salvarFicha(ficha, [{ ...criarRegistro(), ficha_id: ficha.id, exercicio_id: ex.id, ordem: 0, series_planejadas: 2, descanso_segundos: 120 }])
  return { ficha, ex }
}

test('exercicio novo sem personalizacao inicia as series com barra zero', async () => {
  const { ficha } = await preparar()
  const id = await iniciarTreino(ficha.id)
  const series = await tabela('series_treino').where('treino_id').equals(id).toArray()
  expect(series.length).toBeGreaterThan(0)
  expect(series.every(s => s.peso_barra === 0 && s.peso_total === 0)).toBe(true)
})

test('primeira execucao herda a barra do cadastro sem inventar carga', async () => {
  const { ficha, ex } = await preparar()
  await tabela('exercicios').update(ex.id, { modo_carga: 'por_lado', peso_barra: 20 })
  const id = await iniciarTreino(ficha.id)
  const series = await tabela('series_treino').where('treino_id').equals(id).toArray()
  expect(series.length).toBeGreaterThan(0)
  // A barra cadastrada chega na série. É o que o seletor "Peso da barra" do
  // EditorExercicio e o texto "o app soma os dois lados e o peso da barra"
  // prometem; antes ninguém lia Exercicio.peso_barra e era preciso reabrir o
  // seletor de cada série para repetir o valor já cadastrado.
  expect(series.every(s => s.peso_barra === 20)).toBe(true)
  // E segue sem carga anunciada: zero por lado mais 20 de barra não são 20 kg
  // levantados — era disto que o nome antigo deste teste cuidava.
  expect(series.every(s => s.peso_digitado === 0 && s.peso_total === 0)).toBe(true)
  expect((await tabela('exercicios').get(ex.id))?.peso_barra).toBe(20)
})
test('a barra da série anterior tem precedência sobre o cadastro, inclusive o zero explícito', async () => {
  const { ficha, ex } = await preparar()
  await tabela('exercicios').update(ex.id, { modo_carga: 'por_lado', peso_barra: 20 })
  const anterior = await iniciarTreino(ficha.id)
  const antigas = await tabela('series_treino').where('treino_id').equals(anterior).sortBy('numero_serie')
  // "Use 0 kg para não somar uma barra à carga", diz o seletor da série: quem
  // escolheu isso não pode receber a barra do cadastro de volta no treino seguinte.
  await concluirSerie({ ...antigas[0], peso_digitado: 30, peso_barra: 0 })
  await concluirSerie({ ...antigas[1], peso_digitado: 30, peso_barra: 0 })
  await tabela('treinos').update(anterior, { fim: new Date().toISOString() })
  const atual = await iniciarTreino(ficha.id)
  const series = await tabela('series_treino').where('treino_id').equals(atual).toArray()
  expect(series.every(s => s.peso_barra === 0)).toBe(true)
  expect(series.every(s => s.peso_total === 60)).toBe(true)
})
test('carga total não carrega a barra do cadastro', async () => {
  const { ficha, ex } = await preparar()
  // O cadastro só oferece o seletor de barra no modo por lado, então uma barra
  // sobrando num exercício de carga total é resíduo e não pode virar peso.
  await tabela('exercicios').update(ex.id, { modo_carga: 'total', peso_barra: 20 })
  const id = await iniciarTreino(ficha.id)
  const series = await tabela('series_treino').where('treino_id').equals(id).toArray()
  expect(series.every(s => s.peso_barra === 0 && s.peso_total === 0)).toBe(true)
})
test('recorde é recalculado quando a série concluída é corrigida para baixo', async () => {
  const { ficha } = await preparar()
  const anterior = await iniciarTreino(ficha.id)
  const antigas = await tabela('series_treino').where('treino_id').equals(anterior).toArray()
  await concluirSerie({ ...antigas[0], peso_digitado: 60 })
  await tabela('treinos').update(anterior, { fim: new Date().toISOString() })
  const atual = await iniciarTreino(ficha.id)
  const series = await tabela('series_treino').where('treino_id').equals(atual).toArray()
  await concluirSerie({ ...series[0], peso_digitado: 100 })
  const gravada = (await tabela('series_treino').get(series[0].id))!
  expect(gravada.recorde).toBe(true)
  // Corrigir 100 kg para 50 kg não é mais recorde nenhum. Antes, a edição
  // recomputava peso_total e deixava recorde como estava: o true seguia gravado,
  // sincronizado e dentro do backup numa série que não é recorde de nada.
  await salvarSerieDoTreino({ ...gravada, peso_digitado: 50 }, atual)
  const corrigida = (await tabela('series_treino').get(series[0].id))!
  expect(corrigida.peso_total).toBe(50)
  expect(corrigida.recorde).toBe(false)
  // E volta a ser recorde quando a correção ainda supera o histórico.
  await salvarSerieDoTreino({ ...corrigida, peso_digitado: 80 }, atual)
  expect((await tabela('series_treino').get(series[0].id))?.recorde).toBe(true)
})
test('série ainda pendente nunca é gravada como recorde', async () => {
  const { ficha } = await preparar()
  const id = await iniciarTreino(ficha.id)
  const series = await tabela('series_treino').where('treino_id').equals(id).toArray()
  await salvarSerieDoTreino({ ...series[0], peso_digitado: 500, recorde: true }, id)
  expect((await tabela('series_treino').get(series[0].id))?.recorde).toBe(false)
})
test('inicie um único treino e preserve o andamento ao reabrir', async () => {
  const { ficha } = await preparar()
  const ids = await Promise.all([iniciarTreino(ficha.id), iniciarTreino(ficha.id)])
  expect(ids[0]).toBe(ids[1])
  expect(await tabela('treinos').count()).toBe(1)
  expect(await tabela('series_treino').count()).toBe(2)
  banco.close(); await banco.open()
  expect((await treinoAtivo())?.id).toBe(ids[0])
})
test('salve carga por lado e descanso; a última série não dispara outro descanso', async () => {
  const { ficha } = await preparar(); const id = await iniciarTreino(ficha.id)
  const series = await tabela('series_treino').where('treino_id').equals(id).sortBy('numero_serie')
  await concluirSerie({ ...series[0], peso_digitado: 30, modo_carga: 'por_lado', peso_barra: 20, repeticoes: 10 })
  expect((await tabela('series_treino').get(series[0].id))?.peso_total).toBe(80)
  const fim = (await tabela('treinos').get(id))!.descanso_fim!
  expect(segundosRestantes(fim)).toBeGreaterThanOrEqual(119)
  await concluirSerie(series[0])
  expect((await tabela('treinos').get(id))?.descanso_fim).toBe(fim)
  await concluirSerie(series[1])
  expect((await tabela('treinos').get(id))?.descanso_fim).toBeNull()
})
test('inicie a ficha escolhida no lugar de um treino livre vazio', async () => {
  const { ficha } = await preparar()
  const livre = await iniciarTreino()
  const id = await iniciarTreino(ficha.id)
  expect(id).not.toBe(livre)
  expect((await treinoAtivo())?.ficha_id).toBe(ficha.id)
  expect((await tabela('treinos').get(id))?.titulo).toBe('A')
  expect(await tabela('series_treino').where('treino_id').equals(id).count()).toBe(2)
  expect((await tabela('treinos').get(livre))?.apagado_em).toBeTruthy()
})
test('avise sobre outro treino em andamento sem substituir seus registros', async () => {
  const { ficha } = await preparar()
  const livre = await iniciarTreino()
  await tabela('treinos').update(livre, { observacao: 'Meu treino de hoje' })
  await expect(iniciarTreino(ficha.id)).rejects.toThrow('Há um treino em andamento')
  expect((await treinoAtivo())?.id).toBe(livre)
  expect((await tabela('treinos').get(livre))?.observacao).toBe('Meu treino de hoje')
  expect(await tabela('treinos').count()).toBe(1)
})

test('troque uma ficha sem séries concluídas sem exigir cancelamento e sem gerar sessão finalizada', async () => {
  const { ficha } = await preparar()
  const antigo = await iniciarTreino(ficha.id)
  const novo = await iniciarTreino()
  expect(novo).not.toBe(antigo)
  expect((await treinoAtivo())?.id).toBe(novo)
  const descartado = (await tabela('treinos').get(antigo))!
  expect(descartado.apagado_em).toBeTruthy()
  expect(descartado.fim).toBeUndefined()
  expect((await tabela('series_treino').where('treino_id').equals(antigo).toArray()).every(s => !!s.apagado_em)).toBe(true)
})

test('uma série concluída impede substituição automática, inclusive aquecimento', async () => {
  const { ficha } = await preparar()
  const id = await iniciarTreino(ficha.id)
  const serie = (await tabela('series_treino').where('treino_id').equals(id).first())!
  await concluirSerie({ ...serie, tipo: 'aquecimento' })
  await expect(iniciarTreino()).rejects.toThrow('Há um treino em andamento')
  expect((await treinoAtivo())?.id).toBe(id)
})

test('cardio registrado protege uma sessão sem séries concluídas', async () => {
  const { ficha } = await preparar()
  const id = await iniciarTreino(ficha.id)
  await tabela('cardio_sessoes').add({ ...criarRegistro(), treino_id: id, data: '2026-10-25', tipo: 'caminhada', duracao_minutos: 20, observacao: '' })
  await expect(iniciarTreino()).rejects.toThrow('Há um treino em andamento')
  expect((await treinoAtivo())?.id).toBe(id)
})
test('exclua aquecimento do volume e some reduções de drop set pela carga total', async () => {
  const { ficha } = await preparar(); const id = await iniciarTreino(ficha.id)
  const series = await tabela('series_treino').where('treino_id').equals(id).sortBy('numero_serie')
  await concluirSerie({ ...series[0], tipo: 'aquecimento', peso_digitado: 100, repeticoes: 10 })
  expect(segundosRestantes((await tabela('treinos').get(id))!.descanso_fim!)).toBeLessThanOrEqual(30)
  await concluirSerie({ ...series[1], tipo: 'dropset', modo_carga: 'por_lado', peso_barra: 20, peso_digitado: 30, repeticoes: 10, reducoes: [{ peso_digitado: 20, repeticoes: 5 }] })
  expect(volumeSeries(await tabela('series_treino').where('treino_id').equals(id).toArray())).toBe(1100)
})
test('mantenha o descanso entre exercícios enquanto houver séries pendentes', async () => {
  const { ficha, ex } = await preparar()
  const outro = (await tabela('exercicios').toArray()).find(e => e.tipo === 'forca' && e.id !== ex.id)!
  await tabela('ficha_exercicios').add({ ...criarRegistro(), ficha_id: ficha.id, exercicio_id: outro.id, ordem: 1, series_planejadas: 1, descanso_segundos: 60 })
  const id = await iniciarTreino(ficha.id)
  const series = await tabela('series_treino').where('treino_id').equals(id).toArray()
  for (const serie of series.filter(s => s.exercicio_id !== outro.id)) await concluirSerie(serie)
  expect((await tabela('treinos').get(id))?.descanso_fim).toBeTruthy()
  await concluirSerie(series.find(s => s.exercicio_id === outro.id)!)
  expect((await tabela('treinos').get(id))?.descanso_fim).toBeNull()
})
test('preencha a próxima sessão com o desempenho da última sessão finalizada', async () => {
  const { ficha } = await preparar(); const id = await iniciarTreino(ficha.id)
  const series = await tabela('series_treino').where('treino_id').equals(id).sortBy('numero_serie')
  await concluirSerie({ ...series[0], peso_digitado: 25, repeticoes: 12 })
  await tabela('treinos').update(id, { fim: new Date().toISOString() })
  const novo = await iniciarTreino(ficha.id)
  const planejadas = await tabela('series_treino').where('treino_id').equals(novo).toArray()
  expect(planejadas.every(s => s.peso_digitado === 25 && s.repeticoes === 12 && !s.concluida_em)).toBe(true)
})
test('calcule tempo pelo término mesmo após suspender a execução', () => {
  expect(segundosRestantes('2026-10-05T12:00:00Z', Date.parse('2026-10-05T12:00:20Z'))).toBe(-20)
  expect(cargaTotal(30, 'por_lado', 20)).toBe(80)
})
test('aplique valores às próximas séries pendentes sem alterar as concluídas', async () => {
  const { ficha } = await preparar(); const id = await iniciarTreino(ficha.id)
  const series = await tabela('series_treino').where('treino_id').equals(id).sortBy('numero_serie')
  await concluirSerie({ ...series[1], peso_digitado: 10, repeticoes: 8 })
  const extra = { ...series[0], ...criarRegistro(), numero_serie: 3 }
  await tabela('series_treino').add(extra)
  await aplicarValoresProximas({ ...series[0], peso_digitado: 25, repeticoes: 12, modo_carga: 'por_lado', peso_barra: 20 })
  expect((await tabela('series_treino').get(extra.id))?.peso_total).toBe(70)
  expect((await tabela('series_treino').get(extra.id))?.repeticoes).toBe(12)
  expect((await tabela('series_treino').get(series[1].id))?.peso_total).toBe(10)
  expect((await tabela('series_treino').get(series[1].id))?.repeticoes).toBe(8)
})
test('preserve sessões e cargas anteriores ao migrar a versão 2 para 3', async () => {
  const schema = Object.fromEntries(banco.tables.filter(t => t.name !== 'treino_exercicios').map(t => [t.name, [t.schema.primKey.src, ...t.schema.indexes.map(i => i.src)].join(', ')]))
  await banco.delete()
  const antigo = new Dexie(banco.name); antigo.version(2).stores(schema)
  const treino = { ...criarRegistro(), data: '2026-10-05', inicio: new Date().toISOString(), observacao: 'Registro antigo' }
  const serie = { ...criarRegistro(), treino_id: treino.id, exercicio_id: crypto.randomUUID(), numero_serie: 1, tipo: 'normal', peso_digitado: 30, peso_total: 30, repeticoes: 10, recorde: false }
  await antigo.table('treinos').add(treino); await antigo.table('series_treino').add(serie)
  antigo.close(); await banco.open()
  expect((await tabela('treinos').get(treino.id))?.observacao).toBe('Registro antigo')
  expect((await tabela('series_treino').get(serie.id))?.peso_total).toBe(30)
  expect((await tabela('series_treino').get(serie.id))?.modo_carga).toBe('total')
  expect(await tabela('treino_exercicios').count()).toBe(0)
})

test('salve o treino anterior ao iniciar outro e preserve as séries', async () => {
  const { ficha } = await preparar()
  const anterior = await iniciarTreino(ficha.id)
  const series = await tabela('series_treino').where('treino_id').equals(anterior).toArray()
  await concluirSerie(series[0])
  const novo = await iniciarTreino(undefined, true)
  expect(novo).not.toBe(anterior)
  expect((await tabela('treinos').get(anterior))?.fim).toBeTruthy()
  expect((await treinoAtivo())?.id).toBe(novo)
  expect((await tabela('series_treino').get(series[0].id))?.concluida_em).toBeTruthy()
  expect((await tabela('series_treino').get(series[1].id))?.concluida_em).toBeUndefined()
})

test('separe os grupos antigos sem alterar ids, fichas ou instruções próprias', async () => {
  const schema = Object.fromEntries(banco.tables.map(t => [t.name, [t.schema.primKey.src, ...t.schema.indexes.map(i => i.src)].join(', ')]))
  const ex = (await tabela('exercicios').toArray()).find(e => e.nome === 'Panturrilha em pé')!
  await banco.delete()
  const antigo = new Dexie(banco.name); antigo.version(3).stores(schema)
  const gluteo = { ...ex, ...criarRegistro(), nome: 'Elevação pélvica', grupo_muscular: 'Glúteos e panturrilhas', musculos: 'Minha descrição personalizada' }
  await antigo.table('exercicios').bulkAdd([{ ...ex, grupo_muscular: 'Glúteos e panturrilhas', musculos: 'Glúteos e panturrilhas' }, gluteo])
  const item = { ...criarRegistro(), ficha_id: crypto.randomUUID(), exercicio_id: ex.id, ordem: 0, series_planejadas: 3 }
  await antigo.table('ficha_exercicios').add(item)
  antigo.close(); await banco.open()
  expect((await tabela('exercicios').get(ex.id))?.grupo_muscular).toBe('Panturrilhas')
  expect((await tabela('exercicios').get(ex.id))?.musculos).toBe('Panturrilhas')
  expect((await tabela('exercicios').get(gluteo.id))?.grupo_muscular).toBe('Glúteos')
  expect((await tabela('exercicios').get(gluteo.id))?.musculos).toBe('Minha descrição personalizada')
  expect((await tabela('ficha_exercicios').get(item.id))?.exercicio_id).toBe(ex.id)
})


test('marque recorde real ao superar carga anterior e exclua aquecimentos', async () => {
  const { ficha } = await preparar()
  const anterior = await iniciarTreino(ficha.id)
  const anteriores = await tabela('series_treino').where('treino_id').equals(anterior).toArray()
  await concluirSerie({ ...anteriores[0], peso_digitado: 20 })
  await tabela('treinos').update(anterior, { fim: new Date().toISOString() })
  const atual = await iniciarTreino(ficha.id)
  const series = await tabela('series_treino').where('treino_id').equals(atual).toArray()
  await concluirSerie({ ...series[0], tipo: 'aquecimento', peso_digitado: 100 })
  expect((await tabela('series_treino').get(series[0].id))?.recorde).toBe(false)
  await concluirSerie({ ...series[1], peso_digitado: 25 })
  expect((await tabela('series_treino').get(series[1].id))?.recorde).toBe(true)
})

test('aquecimento de sessão anterior não serve como referência de recorde', async () => {
  const { ficha } = await preparar()
  const anterior = await iniciarTreino(ficha.id)
  const antigas = await tabela('series_treino').where('treino_id').equals(anterior).toArray()
  await concluirSerie({ ...antigas[0], tipo: 'aquecimento', peso_digitado: 10 })
  await tabela('treinos').update(anterior, { fim: new Date().toISOString() })
  const atual = await iniciarTreino(ficha.id)
  const series = await tabela('series_treino').where('treino_id').equals(atual).sortBy('numero_serie')
  await concluirSerie({ ...series[0], peso_digitado: 20 })
  await concluirSerie({ ...series[1], peso_digitado: 30 })
  expect((await tabela('series_treino').get(series[1].id))?.recorde).toBe(false)
})

test('remova e restaure um treino no histórico sem apagar suas séries', async () => {
  const { removerTreino, restaurarTreino } = await import('./historico')
  const { ficha } = await preparar()
  const id = await iniciarTreino(ficha.id)
  const series = await tabela('series_treino').where('treino_id').equals(id).toArray()
  await concluirSerie(series[0])
  await tabela('treinos').update(id, { fim: new Date().toISOString() })
  await removerTreino(id)
  expect((await tabela('treinos').get(id))?.apagado_em).toBeTruthy()
  expect(await tabela('series_treino').where('treino_id').equals(id).count()).toBe(2)
  await restaurarTreino(id)
  expect((await tabela('treinos').get(id))?.apagado_em).toBeNull()
  expect((await tabela('series_treino').get(series[0].id))?.concluida_em).toBeTruthy()
})

test('registre peso corporal sem carga e sem volume artificial', async () => {
  const ex = (await tabela('exercicios').where('nome').equals('Barra fixa').first())!
  expect(ex.modo_carga).toBe('peso_corporal')
  const ficha = { ...criarRegistro(), nome: 'Corpo', ordem: 0 }
  await salvarFicha(ficha, [{ ...criarRegistro(), ficha_id: ficha.id, exercicio_id: ex.id, ordem: 0, series_planejadas: 2, descanso_segundos: 90 }])
  const id = await iniciarTreino(ficha.id)
  const series = await tabela('series_treino').where('treino_id').equals(id).sortBy('numero_serie')
  expect(series.every(s => s.modo_carga === 'peso_corporal' && s.peso_total === 0)).toBe(true)
  await concluirSerie({ ...series[0], repeticoes: 12, peso_digitado: 20, peso_barra: 20 })
  const salva = (await tabela('series_treino').get(series[0].id))!
  expect(salva.repeticoes).toBe(12)
  expect(salva.peso_total).toBe(0)
  expect(volumeSeries([salva])).toBe(0)
})



test('descarte o treino livre vazio ao sair e preserve um treino com exercício', async () => {
  const vazio = await iniciarTreino()
  await descartarTreinoLivreVazio(vazio)
  expect(await treinoAtivo()).toBeUndefined()
  expect((await tabela('treinos').get(vazio))?.fim).toBeUndefined()
  const id = await iniciarTreino()
  const ex = (await tabela('exercicios').toArray()).find(e => e.tipo === 'forca')!
  await adicionarExercicio((await tabela('treinos').get(id))!, ex)
  await descartarTreinoLivreVazio(id)
  expect((await treinoAtivo())?.id).toBe(id)
})



test('cancele a ficha iniciada por engano ao trocar sem criar histórico', async () => {
  const { ficha } = await preparar()
  const antigo = await iniciarTreino(ficha.id)
  const novo = await iniciarTreino(undefined, 'cancelar')
  expect((await treinoAtivo())?.id).toBe(novo)
  const cancelado = (await tabela('treinos').get(antigo))!
  expect(cancelado.apagado_em).toBeTruthy()
  expect(cancelado.fim).toBeUndefined()
  expect(cancelado.descanso_fim).toBeNull()
  expect((await tabela('series_treino').where('treino_id').equals(antigo).toArray()).every(s => s.apagado_em)).toBe(true)
  expect((await tabela('treino_exercicios').where('treino_id').equals(antigo).toArray()).every(i => i.apagado_em)).toBe(true)
  expect(await tabela('treinos').filter(t => !!t.fim && !t.apagado_em).count()).toBe(0)
  expect((await tabela('fichas').get(ficha.id))?.apagado_em).toBeFalsy()
})

test('reverta o cancelamento se a nova ficha não puder iniciar', async () => {
  const { ficha } = await preparar()
  const antigo = await iniciarTreino(ficha.id)
  await expect(iniciarTreino('ficha-inexistente', 'cancelar')).rejects.toThrow('não está disponível')
  expect((await treinoAtivo())?.id).toBe(antigo)
  expect((await tabela('series_treino').where('treino_id').equals(antigo).toArray()).every(s => !s.apagado_em)).toBe(true)
})

test('cancelar não modifica um treino já finalizado', async () => {
  const { ficha } = await preparar()
  const id = await iniciarTreino(ficha.id)
  await tabela('treinos').update(id, { fim: new Date().toISOString() })
  await expect(cancelarTreino(id)).rejects.toThrow('já foi finalizado')
  expect((await tabela('treinos').get(id))?.apagado_em).toBeFalsy()
})

test('consulta de maior carga ignora séries de treinos removidos e restaura no desfazer (A07)', async () => {
  const { ficha, ex } = await preparar()
  const treino1 = await iniciarTreino(ficha.id)
  const series1 = await tabela('series_treino').where('treino_id').equals(treino1).sortBy('numero_serie')
  await concluirSerie({ ...series1[0], peso_digitado: 80, repeticoes: 10 })
  await tabela('treinos').update(treino1, { fim: new Date().toISOString() })

  const treino2 = await iniciarTreino()
  await adicionarExercicio((await tabela('treinos').get(treino2))!, ex)
  const series2 = await tabela('series_treino').where('treino_id').equals(treino2).sortBy('numero_serie')
  await concluirSerie({ ...series2[0], peso_digitado: 40, repeticoes: 10 })
  await tabela('treinos').update(treino2, { fim: new Date().toISOString() })

  expect(await maiorCarga(ex.id)).toBe(80)

  // Remover treino1 deve fazer a maior carga refletir apenas o treino ativo (40 kg)
  await removerTreino(treino1)
  expect(await maiorCarga(ex.id)).toBe(40)

  // Desfazer (restaurar treino1) restaura a maior carga (80 kg)
  await restaurarTreino(treino1)
  expect(await maiorCarga(ex.id)).toBe(80)
})

test('maior carga desconsidera aquecimento, séries pendentes e séries apagadas', async () => {
  const { ficha, ex } = await preparar()
  const treino = await iniciarTreino(ficha.id)
  const series = await tabela('series_treino').where('treino_id').equals(treino).sortBy('numero_serie')

  // Uma carga alta digitada, mas ainda não concluída, não é uma marca registrada.
  await tabela('series_treino').update(series[1].id, { peso_digitado: 250, peso_total: 250 })

  // Série de aquecimento com carga maior (100 kg)
  await concluirSerie({ ...series[0], tipo: 'aquecimento', peso_digitado: 100, repeticoes: 10 })
  expect(await maiorCarga(ex.id)).toBe(0)

  // Série normal com 60 kg
  await concluirSerie({ ...series[1], tipo: 'normal', peso_digitado: 60, repeticoes: 10 })

  // Deve ignorar o aquecimento e considerar apenas a série normal concluída (60 kg)
  expect(await maiorCarga(ex.id)).toBe(60)

  // Ao marcar a série normal como apagada, ela deixa de ser contabilizada
  await tabela('series_treino').update(series[1].id, { apagado_em: new Date().toISOString() })
  expect(await maiorCarga(ex.id)).toBe(0)
})

// --- Regressão: calorias do fechamento automático, aquecimento e modo de carga ---
async function comPeso(peso = 80) { await tabela('medidas_corporais').put({ ...criarRegistro(), data: '2026-10-01', peso }) }
async function recuarInicio(id: string, minutos: number) {
  const t = (await tabela('treinos').get(id))!
  await tabela('treinos').update(id, { inicio: new Date(Date.now() - minutos * 60000).toISOString() })
  return t
}
// O fechamento automático acontece quando o usuário inicia outra ficha e escolhe
// "Finalizar atual e iniciar outro": nenhuma tela mostra ou valida esse número.
async function fecharAutomaticamente(primeira: string) {
  const outra = { ...criarRegistro(), nome: 'B', ordem: 1 }
  const ex = (await tabela('exercicios').toArray()).find(e => e.tipo === 'forca' && e.modo_carga !== 'peso_corporal')!
  await salvarFicha(outra, [{ ...criarRegistro(), ficha_id: outra.id, exercicio_id: ex.id, ordem: 0, series_planejadas: 1, descanso_segundos: 90 }])
  await iniciarTreino(outra.id, true)
  return (await tabela('treinos').get(primeira))!
}
test('o treino aberto e abandonado não cobra o relógio sem nenhuma série concluída', async () => {
  const { ficha } = await preparar()
  await comPeso()
  const id = await iniciarTreino(ficha.id)
  await recuarInicio(id, 90)
  // Antes: contava os EXERCÍCIOS de força montados pela ficha, não o esforço,
  // e gravava caloriasMusculacao(80, 90) = 600 kcal no dia.
  expect((await fecharAutomaticamente(id)).calorias).toBe(0)
})
test('o fechamento automático desconta o cardio do treino e limita a duração', async () => {
  const { ficha } = await preparar()
  await comPeso()
  const id = await iniciarTreino(ficha.id)
  const serie = (await tabela('series_treino').where('treino_id').equals(id).toArray())[0]
  await concluirSerie(serie)
  await tabela('cardio_sessoes').put({ ...criarRegistro(), treino_id: id, data: '2026-11-01', tipo: 'corrida', duracao_minutos: 20, observacao: '' })
  await recuarInicio(id, 60)
  // 60 min de relógio − 20 min de esteira = 40 min de musculação. Antes, 400.
  expect((await fecharAutomaticamente(id)).calorias).toBe(267)
})
test('o treino esquecido um dia inteiro não grava milhares de calorias', async () => {
  const { ficha } = await preparar()
  await comPeso()
  const id = await iniciarTreino(ficha.id)
  await concluirSerie((await tabela('series_treino').where('treino_id').equals(id).toArray())[0])
  await recuarInicio(id, 1440)
  // Antes: 9600 kcal. O teto de 4 h dá 1600.
  expect((await fecharAutomaticamente(id)).calorias).toBe(1600)
})
test('sem peso cadastrado o fechamento automático grava desconhecido, não zero', async () => {
  const { ficha } = await preparar()
  const id = await iniciarTreino(ficha.id)
  await concluirSerie((await tabela('series_treino').where('treino_id').equals(id).toArray())[0])
  await recuarInicio(id, 60)
  // Antes: 0, e a sessão inteira desaparecia da conta do dia sem aviso.
  expect((await fecharAutomaticamente(id)).calorias).toBeUndefined()
})
test('o aquecimento não pré-preenche a próxima sessão como série normal', async () => {
  const { ficha, ex } = await preparar()
  const id = await iniciarTreino(ficha.id)
  const series = await tabela('series_treino').where('treino_id').equals(id).sortBy('numero_serie')
  await concluirSerie({ ...series[0], tipo: 'aquecimento', peso_digitado: 20, repeticoes: 15 })
  await concluirSerie({ ...series[1], peso_digitado: 100, repeticoes: 8 })
  await tabela('treinos').update(id, { fim: new Date().toISOString() })
  const proximo = await iniciarTreino(ficha.id)
  const novas = await tabela('series_treino').where('treino_id').equals(proximo).sortBy('numero_serie')
  // Antes, a primeira série da nova sessão nascia com 20 kg e 15 reps — a carga
  // do aquecimento — como tipo 'normal', contradizendo a "Maior carga" ao lado.
  expect(novas.map(s => [s.peso_digitado, s.repeticoes])).toEqual([[100, 8], [100, 8]])
  expect(await maiorCarga(ex.id)).toBe(100)
})
test('corrigir o cadastro de peso corporal para carga total volta a valer', async () => {
  const { ficha, ex } = await preparar()
  await tabela('exercicios').update(ex.id, { modo_carga: 'peso_corporal' })
  const id = await iniciarTreino(ficha.id)
  for (const s of await tabela('series_treino').where('treino_id').equals(id).toArray()) await concluirSerie(s)
  await tabela('treinos').update(id, { fim: new Date().toISOString() })
  await tabela('exercicios').update(ex.id, { modo_carga: 'total' })
  const proximo = await iniciarTreino(ficha.id)
  // Antes, só a mudança PARA peso_corporal se propagava: as séries nasciam
  // peso_corporal para sempre, sem coluna de carga e com volume zero.
  expect((await tabela('series_treino').where('treino_id').equals(proximo).toArray()).every(s => s.modo_carga === 'total')).toBe(true)
})
test('a preferência de total x por lado da série anterior continua valendo', async () => {
  const { ficha, ex } = await preparar()
  await tabela('exercicios').update(ex.id, { modo_carga: 'total' })
  const id = await iniciarTreino(ficha.id)
  for (const s of await tabela('series_treino').where('treino_id').equals(id).toArray()) await concluirSerie({ ...s, modo_carga: 'por_lado', peso_digitado: 30 })
  await tabela('treinos').update(id, { fim: new Date().toISOString() })
  const proximo = await iniciarTreino(ficha.id)
  expect((await tabela('series_treino').where('treino_id').equals(proximo).toArray()).every(s => s.modo_carga === 'por_lado')).toBe(true)
})

test('treino de ontem termina na ultima serie e permite iniciar a mesma ficha novamente', async () => {
 const { ficha } = await preparar()
 await comPeso()
 const id = await iniciarTreino(ficha.id)
 const ontem = new Date(); ontem.setDate(ontem.getDate()-1); ontem.setHours(18,0,0,0)
 const inicio=ontem.toISOString(),ultima=new Date(ontem.getTime()+90*60000).toISOString()
 await tabela('treinos').update(id,{inicio,data:inicio.slice(0,10)})
 const series=await tabela('series_treino').where('treino_id').equals(id).toArray()
 await tabela('series_treino').update(series[0].id,{concluida_em:ultima,peso_total:30})
 await tabela('series_treino').update(series[1].id,{concluida_em:new Date(ontem.getTime()+120*60000).toISOString(),apagado_em:new Date().toISOString()})
 const novo=await iniciarTreino(ficha.id,true)
 const antigo=(await tabela('treinos').get(id))!
 expect(novo).not.toBe(id);expect(antigo.fim).toBe(ultima);expect(antigo.duracao_minutos).toBe(90)
 expect(antigo.calorias).toBe(600);expect(antigo.apagado_em).toBeNull()
 expect(Date.parse(antigo.atualizado_em)).toBeGreaterThan(Date.parse(ultima))
 expect((await tabela('series_treino').get(series[0].id))?.concluida_em).toBe(ultima)
})

test('treino antigo sem serie concluida nao inventa horario nem cancela o registro', async () => {
 const { ficha }=await preparar(),id=await iniciarTreino(ficha.id)
 await tabela('treinos').update(id,{data:'2026-01-01',inicio:'2026-01-01T18:00:00Z'})
 await expect(iniciarTreino(ficha.id,true)).rejects.toThrow('Nenhuma série concluída')
 expect((await tabela('treinos').get(id))?.fim).toBeUndefined()
 expect(await tabela('treinos').count()).toBe(1)
})
