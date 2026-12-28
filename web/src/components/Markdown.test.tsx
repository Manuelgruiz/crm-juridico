import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Markdown } from "./Markdown";

const html = (text: string) => renderToStaticMarkup(<Markdown text={text} />);

describe("Markdown (agent replies)", () => {
  it("escapes raw HTML instead of rendering it", () => {
    const out = html('<script>alert("x")</script> <img src=x onerror=alert(1)>');
    expect(out).not.toContain("<script>");
    expect(out).not.toContain("<img");
    expect(out).toContain("&lt;script&gt;");
  });

  it("links only http(s) URLs and opens them safely", () => {
    const out = html("[BOE](https://www.boe.es/a) y [malo](javascript:alert(1)) y [rel](/clientes)");
    expect(out).toContain('href="https://www.boe.es/a"');
    expect(out).toContain('rel="noopener noreferrer"');
    expect(out).not.toContain("javascript:");
    expect(out).not.toContain('href="/clientes"');
    expect(out).toContain("malo");
  });

  it("renders bold, lists, tables, quotes and code fences", () => {
    const out = html(
      [
        "**Vence** el lunes",
        "- uno",
        "- dos",
        "| Plazo | Fecha |",
        "|---|---|",
        "| Impugnar | 04/01/2027 |",
        "> art. 133 LEC",
        "```",
        '{"a": 1}',
        "```",
      ].join("\n"),
    );
    expect(out).toContain("<strong>Vence</strong>");
    expect(out).toMatch(/<ul[^>]*><li>uno<\/li><li>dos<\/li><\/ul>/);
    expect(out).toContain("<th");
    expect(out).toContain("Impugnar");
    expect(out).toContain("<blockquote");
    expect(out).toContain("<pre");
    expect(out).toContain("{&quot;a&quot;: 1}");
  });
});
