import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";

import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestWaWebVersion,
  makeCacheableSignalKeyStore,
  useMultiFileAuthState,
  type WASocket,
} from "baileys";
import QRCode from "qrcode";

import { env } from "../../config/env.js";
import { removeSessionDir } from "./whatsapp-session.js";

/*
 * Conexao do bot com o WhatsApp corporativo do Imperador Supremo (Baileys).
 *
 * Um socket so por processo. A sessao fica em WHATSAPP_AUTH_DIR, no volume do
 * Railway, para sobreviver a deploys sem pedir QR de novo. Nada aqui lanca
 * erro para fora, exceto sendText: quem envia precisa saber que falhou.
 */

export type WhatsappState = "disconnected" | "connecting" | "qr" | "connected";

export interface WhatsappStatus {
  state: WhatsappState;
  qrDataUrl: string | null;
  phone: string | null;
  lastError: string | null;
}

const MAX_RECONNECT_DELAY_MS = 60_000;

let socket: WASocket | null = null;
let state: WhatsappState = "disconnected";
let qrDataUrl: string | null = null;
let phone: string | null = null;
let lastError: string | null = null;
let reconnectAttempts = 0;
let reconnectTimer: NodeJS.Timeout | null = null;
/** true quando o proprio sistema fechou o socket (desconectar). */
let closingOnPurpose = false;

const credsFile = () => path.join(env.WHATSAPP_AUTH_DIR, "creds.json");

// A Baileys e muito verbosa: so erros vao para o log do servidor.
const silentLogger = {
  level: "error",
  child() {
    return silentLogger;
  },
  trace() {},
  debug() {},
  info() {},
  warn() {},
  error(obj: unknown, msg?: string) {
    console.error("[whatsapp]", msg ?? "", obj);
  },
};

function statusCodeOf(error: unknown): number | undefined {
  return (error as { output?: { statusCode?: number } } | undefined)?.output?.statusCode;
}

async function wipeSession() {
  await removeSessionDir(env.WHATSAPP_AUTH_DIR);
}

function resetToDisconnected(message: string | null) {
  socket = null;
  state = "disconnected";
  qrDataUrl = null;
  phone = null;
  lastError = message;
}

function scheduleReconnect() {
  const delay = Math.min(MAX_RECONNECT_DELAY_MS, 2000 * 2 ** reconnectAttempts);
  reconnectAttempts += 1;
  state = "connecting";
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    void openSocket();
  }, delay);
}

async function openSocket() {
  try {
    await mkdir(env.WHATSAPP_AUTH_DIR, { recursive: true });
    const { state: auth, saveCreds } = await useMultiFileAuthState(env.WHATSAPP_AUTH_DIR);
    const version = await fetchLatestWaWebVersion().then(
      (result) => result.version,
      () => undefined,
    );

    closingOnPurpose = false;
    state = "connecting";
    const sock = makeWASocket({
      auth: { creds: auth.creds, keys: makeCacheableSignalKeyStore(auth.keys, silentLogger) },
      logger: silentLogger,
      browser: Browsers.ubuntu("MakerCar"),
      ...(version ? { version } : {}),
      // O celular corporativo continua recebendo notificacoes normalmente.
      markOnlineOnConnect: false,
      syncFullHistory: false,
      shouldSyncHistoryMessage: () => false,
    });
    socket = sock;

    sock.ev.on("creds.update", saveCreds);
    sock.ev.on("connection.update", (update) => {
      if (socket !== sock) return;

      if (update.qr) {
        state = "qr";
        QRCode.toDataURL(update.qr, { margin: 1, width: 320 }).then(
          (url) => {
            if (socket === sock) qrDataUrl = url;
          },
          () => undefined,
        );
      }

      if (update.connection === "open") {
        state = "connected";
        qrDataUrl = null;
        lastError = null;
        reconnectAttempts = 0;
        phone = sock.user?.id ? sock.user.id.split(":")[0].split("@")[0] : null;
        console.log("[whatsapp] conectado");
      }

      if (update.connection === "close") {
        const code = statusCodeOf(update.lastDisconnect?.error);
        console.log(`[whatsapp] conexão fechada (código ${code ?? "?"})`);
        // creds.me so existe depois que o celular leu o QR.
        const wasPaired = Boolean(auth.creds.me);

        if (closingOnPurpose) {
          resetToDisconnected(null);
          return;
        }
        if (code === DisconnectReason.restartRequired) {
          // Normal logo depois de ler o QR: o WhatsApp pede para reabrir.
          socket = null;
          void openSocket();
          return;
        }
        if (code === DisconnectReason.loggedOut) {
          void wipeSession();
          resetToDisconnected("O aparelho foi desconectado pelo celular. Conecte de novo.");
          return;
        }
        if (code === DisconnectReason.connectionReplaced) {
          resetToDisconnected("A sessão foi aberta em outro lugar. Conecte de novo.");
          return;
        }
        if (!wasPaired && state === "qr") {
          resetToDisconnected("O QR code expirou. Clique em Conectar para gerar outro.");
          return;
        }
        socket = null;
        lastError = update.lastDisconnect?.error?.message ?? "Conexão perdida.";
        scheduleReconnect();
      }
    });
  } catch (error) {
    resetToDisconnected(error instanceof Error ? error.message : "Falha ao conectar.");
  }
}

// O WhatsApp apaga o "digitando..." do outro lado em poucos segundos, entao o
// aviso e renovado a cada 8 s ate completar o tempo pedido.
const TYPING_REFRESH_MS = 8000;

async function showTyping(sock: WASocket, jid: string, typingMs: number) {
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  await sock.presenceSubscribe(jid).catch(() => undefined);
  await sock.sendPresenceUpdate("available").catch(() => undefined);
  const endsAt = Date.now() + typingMs;
  while (Date.now() < endsAt) {
    if (socket !== sock) throw new Error("WhatsApp desconectado durante a digitação.");
    await sock.sendPresenceUpdate("composing", jid).catch(() => undefined);
    await wait(Math.min(TYPING_REFRESH_MS, endsAt - Date.now()));
  }
  await sock.sendPresenceUpdate("paused", jid).catch(() => undefined);
}

export const whatsappClient = {
  getStatus(): WhatsappStatus {
    return { state, qrDataUrl, phone, lastError };
  },

  /** Inicia a conexao (gera QR se nao houver sessao). Chamar duas vezes nao abre dois sockets. */
  async connect() {
    if (socket || reconnectTimer || state !== "disconnected") return;
    reconnectAttempts = 0;
    lastError = null;
    await openSocket();
  },

  /** Desvincula o aparelho e apaga a sessao salva. */
  async disconnect() {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    closingOnPurpose = true;
    const sock = socket;
    if (sock) {
      try {
        if (state === "connected") await sock.logout();
        else sock.end(undefined);
      } catch {
        // Ja estava fechado: segue para apagar a sessao.
      }
    }
    await wipeSession();
    resetToDisconnected(null);
  },

  /** No boot do servidor: reconecta se ja existe sessao salva. */
  async startIfSessionExists() {
    if (existsSync(credsFile())) await this.connect();
  },

  /**
   * Envia texto para "55DDDNUMERO". Antes, mostra "digitando..." por typingMs
   * (0 pula). Lanca erro legivel se nao der.
   */
  async sendText(phoneNumber: string, text: string, typingMs = 0) {
    const sock = socket;
    if (!sock || state !== "connected") throw new Error("WhatsApp desconectado.");
    const [result] = (await sock.onWhatsApp(phoneNumber)) ?? [];
    if (!result?.exists) throw new Error("Número não tem WhatsApp.");

    if (typingMs > 0) await showTyping(sock, result.jid, typingMs);
    await sock.sendMessage(result.jid, { text });
    // Volta a "offline" para o celular corporativo seguir recebendo notificacoes.
    await sock.sendPresenceUpdate("unavailable").catch(() => undefined);
  },
};
