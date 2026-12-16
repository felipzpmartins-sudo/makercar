import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { removeSessionDir } from "./whatsapp-session.js";

describe("removeSessionDir", () => {
  it("apaga a pasta da sessão", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "wa-auth-"));
    await writeFile(path.join(dir, "creds.json"), "{}");
    assert.equal(await removeSessionDir(dir), true);
    assert.equal(existsSync(dir), false);
  });

  it("não derruba o servidor quando a remoção falha (ENOTEMPTY)", async () => {
    const failing = async () => {
      throw Object.assign(new Error("ENOTEMPTY: directory not empty"), { code: "ENOTEMPTY" });
    };
    assert.equal(await removeSessionDir("/qualquer", failing), false);
  });
});
