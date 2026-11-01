import { recolherDetalhesSuavemente } from '../utilitarios/enquadrarDetalhes'
import { useEffect, useState } from 'react'
import { ImportarLegado } from './ImportarLegado'
import { conferirTamanho, criptografarBackup, decifrarBackup, ehCriptografado, lerJsonBackup, validarSenhaBackup, type EnvelopeBackup } from '../dados/backupCriptografado'
import { useLiveQuery } from 'dexie-react-hooks'
import { Download, Share2, FileCheck2, FileSpreadsheet, Upload, ChevronRight, Bell, ShieldCheck } from 'lucide-react'
import { tabela } from '../dados/banco'
import { exportarBackup, importarBackup, validarBackup, csvTabela, marcarBackup, type Backup } from '../dados/backup'
import { EscolherOpcao } from './EscolherOpcao'
import { SelecionarNumero } from './SelecionarNumero'
import { Painel } from './Painel'
import { pausaRestauracao } from '../sincronizacao/armazenamento'
export function BackupConfiguracoes(){
 const config=useLiveQuery(()=>tabela('configuracoes').where('chave').equals('principal').first())
 const [fotos,definirFotos]=useState(true),[ocupado,definirOcupado]=useState(false),[erro,definirErro]=useState(''),[aviso,definirAviso]=useState('')
 const [arquivo,definirArquivo]=useState<{file:File;url:string;json:boolean;fotos:boolean}>(),[importacao,definirImportacao]=useState<Backup>(),[modo,definirModo]=useState<'mesclar'|'substituir'>('mesclar'),[confirmado,definirConfirmado]=useState(false)
 const [csv,definirCsv]=useState(false),[dias,definirDias]=useState(false)
 const [removidos,definirRemovidos]=useState(false)
 const [senha,definirSenha]=useState(''),[repetida,definirRepetida]=useState('')
 const [envelope,definirEnvelope]=useState<EnvelopeBackup>(),[senhaImportacao,definirSenhaImportacao]=useState('')
 useEffect(()=>()=>{if(arquivo)URL.revokeObjectURL(arquivo.url)},[arquivo])
 const executar=async(acao:()=>Promise<void>)=>{definirOcupado(true);definirErro('');definirAviso('');try{await acao()}catch(e){definirErro(e instanceof Error?e.message:'Não foi possível concluir.')}finally{definirOcupado(false)}}
 const preparar=async(tabelaCsv?:string,legivel=false)=>{
  if(!tabelaCsv&&!legivel)validarSenhaBackup(senha,repetida)
  const b=await exportarBackup(fotos,removidos)
  let texto=tabelaCsv?csvTabela(b.tabelas[tabelaCsv]):JSON.stringify(b)
  if(!tabelaCsv&&!legivel)texto=JSON.stringify(await criptografarBackup(texto,senha))
  const file=new File([texto],`vida-em-dia-${tabelaCsv??(legivel?'backup-legivel':'backup-criptografado')}-${new Date().toISOString().slice(0,10)}.${tabelaCsv?'csv':'json'}`,{type:tabelaCsv?'text/csv;charset=utf-8':'application/json'})
  conferirTamanho(file.size)
  definirArquivo({file,url:URL.createObjectURL(file),json:!tabelaCsv,fotos});definirSenha('');definirRepetida('')
 }
  return <section className="painel backup-config"><h2>Backup dos seus dados</h2><ImportarLegado/>
  <p className="introducao-backup">Guarde uma cópia fora do app para recuperar seus dados quando precisar.</p>
  <div className="formulario">
   <div className="backup-protecao"><ShieldCheck size={20} aria-hidden="true"/><div><strong>Protegido por senha</strong><p>Sem a senha, o backup não pode ser recuperado.</p></div></div>
   <label>Crie uma senha<input type="password" autoComplete="new-password" placeholder="No mínimo 12 caracteres" value={senha} disabled={ocupado} onChange={e=>definirSenha(e.target.value)}/><small>Mínimo de 12 caracteres.</small></label>
   <label>Confirme a senha<input type="password" autoComplete="new-password" placeholder="Digite a mesma senha" value={repetida} disabled={ocupado} onChange={e=>definirRepetida(e.target.value)}/></label>
   <label className="opcao-sync-automatica opcao-fotos-backup"><span className="texto-sync-automatica"><strong>Incluir fotos</strong><span>Guarda também as imagens deste aparelho.</span></span><input type="checkbox" role="switch" aria-label="Incluir fotos no backup" checked={fotos} disabled={ocupado} onChange={e=>definirFotos(e.target.checked)}/><span className="interruptor-sync" aria-hidden="true"/></label>
   <label className="opcao-sync-automatica opcao-fotos-backup"><span className="texto-sync-automatica"><strong>Incluir registros removidos</strong><span>Inclui seus dados e fotos. Desligado por padrão, também exclui os registros dependentes.</span></span><input type="checkbox" role="switch" checked={removidos} disabled={ocupado} onChange={e=>definirRemovidos(e.target.checked)}/><span className="interruptor-sync" aria-hidden="true"/></label>
   <button className={`botao-principal largura-total preparar-backup${arquivo?' backup-gerado':''}`} disabled={ocupado} onClick={()=>void executar(()=>preparar())}><ShieldCheck size={18} aria-hidden="true"/>{ocupado?'Aguarde…':arquivo?'Gerar novo backup':'Preparar backup'}</button>
   {arquivo&&<div className="arquivo-backup backup-pronto">
    <div className="cabecalho-arquivo-backup"><span className="icone-arquivo-backup"><FileCheck2 size={24} aria-hidden="true"/></span><div><strong role="status">{arquivo.json?'Backup pronto':'CSV pronto'}</strong><span>{arquivo.file.size<1048576?`${Math.max(1,Math.ceil(arquivo.file.size/1024))} KB`:`${(arquivo.file.size/1048576).toLocaleString('pt-BR',{maximumFractionDigits:1})} MB`}{arquivo.json?arquivo.fotos?' · Com fotos':' · Sem fotos':' · Planilha CSV'}</span></div></div>
    <p className="nome-arquivo-backup">{arquivo.file.name}</p>
    <div className="acoes-arquivo-backup"><a className="botao-principal baixar-card" href={arquivo.url} download={arquivo.file.name} onClick={()=>{if(arquivo.json)void marcarBackup().catch(()=>definirErro('Arquivo gerado, mas não foi possível atualizar a data do backup.'))}}><Download size={17} aria-hidden="true"/>Baixar</a><button className="botao-secundario" disabled={ocupado} onClick={()=>void executar(async()=>{if(!navigator.canShare?.({files:[arquivo.file]}))throw new Error('Use Baixar neste navegador.');try{await navigator.share({files:[arquivo.file],title:'Backup Vida em Dia'});if(arquivo.json)await marcarBackup()}catch(e){if(e instanceof DOMException&&e.name==='AbortError')return;throw e}})}><Share2 size={17} aria-hidden="true"/>Compartilhar</button></div>
    <p className="nota-resumo">Salve em Arquivos, iCloud ou outra pasta fora do app.</p>
    {arquivo.json&&<details className="nota-salvamento-backup"><summary onClick={recolherDetalhesSuavemente}>Quando o backup é registrado?</summary><p>Ao baixar ou concluir o compartilhamento. Confira se guardou o arquivo: o app não verifica a pasta de destino.</p></details>}
    <button type="button" className="concluir-backup" disabled={ocupado} onClick={()=>{definirArquivo(undefined);definirAviso('')}}>Concluído</button>
   </div>}
   <div className="acoes-backup-secundarias">
    <label className={`acao-backup-importar${ocupado?' desabilitada':''}`}><Upload size={19} aria-hidden="true"/><span><strong>Restaurar backup</strong><small>JSON criptografado ou legível</small></span><ChevronRight size={17} aria-hidden="true"/><input type="file" accept=".json,application/json" disabled={ocupado} onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void executar(async()=>{conferirTamanho(file.size);const json=lerJsonBackup(await file.text());if(ehCriptografado(json)){definirImportacao(undefined);definirEnvelope(json);definirSenhaImportacao('');return}const b=validarBackup(json);definirImportacao(b);definirModo('mesclar');definirConfirmado(false)})}}/></label>
   </div>
   <details className="backup-outros-formatos"><summary onClick={recolherDetalhesSuavemente}>Outros formatos de exportação</summary><p className="nota-resumo" role="note">JSON legível e CSV contêm dados pessoais e de saúde sem proteção. Qualquer pessoa com o arquivo poderá lê-los.</p><div className="backup-formatos-acoes"><button className="botao-secundario" disabled={ocupado} onClick={()=>void executar(()=>preparar(undefined,true))}>Exportar JSON sem proteção</button><button className="botao-secundario" disabled={ocupado} onClick={()=>definirCsv(true)}><FileSpreadsheet size={17} aria-hidden="true"/>Exportar CSV sem proteção</button></div></details>
   {config&&<button className="lembrete-backup-opcao" disabled={ocupado} onClick={()=>definirDias(true)}><Bell size={18} aria-hidden="true"/><span>Lembrar de fazer backup</span><strong>{config.dias_lembrete_backup} dias</strong><ChevronRight size={16} aria-hidden="true"/></button>}
   {aviso&&<p className="nota-resumo" role="status">{aviso}</p>}{erro&&<p className="erro" role="alert">{erro}</p>}
  </div>{csv&&<EscolherOpcao titulo="CSV sem proteção: dados pessoais e de saúde" opcoes={tabelaNomes()} inicial={0} fechar={()=>definirCsv(false)} confirmar={i=>executar(()=>preparar(tabelaNomes()[i]))}/ >}{dias&&config&&<SelecionarNumero titulo="Intervalo do backup" unidade="dias" valor={config.dias_lembrete_backup} maximo={365} fechar={()=>definirDias(false)} confirmar={async v=>{if(!v)throw new Error('Escolha pelo menos 1 dia.');await tabela('configuracoes').update(config.id,{dias_lembrete_backup:v,atualizado_em:new Date().toISOString()})}}/ >}{envelope&&<Painel titulo="Abrir backup criptografado" fechar={()=>{if(!ocupado){definirEnvelope(undefined);definirSenhaImportacao('')}}}><div className="formulario"><label>Senha do backup<input type="password" autoComplete="current-password" value={senhaImportacao} disabled={ocupado} onChange={e=>definirSenhaImportacao(e.target.value)}/></label>{erro&&<p className="erro" role="alert">{erro}</p>}<button className="botao-principal" disabled={ocupado} onClick={()=>void executar(async()=>{try{const texto=await decifrarBackup(envelope,senhaImportacao);const b=validarBackup(lerJsonBackup(texto));definirImportacao(b);definirModo('mesclar');definirConfirmado(false);definirEnvelope(undefined)}finally{definirSenhaImportacao('')}})}>{ocupado?'Aguarde...':'Abrir backup'}</button></div></Painel>}{importacao&&<Painel titulo="Revisar importação" fechar={()=>{if(!ocupado)definirImportacao(undefined)}}><div className="formulario"><p className="nota-resumo">Backup de {new Date(importacao.criado_em).toLocaleString('pt-BR')} · {Object.values(importacao.tabelas).reduce((s,l)=>s+l.length,0)} registros. {importacao.fotos_incluidas?'Inclui fotos.':'Sem fotos: substituir apagará as imagens locais atuais.'}</p><div className="abas-treino" role="group" aria-label="Como importar o backup"><button aria-pressed={modo==='mesclar'} disabled={ocupado} onClick={()=>{definirModo('mesclar');definirConfirmado(false)}}>Mesclar</button><button aria-pressed={modo==='substituir'} disabled={ocupado} onClick={()=>{definirModo('substituir');definirConfirmado(false)}}>Substituir neste aparelho</button></div><p>{modo==='mesclar'?'Mantém os registros locais e combina por ID. Para o mesmo ID, vence a alteração mais recente, inclusive exclusões.':'Restaura o arquivo apenas neste aparelho. Em aparelho vinculado, a sincronização ficará pausada até você confirmar uma nova mesclagem; os registros da nuvem permanecem lá. Guarde um backup completo dos dados atuais antes de substituir.'}</p>{modo==='substituir'&&<label className="incluir-fotos"><input type="checkbox" disabled={ocupado} checked={confirmado} onChange={e=>definirConfirmado(e.target.checked)}/>Guardei meu backup atual e quero substituir os dados deste aparelho.</label>}{erro&&<p className="erro" role="alert">{erro}</p>}<button className="botao-principal largura-total" disabled={ocupado||(modo==='substituir'&&!confirmado)} onClick={()=>void executar(async()=>{try{await importarBackup(importacao,modo)}catch(e){
 // A pausa de restauração é durável de propósito e sobrevive à falha: o usuário
 // pediu para descartar o estado deste aparelho, então a fila antiga não pode
 // subir para a conta antes de ele retomar. Sem este aviso, a sincronização ficava
 // parada e a tela mostrava apenas o erro da gravação, sem dizer o que retomar. O
 // texto vai no erro (visível no painel aberto) e no aviso (fica depois de fechar).
 const motivo=e instanceof Error?e.message:'Não foi possível concluir.'
 if(!await pausaRestauracao())throw e
 const pausada=`${motivo} Seus dados deste aparelho foram mantidos, mas a sincronização ficou pausada por precaução: importe de novo ou retome em Conta e sincronização.`
 definirAviso(pausada);throw new Error(pausada,{cause:e})
}
 definirImportacao(undefined);definirAviso(await pausaRestauracao()?'Backup importado neste aparelho. Sincronização pausada; revise a retomada em Conta e sincronização.':'Backup importado. Seus dados já estão disponíveis neste aparelho.')})}>{ocupado?'Importando…':'Importar agora'}</button></div></Painel>}</section>
}
function tabelaNomes(){return ['exercicios','fichas','ficha_exercicios','treinos','treino_exercicios','series_treino','cardio_sessoes','medidas_corporais','atividade_diaria','feriados','refeicoes_dia','alimentos_favoritos','combos_refeicao','agua_dia','consumo_diario_meta','fotos','configuracoes']}
