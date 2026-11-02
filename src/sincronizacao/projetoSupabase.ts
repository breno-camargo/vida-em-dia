// Projeto Supabase do app publicado. Tem nome e mora sozinho porque três lugares
// precisam concordar sobre ele: o cliente (fallback quando não há variável de
// ambiente), o connect-src do vercel.json e a verificação de build que confere os
// dois. Quando a CSP passou a ser aplicada em vez de só reportada, a divergência
// deixou de ser um aviso no console e passou a derrubar login e sincronização em
// silêncio — por isso a conferência existe e por isso a constante não volta a ser
// um literal solto no meio do createClient.
//
// Não é segredo: é o endereço público do projeto, já presente no bundle servido
// ao navegador. A chave publicável continua em cliente.ts, com o SDK.
export const PROJETO_SUPABASE_PADRAO = 'https://ofzixbpliejnaiyuspti.supabase.co'
