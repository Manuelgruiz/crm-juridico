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
    await expect(history.getByText(/Confirmado por Lucía Martín el/).first()).toBeVisible();
  });

  test("drafts a writing from a matter and saves it as a document", async ({ page }) => {
    await page.goto("/expedientes");
    await page.getByRole("link", { name: /Reclamación de cantidad/ }).filter({ visible: true }).first().click();
    await expect(page.getByRole("heading", { name: "Redactar escrito" })).toBeVisible();
    await page.getByRole("button", { name: "Impugnar la oposición al monitorio" }).click();
    await page.getByRole("button", { name: "Redactar borrador" }).click();

    await expect(page.getByLabel("Título del borrador")).toHaveValue("Escrito: Impugnar la oposición al monitorio");
    await expect(page.getByLabel("Texto del borrador")).toHaveValue(/María López García, en el procedimiento 123\/2027/);
    await expect(page.getByRole("button", { name: /art\. 133 LEC/ })).toBeVisible();
    await expect(page.getByText("El borrador cita «art. 9999 de la LEC», que no existe en el BOE: revísalo.")).toBeVisible();

    await page.getByLabel("Texto del borrador").fill("AL JUZGADO\n\nTexto revisado por el abogado.");
    await page.getByRole("button", { name: "Guardar en el expediente" }).click();
    await expect(page.getByText("Guardado en el expediente como «Escrito Impugnar la oposicion al monitorio.txt».")).toBeVisible();
    await expect(page.getByText("Escrito Impugnar la oposicion al monitorio.txt").first()).toBeVisible();
  });

  test("the assistant history updates as soon as a proposal is made and confirmed", async ({ page }) => {
    await page.goto("/expedientes");
    await page.getByRole("link", { name: /Reclamación de cantidad/ }).filter({ visible: true }).first().click();
    const history = page.locator("div").filter({ has: page.getByRole("heading", { name: "Historial del asistente" }) }).last();
    const summary = "Crear «Preparar la prueba documental» con vencimiento 12/01/2027 en 2027/0001";
    await expect(history.getByText(summary)).toHaveCount(0);

    const chat = page.locator('textarea[placeholder^="Escribe"]');
    await chat.fill("Prepárame el plazo para aportar las facturas originales");
    await page.getByRole("button", { name: "Enviar" }).click();
    await expect(page.getByText("Propuesta del asistente")).toBeVisible();

    // The new proposal shows up in the history without reloading, as pending...
    // Newest first: the entry this test just created is the first match (desktop and phone share the mock).
    const entry = history.locator("li").filter({ hasText: summary }).first();
    await expect(entry.getByText("Pendiente de decidir")).toBeVisible();

    // ...and turns into a confirmed decision right after "Confirmar".
    await page.getByRole("button", { name: "Confirmar" }).click();
    await expect(page.getByText("Confirmado y guardado.")).toBeVisible();
    await expect(entry.getByText(/Confirmado por Lucía Martín el/)).toBeVisible();
  });

  test("signing out ends the session", async ({ page }) => {
    await page.getByRole("button", { name: "Cerrar sesión" }).click();
    await expect(page).toHaveURL("/login");
    await page.goto("/clientes");
    await expect(page).toHaveURL("/login");
  });
});
