-- Bot de WhatsApp: tempo mostrando "digitando..." antes de cada mensagem.
ALTER TABLE "whatsapp_settings" ADD COLUMN "typing_seconds" INTEGER NOT NULL DEFAULT 60;
