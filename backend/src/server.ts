import { env } from "./config/env.js";
import { app } from "./app.js";
import { whatsappClient } from "./services/whatsapp/whatsapp.client.js";
import { startReminderScanner } from "./services/whatsapp/whatsapp-notices.js";
import { startWhatsappWorker } from "./services/whatsapp/whatsapp.service.js";

app.listen(env.PORT, () => {
  console.log(`MakerCar API running on port ${env.PORT}`);

  // O bot nunca impede o servidor de subir: falhas ficam so no log.
  whatsappClient.startIfSessionExists().catch((error) => {
    console.error("[whatsapp] falha ao reconectar no boot", error);
  });
  startWhatsappWorker();
  startReminderScanner();
});
