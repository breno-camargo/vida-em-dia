-- APP-06. Somente STAGING mediante revisao/aprovacao; este arquivo nao faz deploy.
-- Uma exclusao de conta interrompida tranca a conta para sempre, sem saida.
-- handlers.ts grava vida_em_dia_exclusao_conta ANTES de destruir qualquer coisa
-- (marcar(id,'storage') e so depois apagarStorage), e a politica restritiva
-- conta_ativa, presente em todas as tabelas, passa a recusar leitura e escrita no
-- mesmo instante. Se o passo seguinte falha -- rede, Storage fora, token de
-- servico expirado -- a linha fica e a conta esta morta: a tabela tem RLS ligada e
-- NENHUMA politica, nao existia funcao para apagar a linha, e a mensagem que o
-- usuario ve ("Repita a exclusao para concluir") so serve a quem AINDA quer
-- excluir. Quem desistiu, ou quem tropecou num erro que se repete, perde o acesso
-- aos proprios dados na nuvem sem nada a fazer.
-- A tranca em si e deliberada e continua: nada aqui e concedido a authenticated.
-- Isto e uma ferramenta de operador, executada com service_role, igual ao resto
-- das tabelas de controle.
begin;
-- Cancela a exclusao e devolve a etapa em que ela havia parado, ou null quando nao
-- havia exclusao alguma. Por padrao cancela so a etapa 'storage': a unica em que o
-- Postgres e o auth estao intactos, porque marcar('dados') acontece antes de
-- apagarLinhas e marcar('auth') antes de apagarAuth. Destravar uma conta cujas
-- linhas ja foram apagadas pela metade esconderia destruicao real, entao exige
-- 'forcar' explicito de quem opera e sabe o que vai encontrar. Tambem zera o
-- contador de tentativas, senao o usuario reencontra o limite de 15 minutos na
-- primeira coisa que tentar fazer depois de recuperar a conta.
create function public.vida_em_dia_cancelar_exclusao(conta uuid,forcar boolean default false) returns text language plpgsql security invoker set search_path='' as $$
declare parada text;
begin
 select etapa into parada from public.vida_em_dia_exclusao_conta where user_id=conta;
 if parada is null then return null; end if;
 if parada<>'storage' and not forcar then
  raise exception using errcode='P0001',message='Exclusao na etapa '||parada||': dados remotos ja foram apagados. Confirme com forcar=true.';
 end if;
 delete from public.vida_em_dia_exclusao_conta where user_id=conta;
 delete from public.vida_em_dia_tentativas_exclusao where user_id=conta;
 return parada;
end $$;
-- security invoker, e nao definer: assim a funcao nao vira um caminho para
-- contornar o RLS das tabelas de controle. Quem a chama precisa ja poder escrever
-- nelas, o que hoje e so service_role.
revoke all on function public.vida_em_dia_cancelar_exclusao(uuid,boolean) from public,anon,authenticated;
grant execute on function public.vida_em_dia_cancelar_exclusao(uuid,boolean) to service_role;
commit;
