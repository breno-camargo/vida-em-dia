import 'fake-indexeddb/auto'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, expect, test } from 'vitest'
import base from '../../supabase/migrations/202610140001_conta_sincronizacao.sql?raw'
import sql from '../../supabase/migrations/202610210001_eliminacao.sql?raw'
import correcoes from '../../supabase/migrations/202611010001_correcoes_auditoria.sql?raw'
import cancelar from '../../supabase/migrations/202611010002_cancelar_exclusao.sql?raw'
import verificacao from '../../supabase/verificacao/checagem_seguranca.sql?raw'
import { RETENCAO_REMOVIDOS_DIAS } from '../dados/retencao'
import { abrirIdentidade, banco, tabela } from '../dados/banco'
import { iniciarBanco } from '../dados/configuracoes'
import { criarRegistro } from '../dados/repositorio'
import { exportarBackup, importarBackup } from '../dados/backup'
import { executarSync, vincular, EliminadoRemoto, type Transporte, type Remoto } from './motor'
const pg=new PGlite(),a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222'
beforeAll(async()=>{
 await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create schema storage;
 create table auth.users(id uuid primary key);insert into auth.users values('${a}'),('${b}');
 create function auth.uid() returns uuid language sql stable as $$select (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid$$;
 grant usage on schema public,auth,storage to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id text,bucket_id text,name text);create function storage.foldername(text) returns text[] language sql immutable as $$select string_to_array($1,'/')$$;`)
 await pg.exec(base);await pg.exec(sql);await pg.exec(correcoes);await pg.exec(cancelar)
 await pg.exec('grant all on all tables in schema public to service_role')
},30000)
afterAll(()=>pg.close())
async function entrar(id:string,role='authenticated'){await pg.exec(`reset role;set role ${role};select set_config('request.jwt.claims','{"sub":"${id}"}',false)`)}
async function enviar(id:string,dono=a){const agora=new Date().toISOString();await pg.query('select public.vida_em_dia_enviar($1,$2::jsonb)',['fichas',JSON.stringify([{id,user_id:dono,criado_em:agora,atualizado_em:agora,apagado_em:null,dados:{id,user_id:dono,nome:'Privado'}}])])}
test('RPC invoker, RLS, tombstone mínimo e trigger rejeitam update/upsert de qualquer idade',async()=>{
 await entrar(a);await enviar('eliminar')
 await entrar(b);await pg.query('select public.vida_em_dia_eliminar($1,$2)',['fichas','eliminar'])
 // B só cria marcador próprio, nunca altera o de A.
 expect((await pg.query<{dados:{nome?:string}}>('select dados from fichas')).rows.every(r=>!r.dados.nome)).toBe(true)
 await entrar(a);expect((await pg.query<{dados:{nome:string}}>('select dados from fichas')).rows[0].dados.nome).toBe('Privado')
 await pg.query('select public.vida_em_dia_eliminar($1,$2)',['fichas','eliminar'])
 const r=(await pg.query<{dados:Record<string,unknown>;eliminado_em:unknown}>('select dados,eliminado_em from fichas')).rows[0]
 expect(r.eliminado_em).toBeTruthy();expect(Object.keys(r.dados).sort()).toEqual(['id','user_id','apagado_em','eliminado_em'].sort())
 await expect(pg.exec(`update fichas set eliminado_em=null`)).rejects.toThrow('eliminado')
 await expect(pg.exec(`update fichas set dados=dados`)).rejects.toThrow('eliminado')
 await expect(enviar('eliminar')).rejects.toThrow('eliminado')
 await expect(pg.exec(`delete from fichas`)).rejects.toThrow()
 await pg.query('select public.vida_em_dia_eliminar($1,$2)',['fichas','eliminar'])
 expect((await pg.query<{prosecdef:boolean}>(`select prosecdef from pg_proc where proname='vida_em_dia_eliminar'`)).rows[0].prosecdef).toBe(false)
 const colunas=(await pg.query<{is_nullable:string}>(`select is_nullable from information_schema.columns where table_schema='public' and table_name='fichas' and column_name in ('id','user_id','criado_em','atualizado_em','dados')`)).rows
 expect(colunas).toHaveLength(5);expect(colunas.every(c=>c.is_nullable==='NO')).toBe(true)
 await expect(pg.exec('delete from vida_em_dia_remocoes_storage')).rejects.toThrow()
})
test('prazo SQL/cliente iguais, purga conteúdo e enfileira objeto sem tocar storage.objects',async()=>{
 await entrar(a);await enviar('purga')
 await pg.exec(`update fichas set apagado_em=clock_timestamp()-interval '31 days' where id='purga'`)
 await pg.exec('reset role')
 expect((await pg.query<{dias:number}>('select public.vida_em_dia_retencao_dias() as dias')).rows[0].dias).toBe(RETENCAO_REMOVIDOS_DIAS)
 await pg.query(`insert into fotos(id,user_id,criado_em,atualizado_em,apagado_em,dados) values('foto',$1::uuid,now(),now(),now()-interval '31 days',jsonb_build_object('id','foto','user_id',$1::text,'caminho_storage',$2::text))`,[a,a+'/foto.jpg'])
 await pg.exec('set role service_role;select public.vida_em_dia_purgar()')
 expect((await pg.query<{dados:Record<string,unknown>}>(`select dados from fichas where id='purga'`)).rows[0].dados.nome).toBeUndefined()
 expect((await pg.query('select * from vida_em_dia_remocoes_storage')).rows).toHaveLength(1)
 expect(sql).not.toMatch(/delete\s+from\s+storage\.objects/i)
})
test('tentativas atômicas, controles com RLS sem políticas, JWT antigo bloqueado por FK',async()=>{
 await pg.exec('reset role;set role service_role')
 for(let i=1;i<=6;i++)expect((await pg.query<{ok:boolean}>('select public.vida_em_dia_tentar_exclusao($1) as ok',[a])).rows[0].ok).toBe(i<=5)
 await entrar(a)
 expect((await pg.query('select * from vida_em_dia_tentativas_exclusao').catch(()=>({rows:[]}))).rows).toHaveLength(0)
 await pg.exec('reset role')
 expect((await pg.query(`select * from pg_policies where tablename in ('vida_em_dia_tentativas_exclusao','vida_em_dia_exclusao_conta')`)).rows).toHaveLength(0)
 await pg.query('delete from auth.users where id=$1',[b]);await entrar(b)
 await expect(enviar('jwt-antigo',b)).rejects.toThrow('foreign key')
})
test('backup antigo em banco limpo + sync real com Postgres simulado termina eliminado, inclusive edição pendente rejeitada',async()=>{
 await entrar(a);await enviar('restaurado')
 await abrirIdentidade(a);await banco.delete();await banco.open();await iniciarBanco()
 await tabela('fichas').put({...criarRegistro(),id:'restaurado',nome:'Conteúdo antigo',ordem:1})
 const backup=await exportarBackup()
 await pg.query('select public.vida_em_dia_eliminar($1,$2)',['fichas','restaurado'])
 await banco.delete();await banco.open();await importarBackup(backup,'substituir');await vincular(a)
 // Uma hora à frente basta para a edição local ser a mais nova, que é o que este
 // teste exige. O ano 2999 que havia aqui agora é recusado pelo gatilho
 // recusar_futuro antes de chegar ao bloqueio de eliminado, e isso está correto:
 // relógio absurdo é um problema anterior ao do registro já eliminado.
 await tabela('fichas').update('restaurado',{atualizado_em:new Date(Date.now()+3600000).toISOString()})
 let ocultarUmaVez=true,rejeitados=0
 const transporte:Transporte={
  async baixar(nome,depois){const rows=(await pg.query<Remoto>(`select * from public.${nome} where id>$1 order by id limit 200`,[depois])).rows;if(nome==='fichas'&&ocultarUmaVez){ocultarUmaVez=false;return rows.filter(r=>r.id!=='restaurado')}return rows},
  async enviar(nome,registros){
   try{await pg.query('select public.vida_em_dia_enviar($1,$2::jsonb)',[nome,JSON.stringify(registros)])}
   catch(e){if((e as {code?:string}).code==='P0002'){rejeitados++;throw new EliminadoRemoto()}throw e}
  },
 }
 await executarSync(a,transporte)
 expect(rejeitados).toBe(1)
 const r=await banco.table('fichas').get('restaurado');expect(r.eliminado_em).toBeTruthy();expect(r.nome).toBeUndefined();expect(Object.keys(r)).toHaveLength(4)
 expect(await banco.table('pendencias').filter(p=>p.registro.id==='restaurado').count()).toBe(0)
})
test('checagem de segurança só usa SELECT e detecta RLS/política/privilégio perigosos em fixture',async()=>{
 await pg.exec('reset role')
 const consultas=verificacao.replace(/^--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean)
 expect(consultas).toHaveLength(12)
 for(const consulta of consultas){expect(consulta).toMatch(/^SELECT\b/i);await pg.query(consulta)}
 expect((await pg.query(consultas[0])).rows).toHaveLength(0)
 expect((await pg.query(consultas[1])).rows).toHaveLength(20)
 expect((await pg.query(consultas[3])).rows).toHaveLength(0)
 expect((await pg.query<{habilitado:boolean;before_update:boolean}>(consultas[5])).rows.every(r=>r.habilitado&&r.before_update)).toBe(true)
 expect((await pg.query<{validada:boolean}>(consultas[6])).rows.every(r=>r.validada)).toBe(true)
 try{
  await pg.exec('alter table public.fichas disable row level security;create policy fixture_aberta on public.fichas to public using(true);grant delete,truncate on public.fichas to authenticated;')
  expect((await pg.query<{tabela:string}>(consultas[0])).rows.some(r=>r.tabela==='fichas')).toBe(true)
  expect((await pg.query<{policyname:string;para_public:boolean;using_true:boolean}>(consultas[3])).rows.some(r=>r.policyname==='fixture_aberta'&&r.para_public&&r.using_true)).toBe(true)
  expect((await pg.query<{tabela:string;papel:string;revisar_exclusao_cliente:boolean}>(consultas[4])).rows.some(r=>r.tabela==='fichas'&&r.papel==='authenticated'&&r.revisar_exclusao_cliente)).toBe(true)
 }finally{await pg.exec('drop policy fixture_aberta on public.fichas;alter table public.fichas enable row level security;revoke delete,truncate on public.fichas from authenticated;')}
})

// --- Regressão: correções de backend da auditoria (dados sintéticos, PGlite) ---
test('o perfil não pode ser eliminado por nenhuma das duas vias do servidor',async()=>{
 await entrar(a)
 const agora=new Date().toISOString()
 await pg.query('select public.vida_em_dia_enviar($1,$2::jsonb)',['configuracoes',JSON.stringify([{id:'principal',user_id:a,criado_em:agora,atualizado_em:agora,apagado_em:null,dados:{id:'principal',user_id:a,chave:'principal',tema:'escuro'}}])])
 // Via 1: a RPC de eliminação aceitava 'configuracoes'.
 await expect(pg.query('select public.vida_em_dia_eliminar($1,$2)',['configuracoes','principal'])).rejects.toThrow('Perfil nao pode ser eliminado')
 // Via 2: a purga de retenção eliminava o perfil junto com o resto.
 const antigo=new Date(Date.now()-(RETENCAO_REMOVIDOS_DIAS+5)*86400000).toISOString()
 await pg.exec('reset role')
 await pg.query('update public.configuracoes set apagado_em=$1 where id=$2',[antigo,'principal'])
 await pg.exec("set role service_role");await pg.query('select public.vida_em_dia_purgar()')
 const perfil=(await pg.query<{eliminado_em:unknown}>('select eliminado_em from public.configuracoes')).rows[0]
 expect(perfil.eliminado_em).toBeNull()
 // O resto continua sendo purgado normalmente.
 await pg.exec('reset role');await pg.exec("set role authenticated");await entrar(a)
 await pg.query('select public.vida_em_dia_enviar($1,$2::jsonb)',['fichas',JSON.stringify([{id:'purgavel',user_id:a,criado_em:antigo,atualizado_em:antigo,apagado_em:antigo,dados:{id:'purgavel',user_id:a,nome:'Removida'}}])])
 await pg.exec('reset role');await pg.exec("set role service_role");await pg.query('select public.vida_em_dia_purgar()')
 expect((await pg.query<{eliminado_em:unknown}>("select eliminado_em from public.fichas where id='purgavel'")).rows[0].eliminado_em).toBeTruthy()
})
test('o servidor recusa data futura implausível, inclusive pela API direta',async()=>{
 await entrar(a)
 const futuro=new Date(Date.now()+3*86400000).toISOString(),agora=new Date().toISOString()
 const linha=(atualizado:string)=>JSON.stringify([{id:'relogio',user_id:a,criado_em:agora,atualizado_em:atualizado,apagado_em:null,dados:{id:'relogio',user_id:a,nome:'Do aparelho adiantado'}}])
 // Sem a recusa, esta linha ficaria inalterável para sempre: o upsert é LWW
 // estrito, então toda escrita posterior seria descartada SEM ERRO.
 await expect(pg.query('select public.vida_em_dia_enviar($1,$2::jsonb)',['fichas',linha(futuro)])).rejects.toThrow('Data futura implausivel')
 // O gatilho fica na tabela porque authenticated tem insert/update direto.
 await expect(pg.query('insert into public.fichas(id,user_id,criado_em,atualizado_em,apagado_em,dados) values($1,$2,$3,$4,null,$5)',['direto',a,agora,futuro,JSON.stringify({id:'direto',user_id:a})])).rejects.toThrow('Data futura implausivel')
 // Uma hora de folga continua passando: é desvio de relógio, não data absurda.
 await pg.query('select public.vida_em_dia_enviar($1,$2::jsonb)',['fichas',linha(new Date(Date.now()+3600000).toISOString())])
 expect((await pg.query("select id from public.fichas where id='relogio'")).rows).toHaveLength(1)
})
test('a tolerância do servidor é a mesma do cliente',async()=>{
 const ms=(await pg.query<{ms:number}>('select extract(epoch from public.vida_em_dia_tolerancia_relogio())*1000 as ms')).rows[0].ms
 const fonte=await import('./motor.ts?raw').then(m=>m.default as string)
 expect(Number(/TOLERANCIA_RELOGIO_MS=(\d+)/.exec(fonte)![1])).toBe(Number(ms))
})

// Contas próprias: testes anteriores deste arquivo apagam a e b de auth.users.
const c='33333333-3333-4333-8333-333333333333',d='44444444-4444-4444-8444-444444444444'
test('exclusão interrompida antes de destruir nada pode ser cancelada, e só por service_role',async()=>{
 await pg.exec('reset role');await pg.query('insert into auth.users values($1),($2) on conflict do nothing',[c,d])
 await entrar(c);await enviar('antes-da-exclusao',c)
 // handlers.ts marca a etapa ANTES de apagar: nesta linha nada foi destruído e a
 // conta já está trancada pela política restritiva conta_ativa.
 await entrar(c,'service_role');await pg.query("insert into public.vida_em_dia_exclusao_conta(user_id,etapa) values($1,'storage')",[c])
 await entrar(c)
 expect((await pg.query('select * from public.fichas')).rows).toHaveLength(0)
 // Nem o próprio dono pode destravar: a tranca é deliberada e a tabela não tem política.
 await expect(pg.query('select public.vida_em_dia_cancelar_exclusao($1)',[c])).rejects.toThrow()
 await entrar(c,'service_role')
 expect((await pg.query<{etapa:string}>('select public.vida_em_dia_cancelar_exclusao($1) as etapa',[c])).rows[0].etapa).toBe('storage')
 await entrar(c)
 expect((await pg.query<{id:string}>('select id from public.fichas')).rows[0].id).toBe('antes-da-exclusao')
 // Sem exclusão em curso a função não inventa recuperação nenhuma.
 await entrar(c,'service_role')
 expect((await pg.query<{etapa:string|null}>('select public.vida_em_dia_cancelar_exclusao($1) as etapa',[c])).rows[0].etapa).toBe(null)
})
test('exclusão que já apagou dados só é cancelada com confirmação explícita',async()=>{
 await entrar(b,'service_role');await pg.query("insert into public.vida_em_dia_exclusao_conta(user_id,etapa) values($1,'dados')",[d])
 // Destravar em silêncio uma conta com linhas pela metade esconderia destruição real.
 await expect(pg.query('select public.vida_em_dia_cancelar_exclusao($1)',[d])).rejects.toThrow(/etapa dados/)
 expect((await pg.query<{etapa:string}>('select public.vida_em_dia_cancelar_exclusao($1,true) as etapa',[d])).rows[0].etapa).toBe('dados')
 expect((await pg.query('select * from public.vida_em_dia_exclusao_conta where user_id=$1',[d])).rows).toHaveLength(0)
 expect((await pg.query('select * from public.vida_em_dia_tentativas_exclusao where user_id=$1',[d])).rows).toHaveLength(0)
})

test('purga SQL preserva histórico ativo de exercício eliminado e cardio de treino eliminado',async()=>{
 await entrar(a,'service_role')
 const agora=new Date().toISOString(),antigo=new Date(Date.now()-31*86400000).toISOString()
 async function linha(tabela:string,id:string,dados:Record<string,unknown>,apagado:string|null=null){
  await pg.query(`insert into public.${tabela}(id,user_id,criado_em,atualizado_em,apagado_em,dados) values($1,$2,$3,$3,$4,$5::jsonb)`,[id,a,agora,apagado,JSON.stringify({id,user_id:a,...dados})])
 }
 await linha('exercicios','ex-preservar',{nome:'Exercicio retirado'},antigo)
 await linha('treinos','tr-preservar',{titulo:'Treino ativo'})
 await linha('treinos','tr-removido',{titulo:'Treino retirado'},antigo)
 await linha('treino_exercicios','item-preservar',{treino_id:'tr-preservar',exercicio_id:'ex-preservar',nome:'Historico'})
 await linha('series_treino','serie-preservar',{treino_id:'tr-preservar',exercicio_id:'ex-preservar',repeticoes:8,peso_total:30})
 await linha('cardio_sessoes','cardio-ex-preservar',{treino_id:'tr-preservar',exercicio_id:'ex-preservar',duracao_minutos:20})
 await linha('cardio_sessoes','cardio-tr-preservar',{treino_id:'tr-removido',duracao_minutos:25})
 await pg.exec('select public.vida_em_dia_purgar()')
 for(const[nome,id,campo,valor]of [['treino_exercicios','item-preservar','nome','Historico'],['series_treino','serie-preservar','repeticoes',8],['cardio_sessoes','cardio-ex-preservar','duracao_minutos',20],['cardio_sessoes','cardio-tr-preservar','duracao_minutos',25]] as const){
  const r=(await pg.query<{eliminado_em:string|null;dados:Record<string,unknown>}>(`select eliminado_em,dados from public.${nome} where id=$1`,[id])).rows[0]
  expect(r.eliminado_em,`${nome} ativo deve sobreviver`).toBeNull();expect(r.dados[campo]).toBe(valor)
 }
 expect((await pg.query<{eliminado_em:string|null}>("select eliminado_em from public.exercicios where id='ex-preservar'")).rows[0].eliminado_em).not.toBeNull()
})
