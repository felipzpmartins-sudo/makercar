-- Detalhe legivel de cada acao auditada e indice para listar do mais recente
-- ao mais antigo na tela de auditoria do Imperador Supremo.
ALTER TABLE "audit_logs" ADD COLUMN "detail" TEXT;

CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs"("created_at");
