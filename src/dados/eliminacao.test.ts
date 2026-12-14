import 'fake-indexeddb/auto'
import { beforeEach, expect, test, vi } from 'vitest'
import { abrirIdentidade, banco, tabela, criarBancoIdentidade } from './banco'
import { iniciarBanco } from './configuracoes'
import { criarRegistro } from './repositorio'
import { RETENCAO_REMOVIDOS_DIAS } from './retencao'
import { eliminarRegistro, processarRemocoesStorage, purgarRemovidos, relogioRetencao } from './eliminacao'
import { exportarBackup, importarBackup } from './backup'
import { executarSync, nomesSync, vincular, type Remoto, type Transporte } from '../sincronizacao/motor'
const usuario='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
beforeEach(async()=>{await abrirIdentidade(usuario);await banco.delete();await banco.open();await iniciarBanco()})
async function exemplo(){
 const r={...criarRegistro(),nome:'Segredo pessoal',ordem:1};await tabela('fichas').put(r)
 const ex={...criarRegistro(),nome:'Privado'};await banco.table('exercicios').put(ex)
 const foto={...criarRegistro(),exercicio_id:ex.id,imagem_local:new Blob(['foto']),miniatura_local:new Blob(['mini']),caminho_storage:usuario+'/foto.jpg'}
 await banco.table('fotos').put(foto)
 await banco.table('pendencias').put({chave:'snapshot',tabela:'exercicios',registro:{id:ex.id,dados:ex},usuario})
 await banco.table('conflitos').put({chave:'conflito',tabela:'exercicios',local:{id:ex.id,dados:ex},remoto:{id:'outro',dados:ex},usuario})
 return {r,ex,foto}
}
test('elimina conteúdo, blobs, fila/conflitos e bloqueia alterações; Storage offline mantém retry durável',async()=>{
 const {ex,foto}=await exemplo()
 await expect(eliminarRegistro('exercicios',ex.id,false)).rejects.toThrow('Confirme')
 await eliminarRegistro('exercicios',ex.id,true)
 for(const[nome,id]of [['exercicios',ex.id],['fotos',foto.id]])expect(Object.keys(await banco.table(nome).get(id)).sort()).toEqual(['id','user_id','apagado_em','eliminado_em'].sort())
 expect(await banco.table('pendencias').count()).toBe(0);expect(await banco.table('conflitos').count()).toBe(0)
 await expect(banco.table('exercicios').put(ex)).rejects.toThrow('eliminado')
 await expect(processarRemocoesStorage(usuario,async()=>{throw new Error('offline')})).rejects.toThrow('aguardam')
 banco.close();await banco.open()
 expect((await banco.table('remocoes_storage').toArray())[0].tentativas).toBe(1)
 const apagados:string[]=[];await processarRemocoesStorage(usuario,async p=>{apagados.push(p)})
 expect(apagados).toEqual([usuario+'/foto.jpg']);expect(await banco.table('remocoes_storage').count()).toBe(0)
})
test.each(['mesclar','substituir'] as const)('backup antigo não reativa eliminado (%s), inclusive timestamp futuro',async modo=>{
 const r={...criarRegistro(),nome:'Ficha',ordem:1};await tabela('fichas').put(r)
 const b=await exportarBackup();await eliminarRegistro('fichas',r.id,true)
 b.tabelas.fichas[0].atualizado_em='2999-01-01T00:00:00Z'
 await importarBackup(b,modo)
 expect((await tabela('fichas').get(r.id))?.eliminado_em).toBeTruthy()
 expect((await tabela('fichas').get(r.id))?.nome).toBeUndefined()
})
test('purga exata após 30 dias, sem purgar remoção recente ou de outro proprietário',async()=>{
 const agora=Date.parse('2026-10-21T12:00:00Z'),base={...criarRegistro(),nome:'Teste',ordem:1}
 for(const[id,idade,user_id]of [['vence',30,usuario],['recente',29,usuario],['outro',40,'outro']] as const)await tabela('fichas').put({...base,id,user_id,apagado_em:new Date(agora-idade*86400000).toISOString()})
 await purgarComReferencia(agora)
 expect((await tabela('fichas').get('vence'))?.nome).toBeUndefined()
 expect((await tabela('fichas').get('recente'))?.nome).toBe('Teste')
 expect((await tabela('fichas').get('outro'))?.nome).toBe('Teste')
})
test('abrir a identidade purga antes de devolver o banco às telas',async()=>{
 await relogioRetencao(Date.now())
 await tabela('fichas').put({...criarRegistro(),id:'abrir',nome:'Não deve permanecer',ordem:1,apagado_em:new Date(Date.now()-31*86400000).toISOString()})
 banco.close();await abrirIdentidade(usuario)
 const r=await banco.table('fichas').get('abrir');expect(r.eliminado_em).toBeTruthy();expect(Object.keys(r)).toHaveLength(4)
 const b=await exportarBackup(true,true);await importarBackup(b,'mesclar');expect((await banco.table('fichas').get('abrir')).nome).toBeUndefined()
})
test('retry de Storage preserva só o objeto que falhou após sucesso parcial',async()=>{
 await banco.table('remocoes_storage').bulkPut([{caminho:usuario+'/a.jpg',usuario,tentativas:0},{caminho:usuario+'/b.jpg',usuario,tentativas:0}])
 await expect(processarRemocoesStorage(usuario,async caminho=>{if(caminho.endsWith('/b.jpg'))throw new Error('rede')})).rejects.toThrow('aguardam')
 expect((await banco.table('remocoes_storage').toArray()).map(r=>r.caminho)).toEqual([usuario+'/b.jpg'])
 const chamadas:string[]=[];await processarRemocoesStorage(usuario,async p=>{chamadas.push(p)})
 expect(chamadas).toEqual([usuario+'/b.jpg'])
})
test('segundo aparelho e banco limpo restaurado descartam edição offline diante de eliminação remota',async()=>{
 const r={...criarRegistro(),nome:'Ficha',ordem:1};await tabela('fichas').put(r)
 const backup=await exportarBackup();await eliminarRegistro('fichas',r.id,true)
 const marcador=await banco.table('fichas').get(r.id)
 const nuvem=new Map<string,Remoto>();const transporte:Transporte={async enviar(nome,rs){for(const item of rs){const antigo=nuvem.get(nome+'/'+item.id);if(antigo?.eliminado_em&&!item.eliminado_em)throw new Error('Servidor rejeita ressurreição');if(!antigo?.eliminado_em)nuvem.set(nome+'/'+item.id,item)}},async baixar(nome,depois){return [...nuvem.entries()].filter(([k,r])=>k.startsWith(nome+'/')&&r.id>depois).map(([,r])=>r).sort((a,b)=>a.id.localeCompare(b.id))}}
 await vincular(usuario);await executarSync(usuario,transporte)
 const segundo=criarBancoIdentidade('teste-app03-segundo');await segundo.open();await segundo.table('fichas').put({...r,atualizado_em:'2999-01-01T00:00:00Z'})
 const recebido=nuvem.get('fichas/'+r.id)!.dados;await segundo.table('fichas').put(recebido)
 expect((await segundo.table('fichas').get(r.id)).nome).toBeUndefined();await segundo.delete()
 await banco.delete();await banco.open();await importarBackup(backup,'substituir');await vincular(usuario)
 await tabela('fichas').update(r.id,{atualizado_em:'2999-01-01T00:00:00Z'})
 await executarSync(usuario,transporte)
 expect((await tabela('fichas').get(r.id))?.eliminado_em).toBeTruthy()
 expect((await tabela('fichas').get(r.id))?.nome).toBeUndefined()
 expect(Object.keys(marcador)).toHaveLength(4)
 expect(nomesSync).not.toContain('remocoes_storage')
})

// --- Regressão: linha sem dono ficava fora da eliminação (dados sintéticos) ---
test('elimine registro criado antes do vínculo, com user_id nulo',async()=>{
 // criarRegistro(null) é o que acontece com o que o usuário cria antes de entrar na
 // conta; o resto do código adota essas linhas e só recusa dono DIFERENTE.
 const semDono={...criarRegistro(null),id:'ficha-sem-dono',nome:'Criada antes do vínculo',ordem:1}
 await tabela('fichas').put(semDono)
 await eliminarRegistro('fichas','ficha-sem-dono',true)
 const depois=await tabela('fichas').get('ficha-sem-dono')
 // Antes, a chamada retornava em silêncio e a ficha continuava inteira.
 expect(depois?.eliminado_em).toBeTruthy()
 expect(depois?.nome).toBeUndefined()
})
test('purgue registro sem dono depois da retenção',async()=>{
 const agora=Date.parse('2026-11-01T00:00:00.000Z')
 await tabela('fichas').put({...criarRegistro(null),id:'antiga-sem-dono',nome:'Removida há muito',ordem:1,apagado_em:new Date(agora-40*86400000).toISOString()})
 await purgarComReferencia(agora)
 expect((await tabela('fichas').get('antiga-sem-dono'))?.eliminado_em).toBeTruthy()
})
test('continue recusando registro de outro dono',async()=>{
 const outro='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
 await tabela('fichas').put({...criarRegistro(outro),id:'ficha-de-outro',nome:'De outra conta',ordem:1})
 await eliminarRegistro('fichas','ficha-de-outro',true)
 expect((await tabela('fichas').get('ficha-de-outro'))?.nome).toBe('De outra conta')
})

// --- Regressão: a cascata eliminava filha ATIVA, sem retenção e sem Desfazer ---
async function historicoSintetico(){
 const ex={...criarRegistro(),id:'ex-agachamento',nome:'Agachamento',tipo:'forca',grupo_muscular:'Pernas',equipamento:'Barra',descanso_padrao_segundos:90,modo_carga:'total',peso_barra:0,nota_fixa:'',como_fazer:'',musculos:'Pernas',origem:'manual'}
 await banco.table('exercicios').put(ex)
 const treino={...criarRegistro(),id:'treino-feito',data:'2026-09-01',inicio:'2026-09-01T10:00:00Z',fim:'2026-09-01T11:00:00Z',observacao:''}
 await banco.table('treinos').put(treino)
 const item={...criarRegistro(),id:'item-feito',treino_id:treino.id,exercicio_id:ex.id,nome:'Agachamento',ordem:0,descanso_segundos:90}
 await banco.table('treino_exercicios').put(item)
 const serie={...criarRegistro(),id:'serie-feita',treino_id:treino.id,exercicio_id:ex.id,numero_serie:1,tipo:'normal',peso_digitado:100,peso_total:100,repeticoes:8,concluida_em:'2026-09-01T10:20:00Z',recorde:false}
 await banco.table('series_treino').put(serie)
 const cardio={...criarRegistro(),id:'cardio-vinculado',treino_id:treino.id,data:'2026-09-01',tipo:'corrida',duracao_minutos:20,observacao:''}
 await banco.table('cardio_sessoes').put(cardio)
 return {ex,treino,item,serie,cardio}
}
test('excluir exercício do catálogo e purgar não elimina o histórico de treino que o usou',async()=>{
 const {ex}=await historicoSintetico()
 // Exatamente o que Treino.tsx faz no "Excluir" do catálogo, que oferece Desfazer
 // e nada diz sobre o histórico, 31 dias antes da purga automática.
 const agora=Date.parse('2026-11-01T12:00:00Z')
 await banco.table('exercicios').update(ex.id,{apagado_em:new Date(agora-31*86400000).toISOString()})
 await purgarComReferencia(agora)
 expect((await banco.table('exercicios').get(ex.id)).eliminado_em).toBeTruthy()
 for(const[nome,id,campo,valor]of [['series_treino','serie-feita','repeticoes',8],['treino_exercicios','item-feito','nome','Agachamento'],['cardio_sessoes','cardio-vinculado','duracao_minutos',20]] as const){
  const r=await banco.table(nome).get(id)
  expect(r.eliminado_em,`${nome} não deve ser eliminado`).toBeUndefined()
  expect(r.apagado_em,`${nome} não deve ser removido`).toBeNull()
  expect(r[campo]).toBe(valor)
 }
})
test('eliminar definitivamente o exercício preserva o histórico e ainda elimina as fotos dele',async()=>{
 const {ex}=await historicoSintetico()
 const foto={...criarRegistro(),id:'foto-maquina',tipo:'maquina',data:'2026-09-01',angulo:null,exercicio_id:ex.id,tamanho_bytes:10}
 await banco.table('fotos').put(foto)
 await eliminarRegistro('exercicios',ex.id,true)
 expect((await banco.table('fotos').get(foto.id)).eliminado_em).toBeTruthy()
 expect((await banco.table('series_treino').get('serie-feita')).repeticoes).toBe(8)
})
test('remover o treino do histórico e purgar elimina as séries, mas não o cardio vinculado',async()=>{
 const {treino}=await historicoSintetico()
 const agora=Date.parse('2026-11-01T12:00:00Z')
 await banco.table('treinos').update(treino.id,{apagado_em:new Date(agora-31*86400000).toISOString()})
 await purgarComReferencia(agora)
 // Série e item não existem fora do treino: vão com ele.
 expect((await banco.table('series_treino').get('serie-feita')).eliminado_em).toBeTruthy()
 expect((await banco.table('treino_exercicios').get('item-feito')).eliminado_em).toBeTruthy()
 // O cardio aparece sozinho na tela Cardio, com duração e distância próprias, e
 // o usuário não o removeu: treino_id é só um vínculo.
 const cardio=await banco.table('cardio_sessoes').get('cardio-vinculado')
 expect(cardio.eliminado_em).toBeUndefined()
 expect(cardio.duracao_minutos).toBe(20)
})

test('a purga não varre tabela inteira e não abre transação de escrita sem nada vencido',async()=>{
 const agora=Date.parse('2026-10-21T12:00:00Z')
 // Fotos com blob são o caso que doía: a varredura antiga carregava cada blob do
 // aparelho para a memória, por tabela, em cada abertura do app.
 await tabela('fotos').bulkPut(Array.from({length:40},(_,n)=>({...criarRegistro(usuario),id:'f'+n,arquivo:new Blob(['x'.repeat(2048)]),tipo:'progresso' as const,data:'2026-10-01',angulo:'frente' as const,tamanho_bytes:2048})))
 await tabela('fichas').put({...criarRegistro(usuario),id:'recente',nome:'Teste',ordem:1,apagado_em:new Date(agora-29*86400000).toISOString()})
 // Todas as tabelas desta instância compartilham o protótipo: espionar um alcança a varredura de qualquer tabela.
 const varredura=vi.spyOn(Object.getPrototypeOf(tabela('fotos')) as {toArray:()=>Promise<unknown[]>},'toArray')
 const escrita=vi.spyOn(banco,'transaction')
 try{
  await purgarComReferencia(agora)
  // Nenhuma leitura de tabela inteira: só o índice apagado_em, que no IndexedDB
  // não indexa linha ativa.
  expect(varredura).not.toHaveBeenCalled()
  // E nada vencido significa nada a escrever: a transação rw sobre todas as
  // tabelas, com o lock de exclusão, não pode ser aberta à toa na abertura do app.
  expect(escrita).not.toHaveBeenCalled()
  // Com algo vencido, a purga volta a escrever e elimina de verdade.
  await tabela('fichas').put({...criarRegistro(usuario),id:'vence',nome:'Teste',ordem:2,apagado_em:new Date(agora-31*86400000).toISOString()})
  await purgarComReferencia(agora)
  expect(escrita).toHaveBeenCalled()
  expect((await tabela('fichas').get('vence'))?.nome).toBeUndefined()
  expect((await tabela('fichas').get('recente'))?.nome).toBe('Teste')
  expect(await tabela('fotos').count()).toBe(40)
 }finally{varredura.mockRestore();escrita.mockRestore()}
})
test('remoção em data fora do formato de toISOString ainda vence no prazo',async()=>{
 const agora=Date.parse('2026-10-21T12:00:00Z')
 // Importação legada, backup antigo e servidor podem gravar a data sem os
 // milissegundos ou com deslocamento em vez de Z. O índice apagado_em serve para
 // DESCARTAR a linha ativa, não para medir prazo: na ordem lexicográfica,
 // '2026-09-21T12:00:00Z' vem DEPOIS de '2026-09-21T12:00:00.000Z' (o 'Z' é maior
 // que o '.'), e um recorte por faixa de índice perderia para sempre uma remoção
 // que pelo calendário vence no milissegundo exato. Daí a comparação numérica.
 await tabela('fichas').put({...criarRegistro(usuario),id:'sem-ms',nome:'Teste',ordem:1,apagado_em:'2026-09-21T12:00:00Z'})
 await tabela('fichas').put({...criarRegistro(usuario),id:'fuso',nome:'Teste',ordem:2,apagado_em:'2026-09-22T01:00:00+14:00'})
 expect(Date.parse('2026-09-21T12:00:00Z')).toBe(agora-30*86400000)
 await purgarComReferencia(agora)
 expect((await tabela('fichas').get('sem-ms'))?.nome).toBeUndefined()
 expect((await tabela('fichas').get('fuso'))?.nome).toBeUndefined()
})

test('o relógio da retenção não avança mais de uma janela por abertura',async()=>{
 const agora=Date.parse('2026-10-21T12:00:00Z'),dia=86400000
 // Remoção de cinco dias: dentro do prazo, nada deveria alcançá-la.
 await tabela('fichas').put({...criarRegistro(usuario),id:'recente',nome:'Teste',ordem:1,apagado_em:new Date(agora-5*dia).toISOString()})
 await tabela('fichas').put({...criarRegistro(usuario),id:'antiga',nome:'Teste',ordem:2,apagado_em:new Date(agora-40*dia).toISOString()})
 // Abertura normal: a marca é semeada e a purga é a de sempre.
 await purgarComReferencia(agora)
 expect((await tabela('fichas').get('antiga'))?.nome).toBeUndefined()
 expect((await tabela('fichas').get('recente'))?.nome).toBe('Teste')
 // Agora o relógio do aparelho salta dez anos. Sem o teto, esta abertura eliminava
 // a remoção de cinco dias — e toda remoção recente — de uma vez, sem Desfazer.
 await purgarRemovidos(agora+3650*dia)
 expect((await tabela('fichas').get('recente'))?.nome).toBe('Teste')
 // E o relógio corrigido volta a valer na abertura seguinte: a marca é teto, não
 // referência.
 expect(await relogioRetencao(agora)).toBe(agora)
})
test('quem passou meses sem abrir não perde a purga do que de fato venceu',async()=>{
 const agora=Date.parse('2026-10-21T12:00:00Z'),dia=86400000
 await purgarComReferencia(agora)
 await tabela('fichas').put({...criarRegistro(usuario),id:'velha',nome:'Teste',ordem:1,apagado_em:new Date(agora-40*dia).toISOString()})
 // Noventa dias depois, numa única abertura: o teto protege o recente, não atrasa
 // o que já passou dos 30 dias pelo relógio da abertura anterior.
 await purgarRemovidos(agora+90*dia)
 expect((await tabela('fichas').get('velha'))?.nome).toBeUndefined()
 // E a marca andou uma janela, de onde a abertura seguinte continua.
 expect(await relogioRetencao(agora+90*dia)).toBe(agora+RETENCAO_REMOVIDOS_DIAS*dia)
})
test('relógio atrasado não retrocede a marca da retenção',async()=>{
 const agora=Date.parse('2026-10-21T12:00:00Z'),dia=86400000
 await relogioRetencao(agora)
 // Relógio volta um ano: ele serve de teto, nunca de referência para purgar mais.
 expect(await relogioRetencao(agora-365*dia)).toBe(agora-365*dia)
 expect(await relogioRetencao(agora)).toBe(agora)
})

// Casos de prazo assumem uma abertura anterior normal; primeira abertura tem regressao propria.
async function purgarComReferencia(agora:number){
 if(!await banco.table('controle').get('relogio_retencao'))await relogioRetencao(agora)
 await purgarRemovidos(agora)
}
