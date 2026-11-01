import { expect, test, vi } from 'vitest'
// O cliente real exigiria rede; aqui só interessa o encadeamento que servicos.ts usa.
const estado={fila:[] as {user_id:string;caminho:string}[],falhar:new Set<string>(),removidos:[] as string[],apagados:[] as string[]}
vi.mock('@supabase/supabase-js',()=>({
 createClient:()=>({
  from(){
   const consulta={
    select(){return consulta},order(){return consulta},
    limit(){return Promise.resolve({data:estado.fila,error:null})},
    delete(){return consulta},
    eq(_campo:string,valor:string){
     if(_campo==='caminho'){estado.apagados.push(valor);return Promise.resolve({error:null})}
     return consulta
    },
   }
   return consulta
  },
  storage:{from(){return{remove(caminhos:string[]){
   const caminho=caminhos[0]
   if(estado.falhar.has(caminho))return Promise.resolve({error:{message:'objeto travado'}})
   estado.removidos.push(caminho);return Promise.resolve({error:null})
  }}}},
 }),
}))
const { servicos } = await import('../../supabase/functions/_shared/servicos')
test('uma remoção que falha não trava a fila inteira de objetos',async()=>{
 const dono='11111111-1111-4111-8111-111111111111'
 estado.fila=['a.jpg','b.jpg','c.jpg'].map(n=>({user_id:dono,caminho:`${dono}/${n}`}))
 estado.falhar=new Set([`${dono}/a.jpg`])
 estado.removidos=[];estado.apagados=[]
 const s=servicos('https://projeto.supabase.co','anon','service','https://app.test')
 // O lote continua terminando em erro, para a resposta seguir sendo purga parcial.
 await expect(s.removerObjetos()).rejects.toThrow('Operação remota incompleta.')
 // Antes, o primeiro caminho que não saísse travava os demais para sempre: toda
 // execução parava nele e b.jpg e c.jpg nunca eram tentados.
 expect(estado.removidos).toEqual([`${dono}/b.jpg`,`${dono}/c.jpg`])
 expect(estado.apagados).toEqual([`${dono}/b.jpg`,`${dono}/c.jpg`])
})
test('lote sem falhas esvazia a fila sem erro',async()=>{
 const dono='22222222-2222-4222-8222-222222222222'
 estado.fila=[{user_id:dono,caminho:`${dono}/unica.jpg`}]
 estado.falhar=new Set();estado.removidos=[];estado.apagados=[]
 await servicos('https://projeto.supabase.co','anon','service','https://app.test').removerObjetos()
 expect(estado.apagados).toEqual([`${dono}/unica.jpg`])
})
