import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { DEFAULT_TEMPLATES, formatBrasiliaDateTime, renderTemplate } from "./whatsapp-templates.js";

describe("renderTemplate", () => {
  it("troca os campos conhecidos", () => {
    assert.equal(
      renderTemplate("Oi, {nome}! Aqui é o {bot}.", { nome: "Roberto", bot: "Maki" }),
      "Oi, Roberto! Aqui é o Maki.",
    );
  });

  it("troca o mesmo campo mais de uma vez", () => {
    assert.equal(renderTemplate("{nome} e {nome}", { nome: "Ana" }), "Ana e Ana");
  });

  it("deixa campo desconhecido como está", () => {
    assert.equal(renderTemplate("Olá {xyz}", { nome: "Ana" }), "Olá {xyz}");
  });
});

describe("formatBrasiliaDateTime", () => {
  it("mostra dia/mês e hora de Brasília", () => {
    assert.equal(formatBrasiliaDateTime(new Date("2026-12-15T20:30:00Z")), "15/12 às 17:30");
  });
});

describe("DEFAULT_TEMPLATES", () => {
  it("todos se apresentam com o nome do bot e têm link", () => {
    for (const template of Object.values(DEFAULT_TEMPLATES)) {
      assert.ok(template.includes("{bot}"), template);
      assert.ok(template.includes("{link}"), template);
    }
  });

  it("lembretes chamam a pessoa pelo nome", () => {
    assert.ok(DEFAULT_TEMPLATES.pickup.includes("{nome}"));
    assert.ok(DEFAULT_TEMPLATES.return.includes("{nome}"));
  });
});
