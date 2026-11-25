import { expect, test } from "@playwright/test";

test("servidor responde com o estado do PostgreSQL descartável", async ({ request }) => {
  const resposta = await request.get("/api/saude");
  expect(resposta.status()).toBe(200);
  expect(await resposta.json()).toMatchObject({ ok: true, banco: "ok" });
  expect(resposta.headers()["cache-control"]).toBe("no-store");
});
