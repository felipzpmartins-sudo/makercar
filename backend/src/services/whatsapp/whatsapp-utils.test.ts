import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  isQuietHour,
  normalizeBrazilPhone,
  randomDelayMs,
  stripEmoji,
  typingDurationMs,
  validateSettings,
} from "./whatsapp-utils.js";

describe("normalizeBrazilPhone", () => {
  it("aceita número com máscara e sem DDI", () => {
    assert.equal(normalizeBrazilPhone("(11) 98765-4321"), "5511987654321");
  });

  it("aceita número com +55", () => {
    assert.equal(normalizeBrazilPhone("+55 11 98765-4321"), "5511987654321");
  });

  it("remove o zero do DDD", () => {
    assert.equal(normalizeBrazilPhone("011987654321"), "5511987654321");
  });

  it("aceita fixo de 10 dígitos", () => {
    assert.equal(normalizeBrazilPhone("11 3456-7890"), "551134567890");
  });

  it("não confunde o DDD 55 (RS) com o código do país", () => {
    assert.equal(normalizeBrazilPhone("55 99123-4567"), "5555991234567");
    assert.equal(normalizeBrazilPhone("+55 55 99123-4567"), "5555991234567");
  });

  it("recusa número curto demais", () => {
    assert.equal(normalizeBrazilPhone("1234"), null);
  });

  it("recusa texto sem dígitos", () => {
    assert.equal(normalizeBrazilPhone("abc"), null);
  });
});

describe("stripEmoji", () => {
  it("remove emoji simples, com tom de pele e compostos", () => {
    assert.equal(stripEmoji("Oi 👍🏽 família 👨‍👩‍👧 ✅"), "Oi família");
  });

  it("mantém acentos e pontuação", () => {
    assert.equal(stripEmoji("Reserva aprovada: Kwid às 08:00!"), "Reserva aprovada: Kwid às 08:00!");
  });

  it("preserva quebras de linha", () => {
    assert.equal(stripEmoji("*MakerCar* 🚗\nRetirada às 8h"), "*MakerCar*\nRetirada às 8h");
  });
});

describe("isQuietHour", () => {
  it("23h em Brasília está no silêncio de 22h às 7h", () => {
    assert.equal(isQuietHour(new Date("2026-12-16T02:00:00Z"), 22, 7), true);
  });

  it("10h em Brasília está fora do silêncio", () => {
    assert.equal(isQuietHour(new Date("2026-12-16T13:00:00Z"), 22, 7), false);
  });

  it("7h em Brasília já está fora do silêncio", () => {
    assert.equal(isQuietHour(new Date("2026-12-16T10:00:00Z"), 22, 7), false);
  });

  it("janela no mesmo dia: 12h a 14h", () => {
    assert.equal(isQuietHour(new Date("2026-12-16T16:00:00Z"), 12, 14), true);
    assert.equal(isQuietHour(new Date("2026-12-16T18:00:00Z"), 12, 14), false);
  });
});

describe("randomDelayMs", () => {
  it("usa o mínimo quando o sorteio é 0", () => {
    assert.equal(randomDelayMs(20, 40, () => 0), 20000);
  });

  it("não passa do máximo", () => {
    const value = randomDelayMs(20, 40, () => 0.999);
    assert.ok(value <= 40000 && value >= 39000, String(value));
  });
});

describe("validateSettings", () => {
  const ok = { minDelaySeconds: 20, maxDelaySeconds: 40, quietStartHour: 22, quietEndHour: 7 };

  it("aceita os valores padrão", () => {
    assert.equal(validateSettings(ok), null);
  });

  it("recusa pausa mínima abaixo de 5 segundos", () => {
    assert.equal(validateSettings({ ...ok, minDelaySeconds: 4 }), "A pausa mínima é de 5 segundos.");
  });

  it("recusa mínimo maior que o máximo", () => {
    assert.equal(
      validateSettings({ ...ok, minDelaySeconds: 50 }),
      "A pausa mínima não pode ser maior que a máxima.",
    );
  });

  it("recusa hora fora de 0 a 23", () => {
    assert.equal(validateSettings({ ...ok, quietEndHour: 24 }), "As horas de silêncio vão de 0 a 23.");
  });

  it("recusa início igual ao fim do silêncio", () => {
    assert.equal(
      validateSettings({ ...ok, quietStartHour: 7 }),
      "O início e o fim do silêncio precisam ser diferentes.",
    );
  });
});

describe("typingDurationMs", () => {
  it("usa o tempo configurado quando o sorteio cai no meio", () => {
    assert.equal(typingDurationMs(60, () => 0.5), 60000);
  });

  it("varia até 15% para menos e para mais", () => {
    assert.equal(typingDurationMs(60, () => 0), 51000);
    assert.equal(typingDurationMs(60, () => 1), 69000);
  });

  it("zero desliga a digitação", () => {
    assert.equal(typingDurationMs(0, () => 0.5), 0);
  });
});
