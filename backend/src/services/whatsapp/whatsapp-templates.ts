/*
 * Textos que o bot envia. O dono edita no painel; texto vazio volta ao padrao
 * daqui (por isso os padroes ficam no codigo e nao na migration).
 *
 * Campos: {nome} (primeiro nome) {nome_completo} {bot} {veiculo} {placa}
 *         {retirada} {devolucao} {motivo} {link}
 */

export type TemplateKey = "pickup" | "return" | "approval";

export const DEFAULT_TEMPLATES: Record<TemplateKey, string> = {
  pickup: [
    "Oi, {nome}! Aqui é o {bot}, o bot do MakerCar 🚗",
    "",
    "Sua retirada do *{veiculo}* ({placa}) estava marcada para {retirada}.",
    "Não esqueça de registrar a retirada do veículo no MakerCar 📋",
    "",
    "👉 {link}",
  ].join("\n"),
  return: [
    "Oi, {nome}! Aqui é o {bot}, o bot do MakerCar 🚗",
    "",
    "A devolução do *{veiculo}* ({placa}) estava marcada para {devolucao}.",
    "Lembre de registrar a devolução do veículo no MakerCar ✅",
    "",
    "👉 {link}",
  ].join("\n"),
  approval: [
    "Oi, Juliana! Aqui é o {bot}, o bot do MakerCar 🚗",
    "",
    "Tem reserva de carro esperando sua aprovação:",
    "👤 {nome_completo}",
    "🚙 {veiculo} ({placa})",
    "📅 {retirada} até {devolucao}",
    "📝 {motivo}",
    "",
    "👉 Aprovar: {link}",
  ].join("\n"),
};

/** Troca {campo} pelos valores conhecidos; campo desconhecido fica como esta. */
export function renderTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? vars[key] : match,
  );
}

/** "15/12 às 17:30" no horario de Brasilia. */
export function formatBrasiliaDateTime(date: Date): string {
  const parts = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("day")}/${get("month")} às ${get("hour")}:${get("minute")}`;
}
