import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { config, proxy } from "./proxy";

const request = (path: string) => new NextRequest(new URL(path, "http://localhost:3000"));

describe("proxy auth guard (no Supabase session available)", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
  });
  afterEach(() => vi.unstubAllEnvs());

  it.each(["/", "/clientes", "/expedientes/123", "/documentos/abc/abrir", "/plazos", "/asistente", "/foto.png"])(
    "sends %s to /login",
    async (path) => {
      const res = await proxy(request(path));
      expect(res.status).toBe(307);
      expect(new URL(res.headers.get("location")!).pathname).toBe("/login");
    },
  );

  it("drops the query string so a redirect cannot carry attacker input", async () => {
    const res = await proxy(request("/clientes?next=https://evil.example"));
    expect(res.headers.get("location")).toBe("http://localhost:3000/login");
  });

  it("lets the login page through", async () => {
    const res = await proxy(request("/login"));
    expect(res.headers.get("location")).toBeNull();
  });

  it("guards every path except framework assets", () => {
    const matcher = new RegExp(`^${config.matcher[0].replace("/(", "/(").replace(".*", ".*")}$`);
    expect(matcher.test("/clientes")).toBe(true);
    expect(matcher.test("/documentos/x/abrir")).toBe(true);
    expect(matcher.test("/_next/static/chunk.js")).toBe(false);
  });
});
