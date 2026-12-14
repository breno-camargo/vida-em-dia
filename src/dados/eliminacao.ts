import { banco, identidadeAtual, tabelasDados } from './banco'
import { comExclusaoSync } from '../sincronizacao/armazenamento'
import { eliminado, RETENCAO_REMOVIDOS_DIAS, tombstone } from './retencao'

export interface RemocaoObjeto { caminho:string; usuario:string; tentativas:number }
// Duas relações diferentes moravam na mesma lista. A filha de composição não
// existe sem o pai: item de ficha, série e item de um treino. Já a série, o item
// e o cardio referenciam o exercício só como procedência — pertencem ao treino,
// que continua ativo — e o cardio só se VINCULA ao treino: ele aparece sozinho na
// tela Cardio, com duração e distância próprias. Eliminar o exercício do catálogo
// levava com ele o histórico inteiro de quem o usou, e remover um treino levava o
// cardio do dia: tombstone de 4 campos com apagado_em=eliminado_em, isto é, sem os
// 30 dias de retenção, sem Desfazer, com o hook do banco recusando qualquer
// conserto depois e com o tombstone subindo para a nuvem. E o "Excluir" do catálogo
// é oferecido com Desfazer, sem uma palavra sobre o histórico. A filha de vínculo
// só é eliminada quando ela MESMA já foi removida: aí ela tem o próprio prazo e
// aparece em "Itens removidos", onde o usuário a vê antes.
const dependencias:Record<string,[string,string,'composicao'|'vinculo'][]>={fichas:[['ficha_exercicios','ficha_id','composicao']],exercicios:[['ficha_exercicios','exercicio_id','composicao'],['fotos','exercicio_id','composicao'],['treino_exercicios','exercicio_id','vinculo'],['series_treino','exercicio_id','vinculo'],['cardio_sessoes','exercicio_id','vinculo']],treinos:[['treino_exercicios','treino_id','composicao'],['series_treino','treino_id','composicao'],['cardio_sessoes','treino_id','vinculo']],medidas_corporais:[['fotos','medida_id','composicao']]}
// Deve ser chamada sob o lock e uma transação que inclua todas as tabelas.
export async function eliminarNaTransacao(nome:string,id:string,quando=new Date().toISOString()) {
 const dono=identidadeAtual(),t=banco.table(nome),r=await t.get(id)
 // user_id nulo é uma linha criada neste aparelho antes do vínculo e é adotada pelo
 // resto do código (motor e backup só recusam dono DIFERENTE). Exigir igualdade
 // fazia "eliminar definitivamente" não fazer nada, em silêncio, e deixava essas
 // linhas fora da purga de retenção para sempre.
 if(!r||(r.user_id&&r.user_id!==dono))return
 if(nome==='configuracoes')throw new Error('Para eliminar seu perfil, use Excluir conta ou apagar dados deste aparelho.')
 for(const[filha,campo,relacao]of dependencias[nome]??[])for(const filho of await banco.table(filha).filter(r=>r[campo]===id&&(relacao==='composicao'||!!r.apagado_em)).toArray())await eliminarNaTransacao(filha,filho.id,quando)
 if(eliminado(r))return
 if(nome==='fotos'&&typeof r.caminho_storage==='string'&&dono){
  if(!r.caminho_storage.startsWith(dono+'/'))throw new Error('Caminho de foto de outro proprietário.')
  await banco.table('remocoes_storage').put({caminho:r.caminho_storage,usuario:dono,tentativas:0})
 }
 await t.put(tombstone(r,quando))
 // A fila é reconstruída a partir do tombstone; nenhum snapshot pessoal sobrevive.
 await banco.table('pendencias').filter(p=>p.tabela===nome&&p.registro.id===id).delete()
 await banco.table('recibos').filter(p=>p.chave.endsWith('/'+nome+'/'+id)).delete()
 await banco.table('conflitos').filter(c=>(c.tabela===nome&&(c.local.id===id||c.remoto.id===id))).delete()
}
export async function eliminarRegistro(nome:string,id:string,confirmado:boolean) {
 if(!confirmado)throw new Error('Confirme a eliminação definitiva. Não há Desfazer.')
 if(!tabelasDados().some(t=>t.name===nome))throw new Error('Tabela inválida.')
 return comExclusaoSync(()=>banco.transaction('rw',banco.tables,()=>eliminarNaTransacao(nome,id)))
}
// Roda no caminho de abertura do app, a cada abertura. A varredura antiga fazia
// toArray() em TODAS as tabelas de dados, inclusive fotos: cada blob guardado no
// aparelho era carregado para a memória para descobrir que a linha nem estava
// removida — e isso dentro de uma transação rw sobre todas as tabelas, que fica
// aberta até o fim da conta. Com algumas centenas de fotos a primeira tela
// esperava a travessia inteira. O índice apagado_em existe em toda tabela de
// dados (base em banco.ts) e, por ser chave nula na linha ativa, o IndexedDB a
// deixa fora do índice: 'above(\'\')' devolve só o que foi removido. A comparação
// de prazo segue numérica, não lexicográfica, porque uma data gravada com fuso em
// vez de Z passaria na ordem do índice e erraria na do calendário.
// A purga é a única operação irreversível que o app faz sozinho, e ela confia no
// relógio do aparelho. Relógio adiantado — bateria da placa gasta, data mexida à
// mão para contornar outra coisa — eliminava, já na primeira abertura, TODO item
// removido: sem Desfazer, com o hook do banco recusando qualquer conserto depois
// e com o tombstone subindo para a nuvem e destruindo a cópia do servidor. Offline
// não existe hora certa para consultar, mas existe teto para o estrago: o relógio
// efetivo da purga é o relógio que o app JÁ havia tomado por bom na abertura
// anterior, e a marca só então anda, no máximo uma janela de retenção por
// abertura. Um salto portanto nunca vale na abertura em que aparece: precisa
// sobreviver a outras, com tempo para o NTP ou o usuário corrigirem a data, que é
// como esse defeito termina na prática. O preço é retenção de 30 dias mais o
// intervalo entre duas aberturas, e para quem passou meses fora não há atraso
// nenhum: as remoções realmente antigas vencem na primeira abertura. A marca fica
// em controle — tabela local por identidade, que não sincroniza nem entra no
// backup — porque ela testemunha ESTE aparelho, e nunca retrocede: relógio
// atrasado também não serve de referência para purgar mais. A primeira abertura
// depois desta versão apenas semeia a referência; não autoriza eliminar conteúdo.
const CHAVE_RELOGIO='relogio_retencao'
export async function relogioRetencao(agora=Date.now()) {
 const guardado=Number((await banco.table('controle').get(CHAVE_RELOGIO))?.valor)
 if(!Number.isFinite(guardado)||guardado<=0){
  await banco.table('controle').put({chave:CHAVE_RELOGIO,valor:agora})
  return null
 }
 const marca=Number.isFinite(guardado)?guardado:agora
 await banco.table('controle').put({chave:CHAVE_RELOGIO,valor:Math.max(marca,Math.min(agora,marca+RETENCAO_REMOVIDOS_DIAS*86400000))})
 return Math.min(agora,marca)
}
export async function purgarRemovidos(agora=Date.now()) {
 const referencia=await relogioRetencao(agora)
 if(referencia===null)return
 const limite=referencia-RETENCAO_REMOVIDOS_DIAS*86400000,vencidos:[string,string][]=[]
 for(const t of tabelasDados().filter(t=>t.name!=='configuracoes'))for(const r of await t.where('apagado_em').above('').toArray()){
  if((!r.user_id||r.user_id===identidadeAtual())&&!eliminado(r)&&r.apagado_em&&Date.parse(r.apagado_em)<=limite)vencidos.push([t.name,r.id])
 }
 // Nada vencido é o caso de quase toda abertura. Não vale abrir uma transação de
 // escrita sobre todas as tabelas, com o lock de exclusão, só para constatar isso.
 if(!vencidos.length)return
 return comExclusaoSync(()=>banco.transaction('rw',banco.tables,async()=>{
  for(const[nome,id]of vencidos){
   const atual=await banco.table(nome).get(id)
   if(atual?.apagado_em&&!eliminado(atual)&&Date.parse(atual.apagado_em)<=limite)await eliminarNaTransacao(nome,id,new Date(agora).toISOString())
  }
 }))
}
export async function processarRemocoesStorage(usuario:string,remover:(caminho:string)=>Promise<void>) {
 const origem=banco,fila=origem.table<RemocaoObjeto>('remocoes_storage')
 for(const item of await fila.toArray()){
  if(banco!==origem||usuario!==identidadeAtual()||item.usuario!==usuario||!item.caminho.startsWith(usuario+'/'))throw new Error('A identidade mudou. Remoção cancelada.')
  try{await remover(item.caminho);if(banco!==origem||usuario!==identidadeAtual())throw new Error('A identidade mudou.');await fila.delete(item.caminho)}
  catch{if(banco===origem&&origem.isOpen())await fila.update(item.caminho,{tentativas:item.tentativas+1});throw new Error('Conteúdo local eliminado. Fotos remotas aguardam nova tentativa de remoção.')}
 }
}
