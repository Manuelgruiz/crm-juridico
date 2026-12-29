import { describe, expect, it } from "vitest";
import { draftFileName } from "./types";

describe("draftFileName", () => {
  it("keeps a readable name without accents or path characters", () => {
    expect(draftFileName("Escrito de impugnación de la oposición")).toBe(
      "Escrito de impugnacion de la oposicion.txt",
    );
    expect(draftFileName("../../etc/passwd: «hola»")).toBe("etc passwd hola.txt");
  });

  it("falls back to Borrador and limits the length", () => {
    expect(draftFileName("   ")).toBe("Borrador.txt");
    expect(draftFileName("a".repeat(200))).toBe(`${"a".repeat(80)}.txt`);
  });
});
