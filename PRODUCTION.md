# PETLINK — etapa 1 de produção

Node 22+, npm ci, copiar .env.example para .env e preencher chave publishable (ou anon). npm start. npm test executa testes de validação; npm run test:db faz somente leitura anônima, sem criar contas. /health verifica processo; /ready testa leitura da tabela pets, não a integridade do banco. Não publicar antes de auditar RLS.

## Mudanças
Clientes Supabase isolados; verificação de e-mail; logout revoga refresh token local (access token válido até expirar); filtros de ownership, validação de campos, proteção de erros e CORS; perfil criado sem sobrescrever existente em operações necessárias. Pets agora requerem autenticação e retornam apenas animais próprios; grupos privados filtrados e lista de membros restrita; exportação retorna grupos associados. Alertas ativos continuam acessíveis a autenticados. Lembretes respeitam frequência inicial (não enviam notificações automaticamente). CAPTCHA aceito se configurado no Supabase; configure confirmação de e-mail e limites. Frontend deve limpar tokens após logout.

## Pendências bloqueantes
Banco em COMING_UP na última consulta. Não houve mudanças SQL. Auditar schema, grants, RLS, triggers, dados e backup. Corrigir RLS diretamente no banco (API Express não impede acesso direto ao Data API): pets privados, associação de grupos sem autoelevação para admin, grupos privados, vínculo de pet perdido, exposição de telefone/endereço. Criação de grupo/membro ainda não transacional. Implementar criação automática de perfis e backfill não destrutivo após auditoria. Configurar Google OAuth no Supabase e frontend via signInWithOAuth, recuperação de senha, SMTP, CAPTCHA e moderação. Implementar frontend, Storage, mensagens, Realtime, Web Push e cron. Modelos Mongoose antigos preservados. Testar com usuários isolados em staging, nunca criar dados de teste em produção. Revisar npm audit, proxy HTTPS, limites distribuídos e paginação. Sem merge automático.

Referências: https://supabase.com/docs/guides/auth/signout e https://supabase.com/docs/guides/database/postgres/row-level-security.
