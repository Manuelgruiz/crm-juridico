import { describe, expect, it } from "vitest";
import { SIGNED_DOWNLOAD_PATH, SIGNED_UPLOAD_PATH, isSupabaseStorageUrl, safeRevalidatePath } from "./safe-url";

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

  it.each([
    ["https://abc.supabase.co@evil.example/storage/v1/object/x", false],
    ["https://evil@abc.supabase.co/storage/v1/object/x", true],
    ["https://abc.supabase.co:443/storage/v1/object/x", true],
    ["https://abc.supabase.co:8443/storage/v1/object/x", false],
    ["HTTPS://ABC.SUPABASE.CO/storage/v1/object/x", true],
    ["https://abc.supabase.co./storage/v1/object/x", false],
    ["http://abc.supabase.co/storage/v1/object/x", false],
    ["https:\\\\evil.example/x", false],
    ["https://abc.supabase.co%2eevil.example/x", false],
    ["data:text/html,x", false],
    ["blob:https://abc.supabase.co/u", false],
  ] as const)("origin probe %s -> %s", (value, expected) => {
    expect(isSupabaseStorageUrl(value, SUPABASE)).toBe(expected);
  });

  it("only accepts storage paths, and the right one for each use", () => {
    expect(isSupabaseStorageUrl(`${SUPABASE}/auth/v1/logout`, SUPABASE)).toBe(false);
    const download = `${SUPABASE}/storage/v1/object/sign/docs/a.pdf?token=x`;
    const upload = `${SUPABASE}/storage/v1/object/upload/sign/docs/a.pdf?token=x`;
    expect(isSupabaseStorageUrl(download, SUPABASE, SIGNED_DOWNLOAD_PATH)).toBe(true);
    expect(isSupabaseStorageUrl(upload, SUPABASE, SIGNED_DOWNLOAD_PATH)).toBe(false);
    expect(isSupabaseStorageUrl(upload, SUPABASE, SIGNED_UPLOAD_PATH)).toBe(true);
    expect(isSupabaseStorageUrl(download, SUPABASE, SIGNED_UPLOAD_PATH)).toBe(false);
  });

  it("rejects a malformed configured URL", () => {
    expect(isSupabaseStorageUrl(`${SUPABASE}/storage/v1/object/x`, "not a url")).toBe(false);
  });

  it("rejects everything when Supabase is not configured", () => {
    expect(isSupabaseStorageUrl(`${SUPABASE}/x`, undefined)).toBe(false);
  });
});

describe("safeRevalidatePath", () => {
  it.each(["/", "/expedientes/a0000000-0000-4000-8000-000000000001", "/plazos", "/clientes"])("keeps %s", (p) => {
    expect(safeRevalidatePath(p)).toBe(p);
  });

  it.each([
    "https://evil.example",
    "//evil.example",
    "/expedientes/../../etc",
    "/admin",
    "",
    "/expedientes/%2e%2e",
    "/expedientes/..%2f..",
    "/expedientes/a\n/x",
    "/plazos/",
    "/PLAZOS",
    "/clientes/a/b",
  ])("replaces %s with /", (p) => {
    expect(safeRevalidatePath(p)).toBe("/");
  });
});
