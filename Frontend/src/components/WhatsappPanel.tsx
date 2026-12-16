import { Loader2, MessageCircle, Plug, RefreshCw, RotateCcw, Send, Unplug } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { PhoneField, phoneForInput } from "@/components/PhoneField";
import { fillPreview, stripEmojiPreview, WhatsappBubble } from "@/components/WhatsappBubble";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  type WhatsappMessage,
  type WhatsappSettings,
  type WhatsappStatus,
  type WhatsappTemplateKey,
  whatsappService,
} from "@/services/whatsappService";

/*
 * Bot de WhatsApp — exclusivo do Imperador Supremo.
 *
 * Conecta o WhatsApp corporativo por QR code, ajusta o comportamento do bot e
 * manda mensagem de teste. O backend nega tudo para qualquer outro cargo.
 */

const POLL_MS = 3000;

const stateLabel: Record<WhatsappStatus["state"], { text: string; variant: BadgeProps["variant"] }> = {
  connected: { text: "Conectado", variant: "success" },
  connecting: { text: "Conectando…", variant: "info" },
  qr: { text: "Aguardando leitura do QR code", variant: "warning" },
  disconnected: { text: "Desconectado", variant: "neutral" },
};

const messageLabel: Record<WhatsappMessage["status"], { text: string; variant: BadgeProps["variant"] }> = {
  QUEUED: { text: "Na fila", variant: "info" },
  SENT: { text: "Enviada", variant: "success" },
  FAILED: { text: "Falhou", variant: "danger" },
};

const previewVars = {
  nome: "Roberto",
  nome_completo: "Roberto Bonetti Campos",
  veiculo: "Renault Kwid Branco",
  placa: "FXC0I09",
  retirada: "15/12 às 17:30",
  devolucao: "16/12 às 08:30",
  motivo: "Visita ao cliente",
};

const templateFields: Array<{
  key: WhatsappTemplateKey;
  settingKey: "pickupTemplate" | "returnTemplate" | "approvalTemplate";
  label: string;
  when: string;
  link: string;
}> = [
  {
    key: "pickup",
    settingKey: "pickupTemplate",
    label: "Lembrete de retirada",
    when: "Para quem reservou, 5 min depois do horário de retirada, se ainda não registrou.",
    link: "https://makercar…/frota",
  },
  {
    key: "return",
    settingKey: "returnTemplate",
    label: "Lembrete de devolução",
    when: "Para quem reservou, 5 min depois do horário de devolução, se ainda não registrou.",
    link: "https://makercar…/frota",
  },
  {
    key: "approval",
    settingKey: "approvalTemplate",
    label: "Reserva nova para aprovar",
    when: "Para o WhatsApp de quem aprova, assim que alguém cria uma reserva de veículo.",
    link: "https://makercar…/admin",
  },
];

/** Prepara as configuracoes para editar: textos padrao visiveis e telefone sem o 55. */
function toForm(settings: WhatsappSettings): WhatsappSettings {
  const defaults = settings.defaultTemplates;
  return {
    ...settings,
    approverPhone: phoneForInput(settings.approverPhone),
    pickupTemplate: settings.pickupTemplate ?? defaults?.pickup ?? "",
    returnTemplate: settings.returnTemplate ?? defaults?.return ?? "",
    approvalTemplate: settings.approvalTemplate ?? defaults?.approval ?? "",
  };
}

function formatPhone(phone: string) {
  const match = phone.match(/^55(\d{2})(\d{4,5})(\d{4})$/);
  return match ? `+55 (${match[1]}) ${match[2]}-${match[3]}` : `+${phone}`;
}

function formatWhen(value: string) {
  return new Date(value).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export function WhatsappPanel() {
  const [status, setStatus] = useState<WhatsappStatus | null>(null);
  const [messages, setMessages] = useState<WhatsappMessage[]>([]);
  const [settings, setSettings] = useState<WhatsappSettings | null>(null);
  const [busy, setBusy] = useState<"connect" | "disconnect" | "test" | "settings" | null>(null);
  const [testPhone, setTestPhone] = useState("");
  const [testMessage, setTestMessage] = useState("");

  const refresh = useCallback(async () => {
    try {
      const [nextStatus, nextMessages] = await Promise.all([
        whatsappService.status(),
        whatsappService.messages(),
      ]);
      setStatus(nextStatus);
      setMessages(nextMessages);
    } catch {
      // O proximo ciclo tenta de novo; erros de acao aparecem no toast.
    }
  }, []);

  useEffect(() => {
    void refresh();
    whatsappService.settings().then((loaded) => setSettings(toForm(loaded)), (error) =>
      toast.error(errorMessage(error, "Não foi possível carregar as configurações.")),
    );
    const timer = window.setInterval(() => void refresh(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [refresh]);

  async function handleConnect() {
    setBusy("connect");
    try {
      setStatus(await whatsappService.connect());
    } catch (error) {
      toast.error(errorMessage(error, "Não foi possível conectar."));
    } finally {
      setBusy(null);
    }
  }

  async function handleDisconnect() {
    setBusy("disconnect");
    try {
      setStatus(await whatsappService.disconnect());
      toast.success("WhatsApp desconectado.");
    } catch (error) {
      toast.error(errorMessage(error, "Não foi possível desconectar."));
    } finally {
      setBusy(null);
    }
  }

  // O teste mostra o que chega de verdade: os campos {nome}, {bot}... sao
  // trocados pelos mesmos dados de exemplo da previa.
  function fillTestVars(text: string, link = `${window.location.origin}/admin`) {
    return fillPreview(text, { ...previewVars, bot: settings?.botName ?? "Maki", link });
  }

  async function sendTestText(text: string) {
    if (!testPhone.trim()) {
      toast.error("Preencha o número em \"Enviar mensagem de teste\" primeiro.");
      return;
    }
    setBusy("test");
    try {
      await whatsappService.sendTest(testPhone, text);
      toast.success("Mensagem de teste na fila.");
      await refresh();
    } catch (error) {
      toast.error(errorMessage(error, "Não foi possível enviar o teste."));
    } finally {
      setBusy(null);
    }
  }

  async function handleTest(event: FormEvent) {
    event.preventDefault();
    setBusy("test");
    try {
      await whatsappService.sendTest(testPhone, testMessage.trim() ? fillTestVars(testMessage) : testMessage);
      toast.success("Mensagem de teste na fila.");
      await refresh();
    } catch (error) {
      toast.error(errorMessage(error, "Não foi possível enviar o teste."));
    } finally {
      setBusy(null);
    }
  }

  async function handleSaveSettings(event: FormEvent) {
    event.preventDefault();
    if (!settings) return;
    setBusy("settings");
    try {
      const { defaultTemplates: _defaults, ...payload } = settings;
      setSettings(
        toForm(
          await whatsappService.updateSettings({
            ...payload,
            approverPhone: payload.approverPhone ?? "",
            pickupTemplate: payload.pickupTemplate ?? "",
            returnTemplate: payload.returnTemplate ?? "",
            approvalTemplate: payload.approvalTemplate ?? "",
          }),
        ),
      );
      toast.success("Configurações salvas.");
    } catch (error) {
      toast.error(errorMessage(error, "Não foi possível salvar as configurações."));
    } finally {
      setBusy(null);
    }
  }

  const updateNumber = (field: keyof WhatsappSettings) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setSettings((current) => (current ? { ...current, [field]: Number(event.target.value) } : current));

  const state = status?.state ?? "disconnected";
  const label = stateLabel[state];

  return (
    <div
      id="admin-whatsapp"
      className="scroll-mt-24 space-y-6 rounded-lg border border-border bg-card p-6 shadow-sm sm:p-8"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-lg font-bold text-foreground">
            <MessageCircle className="h-5 w-5 text-primary" />
            WhatsApp do MakerCar
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Bot que envia os avisos do sistema pelo seu WhatsApp corporativo. Visível apenas para o
            Imperador Supremo.
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => void refresh()}>
          <RefreshCw className="h-4 w-4" />
          Atualizar
        </Button>
      </div>

      {/* Conexao */}
      <section className="rounded-md border border-border p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={label.variant}>
              {label.text}
            </Badge>
            {status?.phone ? (
              <span className="text-sm font-medium text-foreground">{formatPhone(status.phone)}</span>
            ) : null}
          </div>
          {state === "disconnected" ? (
            <Button type="button" onClick={handleConnect} disabled={busy !== null}>
              {busy === "connect" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plug className="h-4 w-4" />}
              Conectar
            </Button>
          ) : (
            <Button type="button" variant="outline" onClick={handleDisconnect} disabled={busy !== null}>
              {busy === "disconnect" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Unplug className="h-4 w-4" />
              )}
              Desconectar
            </Button>
          )}
        </div>

        {status?.lastError ? <p className="mt-3 text-sm text-danger">{status.lastError}</p> : null}

        {state === "qr" ? (
          <div className="mt-4 flex flex-col items-center gap-3 text-center sm:flex-row sm:text-left">
            {status?.qrDataUrl ? (
              <img
                src={status.qrDataUrl}
                alt="QR code para conectar o WhatsApp"
                className="h-60 w-60 rounded-md border border-border bg-white p-2"
              />
            ) : (
              <div className="flex h-60 w-60 items-center justify-center rounded-md border border-border">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            )}
            <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
              <li>Abra o WhatsApp no celular corporativo.</li>
              <li>Toque em ⋮ ou Configurações › Aparelhos conectados.</li>
              <li>Toque em Conectar um aparelho e aponte para este QR code.</li>
              <li>O QR muda sozinho de tempos em tempos; esta tela acompanha.</li>
            </ol>
          </div>
        ) : null}

        {status?.counts ? (
          <p className="mt-3 text-sm text-muted-foreground">
            Hoje: {status.counts.sentToday} enviadas · {status.counts.queued} na fila ·{" "}
            {status.counts.failedToday} falhas
          </p>
        ) : null}
      </section>

      {/* Configuracoes */}
      <section className="rounded-md border border-border p-4">
        <h4 className="font-semibold text-foreground">Configurações do bot</h4>
        {settings ? (
          <form className="mt-3 space-y-4" onSubmit={handleSaveSettings}>
            <div className="flex flex-wrap gap-6">
              <label className="flex items-center gap-2 text-sm text-foreground">
                <Switch
                  checked={settings.useEmoji}
                  onCheckedChange={(checked) => setSettings({ ...settings, useEmoji: checked })}
                />
                Usar emoji nas mensagens
              </label>
              <label className="flex items-center gap-2 text-sm text-foreground">
                <Switch
                  checked={settings.paused}
                  onCheckedChange={(checked) => setSettings({ ...settings, paused: checked })}
                />
                Pausar envios
              </label>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1">
                <Label>Pausa entre mensagens (segundos)</Label>
                <div className="flex items-center gap-2 text-sm">
                  <Input type="number" min={5} className="w-24" value={settings.minDelaySeconds} onChange={updateNumber("minDelaySeconds")} />
                  a
                  <Input type="number" min={5} className="w-24" value={settings.maxDelaySeconds} onChange={updateNumber("maxDelaySeconds")} />
                </div>
              </div>
              <div className="space-y-1">
                <Label>Silêncio (horário de Brasília)</Label>
                <div className="flex items-center gap-2 text-sm">
                  das
                  <Input type="number" min={0} max={23} className="w-20" value={settings.quietStartHour} onChange={updateNumber("quietStartHour")} />
                  h às
                  <Input type="number" min={0} max={23} className="w-20" value={settings.quietEndHour} onChange={updateNumber("quietEndHour")} />
                  h
                </div>
              </div>
              <div className="space-y-1">
                <Label>Tempo “digitando…” antes de enviar</Label>
                <div className="flex items-center gap-2 text-sm">
                  <Input type="number" min={0} max={120} className="w-24" value={settings.typingSeconds} onChange={updateNumber("typingSeconds")} />
                  segundos
                </div>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Sem emoji, todo emoji é tirado das mensagens na hora do envio. No silêncio, os avisos
              automáticos esperam; o teste sai mesmo assim. O “digitando…” varia uns 15% para mais
              ou para menos, para parecer natural; 0 desliga.
            </p>
            <Button type="submit" disabled={busy !== null}>
              {busy === "settings" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Salvar configurações
            </Button>
          </form>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">Carregando…</p>
        )}
      </section>

      {/* Mensagens do bot */}
      <section className="rounded-md border border-border p-4">
        <h4 className="font-semibold text-foreground">Mensagens do bot</h4>
        <p className="mt-1 text-xs text-muted-foreground">
          Campos que o bot preenche: {"{nome}"} (primeiro nome), {"{nome_completo}"}, {"{bot}"},{" "}
          {"{veiculo}"}, {"{placa}"}, {"{retirada}"}, {"{devolucao}"}, {"{motivo}"} e {"{link}"}. Use
          *asteriscos* para negrito. O balão mostra como chega, com dados de exemplo.
        </p>
        {settings ? (
          <form className="mt-4 space-y-6" onSubmit={handleSaveSettings}>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="whatsapp-bot-name">Nome do bot</Label>
                <Input
                  id="whatsapp-bot-name"
                  maxLength={30}
                  value={settings.botName}
                  onChange={(event) => setSettings({ ...settings, botName: event.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="whatsapp-approver-phone">WhatsApp de quem aprova as reservas</Label>
                <PhoneField
                  id="whatsapp-approver-phone"
                  value={settings.approverPhone ?? ""}
                  onChange={(value) => setSettings({ ...settings, approverPhone: value })}
                />
              </div>
            </div>

            {templateFields.map((field) => {
              const value = settings[field.settingKey] ?? "";
              const preview = fillPreview(value, { ...previewVars, bot: settings.botName, link: field.link });
              return (
                <div key={field.key} className="grid gap-3 lg:grid-cols-2">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor={`whatsapp-template-${field.key}`}>{field.label}</Label>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setSettings({
                            ...settings,
                            [field.settingKey]: settings.defaultTemplates?.[field.key] ?? "",
                          })
                        }
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Restaurar padrão
                      </Button>
                    </div>
                    <p className="text-xs text-muted-foreground">{field.when}</p>
                    <Textarea
                      id={`whatsapp-template-${field.key}`}
                      rows={9}
                      maxLength={1000}
                      value={value}
                      onChange={(event) => setSettings({ ...settings, [field.settingKey]: event.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <WhatsappBubble text={settings.useEmoji ? preview : stripEmojiPreview(preview)} />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busy !== null || !value.trim()}
                      onClick={() => void sendTestText(preview)}
                    >
                      <Send className="h-3.5 w-3.5" />
                      Enviar teste deste texto
                    </Button>
                  </div>
                </div>
              );
            })}

            <Button type="submit" disabled={busy !== null}>
              {busy === "settings" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Salvar mensagens
            </Button>
          </form>
        ) : null}
      </section>

      {/* Teste */}
      <section className="rounded-md border border-border p-4">
        <h4 className="font-semibold text-foreground">Enviar mensagem de teste</h4>
        <form className="mt-3 grid gap-3 sm:grid-cols-[14rem_1fr_auto] sm:items-end" onSubmit={handleTest}>
          <div className="space-y-1">
            <Label htmlFor="whatsapp-test-phone">Número (DDD + número)</Label>
            <PhoneField id="whatsapp-test-phone" value={testPhone} onChange={setTestPhone} required />
          </div>
          <div className="space-y-1">
            <Label htmlFor="whatsapp-test-message">Mensagem</Label>
            <Textarea
              id="whatsapp-test-message"
              placeholder="Teste do bot MakerCar ✅"
              rows={4}
              value={testMessage}
              onChange={(event) => setTestMessage(event.target.value)}
              maxLength={1000}
            />
          </div>
          <Button type="submit" disabled={busy !== null || !testPhone.trim()}>
            {busy === "test" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            Enviar teste
          </Button>
        </form>
        {state !== "connected" ? (
          <p className="mt-2 text-xs text-muted-foreground">
            O bot está desconectado: a mensagem fica na fila e sai quando conectar.
          </p>
        ) : null}
      </section>

      {/* Ultimas mensagens */}
      <section>
        <h4 className="mb-2 font-semibold text-foreground">Últimas mensagens</h4>
        {messages.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma mensagem ainda.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Quando</TableHead>
                <TableHead>Para</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Mensagem</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {messages.map((message) => {
                const badge = messageLabel[message.status];
                return (
                  <TableRow key={message.id}>
                    <TableCell className="whitespace-nowrap">{formatWhen(message.sentAt ?? message.createdAt)}</TableCell>
                    <TableCell className="whitespace-nowrap">{formatPhone(message.phone)}</TableCell>
                    <TableCell>
                      <Badge variant={badge.variant}>{badge.text}</Badge>
                      {message.lastError ? (
                        <p className="mt-1 text-xs text-danger">{message.lastError}</p>
                      ) : null}
                    </TableCell>
                    <TableCell className="max-w-md truncate">{message.body}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  );
}
