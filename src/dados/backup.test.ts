import 'fake-indexeddb/auto'
import {beforeEach,expect,test,vi}from 'vitest'
import {banco,tabela}from './banco'
import {iniciarBanco}from './configuracoes'
import {iniciarBiblioteca}from './biblioteca'
import {criarRegistro,repositorio}from './repositorio'
import {novoUuid}from '../utilitarios/uuid'
import {controle,pausaRestauracao,pendencias}from '../sincronizacao/armazenamento'
import {csvTabela,exportarBackup,importarBackup,lembreteBackup,validarBackup}from './backup'
beforeEach(async()=>{await banco.delete();await banco.open();await iniciarBanco();await iniciarBiblioteca()})
test('restaure JSON completo com fotos e registros excluídos',async()=>{
 const ex=(await tabela('exercicios').toArray())[0]
 const foto={...criarRegistro(),tipo:'maquina' as const,data:'2026-10-14',angulo:null,exercicio_id:ex.id,tamanho_bytes:3,imagem_local:new Blob(['abc'],{type:'image/jpeg'}),miniatura_local:new Blob(['xy'],{type:'image/jpeg'})}
 await tabela('fotos').add(foto)
 await tabela('medidas_corporais').add({...criarRegistro(),data:'2026-01-01',peso:80,apagado_em:'2026-10-01T12:00:00Z'})
 const b=JSON.parse(JSON.stringify(await exportarBackup(true,true)))
 await tabela('exercicios').clear();await tabela('fotos').clear();await tabela('medidas_corporais').clear()
 await importarBackup(b,'substituir')
 expect(await tabela('exercicios').count()).toBe(64)
 expect(await (await tabela('fotos').get(foto.id))!.imagem_local!.text()).toBe('abc')
 expect((await tabela('medidas_corporais').toArray())[0].apagado_em).toBeTruthy()
})
test('mescle por ID sem regredir dados nem duplicar a configuração principal',async()=>{
 const b=await exportarBackup(false),ex=b.tabelas.exercicios[0]
 await tabela('exercicios').update(ex.id,{nome:'Nome novo',atualizado_em:'2999-01-01T00:00:00Z'})
 b.tabelas.configuracoes[0].id='outro-id'
 await importarBackup(b,'mesclar')
 expect((await tabela('exercicios').get(ex.id))?.nome).toBe('Nome novo')
 expect(await tabela('configuracoes').count()).toBe(1)
 expect(await tabela('exercicios').count()).toBe(64)
})
test('cancele integralmente a mesclagem em conflito de datas',async()=>{
 const b=await exportarBackup(false)
 const antigo={...criarRegistro(),data:'2026-01-01',peso:80};await tabela('medidas_corporais').add(antigo)
 b.tabelas.medidas_corporais.push({...criarRegistro(),data:'2026-01-01',peso:90})
 b.tabelas.exercicios[0]={...b.tabelas.exercicios[0],nome:'Não deve entrar',atualizado_em:'2999-01-01T00:00:00Z'}
 await expect(importarBackup(b,'mesclar')).rejects.toThrow('Mesclagem cancelada')
 expect((await tabela('exercicios').get(b.tabelas.exercicios[0].id))?.nome).not.toBe('Não deve entrar')
 expect((await tabela('medidas_corporais').get(antigo.id))?.peso).toBe(80)
})
test('rejeite arquivo inválido antes de limpar qualquer dado',async()=>{
 const b=await exportarBackup()
 b.tabelas.exercicios[0].nome=5
 await expect(importarBackup(b,'substituir')).rejects.toThrow('Texto inválido')
 expect(await tabela('exercicios').count()).toBe(64)
 const outro=await exportarBackup();outro.versao=2 as 1
 expect(()=>validarBackup(outro)).toThrow('incompatível')
})
test('omita fotos do JSON e preserve imagens locais na mesclagem',async()=>{
 const foto={...criarRegistro(),tipo:'maquina' as const,data:'2026-10-14',angulo:null,tamanho_bytes:3,imagem_local:new Blob(['abc'],{type:'image/jpeg'})}
 await tabela('fotos').add(foto)
 const b=await exportarBackup(false)
 expect(b.tabelas.fotos[0].imagem_local).toBeUndefined()
 b.tabelas.fotos[0].atualizado_em='2999-01-01T00:00:00Z'
 await importarBackup(b,'mesclar')
 expect(await (await tabela('fotos').get(foto.id))!.imagem_local!.text()).toBe('abc')
})
test('escape CSV e lembre somente depois do intervalo sem backup (sync não reinicia prazo)',()=>{
 const csv=csvTabela([{...criarRegistro(),nome:'=SUM(A1)',nota:'linha;"aspas"\ntexto'}])
 expect(csv).toContain("'=SUM(A1)");expect(csv).toContain('""aspas""')
 const c={criado_em:'2026-01-01T00:00:00Z',dias_lembrete_backup:14}
 expect(lembreteBackup(c,Date.parse('2026-01-14T00:00:00Z'))).toBe(false)
 expect(lembreteBackup(c,Date.parse('2026-01-15T00:00:00Z'))).toBe(true)
 expect(lembreteBackup({...c,ultimo_backup:'2026-01-10T00:00:00Z'},Date.parse('2026-01-15T00:00:00Z'))).toBe(false)
 expect(lembreteBackup({...c,ultima_sincronizacao:'2026-01-10T00:00:00Z'},Date.parse('2026-01-15T00:00:00Z'))).toBe(true)
})

test('recupere fotos ausentes com a mesma versão sem sobrescrever alterações recentes',async()=>{
 const foto={...criarRegistro(),tipo:'maquina' as const,data:'2026-10-14',angulo:null,tamanho_bytes:3,imagem_local:new Blob(['abc'],{type:'image/jpeg'})}
 await tabela('fotos').add(foto)
 const completo=await exportarBackup(true),semFotos=await exportarBackup(false)
 await importarBackup(semFotos,'substituir')
 expect((await tabela('fotos').get(foto.id))?.imagem_local).toBeUndefined()
 await importarBackup(completo,'mesclar')
 expect(await (await tabela('fotos').get(foto.id))!.imagem_local!.text()).toBe('abc')
})

// --- Regressão: perda do perfil pela importação (dados sintéticos) ---
test('recuse segunda linha de configuracoes, mesmo marcada como removida',async()=>{
 const b=JSON.parse(JSON.stringify(await exportarBackup(false)))
 b.tabelas.configuracoes.push({...b.tabelas.configuracoes[0],id:novoUuid(),apagado_em:'2030-01-01T00:00:00.000Z',atualizado_em:'2030-01-01T00:00:00.000Z'})
 expect(()=>validarBackup(b)).toThrow('Configuração principal ausente, duplicada ou removida')
 for(const modo of ['mesclar','substituir'] as const)await expect(importarBackup(b,modo)).rejects.toThrow('Configuração principal ausente, duplicada ou removida')
 // O perfil continua ativo e utilizável nos dois modos.
 expect((await repositorio('configuracoes').listar()).length).toBe(1)
 await iniciarBanco()
 expect((await repositorio('configuracoes').listar()).length).toBe(1)
})
test('recuse perfil único porém removido e reative o que já estiver apagado',async()=>{
 const b=JSON.parse(JSON.stringify(await exportarBackup(false)))
 b.tabelas.configuracoes[0].apagado_em='2030-01-01T00:00:00.000Z'
 expect(()=>validarBackup(b)).toThrow('Configuração principal ausente, duplicada ou removida')
 // Aparelho que já tenha um perfil apagado se recupera ao abrir o app.
 const perfil=(await tabela('configuracoes').toArray())[0]
 await tabela('configuracoes').update(perfil.id,{apagado_em:'2030-01-01T00:00:00.000Z'})
 expect((await repositorio('configuracoes').listar()).length).toBe(0)
 await iniciarBanco()
 expect((await repositorio('configuracoes').listar()).length).toBe(1)
 expect(await tabela('configuracoes').count()).toBe(1)
})
test('trate consumo_diario_meta como tabela única por data, como a sincronização faz',async()=>{
 const duplicado=JSON.parse(JSON.stringify(await exportarBackup(false)))
 const meta={...criarRegistro(),data:'2026-02-02',tipo_dia:'util' as const,meta_kcal_aplicada:2000}
 duplicado.tabelas.consumo_diario_meta.push(JSON.parse(JSON.stringify(meta)),JSON.parse(JSON.stringify({...meta,id:novoUuid()})))
 expect(()=>validarBackup(duplicado)).toThrow('Registros duplicados ou sem data em consumo_diario_meta (2026-02-02)')
 const colidente=JSON.parse(JSON.stringify(await exportarBackup(false)))
 colidente.tabelas.consumo_diario_meta.push(JSON.parse(JSON.stringify(meta)))
 await tabela('consumo_diario_meta').add({...criarRegistro(),data:'2026-02-02',tipo_dia:'util',meta_kcal_aplicada:1500})
 await expect(importarBackup(colidente,'mesclar')).rejects.toThrow('Mesclagem cancelada')
 expect(await tabela('consumo_diario_meta').count()).toBe(1)
})
test('preserve a fila quando a substituição falhar, sem soltar a pausa durável',async()=>{
 const usuario=novoUuid()
 await controle.put({chave:'usuario',valor:usuario})
 await pendencias.put({chave:'pendente-sintetica',usuario,tabela:'fichas',registro:{id:novoUuid(),user_id:usuario,criado_em:'2026-01-01T00:00:00.000Z',atualizado_em:'2026-01-01T00:00:00.000Z',apagado_em:null,dados:{id:'ficha-pendente',atualizado_em:'2026-01-01T00:00:00.000Z',nome:'Pendente',ordem:1}},assinatura:'assinatura-sintetica'})
 const b=await exportarBackup(false)
 const falha=vi.spyOn(tabela('fotos'),'bulkPut').mockRejectedValueOnce(new Error('falha sintética de gravação'))
 await expect(importarBackup(b,'substituir')).rejects.toThrow('falha sintética')
 falha.mockRestore()
 // A pausa é intencionalmente durável: o usuário pediu para descartar o estado
 // local, então a fila antiga não pode subir para a conta antes de ele retomar.
 expect(await pausaRestauracao()).toBe(b.criado_em)
 expect(await tabela('exercicios').count()).toBe(64)
 // O que a falha não pode fazer é destruir a fila: ela só é descartada depois que
 // os dados entram. Antes, as pendências eram apagadas mesmo na falha.
 expect(await pendencias.count()).toBe(1)
 // A substituição bem-sucedida mantém a pausa e aí sim limpa a fila.
 await importarBackup(b,'substituir')
 expect(await pausaRestauracao()).toBe(b.criado_em)
 expect(await pendencias.count()).toBe(0)
})
test('preserve a imagem local quando o arquivo com fotos não traz o blob da linha',async()=>{
 const foto={...criarRegistro(),tipo:'maquina' as const,data:'2026-10-14',angulo:null,tamanho_bytes:3,imagem_local:new Blob(['abc'],{type:'image/jpeg'})}
 await tabela('fotos').add(foto)
 const b=JSON.parse(JSON.stringify(await exportarBackup(true)))
 expect(b.fotos_incluidas).toBe(true)
 delete b.tabelas.fotos[0].imagem_local
 b.tabelas.fotos[0].atualizado_em='2999-01-01T00:00:00.000Z'
 await importarBackup(b,'mesclar')
 expect(await (await tabela('fotos').get(foto.id))!.imagem_local!.text()).toBe('abc')
})
test('recuse chave perigosa aninhada dentro dos itens do combo',async()=>{
 const b=JSON.parse(JSON.stringify(await exportarBackup(false)))
 b.tabelas.combos_refeicao.push({...JSON.parse(JSON.stringify(criarRegistro())),nome:'Café sintético',itens:[JSON.parse('{"descricao":"Pão","kcal":150,"__proto__":{"invadido":true}}')]})
 expect(()=>validarBackup(b)).toThrow('Campo inválido no backup')
})
test('recuse exportar um arquivo que a própria restauração recusaria',async()=>{
 await tabela('medidas_corporais').add({...criarRegistro(),data:'2026-03-03',peso:80})
 await tabela('medidas_corporais').add({...criarRegistro(),data:'2026-03-03',peso:81})
 await expect(exportarBackup(false)).rejects.toThrow('Há dois registros ativos em 2026-03-03 (medidas_corporais)')
})
test('restaure foto grande byte a byte, atravessando o bloco do decodificador',async()=>{
 // O decodificador compartilhado trabalha em blocos de 32768 caracteres de base64;
 // uma foto maior que isso atravessa o limite, onde um erro de índice corromperia a
 // imagem em silêncio. 90000 bytes variados cobrem os 256 valores possíveis.
 const cru=new Uint8Array(90000);for(let i=0;i<cru.length;i++)cru[i]=(i*7+i%251)%256
 const foto={...criarRegistro(),tipo:'maquina' as const,data:'2026-10-14',angulo:null,tamanho_bytes:cru.length,imagem_local:new Blob([cru],{type:'image/png'})}
 await tabela('fotos').add(foto)
 const b=JSON.parse(JSON.stringify(await exportarBackup(true)))
 expect(b.tabelas.fotos[0].imagem_local.base64.length).toBeGreaterThan(32768)
 await tabela('fotos').clear()
 await importarBackup(b,'substituir')
 const voltou=new Uint8Array(await (await tabela('fotos').get(foto.id))!.imagem_local!.arrayBuffer())
 expect(voltou.length).toBe(cru.length)
 expect(Array.from(voltou)).toEqual(Array.from(cru))
})

// --- Regressão: backup de versão anterior aos campos do perfil era recusado inteiro ---
// Os campos conferidos aqui nasceram depois do primeiro formato de perfil; um
// arquivo gravado antes deles não os tem e o usuário não conseguia restaurar o
// próprio backup. Os valores esperados são os padrões de iniciarBanco.
const camposNovosDoPerfil=['meta_treinos_semana','modo_calorias_gastas','prompt_ia_modelo','fator_calorias_cardio','meta_agua_ml','sync_automatico','meta_kcal_util','meta_kcal_fds_feriado','meta_calorias_gastas_util','meta_calorias_gastas_fds_feriado','meta_passos_util','meta_passos_fds_feriado'] as const
const perfilAntigo=async()=>{
 const b=JSON.parse(JSON.stringify(await exportarBackup(false)))
 for(const campo of camposNovosDoPerfil)delete b.tabelas.configuracoes[0][campo]
 return b
}
test.each(['substituir','mesclar']as const)('restaure perfil de versão anterior completando os padrões (%s)',async modo=>{
 const b=await perfilAntigo()
 // Em mesclar o arquivo só entra se vencer o LWW; sem isso o teste não provaria nada.
 if(modo==='mesclar')b.tabelas.configuracoes[0].atualizado_em='2999-01-01T00:00:00.000Z'
 expect(()=>validarBackup(b)).not.toThrow()
 await importarBackup(b,modo)
 const perfil=await tabela('configuracoes').where('chave').equals('principal').first()
 expect(perfil?.meta_treinos_semana).toBe(3)
 expect(perfil?.modo_calorias_gastas).toBe('soma')
 expect(perfil?.prompt_ia_modelo).toBe('')
 expect(perfil?.fator_calorias_cardio).toBe(100)
 expect(perfil?.meta_agua_ml).toBe(2000)
 expect(perfil?.sync_automatico).toBe(false)
 expect(perfil?.meta_passos_util).toBe(8000)
 expect(perfil?.meta_kcal_util).toBe(0)
 expect(await tabela('configuracoes').count()).toBe(1)
})
test('perfil corrompido continua recusado, ausência de campo com padrão não',async()=>{
 const faixa=await perfilAntigo();faixa.tabelas.configuracoes[0].meta_treinos_semana=-1
 expect(()=>validarBackup(faixa)).toThrow('configuracoes.meta_treinos_semana')
 const enumerado=await perfilAntigo();enumerado.tabelas.configuracoes[0].modo_calorias_gastas='relogio'
 expect(()=>validarBackup(enumerado)).toThrow('Configuração incompatível')
 const texto=await perfilAntigo();texto.tabelas.configuracoes[0].prompt_ia_modelo=5
 expect(()=>validarBackup(texto)).toThrow('Texto inválido em configuracoes')
 const booleano=await perfilAntigo();booleano.tabelas.configuracoes[0].sync_automatico='sim'
 expect(()=>validarBackup(booleano)).toThrow('Opção inválida em configuracoes')
 const numero=await perfilAntigo();numero.tabelas.configuracoes[0].meta_agua_ml='2000'
 expect(()=>validarBackup(numero)).toThrow('Valor numérico inválido em configuracoes')
})
