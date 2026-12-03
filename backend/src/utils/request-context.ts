import type { Request } from "express";

/*
 * IP e aparelho de quem fez a requisicao — so para a auditoria.
 *
 * Em producao a API fica atras do proxy da hospedagem, que ACRESCENTA o IP
 * real ao fim do X-Forwarded-For. Os valores anteriores vem do cliente e podem
 * ser inventados, por isso usamos o ultimo, e nao o primeiro.
 */
export function getClientIp(req: Request) {
  const forwarded = req.headers["x-forwarded-for"];
  const raw = Array.isArray(forwarded) ? forwarded.join(",") : forwarded;
  const last = raw
    ?.split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .pop();
  const ip = last ?? req.socket.remoteAddress ?? "";
  return ip.replace(/^::ffff:/, "") || "desconhecido";
}

/** Resumo legivel do User-Agent: "App Android", "Chrome · Windows"... */
export function describeDevice(userAgent: string | undefined) {
  if (!userAgent) return "Aparelho desconhecido";
  const ua = userAgent;

  // O app Android e uma WebView: o UA traz "; wv)".
  if (/Android/i.test(ua) && /; wv\)/.test(ua)) return "App Android";

  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\/|Opera/.test(ua)
      ? "Opera"
      : /SamsungBrowser/.test(ua)
        ? "Samsung Internet"
        : /Chrome\//.test(ua)
          ? "Chrome"
          : /Firefox\//.test(ua)
            ? "Firefox"
            : /Safari\//.test(ua)
              ? "Safari"
              : null;

  const system = /Android/i.test(ua)
    ? "Android"
    : /iPhone|iPad|iPod/.test(ua)
      ? "iOS"
      : /Windows/.test(ua)
        ? "Windows"
        : /Mac OS X|Macintosh/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : null;

  if (browser && system) return `${browser} · ${system}`;
  return browser ?? system ?? "Outro aparelho";
}

export interface ClientInfo {
  ip: string;
  device: string;
}

export function getClientInfo(req: Request): ClientInfo {
  return {
    ip: getClientIp(req),
    device: describeDevice(req.headers["user-agent"]),
  };
}

export function formatClientInfo(client?: ClientInfo) {
  return client ? `IP ${client.ip} · ${client.device}` : "";
}
