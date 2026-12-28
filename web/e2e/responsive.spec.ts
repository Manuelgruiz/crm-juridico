import { expect, test } from "@playwright/test";
import { overflowsHorizontally, signIn } from "./helpers";

const pages = ["/", "/clientes", "/clientes/nuevo", "/expedientes", "/expedientes/nuevo", "/documentos", "/plazos", "/asistente"];

test("login page fits the screen", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Accede a tu despacho" })).toBeVisible();
  expect(await overflowsHorizontally(page)).toBe(false);
});

test("every signed-in page fits the screen and keeps the full navigation visible", async ({ page }, info) => {
  await signIn(page);
  for (const path of pages) {
    await page.goto(path);
    await expect(page.getByRole("main")).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(await overflowsHorizontally(page), `${path} scrolls sideways`).toBe(false);
    for (const item of ["Inicio", "Clientes", "Expedientes", "Documentos", "Plazos", "Asistente IA"]) {
      await expect(page.getByRole("navigation", { name: "Principal" }).getByText(item, { exact: true })).toBeInViewport();
    }
    if (process.env.SCREENSHOTS) {
      await page.screenshot({ path: `test-results/screens/${info.project.name}${path.replaceAll("/", "_") || "_home"}.png`, fullPage: true });
    }
  }
});

test("client and matter detail pages fit the screen", async ({ page }) => {
  await signIn(page);
  await page.goto("/clientes");
  await page.getByRole("link", { name: "María López García" }).click();
  await expect(page.getByRole("heading", { name: "María López García" })).toBeVisible();
  expect(await overflowsHorizontally(page)).toBe(false);

  await page.getByRole("link", { name: /Reclamación de cantidad/ }).click();
  await expect(page.getByRole("heading", { name: /Reclamación de cantidad/ })).toBeVisible();
  expect(await overflowsHorizontally(page)).toBe(false);
});
