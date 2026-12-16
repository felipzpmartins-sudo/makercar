import { rm } from "node:fs/promises";

type RemoveFn = (dir: string, options: { recursive: true; force: true; maxRetries: number; retryDelay: number }) => Promise<void>;

/**
 * Apaga a pasta da sessao do WhatsApp sem nunca lancar erro.
 *
 * Quando o celular desconecta o aparelho, o Baileys ainda pode estar gravando
 * arquivos na pasta. O rm falha com ENOTEMPTY e, sem tratamento, derrubava o
 * servidor inteiro. Aqui tentamos algumas vezes e, se ainda falhar, so
 * registramos no log: a proxima conexao sobrescreve a sessao.
 */
export async function removeSessionDir(dir: string, remove: RemoveFn = rm): Promise<boolean> {
  try {
    await remove(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    return true;
  } catch (error) {
    console.error("[whatsapp] não foi possível apagar a sessão:", error instanceof Error ? error.message : error);
    return false;
  }
}
