# Cabeçalhos de segurança e CSP

Estado em 01/11/2026. Substitui as notas de `revisao/LOTE-4-HEADERS-CI.md` e
`revisao/RUNBOOK-PRODUCAO.md`, que saíram da árvore nesta data (a cópia local
preservada fica fora do repositório; o histórico do git continua com elas).

## O que está configurado

Os cabeçalhos ficam em `vercel.json`, aplicados a todas as rotas:

- `Content-Security-Policy` — **aplicada**, não mais `Report-Only`. Fontes
  próprias para script, estilo, worker e manifest; `connect-src` com `'self'` e
  a origem HTTPS do projeto Supabase; imagens e mídia em `'self' data: blob:`;
  `object-src 'none'`; `base-uri` e `form-action` em `'self'`;
  `frame-ancestors 'none'`.
- `style-src-attr 'unsafe-inline'` é necessário: Recharts escreve atributos
  `style`. `script-src` **nunca** recebe `unsafe-inline` — se aparecer script
  inline, externalize ou use o hash SHA-256 exato.
- `X-Frame-Options: DENY`, `Strict-Transport-Security`, `X-Content-Type-Options`,
  `Referrer-Policy` e `Permissions-Policy` restritiva.
- `/sw.js` com `Cache-Control: no-cache`.

`wss://` foi retirado do `connect-src`: o app não usa Supabase Realtime (não há
nenhum `.channel()` no código). Para passar a usar, acrescente a origem e remova
a checagem correspondente em `scripts/conferir-csp.mjs`.

## Por que existe uma verificação de build

`vercel.json` é **um só para Preview e Production**. Com a política apenas
reportada, uma origem ausente do `connect-src` aparecia como aviso no console.
Agora que ela é aplicada, a mesma divergência bloqueia a requisição: login e
sincronização param sem nenhuma mensagem na tela.

Por isso `npm run build` roda `scripts/conferir-csp.mjs` antes de compilar. Ele
falha o build quando a origem do Supabase em uso — `VITE_SUPABASE_URL` se
definida, senão `PROJETO_SUPABASE_PADRAO` de `src/sincronizacao/projetoSupabase.ts`
— não está no `connect-src`. `src/sincronizacao/csp.test.ts` faz a mesma
conferência na suíte.

**Regra viva:** ao apontar qualquer ambiente para outro projeto Supabase,
acrescente a origem ao `connect-src` no mesmo commit. Enquanto o Preview usar um
projeto próprio, as duas origens precisam estar na política única. Nunca altere
o cliente para contornar uma origem ausente da CSP.

## O que foi verificado, e como

Com o `dist/` recém-construído servido localmente **com a política como
cabeçalho de bloqueio**, em Chrome 156 headless e perfil novo: entrada como
visitante, as cinco abas, gráfico Recharts renderizado, `canvas.toBlob` mais
`createObjectURL` (o caminho dos cards), service worker registrado, manifest
respondido com 200 e banco local criado. Nenhum evento
`securitypolicyviolation`, nenhuma entrada de segurança no log, nenhuma
requisição bloqueada. A mesma verificação passou na variante construída com
`VITE_SEM_BACKEND=1`.

## O que NÃO foi verificado

- **Homologação na Vercel.** Nada foi publicado. Cabeçalho HTTP real, Preview e
  Production seguem pendentes de conferência pelo operador antes de publicar;
  build local não prova cabeçalho servido.
- **`connect-src` contra o Supabase de verdade.** A verificação usou dados
  sintéticos, sem conta real, então nenhuma chamada autenticada foi exercida. A
  origem na política é byte a byte a de `projetoSupabase.ts`, e as duas
  verificações automáticas impedem que divirjam — mas isso é consistência de
  configuração, não um login observado passando.
- **CAPTCHA.** O app não tem widget nem envia `captchaToken`. Se a proteção for
  exigida, integre antes de abrir o cadastro; não libere scripts ou iframes para
  contornar.
