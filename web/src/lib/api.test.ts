import { describe, expect, it } from "vitest";
import { ApiError, describeApiError } from "./api";

describe("describeApiError", () => {
  it("translates known API errors", () => {
    expect(describeApiError(new ApiError(409, "A client with this tax ID already exists"))).toBe(
      "Ya existe un cliente con ese NIF/CIF.",
    );
    expect(describeApiError(new ApiError(404, "Matter not found"))).toBe("No se encontró el expediente.");
    expect(describeApiError(new ApiError(409, "Action already decided"))).toBe(
      "Esa propuesta ya estaba confirmada o descartada.",
    );
  });

  it("falls back by status without leaking the raw detail", () => {
    expect(describeApiError(new ApiError(401, "Token expired"))).toBe("Tu sesión ha caducado. Vuelve a entrar.");
    expect(describeApiError(new ApiError(422, "field required"))).toBe("Revisa los datos del formulario.");
    expect(describeApiError(new ApiError(500, "Traceback (most recent call last)"))).toBe(
      "No se pudo completar la operación (error 500).",
    );
  });

  it("explains the free AI's per-minute limit instead of a generic failure", () => {
    expect(describeApiError(new ApiError(429, "AI rate limited", 34))).toBe(
      "La IA gratuita ha llegado a su límite de uso por minuto. Vuelve a intentarlo en 34 s.",
    );
    expect(describeApiError(new ApiError(429, "AI rate limited"))).toBe(
      "La IA gratuita ha llegado a su límite de uso por minuto. Espera unos segundos y vuelve a intentarlo.",
    );
  });

  it("explains network failures", () => {
    expect(describeApiError(new TypeError("fetch failed"))).toBe(
      "No se puede contactar con el servidor. Inténtalo de nuevo.",
    );
  });
});
