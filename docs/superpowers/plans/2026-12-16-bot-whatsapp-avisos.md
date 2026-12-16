# Bot de WhatsApp — avisos — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pedir o celular no login e mandar pelo bot os lembretes de retirada/devolução e o aviso de reserva nova à Juliana, com textos editáveis e balão de prévia no painel.

**Architecture:** Funções puras de template; colunas novas em `users`, `reservations` e `whatsapp_settings`; varredura de lembretes no laço existente do bot; gancho na criação da reserva; tela de celular obrigatória e seção de mensagens no painel.

**Tech Stack:** igual à etapa 1.

**Spec:** `docs/superpowers/specs/2026-12-16-bot-whatsapp-avisos-design.md`

## Global Constraints

- Lembrete: 5 min após o horário, janela de 2 h, uma vez por reserva, só com `user.phone`.
- Aviso de reserva nova nunca falha a criação da reserva.
- Migration SQL sem acento; textos padrão ficam no código.
- Validação: `npx tsx --test` (puras), `npx tsc --noEmit` nos dois projetos, `npx vite build`, teste local.

## Review Focus

- Reserva aprovada há 3 dias sem retirada → nenhum lembrete.
- Usuário sem celular → nada enfileirado, sem erro.
- Template com campo desconhecido `{xyz}` → fica como está, sem quebrar.
- WhatsApp de quem aprova vazio → reserva criada normalmente, sem aviso.
- Sessão antiga no navegador sem `phone` → tela pede o celular uma vez.

---

### Task 1: Templates (puras)
**Files:** Create `backend/src/services/whatsapp/whatsapp-templates.ts` + `.test.ts`
**Produces:** `DEFAULT_TEMPLATES: { pickup; return; approval }`, `renderTemplate(template: string, vars: Record<string,string>): string` (troca `{chave}` conhecida; desconhecida fica), `formatBrasiliaDateTime(date: Date): string` → `"15/12 às 17:30"`.
- [ ] Testes RED → GREEN: substitui `{nome}`; mantém `{xyz}`; data UTC `2026-12-15T20:30:00Z` → `"15/12 às 17:30"`; os padrões contêm `{bot}` e `{link}`.

### Task 2: Banco
**Files:** `schema.prisma`, migration `20261216140000_add_whatsapp_notices`
- `users.phone TEXT NULL`; `reservations.pickup_reminder_sent_at`, `return_reminder_sent_at` TIMESTAMP NULL; `whatsapp_settings.bot_name TEXT NOT NULL DEFAULT 'Maki'`, `approver_phone TEXT NULL`, `pickup_template`, `return_template`, `approval_template` TEXT NULL.
- [ ] `migrate deploy` no banco de teste e diff vazio.

### Task 3: Avisos no backend
**Files:** Create `backend/src/services/whatsapp/whatsapp-notices.ts`; Modify `whatsapp.service.ts` (settings novos, varredura a cada 60 s), `reservations.service.ts` (`void notifyApproverOfNewReservation(created)`), validator.
**Produces:** `notifyApproverOfNewReservation(reservation)`, `runReminderScan(now: Date): Promise<number>`.
- [ ] tsc ok; teste local: reserva criada → mensagem na fila para o aprovador; reserva aprovada com retirada há 6 min → 1 lembrete; há 3 h → nenhum; varredura repetida → não duplica.

### Task 4: Celular no login
**Files:** backend `auth.service.ts`/controller/routes/validator (`PUT /auth/phone`, `phone` nos payloads de usuário); front `authClient.ts` (`phone`, `updatePhone`), Create `PhoneRequired.tsx`, gate nas 7 rotas após `mustChangePassword`, `UserProfile.tsx` (editar).
- [ ] tsc nos dois; build; teste local: login sem celular mostra a tela; salva; entra.

### Task 5: Mensagens no painel
**Files:** `WhatsappPanel.tsx`, `whatsappService.ts`
- Nome do bot, WhatsApp de quem aprova (+55), 3 textos com balão de prévia e "Restaurar padrão".
- [ ] build; print da seção.

### Task 6: Publicar
- [ ] Revisão final; merge em `main` e push (deploy Railway/Vercel); conferir migrations e boot nos logs; dono conecta pelo painel de produção; desconectar o bot local.
