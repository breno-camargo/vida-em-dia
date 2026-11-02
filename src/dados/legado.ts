import Dexie from 'dexie'
import { banco, identidadeAtual, geracaoAtual, tabelasDados } from './banco'
import { tabelasUnicasPorData } from './modelos'
import { blobParaJson, importarBackup, type LinhaBackup } from './backup'

export async function consultarLegado(usuario: string, incluirSemDono = false) {
 if (identidadeAtual() !== usuario) throw new Error('Entre na conta de destino antes de consultar o legado.')
 const geracao=geracaoAtual()
 if (!indexedDB.databases) throw new Error('Este navegador não permite detectar o legado sem criar banco.')
 if (!(await indexedDB.databases()).some(db=>db.name==='vida-em-dia')) return null
 // Sem version(). A opção impede criar um banco ausente entre detecção e abertura.
 const legado=new Dexie('vida-em-dia',{autoOpen:false,allowEmptyDB:false})
 try {
  await legado.open()
  const dados:Record<string,LinhaBackup[]>={}
  const nomes = new Set(legado.tables.map(t=>t.name))
  for (const tabela of tabelasDados()) {
   dados[tabela.name]=[]
   if (!nomes.has(tabela.name)) continue
   await legado.transaction('r',legado.table(tabela.name),async()=>{
    const origem=legado.table(tabela.name)
    // Proprietário filtrado na consulta: nunca listar/contar registros de outra conta.
    const proprios=await origem.where('user_id').equals(usuario).toArray() as LinhaBackup[]
    const semDono=incluirSemDono ? await origem.filter(r=>r.user_id===null||r.user_id===undefined).toArray() as LinhaBackup[] : []
    dados[tabela.name]=[...proprios,...semDono]
   })
  }
  // Não seguir referências para registros de outro proprietário, inclusive fotos.
  const referencias:Record<string,[string,string][]>={ficha_exercicios:[['ficha_id','fichas'],['exercicio_id','exercicios']],treinos:[['ficha_id','fichas']],treino_exercicios:[['treino_id','treinos'],['exercicio_id','exercicios']],series_treino:[['treino_id','treinos'],['exercicio_id','exercicios']],cardio_sessoes:[['treino_id','treinos'],['exercicio_id','exercicios']],fotos:[['medida_id','medidas_corporais'],['exercicio_id','exercicios']],refeicoes_dia:[['foto_id','fotos'],['alimento_id','alimentos_favoritos']]}
  let mudou=true
  while(mudou){mudou=false;for(const[nome,refs]of Object.entries(referencias)){
   const antes=dados[nome]??[]
   dados[nome]=antes.filter(r=>refs.every(([campo,pai])=>r[campo]===undefined||(dados[pai]??[]).some(p=>p.id===r[campo])))
   if(dados[nome].length!==antes.length)mudou=true
  }}
  if (geracao!==geracaoAtual() || identidadeAtual()!==usuario) throw new Error('A conta mudou. Consulta cancelada.')
  return dados
 } finally { legado.close() }
}

export async function importarLegado(usuario:string,incluirSemDono:boolean,confirmado:boolean) {
 if(!confirmado)throw new Error('Confirme a importação e a atribuição à conta atual.')
 const geracao=geracaoAtual(), dados=await consultarLegado(usuario,incluirSemDono)
 if(!dados)return
 const config=await banco.table('configuracoes').where('chave').equals('principal').first()
 if(!config)throw new Error('Aguarde a inicialização do app antes de importar os dados antigos.')
 const anterior=dados.configuracoes.find(r=>r.chave==='principal'&&!r.apagado_em)
 // O perfil legado COMPLETA o atual; antes ele o substituía inteiro.
 // importarBackup grava configuracoes com put, e o legado é parcial por
 // natureza: todo campo que ele não conhece — altura, meta de peso, meta de
 // proteína, garrafa, data de nascimento, sexo e nível de atividade do cálculo
 // de energia, alimentos ocultos, meta de cardio — era zerado. E com
 // atualizado_em de agora o perfil mutilado ganhava o LWW e ia para os outros
 // aparelhos. Campos de aparelho nunca vêm do arquivo, como em motor.ts.
 const porAparelho=['ultimo_backup','ultima_sincronizacao','sync_automatico']
 const doLegado=anterior?Object.fromEntries(Object.entries(anterior).filter(([c,v])=>v!==undefined&&!porAparelho.includes(c))):{}
 // Sem nada vindo do legado, o perfil atual segue como está: tocar o
 // atualizado_em mandaria uma gravação sem conteúdo para os outros aparelhos.
 dados.configuracoes=[Object.keys(doLegado).length?{...config,...doLegado,id:config.id,chave:'principal',criado_em:config.criado_em,apagado_em:null,atualizado_em:new Date().toISOString()}:config]
 // Tabelas de registro único por dia: a linha de HOJE de consumo_diario_meta já
 // existe antes de qualquer importação — registrarReferenciaHoje a cria quando a
 // tela Comida abre — e o legado traz a mesma data com outro id. importarBackup
 // recusa duas linhas ativas na mesma data e aborta a transação inteira: UMA linha
 // custava TODA a importação ('Já existe outro registro em … Mesclagem cancelada').
 // A colisão passa a ser resolvida por registro, e fica o que já está na conta:
 // o legado COMPLETA o atual, como no perfil acima, trazendo as datas que faltam
 // sem reescrever as que o usuário já tem. Não mesclamos campo a campo porque
 // juntar dois registros do mesmo dia produz uma linha que nenhum dos dois tinha
 // (garrafas_ml somando mais que ml em agua_dia) e a validação abortaria de novo.
 const filhasPorData:Record<string,[string,string][]>={medidas_corporais:[['fotos','medida_id']]}
 for(const nome of tabelasUnicasPorData){
  // Mesmo critério do conflito que abortava: qualquer linha ativa naquela data.
  const ocupadas=new Map((await banco.table(nome).filter(l=>!l.apagado_em).toArray()).map(l=>[String(l.data),l as LinhaBackup]))
  const trocados=new Map<string,string>(), mantidoPorData=new Map<string,string>()
  dados[nome]=(dados[nome]??[]).flatMap(r=>{
   // Linha removida não disputa a data com ninguém.
   if(r.apagado_em)return [r]
   const data=String(r.data), local=ocupadas.get(data), mantido=mantidoPorData.get(data)
   // Uma linha ativa por data, e o par pode vir de dois lados. Da conta, quando o
   // legado traz a mesma data; e do PRÓPRIO legado, que guarda a data num índice
   // comum, sem unicidade — duas linhas do mesmo dia no arquivo abortavam a
   // importação inteira exatamente como a colisão com a conta.
   if(mantido!==undefined){if(mantido!==String(r.id))trocados.set(String(r.id),mantido);return []}
   // A linha da conta entra no lote no lugar da do legado. Descartar sem repor
   // não bastaria: a conferência de referências olha o lote, não o banco, e o
   // dependente reapontado ficaria órfão.
   if(local&&local.id!==r.id){mantidoPorData.set(data,String(local.id));trocados.set(String(r.id),String(local.id));return [local]}
   mantidoPorData.set(data,String(r.id));return [r]
  })
  // Sem reapontar, o dependente do registro descartado fica com vínculo órfão e
  // validarReferenciasBackup aborta tudo de novo — o mesmo estrago por outra porta.
  if(trocados.size)for(const[filha,campo]of filhasPorData[nome]??[])for(const r of dados[filha]??[]){const id=trocados.get(String(r[campo]));if(id)r[campo]=id}
 }
 for(const foto of dados.fotos)for(const campo of ['imagem_local','miniatura_local'])if(foto[campo] instanceof Blob)foto[campo]=await blobParaJson(foto[campo])
 if(geracao!==geracaoAtual())throw new Error('A conta mudou. Importação cancelada.')
 await importarBackup({app:'vida-em-dia',versao:1,schema:banco.verno,criado_em:new Date().toISOString(),fotos_incluidas:true,tabelas:dados},'mesclar')
}
