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
export async function purgarRemovidos(agora=Date.now()) {
 return comExclusaoSync(()=>banco.transaction('rw',banco.tables,async()=>{
  for(const t of tabelasDados().filter(t=>t.name!=='configuracoes'))for(const r of await t.toArray()){
   if((!r.user_id||r.user_id===identidadeAtual())&&!eliminado(r)&&r.apagado_em&&Date.parse(r.apagado_em)<=agora-RETENCAO_REMOVIDOS_DIAS*86400000)await eliminarNaTransacao(t.name,r.id,new Date(agora).toISOString())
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
