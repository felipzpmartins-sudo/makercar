-- Bot de WhatsApp: celular do usuario, controle dos lembretes e textos do bot.
-- Os textos padrao ficam no codigo (whatsapp-templates.ts): null = padrao.
ALTER TABLE "users" ADD COLUMN "phone" TEXT;

ALTER TABLE "reservations" ADD COLUMN "pickup_reminder_sent_at" TIMESTAMP(3),
ADD COLUMN "return_reminder_sent_at" TIMESTAMP(3);

ALTER TABLE "whatsapp_settings" ADD COLUMN "bot_name" TEXT NOT NULL DEFAULT 'Maki',
ADD COLUMN "approver_phone" TEXT,
ADD COLUMN "pickup_template" TEXT,
ADD COLUMN "return_template" TEXT,
ADD COLUMN "approval_template" TEXT;
