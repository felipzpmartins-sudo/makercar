import { Fragment, type ReactNode } from "react";

/*
 * Balao de previa no estilo do WhatsApp: mostra como a mensagem do bot vai
 * chegar, com *negrito*, quebras de linha e o horario no canto.
 */

const EMOJI_PATTERN =
  /[\p{Extended_Pictographic}\u{1F3FB}-\u{1F3FF}\u{1F1E6}-\u{1F1FF}‍️⃣]/gu;

/** Mesmo corte de emoji que o backend faz quando o emoji esta desligado. */
export function stripEmojiPreview(text: string) {
  return text
    .replace(EMOJI_PATTERN, "")
    .split("\n")
    .map((line) => line.replace(/[ \t]{2,}/g, " ").trim())
    .join("\n");
}

/** Troca {campo} pelos exemplos; campo desconhecido fica como esta. */
export function fillPreview(template: string, vars: Record<string, string>) {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => vars[key] ?? match);
}

function withBold(line: string): ReactNode[] {
  return line.split(/(\*[^*\n]+\*)/g).map((part, index) =>
    part.startsWith("*") && part.endsWith("*") && part.length > 2 ? (
      <strong key={index}>{part.slice(1, -1)}</strong>
    ) : (
      <Fragment key={index}>{part}</Fragment>
    ),
  );
}

export function WhatsappBubble({ text }: { text: string }) {
  const time = new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return (
    <div className="rounded-lg bg-[#efeae2] p-3 dark:bg-[#0b141a]">
      <div className="relative ml-auto max-w-[95%] rounded-lg rounded-tr-none bg-[#d9fdd3] px-3 pb-5 pt-2 text-sm leading-5 text-[#111b21] shadow-sm dark:bg-[#005c4b] dark:text-[#e9edef]">
        {text.split("\n").map((line, index) => (
          <p key={index} className="min-h-5 whitespace-pre-wrap break-words">
            {withBold(line)}
          </p>
        ))}
        <span className="absolute bottom-1 right-2 text-[11px] text-[#667781] dark:text-[#8696a0]">
          {time} ✓✓
        </span>
      </div>
    </div>
  );
}
