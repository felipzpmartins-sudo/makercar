# Bot de WhatsApp — etapa 1 — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Conectar o WhatsApp corporativo do Imperador Supremo por QR code, configurar o bot e mandar mensagem de teste, tudo por uma aba exclusiva no painel administrativo.

**Architecture:** Baileys roda dentro do processo do backend (sessão em disco no volume `/data`). Uma fila no Postgres (`whatsapp_messages`) é esvaziada por um laço único com pausa aleatória e horário de silêncio lidos de `whatsapp_settings`. Rotas `/api/whatsapp/*` exclusivas do dono; aba nova no `AdminPanel`.

**Tech Stack:** Node 22 ESM, Express 5, Prisma 6, `baileys@7.2.3`, `qrcode@1.5.4`; front React + TanStack.

**Spec:** `docs/superpowers/specs/2026-12-16-bot-whatsapp-design.md`

## Global Constraints

- Tudo exclusivo do Imperador Supremo: rota com `authenticate` + `authorize("audit:read")` e o service confere `isSupremeOwner()`.
- Falha do WhatsApp nunca derruba requisição nem o boot do servidor.
- Pausa padrão 20–40 s (mínimo aceito 5 s); silêncio padrão 22h–7h, America/Sao_Paulo; teste ignora silêncio.
- Até 3 tentativas por mensagem, depois `FAILED`.
- `WHATSAPP_AUTH_DIR` padrão `/data/whatsapp-auth`.
- Textos em pt-BR; código em inglês; arquivos CRLF; migration SQL sem acento.
- Sem framework de teste no projeto: testes das funções puras com `node:test` via `npx tsx --test`; o resto se valida com `npx tsc --noEmit` (backend e front), `npx vite build` e teste manual de ponta a ponta.

## Review Focus

- Número digitado com máscara, sem DDI ou com 0 na frente → normaliza para `55DDDNUMERO`; lixo → erro 400 legível.
- Servidor reinicia com sessão salva → reconecta sem QR; sessão revogada no celular → apaga a pasta e volta a `disconnected`.
- Clicar Conectar duas vezes → uma conexão só.
- Configuração com mínimo > máximo ou início = fim do silêncio → 400.
- Emoji desligado com texto que tem emoji composto (👍🏽, 👨‍👩‍👧) → sai sem sobras de modificador.

---

### Task 1: Funções puras (`whatsapp-utils.ts`)

**Files:** Create `backend/src/services/whatsapp/whatsapp-utils.ts`, `backend/src/services/whatsapp/whatsapp-utils.test.ts`

**Interfaces — Produces:**
- `normalizeBrazilPhone(input: string): string | null` → só dígitos com `55`; aceita 10–11 dígitos nacionais (remove `0` inicial) ou 12–13 com `55`.
- `stripEmoji(text: string): string` → remove `\p{Extended_Pictographic}`, `‍`, `️`, modificadores de pele `\u{1F3FB}-\u{1F3FF}`, e colapsa espaços duplos.
- `isQuietHour(date: Date, startHour: number, endHour: number): boolean` → hora em America/Sao_Paulo; janela pode atravessar a meia-noite.
- `randomDelayMs(minSeconds: number, maxSeconds: number, random?: () => number): number`.

- [ ] Testes: `normalizeBrazilPhone("(11) 98765-4321") === "5511987654321"`, `("+55 11 98765-4321")` idem, `("011987654321")` idem, `("1234")` null; `stripEmoji("Oi 👍🏽 família 👨‍👩‍👧 ✅")==="Oi família"`; `isQuietHour(new Date("2026-12-16T02:00:00Z"),22,7)===true` (23h BRT), `("2026-12-16T13:00:00Z")===false` (10h); `randomDelayMs(20,40,()=>0)===20000`, `(()=>0.999)` ≤ 40000.
- [ ] Rodar `npx tsx --test src/services/whatsapp/whatsapp-utils.test.ts` → FAIL; implementar; rodar → PASS.

### Task 2: Banco

**Files:** Modify `backend/prisma/schema.prisma`; Create `backend/prisma/migrations/20261216120000_add_whatsapp_bot/migration.sql`

- `enum WhatsappMessageStatus { QUEUED SENT FAILED }`
- `model WhatsappMessage` → `whatsapp_messages`: `id uuid`, `phone String`, `body String`, `status (default QUEUED)`, `attempts Int default 0`, `lastError String? @map("last_error")`, `ignoreQuietHours Boolean default false @map("ignore_quiet_hours")`, `requestedById uuid? → User`, `createdAt`, `sentAt?`; índice `[status, createdAt]`.
- `model WhatsappSettings` → `whatsapp_settings`: `id Int @id @default(1)`, `useEmoji true`, `paused false`, `minDelaySeconds 20`, `maxDelaySeconds 40`, `quietStartHour 22`, `quietEndHour 7`, `updatedAt`.
- [ ] `npx prisma validate` e `npx prisma generate` passam; migration aplicada num banco descartável com `prisma migrate deploy`.

### Task 3: Conexão (`whatsapp.client.ts`)

**Files:** Create `backend/src/services/whatsapp/whatsapp.client.ts`; Modify `backend/src/config/env.ts` (`WHATSAPP_AUTH_DIR`), `backend/package.json` (`baileys`, `qrcode`, `@types/qrcode`)

**Produces:**
- `type WhatsappState = "disconnected" | "connecting" | "qr" | "connected"`
- `whatsappClient.getStatus(): { state; qrDataUrl: string | null; phone: string | null; lastError: string | null }`
- `whatsappClient.connect(): Promise<void>` (idempotente), `disconnect(): Promise<void>` (logout + apaga pasta), `startIfSessionExists(): Promise<void>`
- `whatsappClient.sendText(phone: string, text: string): Promise<void>` → `onWhatsApp` para achar o JID; lança `Error("Número não tem WhatsApp.")` se não existir.
- Reconexão: `DisconnectReason.loggedOut` → apaga sessão; outros → reconecta com espera 2s, 4s… até 60s.
- [ ] `npx tsc --noEmit` passa.

### Task 4: Fila e configurações (`whatsapp.service.ts`)

**Files:** Create `backend/src/services/whatsapp/whatsapp.service.ts`

**Produces:**
- `whatsappService.enqueue({ phone, body, requestedById?, ignoreQuietHours? }): Promise<WhatsappMessage>` (normaliza; 400 se inválido)
- `whatsappService.getSettings()` (cria a linha 1 se não existir), `updateSettings(user, data)` (valida, audita `UPDATE_SETTINGS`)
- `whatsappService.status(user)`, `listMessages(user)`, `connect(user)`, `disconnect(user)`, `sendTest(user, phone, message?)` — todos com `assertOwner`; auditam `CONNECT`/`DISCONNECT`/`SEND_TEST` em entidade `Whatsapp`.
- `startWhatsappWorker(): void` → laço com `setTimeout`: lê settings; se pausado ou desconectado espera 5 s; pega a mais antiga `QUEUED` (respeitando silêncio salvo `ignoreQuietHours`), aplica `stripEmoji` se `useEmoji=false`, envia, marca `SENT`/incrementa `attempts` (3 → `FAILED`); depois espera `randomDelayMs`. Erros nunca escapam do laço.
- [ ] `npx tsc --noEmit` passa.

### Task 5: Rotas e boot

**Files:** Create `backend/src/routes/whatsapp.routes.ts`, `backend/src/controllers/whatsapp.controller.ts`, `backend/src/validators/whatsapp.validator.ts`; Modify `backend/src/routes/index.ts`, `backend/src/server.ts`

- Rotas da spec sob `/whatsapp`. Validação zod: `phone` string 8–30, `message` até 1000; settings com inteiros e `min ≤ max`, horas 0–23, início ≠ fim.
- `server.ts`: após `listen`, `void whatsappClient.startIfSessionExists().catch(log)` e `startWhatsappWorker()`.
- [ ] `npx tsc --noEmit` passa; `curl` sem token → 401; com usuário comum → 403.

### Task 6: Aba WhatsApp no painel

**Files:** Create `Frontend/src/services/whatsappService.ts`, `Frontend/src/components/WhatsappPanel.tsx`; Modify `Frontend/src/components/AdminPanel.tsx` (`AdminSection` + render), `Frontend/src/routes/admin.tsx` (item de menu com ícone `MessageCircle`, só `canViewAudit`)

- Polling de `/whatsapp/status` a cada 3 s enquanto a aba está aberta; QR como `<img>`; cartão de configurações com Switch e Inputs; formulário de teste; tabela das últimas mensagens; erros por `toast`.
- [ ] `npx tsc --noEmit` e `npx vite build` no Frontend passam.

### Task 7: Teste de ponta a ponta local

- [ ] Banco descartável `makercar_wa`, backend na porta 3399 com `WHATSAPP_AUTH_DIR` no scratchpad, front na 3210.
- [ ] Dono lê o QR com o celular corporativo; teste para o próprio número; segundo teste confere a pausa; emoji desligado sai sem emoji; reiniciar backend reconecta sem QR.
- [ ] Desconectar pelo painel no fim; derrubar banco e processos.
