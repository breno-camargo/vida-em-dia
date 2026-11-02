import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { beforeEach, expect, test } from 'vitest'
import { abrirIdentidade, banco, criarBancoIdentidade, tabela } from './banco'
import { consultarLegado, importarLegado } from './legado'
import { iniciarBanco } from './configuracoes'
import { criarRegistro } from './repositorio'
import { dataMedida } from './medidas'
import { exportarBackup, importarBackup } from './backup'

const a='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
beforeEach(async()=>{await Dexie.delete('vida-em-dia');await abrirIdentidade(a);await banco.delete();await banco.open();await iniciarBanco()})
test('detecção não cria legado ausente nem atribui registros automaticamente',async()=>{
 expect(await consultarLegado(a)).toBeNull()
 expect((await indexedDB.databases()).some(d=>d.name==='vida-em-dia')).toBe(false)
})
test('legado só consulta proprietário atual; sem dono requer confirmação e origem fica intacta',async()=>{
 const antigo=criarBancoIdentidade('vida-em-dia');await antigo.open()
 const ficha=(id:string,dono:string|null)=>({...criarRegistro(dono),id,nome:id,ordem:0})
 await antigo.table('fichas').bulkPut([ficha('A',a),ficha('B',b),ficha('V',null)])
 await antigo.table('fotos').bulkPut([
 {...criarRegistro(a),id:'fotoA',tipo:'maquina',data:'2026-10-21',angulo:null,tamanho_bytes:1,imagem_local:new Blob(['A'],{type:'image/png'})},
 {...criarRegistro(b),id:'fotoB',tipo:'maquina',data:'2026-10-21',angulo:null,tamanho_bytes:1,imagem_local:new Blob(['B'],{type:'image/png'})}])
 const versao=antigo.verno;antigo.close()
 expect((await consultarLegado(a))?.fichas.map(r=>r.id)).toEqual(['A'])
 expect((await consultarLegado(a))?.fotos.map(r=>r.id)).toEqual(['fotoA'])
 expect(await tabela('fichas').count()).toBe(0)
 await expect(importarLegado(a,true,false)).rejects.toThrow('Confirme')
 await importarLegado(a,false,true)
 expect((await tabela('fichas').toArray()).map(r=>r.id)).toEqual(['A'])
 await importarLegado(a,true,true)
 expect((await tabela('fichas').get('V'))?.user_id).toBe(a)
 expect(await tabela('fichas').get('B')).toBeUndefined()
 const leitura=new Dexie('vida-em-dia',{autoOpen:false});await leitura.open()
 expect(leitura.verno).toBe(versao)
 expect((await leitura.table('fichas').get('V')).user_id).toBeNull()
 expect(await leitura.table('fichas').count()).toBe(3);leitura.close()
})
test('backup exclui fila e proprietários estranhos; importação força identidade atual',async()=>{
 await tabela('fichas').put({...criarRegistro(b),id:'estranha',nome:'B',ordem:0})
 let backup=await exportarBackup()
 expect(backup.tabelas.fichas).toEqual([])
 expect(backup.tabelas.pendencias).toBeUndefined()
 backup.tabelas.fichas.push({...criarRegistro(b),id:'importada',nome:'Original B',ordem:0})
 await importarBackup(backup,'mesclar')
 expect((await tabela('fichas').get('importada'))?.user_id).toBe(a)
 await abrirIdentidade(null);await banco.delete();await banco.open();await iniciarBanco()
 backup=await exportarBackup();backup.tabelas.fichas.push({...criarRegistro(a),id:'visitante',nome:'Visitante',ordem:0})
 await importarBackup(backup,'mesclar')
 expect((await tabela('fichas').get('visitante'))?.user_id).toBeNull()
})

// --- Regressão: o perfil legado SUBSTITUÍA o atual (dados sintéticos) ---
const perfilLegado=(dono:string)=>({...criarRegistro(dono),chave:'principal',tema:'escuro',unidade:'kg',
 meta_passos_util:12000,meta_passos_fds_feriado:6000,meta_calorias_gastas_util:700,meta_calorias_gastas_fds_feriado:400,
 meta_kcal_util:2200,meta_kcal_fds_feriado:2400,meta_agua_ml:3000,meta_treinos_semana:4,fator_calorias_cardio:100,
 modo_calorias_gastas:'soma',prompt_ia_modelo:'',dia_lembrete_medidas:1,dias_lembrete_backup:7,sync_automatico:true,
 ultimo_backup:'2020-01-01T00:00:00.000Z',ultima_sincronizacao:'2020-01-01T00:00:00.000Z'})
test('importar legado completa o perfil atual sem apagar o que ele já tinha',async()=>{
 // Perfil da conta atual, com tudo o que o legado antigo não conhece.
 const atual=await tabela('configuracoes').where('chave').equals('principal').first()
 await tabela('configuracoes').update(atual!.id,{altura_cm:178,meta_peso:82,meta_proteina:170,garrafa_ml:750,
  data_nascimento:'1990-05-10',sexo_calculo_energia:'masculino',nivel_atividade_energia:'moderada',
  nivel_atividade_energia_definido:true,alimentos_comuns_ocultos:['arroz'],meta_cardio_min_semana:150,
  ultimo_backup:'2026-10-30T00:00:00.000Z',ultima_sincronizacao:'2026-10-31T00:00:00.000Z',sync_automatico:false})
 const antigo=criarBancoIdentidade('vida-em-dia');await antigo.open()
 await antigo.table('configuracoes').put(perfilLegado(a));antigo.close()
 await importarLegado(a,false,true)
 const depois=await tabela('configuracoes').where('chave').equals('principal').first()
 // A linha continua sendo a mesma: o legado não cria um segundo perfil.
 expect(depois!.id).toBe(atual!.id)
 expect(await tabela('configuracoes').count()).toBe(1)
 // O que só o perfil atual tinha sobrevive: antes, o put do backup zerava tudo
 // isto e o atualizado_em forjado fazia o perfil mutilado ganhar o LWW e subir
 // para os outros aparelhos.
 expect(depois!.altura_cm).toBe(178)
 expect(depois!.meta_peso).toBe(82)
 expect(depois!.meta_proteina).toBe(170)
 expect(depois!.garrafa_ml).toBe(750)
 expect(depois!.data_nascimento).toBe('1990-05-10')
 expect(depois!.sexo_calculo_energia).toBe('masculino')
 expect(depois!.nivel_atividade_energia).toBe('moderada')
 expect(depois!.alimentos_comuns_ocultos).toEqual(['arroz'])
 expect(depois!.meta_cardio_min_semana).toBe(150)
 // O que o legado traz é o que o usuário pediu para importar.
 expect(depois!.meta_passos_util).toBe(12000)
 expect(depois!.meta_kcal_util).toBe(2200)
 // Campos de aparelho nunca vêm do arquivo importado, como em motor.ts.
 expect(depois!.ultimo_backup).toBe('2026-10-30T00:00:00.000Z')
 expect(depois!.ultima_sincronizacao).toBe('2026-10-31T00:00:00.000Z')
 expect(depois!.sync_automatico).toBe(false)
})

// --- Regressão: uma colisão de data derrubava a importação inteira (dados sintéticos) ---
const metaDia=(dono:string,data:string,kcal:number)=>({...criarRegistro(dono),data,tipo_dia:'util' as const,meta_kcal_aplicada:kcal,origem_meta:'manual' as const})
test('colisão de data única descarta só a linha, não a importação legada inteira',async()=>{
 // A linha de hoje de consumo_diario_meta já existe antes de qualquer importação:
 // registrarReferenciaHoje a cria no instante em que a tela Comida abre.
 const hoje=dataMedida()
 const atual=metaDia(a,hoje,2100);await tabela('consumo_diario_meta').add(atual)
 const antigo=criarBancoIdentidade('vida-em-dia');await antigo.open()
 await antigo.table('consumo_diario_meta').bulkPut([metaDia(a,hoje,1800),metaDia(a,'2026-01-05',1900)])
 await antigo.table('fichas').put({...criarRegistro(a),id:'ficha-legada',nome:'Ficha legada',ordem:0})
 antigo.close()
 await importarLegado(a,false,true)
 // O resto do lote entra: antes, uma linha custava TODA a importação.
 expect((await tabela('fichas').get('ficha-legada'))?.nome).toBe('Ficha legada')
 const metas=await tabela('consumo_diario_meta').toArray()
 expect(metas.map(r=>r.data).sort()).toEqual([hoje,'2026-01-05'].sort())
 // A data que a conta não tinha vem do legado; a de hoje continua sendo a da conta.
 expect(metas.find(r=>r.data==='2026-01-05')?.meta_kcal_aplicada).toBe(1900)
 expect(metas.find(r=>r.data===hoje)?.id).toBe(atual.id)
 expect(metas.find(r=>r.data===hoje)?.meta_kcal_aplicada).toBe(2100)
})
test('foto do legado acompanha a medida do dia que já estava na conta',async()=>{
 const local={...criarRegistro(a),data:'2026-02-02',peso:80};await tabela('medidas_corporais').add(local)
 const antigo=criarBancoIdentidade('vida-em-dia');await antigo.open()
 const legada={...criarRegistro(a),id:'medida-legada',data:'2026-02-02',peso:81}
 await antigo.table('medidas_corporais').put(legada)
 await antigo.table('fotos').put({...criarRegistro(a),id:'foto-legada',tipo:'progresso',data:'2026-02-02',angulo:'frente',tamanho_bytes:1,medida_id:legada.id})
 antigo.close()
 await importarLegado(a,false,true)
 // A medida descartada não pode deixar a foto com vínculo órfão: isso recusaria
 // o arquivo inteiro em validarReferenciasBackup, o mesmo estrago de antes.
 expect((await tabela('medidas_corporais').toArray()).map(r=>r.id)).toEqual([local.id])
 expect((await tabela('fotos').get('foto-legada'))?.medida_id).toBe(local.id)
})

test('duas linhas legadas no mesmo dia não abortam a importação, e a foto segue a que ficou',async()=>{
 // O legado indexa a data sem unicidade: um par do mesmo dia dentro do próprio
 // arquivo abortava a importação inteira igual à colisão com a conta — e nesse
 // caso a conta não tem nada naquela data para servir de substituta.
 const antigo=criarBancoIdentidade('vida-em-dia');await antigo.open()
 const primeira={...criarRegistro(a),id:'medida-um',data:'2026-03-03',peso:70}
 const segunda={...criarRegistro(a),id:'medida-dois',data:'2026-03-03',peso:71}
 await antigo.table('medidas_corporais').bulkPut([primeira,segunda])
 await antigo.table('fotos').put({...criarRegistro(a),id:'foto-da-segunda',tipo:'progresso',data:'2026-03-03',angulo:'frente',tamanho_bytes:1,medida_id:segunda.id})
 await antigo.table('fichas').put({...criarRegistro(a),id:'ficha-do-par',nome:'Ficha do par',ordem:0})
 antigo.close()
 await importarLegado(a,false,true)
 expect((await tabela('fichas').get('ficha-do-par'))?.nome).toBe('Ficha do par')
 const medidas=await tabela('medidas_corporais').toArray()
 // Uma só sobrevive. Qual delas é o lote que decide, e isso não importa: o que
 // importa é a importação não morrer e o dia não ficar com duas linhas ativas.
 expect(medidas).toHaveLength(1)
 expect(['medida-um','medida-dois']).toContain(medidas[0].id)
 // E a foto da linha descartada não fica órfã, senão a validação recusa tudo.
 expect((await tabela('fotos').get('foto-da-segunda'))?.medida_id).toBe(medidas[0].id)
})
