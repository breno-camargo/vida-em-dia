import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { beforeEach, expect, test } from 'vitest'
import { banco, tabela } from './banco'
import { iniciarBanco } from './configuracoes'
import { criarRegistro, repositorio } from './repositorio'
import { camposDaModalidade } from './detalhesCardio'
import { caloriasCardio, novoCardio, salvarCardio, velocidadeCardio, ritmoCardio, gastoDoDia, recordesCardio, recordesCardioDaLista, distanciaDaPiscina, tiposCardio, modoGastoDoDia, totalParcialDoDia, limparCamposDeOutraModalidade } from './cardio'
import type { CardioSessao } from './modelos'
import { feriadosNacionais, iniciarFeriados, salvarAtividade, salvarFormularioAtividade, tipoDia } from './atividade'
import { salvarMedida } from './medidas'
import { iniciarBiblioteca } from './biblioteca'
import { iniciarTreino, completarCardioDaFicha, concluirSerie, adicionarExercicio } from './treinos'
import { salvarFicha } from './fichas'
beforeEach(async()=>{await banco.delete();await banco.open();await iniciarBanco()})
test.each(['novo','dia'] as const)('cadastrar outro dia pela intenção %s preserva integralmente a atividade de hoje',async intencao=>{
 await salvarAtividade('2026-10-16',1000,150)
 const hoje=(await tabela('atividade_diaria').toArray())[0]
 await salvarFormularioAtividade('2026-10-15',2000,300,intencao,hoje)
 expect(await tabela('atividade_diaria').get(hoje.id)).toEqual(hoje)
 const outro=await tabela('atividade_diaria').where('data').equals('2026-10-15').first()
 expect(outro?.id).not.toBe(hoje.id)
 expect(outro).toMatchObject({passos:2000,calorias_gastas:300})
 expect(await tabela('atividade_diaria').count()).toBe(2)
})
test('mover atividade exige intenção de editar e confirmação explícita',async()=>{
 await salvarAtividade('2026-10-16',1000,150)
 const hoje=(await tabela('atividade_diaria').toArray())[0]
 await expect(salvarFormularioAtividade('2026-10-15',1000,150,'editar',hoje)).rejects.toThrow('Confirme')
 expect(await tabela('atividade_diaria').get(hoje.id)).toEqual(hoje)
 await salvarFormularioAtividade('2026-10-15',1000,150,'editar',hoje,true)
 expect(await tabela('atividade_diaria').count()).toBe(1)
 expect(await tabela('atividade_diaria').get(hoje.id)).toMatchObject({data:'2026-10-15',passos:1000,calorias_gastas:150})
})
test('cadastro de outro dia não sobrescreve destino ocupado, mesmo recebendo registro de hoje',async()=>{
 await salvarAtividade('2026-10-16',1000,150);await salvarAtividade('2026-10-15',500,80)
 const antes=await tabela('atividade_diaria').orderBy('data').toArray()
 const hoje=antes.find(r=>r.data==='2026-10-16')!
 await expect(salvarFormularioAtividade('2026-10-15',2000,300,'novo',hoje)).rejects.toThrow('Já existe')
 expect(await tabela('atividade_diaria').orderBy('data').toArray()).toEqual(antes)
})
test('salve valores do rascunho na data corrigida sem criar um registro no dia inicial',async()=>{
 await salvarAtividade('2026-01-02',1000,123,{})
 const registros=await tabela('atividade_diaria').toArray()
 expect(registros).toHaveLength(1)
 expect(registros[0]).toMatchObject({data:'2026-01-02',passos:1000,calorias_gastas:123})
})
test('corrija a data de atividade salva mantendo ID, passos e calorias, sem duplicar o registro',async()=>{
 await salvarAtividade('2026-01-02',1000,123)
 const original=(await tabela('atividade_diaria').toArray())[0]
 await salvarAtividade('2026-01-03',original.passos,original.calorias_gastas,{...original,moverData:true})
 const registros=await tabela('atividade_diaria').toArray()
 expect(registros).toHaveLength(1)
 expect(registros[0]).toMatchObject({id:original.id,criado_em:original.criado_em,data:'2026-01-03',passos:1000,calorias_gastas:123})
 expect(Date.parse(registros[0].atualizado_em)).toBeGreaterThan(Date.parse(original.atualizado_em))
 expect(await tabela('atividade_diaria').where('data').equals('2026-01-02').count()).toBe(0)
 expect(registros[0].tipo_dia).toBe('fds_feriado')
 expect(registros[0].meta_passos_aplicada).toBe(4000)
})
test('bloqueie mudança para data ocupada sem alterar nenhum dos dois registros',async()=>{
 await salvarAtividade('2026-01-02',1000,123);await salvarAtividade('2026-01-03',2000,456)
 const antes=await tabela('atividade_diaria').orderBy('data').toArray()
 await expect(salvarAtividade('2026-01-03',1000,123,{...antes[0],moverData:true})).rejects.toThrow('Já existe')
 expect(await tabela('atividade_diaria').orderBy('data').toArray()).toEqual(antes)
 await expect(salvarAtividade('2026-01-03',3000,789,{})).rejects.toThrow('Já existe')
 expect(await tabela('atividade_diaria').orderBy('data').toArray()).toEqual(antes)
})
test('rejeite edição de atividade removida ou modificada em outra operação',async()=>{
 await salvarAtividade('2026-01-02',1000,123)
 const original=(await tabela('atividade_diaria').toArray())[0]
 await salvarAtividade('2026-01-02',2000,456)
 await expect(salvarAtividade('2026-01-03',1000,123,original)).rejects.toThrow('mudou')
 expect((await tabela('atividade_diaria').get(original.id))?.passos).toBe(2000)
 await repositorio('atividade_diaria').apagar(original.id)
 await expect(salvarAtividade('2026-01-03',1000,123,original)).rejects.toThrow('removido')
})
test('calcule velocidade e ritmo sem inventar distância ou passos',()=>{
 const s={...novoCardio('corrida'),duracao_minutos:30,distancia_km:5}
 expect(velocidadeCardio(s)).toBe(10)
 expect(ritmoCardio(s)).toBe('6:00 min/km')
 expect(velocidadeCardio({...s,velocidade_media_kmh:9})).toBe(9)
 expect(ritmoCardio({...s,distancia_km:undefined})).toBeUndefined()
 expect(s.passos).toBeUndefined()
})
test('preserve calorias da máquina e aplique fator somente na soma',async()=>{
 const s={...novoCardio(),data:'2026-01-03',duracao_minutos:30,calorias_informadas:200}
 await salvarCardio(s)
 const salva=(await tabela('cardio_sessoes').get(s.id))!
 expect(salva.calorias_informadas).toBe(200)
 expect(salva.calorias_estimadas).toBeUndefined()
 expect(caloriasCardio(salva,80)).toBe(160)
 expect(caloriasCardio({...salva,calorias_informadas:0},80)).toBe(0)
})
test('estime pelo último peso até a data, respeite exclusões e ausência de peso',async()=>{
 const semPeso={...novoCardio('eliptico'),data:'2026-01-03',duracao_minutos:30}
 await salvarCardio(semPeso)
 expect((await tabela('cardio_sessoes').get(semPeso.id))?.calorias_estimadas).toBeUndefined()
 await salvarMedida({...criarRegistro(),data:'2026-01-01',peso:70})
 const apagada={...criarRegistro(),data:'2026-01-02',peso:80};await salvarMedida(apagada);await repositorio('medidas_corporais').apagar(apagada.id)
 await salvarMedida({...criarRegistro(),data:'2026-01-04',peso:90})
 await salvarCardio(semPeso)
 expect((await tabela('cardio_sessoes').get(semPeso.id))?.calorias_estimadas).toBe(175)
})
test('evite duplicar o total do relógio com treino e cardio',async()=>{
 const config=(await tabela('configuracoes').where('chave').equals('principal').first())!
 await salvarAtividade('2026-01-03',5000,100)
 const atividade=(await tabela('atividade_diaria').where('data').equals('2026-01-03').first())!
 const treino={...criarRegistro(),data:atividade.data,inicio:'2026-01-03T10:00:00Z',fim:'2026-01-03T11:00:00Z',observacao:'',calorias:300}
 const cardio={...novoCardio(),data:atividade.data,duracao_minutos:30,calorias_informadas:200}
 expect(gastoDoDia(atividade.data,[treino],[cardio],atividade,{...config,fator_calorias_cardio:80})).toBe(560)
 // O registro agora guarda o modo vigente quando foi gravado, então a asserção
 // original (registro gravado em 'soma' + configuração 'total_manual' ⇒ 100)
 // descrevia justamente a reinterpretação do histórico que passou a ser bug.
 // Mantido o que ela queria fixar — no total_manual o total é só o informado —
 // nos dois casos em que o modo do dia é total_manual: registro antigo sem o
 // campo, que segue a configuração, e registro gravado nesse modo.
 expect(gastoDoDia(atividade.data,[treino],[cardio],{...atividade,modo_calorias_gastas_aplicado:undefined},{...config,modo_calorias_gastas:'total_manual'})).toBe(100)
 expect(gastoDoDia(atividade.data,[treino],[cardio],{...atividade,modo_calorias_gastas_aplicado:'total_manual'},config)).toBe(100)
 expect(gastoDoDia(atividade.data,[treino],[cardio],undefined,{...config,modo_calorias_gastas:'total_manual'})).toBeUndefined()
})
test('preserve metas aplicadas mesmo depois de alterar configurações',async()=>{
 await iniciarFeriados(2026)
 await salvarAtividade('2026-10-12',4000,200)
 const config=(await tabela('configuracoes').where('chave').equals('principal').first())!
 await tabela('configuracoes').update(config.id,{meta_passos_fds_feriado:9000})
 await salvarAtividade('2026-10-12',5000,300)
 const registros=await tabela('atividade_diaria').toArray()
 expect(registros).toHaveLength(1)
 expect(registros[0].meta_passos_aplicada).toBe(4000)
 expect(registros[0].passos).toBe(5000)
 expect(registros[0].tipo_dia).toBe('fds_feriado')
})
test('inclua feriados sem duplicar nem restaurar datas removidas',async()=>{
 expect(feriadosNacionais(2026)).toContainEqual({data:'2026-04-03',nome:'Paixão de Cristo'})
 await iniciarFeriados(2026);await iniciarFeriados(2026)
 expect(await tabela('feriados').count()).toBe(10)
 const f=(await tabela('feriados').where('data').equals('2026-10-12').first())!
 expect(tipoDia('2026-10-12',await tabela('feriados').toArray())).toBe('fds_feriado')
 await repositorio('feriados').apagar(f.id);await iniciarFeriados(2026)
 expect(tipoDia('2026-10-12',await tabela('feriados').toArray())).toBe('util')
 expect(tipoDia('2026-10-11',[])).toBe('fds_feriado')
})
test('compare recordes só com sessões anteriores do mesmo tipo',()=>{
 const a={...novoCardio('corrida'),data:'2026-01-01',duracao_minutos:30,distancia_km:5}
 const b={...novoCardio('corrida'),data:'2026-01-02',duracao_minutos:35,distancia_km:7}
 expect(recordesCardio(a,[])).toEqual([])
 expect(recordesCardio(b,[a])).toEqual(['Maior duração','Maior distância','Melhor ritmo'])
 expect(recordesCardio(b,[{...a,tipo:'esteira'}])).toEqual([])
 expect(recordesCardio(b,[{...a,apagado_em:'agora'}])).toEqual([])
})
test('rejeite duração inválida e vínculo com treino de outra data',async()=>{
 await expect(salvarCardio(novoCardio())).rejects.toThrow('duração')
 const treino={...criarRegistro(),data:'2026-01-01',inicio:'2026-01-01T10:00:00Z',observacao:''}
 await tabela('treinos').add(treino)
 await expect(salvarCardio({...novoCardio(),data:'2026-01-02',duracao_minutos:20,treino_id:treino.id})).rejects.toThrow('mesma data')
 await expect(salvarAtividade('2026-01-02',-1,0)).rejects.toThrow('Confira')
})
test('abra ficha de cardio sem criar séries de força',async()=>{
 await iniciarBiblioteca()
 const ex=(await tabela('exercicios').where('nome').equals('Esteira').first())!
 const ficha={...criarRegistro(),nome:'Cardio',ordem:0}
 await salvarFicha(ficha,[{...criarRegistro(),ficha_id:ficha.id,exercicio_id:ex.id,ordem:0,series_planejadas:3,descanso_segundos:90}])
 const id=await iniciarTreino(ficha.id)
 expect(await tabela('series_treino').where('treino_id').equals(id).count()).toBe(0)
 expect((await tabela('treino_exercicios').where('treino_id').equals(id).first())?.tipo).toBe('cardio')
})


test('inclua cardio da ficha ao retomar sem duplicar nem alterar séries já feitas',async()=>{
 await iniciarBiblioteca()
 const exercicios=await tabela('exercicios').toArray(),forca=exercicios.find(e=>e.tipo==='forca')!,cardio=exercicios.find(e=>e.nome==='Esteira')!
 const ficha={...criarRegistro(),nome:'Retomar',ordem:0}
 const item={...criarRegistro(),ficha_id:ficha.id,exercicio_id:forca.id,ordem:0,series_planejadas:3,descanso_segundos:90}
 await salvarFicha(ficha,[item])
 const id=await iniciarTreino(ficha.id),serie=(await tabela('series_treino').where('treino_id').equals(id).first())!
 await concluirSerie({...serie,peso_digitado:5,repeticoes:12})
 const antes=await tabela('series_treino').where('treino_id').equals(id).toArray()
 await salvarFicha(ficha,[item,{...criarRegistro(),ficha_id:ficha.id,exercicio_id:cardio.id,ordem:1,series_planejadas:3,descanso_segundos:90}])
 expect(await iniciarTreino(ficha.id)).toBe(id)
 await Promise.all([completarCardioDaFicha(id),completarCardioDaFicha(id)])
 const planos=await tabela('treino_exercicios').where('treino_id').equals(id).toArray()
 expect(planos.filter(i=>i.tipo==='cardio')).toHaveLength(1)
 expect(await tabela('series_treino').where('treino_id').equals(id).toArray()).toEqual(antes)
 await repositorio('treino_exercicios').apagar(planos.find(i=>i.tipo==='cardio')!.id)
 await completarCardioDaFicha(id)
 expect((await tabela('treino_exercicios').where('treino_id').equals(id).filter(i=>!i.apagado_em).toArray()).filter(i=>i.tipo==='cardio')).toHaveLength(0)
})



test('retire cardio não registrado removido da ficha e preserve adições só do dia',async()=>{
 await iniciarBiblioteca()
 const exercicios=await tabela('exercicios').toArray(),forca=exercicios.find(e=>e.tipo==='forca')!,escada=exercicios.find(e=>e.nome==='Escada')!,esteira=exercicios.find(e=>e.nome==='Esteira')!,bike=exercicios.find(e=>e.nome==='Bicicleta ergométrica')!
 const ficha={...criarRegistro(),nome:'Atualizar cardio',ordem:0}
 const item=(exercicio_id:string,ordem:number)=>({...criarRegistro(),ficha_id:ficha.id,exercicio_id,ordem,series_planejadas:3,descanso_segundos:90})
 const f=item(forca.id,0),c=item(escada.id,1),e=item(esteira.id,2)
 await salvarFicha(ficha,[f,c])
 const id=await iniciarTreino(ficha.id),treino=(await tabela('treinos').get(id))!
 await adicionarExercicio(treino,bike)
 const antiga=(await tabela('treino_exercicios').where('treino_id').equals(id).filter(i=>i.exercicio_id===escada.id).first())!
 await tabela('treino_exercicios').update(antiga.id,{origem_ficha:undefined})
 await salvarFicha(ficha,[f,e])
 await iniciarTreino(ficha.id)
 const ativos=await tabela('treino_exercicios').where('treino_id').equals(id).filter(i=>!i.apagado_em).toArray()
 expect(ativos.map(i=>i.exercicio_id)).toContain(esteira.id)
 expect(ativos.map(i=>i.exercicio_id)).toContain(bike.id)
 expect(ativos.map(i=>i.exercicio_id)).not.toContain(escada.id)
 expect(await tabela('series_treino').where('treino_id').equals(id).count()).toBe(3)
 await salvarFicha(ficha,[f,c,e]);await completarCardioDaFicha(id)
 expect(await tabela('treino_exercicios').where('treino_id').equals(id).filter(i=>i.exercicio_id===escada.id&&!i.apagado_em).count()).toBe(1)
})

test('preserve cardio já registrado quando o planejamento da ficha mudar',async()=>{
 await iniciarBiblioteca()
 const exercicios=await tabela('exercicios').toArray(),forca=exercicios.find(e=>e.tipo==='forca')!,escada=exercicios.find(e=>e.nome==='Escada')!
 const ficha={...criarRegistro(),nome:'Preservar cardio',ordem:0}
 const f={...criarRegistro(),ficha_id:ficha.id,exercicio_id:forca.id,ordem:0,series_planejadas:3,descanso_segundos:90}
 await salvarFicha(ficha,[f,{...criarRegistro(),ficha_id:ficha.id,exercicio_id:escada.id,ordem:1,series_planejadas:3,descanso_segundos:90}])
 const id=await iniciarTreino(ficha.id),treino=(await tabela('treinos').get(id))!
 const s={...novoCardio('escada',id,treino.data),exercicio_id:escada.id,duracao_minutos:15,calorias_informadas:100}
 await salvarCardio(s)
 await salvarFicha(ficha,[f]);await completarCardioDaFicha(id)
 expect((await tabela('cardio_sessoes').get(s.id))?.calorias_informadas).toBe(100)
 expect(await tabela('treino_exercicios').where('treino_id').equals(id).filter(i=>i.exercicio_id===escada.id&&!i.apagado_em).count()).toBe(1)
})

test('todas as modalidades de cardio podem ser registradas e mantêm identidade no backup', async () => {
 const {tiposCardio}=await import('./tiposCardio')
 const {exportarBackup,validarBackup}=await import('./backup')
 for(const [tipo] of tiposCardio) await salvarCardio({...novoCardio(tipo),data:'2026-01-01',duracao_minutos:20})
 const arquivo=validarBackup(JSON.parse(JSON.stringify(await exportarBackup(false))))
 expect(arquivo.tabelas.cardio_sessoes.map(s=>s.tipo).sort()).toEqual(tiposCardio.map(([tipo])=>tipo).sort())
})

test('modalidades novas não inventam calorias e preservam as informadas', async () => {
 await salvarMedida({...criarRegistro(),data:'2026-01-01',peso:70})
 const natacao={...novoCardio('natacao'),data:'2026-01-02',duracao_minutos:30}
 await salvarCardio(natacao)
 expect((await tabela('cardio_sessoes').get(natacao.id))?.calorias_estimadas).toBeUndefined()
 await salvarCardio({...natacao,calorias_informadas:200})
 expect(caloriasCardio((await tabela('cardio_sessoes').get(natacao.id))!)).toBe(200)
 expect(recordesCardio({...natacao,id:'nova',tipo:'volei'},[natacao])).toEqual([])
})

test('cardio da ficha mantém a modalidade em vez de virar Outro ou confundir corrida com caminhada', async () => {
 const {tipoCardioDoExercicio}=await import('./tiposCardio')
 expect(tipoCardioDoExercicio('Natação')).toBe('natacao')
 expect(tipoCardioDoExercicio('Corrida na esteira')).toBe('corrida_esteira')
 expect(tipoCardioDoExercicio('Caminhada na esteira')).toBe('caminhada_esteira')
 expect(tipoCardioDoExercicio('Spinning')).toBe('spinning')
 expect(tipoCardioDoExercicio('Air bike')).toBe('airbike')
 expect(tipoCardioDoExercicio('Tênis, padel e beach tennis')).toBe('raquetes')
 expect(tipoCardioDoExercicio('Pular corda')).toBe('corda')
})
test('duração em minutos/segundos persiste sem arredondar para décimos de minuto', async () => {
 const {lerDuracaoCardio,partesDuracao}=await import('../utilitarios/duracaoCardio')
 const sessao={...novoCardio(),data:'2026-01-01',duracao_minutos:lerDuracaoCardio('1','33'),distancia_km:1}
 await salvarCardio(sessao)
 const salva=(await tabela('cardio_sessoes').get(sessao.id))!
 expect(partesDuracao(salva.duracao_minutos)).toEqual({minutos:1,segundos:33})
 expect(ritmoCardio(salva)).toBe('1:33 min/km')
})
test('distâncias em quilômetros e metros persistem com precisão de um metro', async () => {
 const {lerDistanciaCardio,partesDistancia}=await import('../utilitarios/distanciaCardio')
 for (const [km,m] of [['1','753'],['0','754']]) {
  const sessao={...novoCardio(),data:'2026-01-01',duracao_minutos:10,distancia_km:lerDistanciaCardio(km,m)}
  await salvarCardio(sessao)
  const salva=(await tabela('cardio_sessoes').get(sessao.id))!
  expect(partesDistancia(salva.distancia_km!)).toEqual({km:Number(km),metros:Number(m)})
 }
})
test('semeie os feriados do ano da data registrada antes de decidir o tipo do dia',async()=>{
 // App instalado em 2026: a tela só semeava 2026, então 25/12/2025 (quinta,
 // Natal) era decidido contra lista vazia e gravava para sempre a meta de dia
 // útil. O erro ficava no registro mesmo depois de o ano ser semeado.
 await iniciarFeriados(2026)
 await salvarAtividade('2025-12-25',3000,100)
 const natal=(await tabela('atividade_diaria').where('data').equals('2025-12-25').first())!
 expect(natal.tipo_dia).toBe('fds_feriado')
 expect(natal.meta_passos_aplicada).toBe(4000)
 expect(await tabela('feriados').where('data').equals('2025-12-25').count()).toBe(1)
 const feriados=await tabela('feriados').count()
 await salvarAtividade('2025-12-24',1000,50)
 expect(await tabela('feriados').count()).toBe(feriados)
 expect((await tabela('atividade_diaria').where('data').equals('2025-12-24').first())?.tipo_dia).toBe('util')
})
test('grave no dia o modo de calorias vigente e preserve-o ao reeditar o mesmo dia',async()=>{
 await salvarAtividade('2026-01-05',5000,2500)
 const config=(await tabela('configuracoes').where('chave').equals('principal').first())!
 expect((await tabela('atividade_diaria').where('data').equals('2026-01-05').first())?.modo_calorias_gastas_aplicado).toBe('soma')
 await tabela('configuracoes').update(config.id,{modo_calorias_gastas:'total_manual'})
 await salvarAtividade('2026-01-05',6000,2500)
 expect((await tabela('atividade_diaria').where('data').equals('2026-01-05').first())?.modo_calorias_gastas_aplicado).toBe('soma')
 await salvarAtividade('2026-01-06',1000,2500)
 expect((await tabela('atividade_diaria').where('data').equals('2026-01-06').first())?.modo_calorias_gastas_aplicado).toBe('total_manual')
})
test('trocar o modo de calorias não reinterpreta o histórico já gravado',async()=>{
 const config=(await tabela('configuracoes').where('chave').equals('principal').first())!
 await tabela('configuracoes').update(config.id,{modo_calorias_gastas:'total_manual'})
 await salvarAtividade('2026-01-05',5000,2500)
 const atividade=(await tabela('atividade_diaria').where('data').equals('2026-01-05').first())!
 const treino={...criarRegistro(),data:'2026-01-05',inicio:'2026-01-05T10:00:00Z',fim:'2026-01-05T11:00:00Z',observacao:'',calorias:400}
 const cardio={...novoCardio(),data:'2026-01-05',duracao_minutos:30,calorias_informadas:250}
 const soma={...config,modo_calorias_gastas:'soma' as const}
 expect(atividade.modo_calorias_gastas_aplicado).toBe('total_manual')
 expect(gastoDoDia('2026-01-05',[treino],[cardio],atividade,soma)).toBe(2500)
 // Registro antigo não tem o campo e volta a seguir a configuração, como era antes.
 expect(gastoDoDia('2026-01-05',[treino],[cardio],{...atividade,modo_calorias_gastas_aplicado:undefined},soma)).toBe(3150)
 expect(modoGastoDoDia(undefined,soma)).toBe('soma')
 expect(modoGastoDoDia(atividade,soma)).toBe('total_manual')
})
test('o backup aceita o modo aplicado do dia e recusa valor fora do enum',async()=>{
 const {exportarBackup,validarBackup}=await import('./backup')
 await salvarAtividade('2026-01-05',5000,2500)
 const arquivo=JSON.parse(JSON.stringify(await exportarBackup(false)))
 const linha=arquivo.tabelas.atividade_diaria[0]
 expect(linha.modo_calorias_gastas_aplicado).toBe('soma')
 expect(()=>validarBackup(arquivo)).not.toThrow()
 linha.modo_calorias_gastas_aplicado='relogio'
 expect(()=>validarBackup(arquivo)).toThrow('Modo de calorias do dia inválido')
 linha.modo_calorias_gastas_aplicado=1
 expect(()=>validarBackup(arquivo)).toThrow('Texto inválido em atividade_diaria')
 // Opcional: registro gravado antes do campo não pode ser recusado.
 delete linha.modo_calorias_gastas_aplicado
 expect(()=>validarBackup(arquivo)).not.toThrow()
})
test('o total parcial vê cardio sem estimativa e treino sem peso, e não existe no total manual',async()=>{
 const config=(await tabela('configuracoes').where('chave').equals('principal').first())!
 await salvarAtividade('2026-01-05',5000,100)
 const atividade=(await tabela('atividade_diaria').where('data').equals('2026-01-05').first())!
 const semEstimativa={...novoCardio('boxe'),data:'2026-01-05',duracao_minutos:30}
 const comCalorias={...novoCardio('corrida'),data:'2026-01-05',duracao_minutos:30,calorias_informadas:300}
 const semPeso={...criarRegistro(),data:'2026-01-05',inicio:'2026-01-05T10:00:00Z',fim:'2026-01-05T11:00:00Z',observacao:''}
 expect(totalParcialDoDia('2026-01-05',[],[comCalorias],atividade,config)).toBe(false)
 expect(totalParcialDoDia('2026-01-05',[],[semEstimativa],atividade,config)).toEqual({cardio:true,treino:false})
 expect(totalParcialDoDia('2026-01-05',[semPeso],[comCalorias],atividade,config)).toEqual({cardio:false,treino:true})
 expect(totalParcialDoDia('2026-01-05',[semPeso],[semEstimativa],atividade,config)).toEqual({cardio:true,treino:true})
 expect(totalParcialDoDia('2026-01-05',[{...semPeso,calorias:0}],[comCalorias],atividade,config)).toBe(false)
 expect(totalParcialDoDia('2026-01-05',[{...semPeso,fim:undefined}],[comCalorias],atividade,config)).toBe(false)
 expect(totalParcialDoDia('2026-01-05',[{...semPeso,apagado_em:'agora'}],[{...semEstimativa,apagado_em:'agora'}],atividade,config)).toBe(false)
 expect(totalParcialDoDia('2026-01-04',[semPeso],[semEstimativa],undefined,config)).toBe(false)
 // No total_manual o cardio nem entra na conta: o aviso contradizia a nota do modo.
 expect(totalParcialDoDia('2026-01-05',[semPeso],[semEstimativa],{...atividade,modo_calorias_gastas_aplicado:'total_manual'},config)).toBe(false)
 expect(totalParcialDoDia('2026-01-05',[semPeso],[semEstimativa],undefined,{...config,modo_calorias_gastas:'total_manual'})).toBe(false)
 const fonte=readFileSync(new URL('../componentes/AtividadeHoje.tsx',import.meta.url),'utf8')
 expect(fonte).toContain('totalParcialDoDia(hoje,dados.treinos,dados.cardio,registro,config)')
})
test('trocar a modalidade descarta campos órfãos e preserva os que a nova aceita',()=>{
 const opcionais=['distancia_km','velocidade_media_kmh','inclinacao_pct','passos','cadencia_rpm','potencia_watts','comprimentos_piscina','piscina_metros'] as const
 const corrida={...novoCardio('corrida'),data:'2026-01-05',duracao_minutos:30,distancia_km:5,velocidade_media_kmh:10,passos:6000,fc_media:140,fc_max:170,calorias_informadas:300,observacao:'teste',treino_id:'t1'}
 const boxe=limparCamposDeOutraModalidade({...corrida,tipo:'boxe'})
 expect(boxe.distancia_km).toBeUndefined()
 expect(boxe.velocidade_media_kmh).toBeUndefined()
 expect(boxe.passos).toBeUndefined()
 expect(boxe).toMatchObject({tipo:'boxe',data:'2026-01-05',duracao_minutos:30,fc_media:140,fc_max:170,calorias_informadas:300,observacao:'teste',treino_id:'t1'})
 // distancia_km vale para toda modalidade de deslocamento: não pode ser apagada à toa.
 expect(limparCamposDeOutraModalidade({...corrida,tipo:'esteira',inclinacao_pct:3})).toMatchObject({distancia_km:5,velocidade_media_kmh:10,passos:6000,inclinacao_pct:3})
 const natacao=limparCamposDeOutraModalidade({...corrida,tipo:'natacao',comprimentos_piscina:20,piscina_metros:25})
 expect(natacao).toMatchObject({distancia_km:5,velocidade_media_kmh:10,comprimentos_piscina:20,piscina_metros:25})
 expect(natacao.passos).toBeUndefined()
 const todos={...corrida,inclinacao_pct:3,cadencia_rpm:80,potencia_watts:150,comprimentos_piscina:20,piscina_metros:25}
 for(const [tipo] of tiposCardio){
  const limpa=limparCamposDeOutraModalidade({...todos,tipo})
  expect(opcionais.filter(c=>limpa[c]!==undefined).slice().sort()).toEqual([...camposDaModalidade(tipo)].sort())
 }
 const fonte=readFileSync(new URL('../componentes/EditorCardio.tsx',import.meta.url),'utf8')
 expect(fonte).toContain('limparCamposDeOutraModalidade({...d,tipo:tiposCardio[i][0]})')
})
test('calorias informadas em zero não apagam a estimativa nem fingem total completo',async()=>{
 await salvarMedida({...criarRegistro(),data:'2026-01-01',peso:70})
 const s={...novoCardio('corrida'),data:'2026-01-05',duracao_minutos:45,calorias_informadas:0}
 await salvarCardio(s)
 const salva=(await tabela('cardio_sessoes').get(s.id))!
 expect(salva.calorias_informadas).toBeUndefined()
 expect(salva.calorias_estimadas).toBe(394)
 expect(caloriasCardio(salva)).toBe(394)
 expect(totalParcialDoDia('2026-01-05',[],[salva],undefined,(await tabela('configuracoes').where('chave').equals('principal').first())!)).toBe(false)
 // fator 0 é outra coisa e continua valendo: desliga a contribuição do cardio na
 // soma sem perder o valor informado ou estimado da sessão.
 const config=(await tabela('configuracoes').where('chave').equals('principal').first())!
 expect(caloriasCardio(salva,0)).toBe(0)
 expect(gastoDoDia('2026-01-05',[],[salva],undefined,{...config,fator_calorias_cardio:0})).toBe(0)
})
test('o resumo do dia formata distância pelo mesmo utilitário da tela Cardio',async()=>{
 const {formatarDistanciaCardio}=await import('../utilitarios/distanciaCardio')
 expect(formatarDistanciaCardio(0.754)).toBe('754 m')
 expect((0.754).toLocaleString('pt-BR')).toBe('0,754')
 const fonte=readFileSync(new URL('../componentes/ResumoCardioDia.tsx',import.meta.url),'utf8')
 expect(fonte).toContain('formatarDistanciaCardio(s.distancia_km)')
 expect(fonte).not.toContain('distancia_km.toLocaleString')
})
test('natação por piscina vira distância em km sem apagar os comprimentos informados',async()=>{
 const natacao={...novoCardio('natacao'),data:'2026-01-05',duracao_minutos:30,comprimentos_piscina:40,piscina_metros:25}
 await salvarCardio(natacao)
 const salva=(await tabela('cardio_sessoes').get(natacao.id))!
 expect(salva.distancia_km).toBe(1)
 // Os campos de piscina continuam gravados: o usuário informou em comprimentos.
 expect(salva).toMatchObject({comprimentos_piscina:40,piscina_metros:25})
 expect(velocidadeCardio(salva)).toBe(2)
 expect(ritmoCardio(salva)).toBe('30:00 min/km')
 // Distância informada à mão tem precedência e não pode ser sobrescrita.
 await salvarCardio({...natacao,id:'manual',distancia_km:1.5})
 expect((await tabela('cardio_sessoes').get('manual'))?.distancia_km).toBe(1.5)
 // Com só um dos dois campos não há produto: nada a derivar.
 const meio={...novoCardio('natacao'),data:'2026-01-05',duracao_minutos:30,comprimentos_piscina:40}
 await salvarCardio(meio)
 expect((await tabela('cardio_sessoes').get(meio.id))?.distancia_km).toBeUndefined()
 // Campos de piscina vindos de um backup editado à mão não viram distância numa
 // modalidade que não é natação.
 const corrida={...novoCardio('corrida'),data:'2026-01-05',duracao_minutos:30,comprimentos_piscina:40,piscina_metros:25}
 await salvarCardio(corrida)
 expect((await tabela('cardio_sessoes').get(corrida.id))?.distancia_km).toBeUndefined()
 expect(distanciaDaPiscina({tipo:'natacao',comprimentos_piscina:33,piscina_metros:33.3})).toBe(1.099)
 expect(distanciaDaPiscina({tipo:'boxe',comprimentos_piscina:40,piscina_metros:25})).toBeUndefined()
 expect(distanciaDaPiscina({tipo:'natacao'})).toBeUndefined()
})
// Conjunto sintético com empate exato de (data, criado_em), sessão apagada, tipos
// misturados e sessões sem distância: é o que separa a passada única do original.
const listaRecordes=():CardioSessao[]=>{
 const s=(id:string,tipo:CardioSessao['tipo'],data:string,criado_em:string,duracao_minutos:number,distancia_km?:number,apagado_em?:string)=>({...novoCardio(tipo),id,data,criado_em,duracao_minutos,distancia_km,apagado_em:apagado_em??null})
 return [
  s('c1','corrida','2026-01-01','2026-01-01T10:00:00Z',30,5),
  s('c2','corrida','2026-01-01','2026-01-01T10:00:00Z',40,8),
  s('c3','corrida','2026-01-02','2026-01-02T09:00:00Z',35,7),
  s('c4','corrida','2026-01-03','2026-01-03T09:00:00Z',50,10,'agora'),
  s('c5','corrida','2026-01-04','2026-01-04T09:00:00Z',45,10),
  s('c6','corrida','2026-01-05','2026-01-05T09:00:00Z',60),
  s('c7','corrida','2026-01-06','2026-01-06T09:00:00Z',10,3),
  s('e1','esteira','2026-01-01','2026-01-01T08:00:00Z',20),
  s('e2','esteira','2026-01-02','2026-01-02T08:00:00Z',25,4),
  s('n1','natacao','2026-01-01','2026-01-01T07:00:00Z',30),
  s('n2','natacao','2026-01-01','2026-01-01T11:00:00Z',30),
 ]
}
test('recordes de toda a lista numa passada só equivalem a recordesCardio sessão por sessão',()=>{
 const lista=listaRecordes()
 const mapa=recordesCardioDaLista(lista)
 for(const s of lista) expect([s.id,mapa.get(s.id)]).toEqual([s.id,recordesCardio(s,lista)])
 // Ancora o conteúdo esperado para o teste não passar com as duas implementações
 // igualmente quebradas.
 expect(mapa.get('c1')).toEqual([])
 expect(mapa.get('c2')).toEqual([])
 expect(mapa.get('c3')).toEqual([])
 expect(mapa.get('c4')).toEqual(['Maior duração','Maior distância'])
 expect(mapa.get('c5')).toEqual(['Maior duração','Maior distância','Melhor ritmo'])
 expect(mapa.get('c6')).toEqual(['Maior duração'])
 expect(mapa.get('c7')).toEqual(['Melhor ritmo'])
 expect(mapa.get('e2')).toEqual(['Maior duração'])
 expect(mapa.get('n2')).toEqual([])
 expect(recordesCardioDaLista([])).toEqual(new Map())
})
test('a tela Cardio calcula recordes e vínculo de treino fora do map',()=>{
 const fonte=readFileSync(new URL('../telas/Cardio.tsx',import.meta.url),'utf8')
 expect(fonte).toContain('recordesCardioDaLista(dados?.sessoes??[])')
 expect(fonte).not.toContain('recordesCardio(s,dados.sessoes)')
 expect(fonte).toContain('treinosPorId.get(s.treino_id)')
 expect(fonte).not.toContain('dados.treinos.find(')
})
