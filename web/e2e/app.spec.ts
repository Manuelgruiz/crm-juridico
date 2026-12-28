import { expect, test } from "@playwright/test";
import { DEMO, signIn } from "./helpers";

test.describe("signed out", () => {
  test("every app page sends you to the login", async ({ page }) => {
    for (const path of ["/", "/clientes", "/expedientes", "/documentos", "/plazos", "/asistente"]) {
      await page.goto(`${path}?next=https://evil.example`);
      await expect(page).toHaveURL("/login");
    }
  });

  test("a wrong password shows a clear error and keeps the email", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Correo electrónico").fill(DEMO.email);
    await page.getByLabel("Contraseña").fill("incorrecta");
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page.getByRole("main").getByRole("alert")).toHaveText("Correo o contraseña incorrectos.");
    await expect(page.getByLabel("Correo electrónico")).toHaveValue(DEMO.email);
    await expect(page).toHaveURL("/login");
  });

  test("responses carry security headers and hide the framework", async ({ request }) => {
    const res = await request.get("/login");
    const headers = res.headers();
    expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(headers["content-security-policy"]).toContain("object-src 'none'");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["x-powered-by"]).toBeUndefined();
  });
});

test.describe("signed in", () => {
  test.beforeEach(async ({ page }) => signIn(page));

  test("search finds clients ignoring accents and case", async ({ page }) => {
    await page.goto("/clientes?q=EBANO");
    await expect(page.getByRole("link", { name: "Construcciones Ébano S.L." }).filter({ visible: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "María López García" })).toHaveCount(0);
  });

  test("a duplicate tax ID is explained and the form keeps what you typed", async ({ page }) => {
    await page.goto("/clientes/nuevo");
    await page.getByLabel("Nombre completo o razón social *").fill("Lucía Fernández Ruiz");
    await page.getByLabel("NIF / CIF").fill("12345678Z");
    await page.getByRole("button", { name: "Crear cliente" }).click();
    await expect(page.getByRole("main").getByRole("alert")).toHaveText("Ya existe un cliente con ese NIF/CIF.");
    await expect(page.getByLabel("Nombre completo o razón social *")).toHaveValue("Lucía Fernández Ruiz");
  });

  test("creating a client opens its file", async ({ page }) => {
    const taxId = `X${Date.now().toString().slice(-7)}T`;
    await page.goto("/clientes/nuevo");
    await page.getByLabel("Nombre completo o razón social *").fill("Andrés Prueba Gómez");
    await page.getByLabel("NIF / CIF").fill(taxId);
    await page.getByRole("button", { name: "Crear cliente" }).click();
    await expect(page.getByRole("heading", { name: "Andrés Prueba Gómez" }).first()).toBeVisible();
    await expect(page.getByText(taxId).first()).toBeVisible();
  });

  test("matters show their status without sideways scrolling", async ({ page }) => {
    await page.goto("/expedientes");
    await expect(page.getByText("Abierto").filter({ visible: true }).first()).toBeInViewport();
  });

  test("a matter shows what the assistant proposed and who decided", async ({ page }) => {
    await page.goto("/expedientes");
    await page.getByRole("link", { name: /Reclamación de cantidad/ }).filter({ visible: true }).first().click();
    const history = page.locator("section, div").filter({ has: page.getByRole("heading", { name: "Historial del asistente" }) }).last();
    await expect(history.getByText("Pendiente de decidir")).toBeVisible();
    await expect(history.getByText("Cambiar el estado de 2027/0001 a «En pausa»")).toBeVisible();
    await expect(history.getByText(/Confirmado por Lucía Martín el/)).toBeVisible();
  });

  test("signing out ends the session", async ({ page }) => {
    await page.getByRole("button", { name: "Cerrar sesión" }).click();
    await expect(page).toHaveURL("/login");
    await page.goto("/clientes");
    await expect(page).toHaveURL("/login");
  });
});
