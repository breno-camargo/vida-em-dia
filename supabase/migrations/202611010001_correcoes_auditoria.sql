-- APP-05. Somente STAGING mediante revisao/aprovacao; este arquivo nao faz deploy.
-- Corrige tres defeitos da auditoria de 2026-11-01, todos de perda silenciosa.
begin;
-- 1) O perfil nunca pode virar tombstone. O cliente ja recusa elimina-lo
-- (eliminacao.ts), mas o servidor permitia por duas vias: vida_em_dia_eliminar
-- aceitava 'configuracoes' e a purga de retencao o eliminava junto com o resto.
-- O aparelho entao recebia um tombstone cujo id e 'principal' enquanto o perfil
-- local tem uuid; a linha fantasma era encontrada no ciclo seguinte e a
-- sincronizacao passava a lancar erro para sempre, sem recuperacao pelo app.
create function public.vida_em_dia_perfil_nao_eliminavel() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if NEW.eliminado_em is not null then raise exception using errcode='0A000',message='Perfil nao pode ser eliminado';end if;
 return NEW;
end $$;
create trigger perfil_nao_eliminavel before insert or update on public.configuracoes for each row execute function public.vida_em_dia_perfil_nao_eliminavel();
-- Reparo pontual dos tombstones de perfil que a purga anterior possa ter criado.
-- A linha nao guarda conteudo do usuario: o check tombstone_minimo obriga dados a
-- conter apenas id, user_id, apagado_em e eliminado_em. Enquanto ela existir o
-- aparelho nao sincroniza; removida, o perfil local e reenviado no proximo ciclo.
delete from public.configuracoes where eliminado_em is not null;
-- 2) A purga de retencao deixa de eliminar o perfil. Mesmo corpo da migracao
-- anterior, sem a linha de public.configuracoes.
create or replace function public.vida_em_dia_purgar() returns void language plpgsql security invoker set search_path='' as $$begin
 update public.exercicios set eliminado_em=clock_timestamp() where eliminado_em is null and apagado_em<=clock_timestamp()-make_interval(days=>public.vida_em_dia_retencao_dias());
 update public.fichas set eliminado_em=clock_timestamp() where eliminado_em is null and apagado_em<=clock_timestamp()-make_interval(days=>public.vida_em_dia_retencao_dias());
 update public.ficha_exercicios set eliminado_em=clock_timestamp() where eliminado_em is null and apagado_em<=clock_timestamp()-make_interval(days=>public.vida_em_dia_retencao_dias());
 update public.treinos set eliminado_em=clock_timestamp() where eliminado_em is null and apagado_em<=clock_timestamp()-make_interval(days=>public.vida_em_dia_retencao_dias());
 update public.treino_exercicios set eliminado_em=clock_timestamp() where eliminado_em is null and apagado_em<=clock_timestamp()-make_interval(days=>public.vida_em_dia_retencao_dias());
 update public.series_treino set eliminado_em=clock_timestamp() where eliminado_em is null and apagado_em<=clock_timestamp()-make_interval(days=>public.vida_em_dia_retencao_dias());
 update public.cardio_sessoes set eliminado_em=clock_timestamp() where eliminado_em is null and apagado_em<=clock_timestamp()-make_interval(days=>public.vida_em_dia_retencao_dias());
 update public.medidas_corporais set eliminado_em=clock_timestamp() where eliminado_em is null and apagado_em<=clock_timestamp()-make_interval(days=>public.vida_em_dia_retencao_dias());
 update public.atividade_diaria set eliminado_em=clock_timestamp() where eliminado_em is null and apagado_em<=clock_timestamp()-make_interval(days=>public.vida_em_dia_retencao_dias());
 update public.feriados set eliminado_em=clock_timestamp() where eliminado_em is null and apagado_em<=clock_timestamp()-make_interval(days=>public.vida_em_dia_retencao_dias());
 update public.refeicoes_dia set eliminado_em=clock_timestamp() where eliminado_em is null and apagado_em<=clock_timestamp()-make_interval(days=>public.vida_em_dia_retencao_dias());
 update public.alimentos_favoritos set eliminado_em=clock_timestamp() where eliminado_em is null and apagado_em<=clock_timestamp()-make_interval(days=>public.vida_em_dia_retencao_dias());
 update public.combos_refeicao set eliminado_em=clock_timestamp() where eliminado_em is null and apagado_em<=clock_timestamp()-make_interval(days=>public.vida_em_dia_retencao_dias());
 update public.agua_dia set eliminado_em=clock_timestamp() where eliminado_em is null and apagado_em<=clock_timestamp()-make_interval(days=>public.vida_em_dia_retencao_dias());
 update public.consumo_diario_meta set eliminado_em=clock_timestamp() where eliminado_em is null and apagado_em<=clock_timestamp()-make_interval(days=>public.vida_em_dia_retencao_dias());
 update public.fotos set eliminado_em=clock_timestamp() where eliminado_em is null and apagado_em<=clock_timestamp()-make_interval(days=>public.vida_em_dia_retencao_dias());
update public.ficha_exercicios as f set eliminado_em=clock_timestamp() where f.eliminado_em is null and exists(select 1 from public.fichas as p where p.user_id=f.user_id and p.id=f.dados->>'ficha_id' and p.eliminado_em is not null);
update public.ficha_exercicios as f set eliminado_em=clock_timestamp() where f.eliminado_em is null and exists(select 1 from public.exercicios as p where p.user_id=f.user_id and p.id=f.dados->>'exercicio_id' and p.eliminado_em is not null);
-- Historico ativo referencia o catalogo como procedencia, nao como composicao.
-- Cardio e independente do treino vinculado. Paridade com eliminacao.ts:
-- apenas filhos de vinculo ja removidos acompanham a eliminacao do pai.
update public.treino_exercicios as f set eliminado_em=clock_timestamp() where f.eliminado_em is null and exists(select 1 from public.treinos as p where p.user_id=f.user_id and p.id=f.dados->>'treino_id' and p.eliminado_em is not null);
update public.treino_exercicios as f set eliminado_em=clock_timestamp() where f.eliminado_em is null and f.apagado_em is not null and exists(select 1 from public.exercicios as p where p.user_id=f.user_id and p.id=f.dados->>'exercicio_id' and p.eliminado_em is not null);
update public.series_treino as f set eliminado_em=clock_timestamp() where f.eliminado_em is null and exists(select 1 from public.treinos as p where p.user_id=f.user_id and p.id=f.dados->>'treino_id' and p.eliminado_em is not null);
update public.series_treino as f set eliminado_em=clock_timestamp() where f.eliminado_em is null and f.apagado_em is not null and exists(select 1 from public.exercicios as p where p.user_id=f.user_id and p.id=f.dados->>'exercicio_id' and p.eliminado_em is not null);
update public.cardio_sessoes as f set eliminado_em=clock_timestamp() where f.eliminado_em is null and f.apagado_em is not null and exists(select 1 from public.treinos as p where p.user_id=f.user_id and p.id=f.dados->>'treino_id' and p.eliminado_em is not null);
update public.cardio_sessoes as f set eliminado_em=clock_timestamp() where f.eliminado_em is null and f.apagado_em is not null and exists(select 1 from public.exercicios as p where p.user_id=f.user_id and p.id=f.dados->>'exercicio_id' and p.eliminado_em is not null);
update public.fotos as f set eliminado_em=clock_timestamp() where f.eliminado_em is null and exists(select 1 from public.medidas_corporais as p where p.user_id=f.user_id and p.id=f.dados->>'medida_id' and p.eliminado_em is not null);
update public.fotos as f set eliminado_em=clock_timestamp() where f.eliminado_em is null and exists(select 1 from public.exercicios as p where p.user_id=f.user_id and p.id=f.dados->>'exercicio_id' and p.eliminado_em is not null);
end $$;
-- 3) Recusar data futura implausivel. O upsert e LWW estrito
-- (excluded.atualizado_em > destino.atualizado_em), entao uma linha gravada por um
-- aparelho de relogio adiantado fica inalteravel para sempre e as escritas de
-- todos os outros aparelhos sao descartadas SEM ERRO. O gatilho fica na tabela, nao
-- na RPC, porque authenticated tem insert/update direto nas tabelas e poderia
-- gravar pela API REST sem passar por vida_em_dia_enviar.
-- Paridade obrigatoria com TOLERANCIA_RELOGIO_MS em src/sincronizacao/motor.ts.
create function public.vida_em_dia_tolerancia_relogio() returns interval language sql immutable as $$select interval '1 day'$$;
create function public.vida_em_dia_recusar_futuro() returns trigger language plpgsql security invoker set search_path='' as $$
declare limite timestamptz=clock_timestamp()+public.vida_em_dia_tolerancia_relogio();
begin
 if NEW.atualizado_em>limite or NEW.criado_em>limite or NEW.apagado_em>limite or NEW.eliminado_em>limite then
  raise exception using errcode='22008',message='Data futura implausivel: confira o relogio do aparelho';
 end if;
 return NEW;
end $$;
create trigger recusar_futuro before insert or update on public.exercicios for each row execute function public.vida_em_dia_recusar_futuro();
create trigger recusar_futuro before insert or update on public.fichas for each row execute function public.vida_em_dia_recusar_futuro();
create trigger recusar_futuro before insert or update on public.ficha_exercicios for each row execute function public.vida_em_dia_recusar_futuro();
create trigger recusar_futuro before insert or update on public.treinos for each row execute function public.vida_em_dia_recusar_futuro();
create trigger recusar_futuro before insert or update on public.treino_exercicios for each row execute function public.vida_em_dia_recusar_futuro();
create trigger recusar_futuro before insert or update on public.series_treino for each row execute function public.vida_em_dia_recusar_futuro();
create trigger recusar_futuro before insert or update on public.cardio_sessoes for each row execute function public.vida_em_dia_recusar_futuro();
create trigger recusar_futuro before insert or update on public.medidas_corporais for each row execute function public.vida_em_dia_recusar_futuro();
create trigger recusar_futuro before insert or update on public.atividade_diaria for each row execute function public.vida_em_dia_recusar_futuro();
create trigger recusar_futuro before insert or update on public.feriados for each row execute function public.vida_em_dia_recusar_futuro();
create trigger recusar_futuro before insert or update on public.refeicoes_dia for each row execute function public.vida_em_dia_recusar_futuro();
create trigger recusar_futuro before insert or update on public.alimentos_favoritos for each row execute function public.vida_em_dia_recusar_futuro();
create trigger recusar_futuro before insert or update on public.combos_refeicao for each row execute function public.vida_em_dia_recusar_futuro();
create trigger recusar_futuro before insert or update on public.agua_dia for each row execute function public.vida_em_dia_recusar_futuro();
create trigger recusar_futuro before insert or update on public.consumo_diario_meta for each row execute function public.vida_em_dia_recusar_futuro();
create trigger recusar_futuro before insert or update on public.configuracoes for each row execute function public.vida_em_dia_recusar_futuro();
create trigger recusar_futuro before insert or update on public.fotos for each row execute function public.vida_em_dia_recusar_futuro();
commit;
