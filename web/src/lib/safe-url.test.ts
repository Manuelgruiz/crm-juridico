import { describe, expect, it } from "vitest";
import { isSupabaseStorageUrl, safeRevalidatePath } from "./safe-url";

const SUPABASE = "https://abc.supabase.co";

describe("isSupabaseStorageUrl", () => {
  it("accepts signed URLs on the project's Supabase origin", () => {
    expect(isSupabaseStorageUrl(`${SUPABASE}/storage/v1/object/sign/docs/a.pdf?token=x`, SUPABASE)).toBe(true);
  });

  it.each([
    "https://evil.example/storage/v1/object/sign/docs/a.pdf",
    "https://abc.supabase.co.evil.example/x",
    "javascript:alert(1)",
    "//evil.example/x",
    "not a url",
  ])("rejects %s", (value) => {
    expect(isSupabaseStorageUrl(value, SUPABASE)).toBe(false);
  });

  it("rejects everything when Supabase is not configured", () => {
    expect(isSupabaseStorageUrl(`${SUPABASE}/x`, undefined)).toBe(false);
  });
});

describe("safeRevalidatePath", () => {
  it.each(["/", "/expedientes/a0000000-0000-4000-8000-000000000001", "/plazos", "/clientes"])("keeps %s", (p) => {
    expect(safeRevalidatePath(p)).toBe(p);
  });

  it.each(["https://evil.example", "//evil.example", "/expedientes/../../etc", "/admin", ""])("replaces %s with /", (p) => {
    expect(safeRevalidatePath(p)).toBe("/");
  });
});
