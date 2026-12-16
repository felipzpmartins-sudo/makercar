/*
 * Funcoes puras do bot de WhatsApp: normalizacao de telefone, remocao de
 * emoji, horario de silencio e sorteio da pausa entre mensagens.
 */

/**
 * Converte um telefone brasileiro digitado de qualquer jeito em
 * "55" + DDD + numero, so digitos. Devolve null se nao parecer um telefone.
 */
export function normalizeBrazilPhone(input: string): string | null {
  let digits = input.replace(/\D/g, "");
  if (digits.length >= 12 && digits.startsWith("55")) {
    digits = digits.slice(2);
  } else if (digits.startsWith("0")) {
    digits = digits.slice(1);
  }
  if (digits.length < 10 || digits.length > 11) return null;
  return `55${digits}`;
}

const EMOJI_PATTERN =
  /[\p{Extended_Pictographic}\u{1F3FB}-\u{1F3FF}\u{1F1E6}-\u{1F1FF}‍️⃣]/gu;

/** Remove emoji (inclusive compostos e tons de pele) sem mexer em acentos. */
export function stripEmoji(text: string): string {
  return text
    .replace(EMOJI_PATTERN, "")
    .split("\n")
    .map((line) => line.replace(/[ \t]{2,}/g, " ").trim())
    .join("\n");
}

function brasiliaHour(date: Date): number {
  const hour = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    hour: "numeric",
    hourCycle: "h23",
  }).format(date);
  return Number(hour);
}

/**
 * Diz se o instante cai no horario de silencio [startHour, endHour) em
 * Brasilia. A janela pode atravessar a meia-noite (ex.: 22h as 7h).
 */
export function isQuietHour(date: Date, startHour: number, endHour: number): boolean {
  const hour = brasiliaHour(date);
  if (startHour === endHour) return false;
  if (startHour < endHour) return hour >= startHour && hour < endHour;
  return hour >= startHour || hour < endHour;
}

/** Sorteia a pausa entre duas mensagens, em milissegundos. */
export function randomDelayMs(
  minSeconds: number,
  maxSeconds: number,
  random: () => number = Math.random,
): number {
  const span = Math.max(0, maxSeconds - minSeconds);
  return Math.round((minSeconds + random() * span) * 1000);
}

export interface PacingSettings {
  minDelaySeconds: number;
  maxDelaySeconds: number;
  quietStartHour: number;
  quietEndHour: number;
}

/** Devolve a mensagem de erro das configuracoes de ritmo, ou null se estiverem validas. */
export function validateSettings(settings: PacingSettings): string | null {
  const { minDelaySeconds, maxDelaySeconds, quietStartHour, quietEndHour } = settings;
  if (minDelaySeconds < 5) return "A pausa mínima é de 5 segundos.";
  if (minDelaySeconds > maxDelaySeconds) return "A pausa mínima não pode ser maior que a máxima.";
  const validHour = (hour: number) => Number.isInteger(hour) && hour >= 0 && hour <= 23;
  if (!validHour(quietStartHour) || !validHour(quietEndHour)) {
    return "As horas de silêncio vão de 0 a 23.";
  }
  if (quietStartHour === quietEndHour) {
    return "O início e o fim do silêncio precisam ser diferentes.";
  }
  return null;
}

/**
 * Quanto tempo o bot fica "digitando..." antes de enviar: o valor configurado
 * com variacao de ate 15% para menos ou para mais. Zero desliga.
 */
export function typingDurationMs(
  typingSeconds: number,
  random: () => number = Math.random,
): number {
  if (typingSeconds <= 0) return 0;
  return Math.round(typingSeconds * (0.85 + random() * 0.3) * 1000);
}
