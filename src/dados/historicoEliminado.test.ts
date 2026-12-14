import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { abrirIdentidade, banco, tabela } from './banco'
import { iniciarBanco } from './configuracoes'
import { criarRegistro } from './repositorio'
import { eliminarRegistro } from './eliminacao'
import { ampliarBiblioteca } from './biblioteca'
import { carregarHistorico } from './historico'
const usuario='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
beforeEach(async()=>{await abrirIdentidade(usuario);await banco.delete();await banco.open();await iniciarBanco()})
// O exercício eliminado é um tombstone de 4 campos: sem nome, sem grupo, sem
// nada. Qualquer leitura que trate a tabela de exercícios como cadastros
// completos quebra — e a purga de retenção cria esse estado sozinha, a cada
// abertura do espaço, para todo exercício removido há mais de 30 dias.
async function comExercicioEliminado(){
 const ex={...criarRegistro(),id:'ex-eliminado',nome:'Supino muito específico',tipo:'forca',grupo_muscular:'Peito',equipamento:'Barra',descanso_padrao_segundos:90,modo_carga:'total',peso_barra:0,nota_fixa:'',como_fazer:'',musculos:'Peito',origem:'manual'}
 await banco.table('exercicios').put(ex)
 await tabela('exercicios').update(ex.id,{apagado_em:new Date().toISOString()})
 await eliminarRegistro('exercicios',ex.id,true)
 return ex
}
test('Ampliar catálogo continua funcionando com exercício já eliminado',async()=>{
 await comExercicioEliminado()
 // Antes: TypeError: Cannot read properties of undefined (reading 'normalize'),
 // vindo de chaveNome(e.nome). O botão ficava inútil para sempre.
 await expect(ampliarBiblioteca()).resolves.toBeTypeOf('number')
})
test('o histórico exclui o exercício eliminado e mantém o apenas removido',async()=>{
 await comExercicioEliminado()
 const removido={...criarRegistro(),id:'ex-removido',nome:'Remada curvada',tipo:'forca',grupo_muscular:'Costas',equipamento:'Barra',descanso_padrao_segundos:90,modo_carga:'total',peso_barra:0,nota_fixa:'',como_fazer:'',musculos:'Costas',origem:'manual',apagado_em:new Date().toISOString()}
 await banco.table('exercicios').put(removido)
 const {exercicios}=await carregarHistorico()
 expect(exercicios.map(e=>e.id)).not.toContain('ex-eliminado')
 expect(exercicios.map(e=>e.id)).toContain('ex-removido')
 // É exatamente este sort que a aba "Por exercício" faz em Evolucao.tsx.
 expect(()=>[...exercicios].sort((a,b)=>a.nome.localeCompare(b.nome,'pt-BR'))).not.toThrow()
})
