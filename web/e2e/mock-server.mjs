// Stand-in for Supabase Auth and the FastAPI contract, so end-to-end tests run offline
// and deterministically. Tokens are real ES256 JWTs checked against the served JWKS.
import { createServer } from "node:http";
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";

export const MOCK_PORT = Number(process.env.MOCK_PORT ?? 54398);
const BASE = `http://127.0.0.1:${MOCK_PORT}`;
export const DEMO = { email: "demo@despacho.test", password: "demo1234" };

const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k1", alg: "ES256", use: "sig" };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const user = { id: randomUUID(), email: DEMO.email, aud: "authenticated", role: "authenticated" };

function token() {
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: "ES256", typ: "JWT", kid: "k1" });
  const body = b64({
    sub: user.id, email: user.email, aud: "authenticated", role: "authenticated",
    iss: `${BASE}/auth/v1`, iat: now, exp: now + 3600, session_id: "s1",
  });
  const sig = sign("sha256", Buffer.from(`${head}.${body}`), { key: privateKey, dsaEncoding: "ieee-p1363" });
  return `${head}.${body}.${sig.toString("base64url")}`;
}
const session = () => ({
  access_token: token(), token_type: "bearer", expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: "rt", user,
});

const now = () => new Date().toISOString();
const clients = [
  { id: randomUUID(), kind: "person", full_name: "María López García", tax_id: "12345678Z", email: "maria.lopez@example.com", phone: "600 111 222", address: "Calle Mayor 1, Madrid", notes: null, created_at: now(), updated_at: now() },
  { id: randomUUID(), kind: "company", full_name: "Construcciones Ébano S.L.", tax_id: "B12345674", email: "admin@ebano.example", phone: "910 000 000", address: null, notes: null, created_at: now(), updated_at: now() },
];
const matters = [
  { id: randomUUID(), client_id: clients[0].id, client_name: clients[0].full_name, reference: "2027/0001", title: "Reclamación de cantidad por impago de alquiler", area: "civil", status: "open", court: "Juzgado de Primera Instancia n.º 3 de Madrid", case_number: "123/2027", opposing_party: "Inmobiliaria Sol S.A.", description: "Impago de 4 mensualidades.", opened_on: "2027-01-08", updated_at: now() },
];
const documents = [];
const uploads = new Set();

// Assistant audit rows: a proposal confirmed by a lawyer and one still pending.
const agentActions = [
  { id: "p-1", tool: "create_deadline", arguments: {}, status: "proposed", summary: "Crear «Aportar facturas originales» con vencimiento 05/01/2027 en 2027/0001", matter_id: matters[0].id, proposal_id: null, result: null, created_at: "2027-01-02T09:00:00Z" },
  { id: "d-1", tool: "create_deadline", arguments: {}, status: "executed", summary: "Crear «Aportar facturas originales» con vencimiento 05/01/2027 en 2027/0001", matter_id: matters[0].id, proposal_id: "p-1", result: { id: "dl-1" }, created_at: "2027-01-02T09:03:00Z", user_id: user.id, user_name: "Lucía Martín" },
  { id: "p-2", tool: "update_matter_status", arguments: {}, status: "proposed", summary: "Cambiar el estado de 2027/0001 a «En pausa»", matter_id: matters[0].id, proposal_id: null, result: null, created_at: "2027-01-03T10:00:00Z" },
];

const fold = (s) => (s ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const send = (res, status, body) => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url, BASE);
  let raw = "";
  for await (const c of req) raw += c;
  // Storage uploads send the raw file; only JSON requests carry a parsed body.
  let body = {};
  if (raw && (req.headers["content-type"] ?? "").includes("application/json")) {
    try { body = JSON.parse(raw); } catch { return send(res, 400, { detail: "Invalid JSON" }); }
  }
  const p = url.pathname;

  if (p === "/auth/v1/.well-known/jwks.json") return send(res, 200, { keys: [jwk] });
  if (p === "/auth/v1/token") {
    if (url.searchParams.get("grant_type") === "password" && body.password !== DEMO.password) {
      return send(res, 400, { error: "invalid_grant", error_description: "Invalid login credentials", code: "invalid_credentials" });
    }
    return send(res, 200, session());
  }
  if (p === "/auth/v1/user") return send(res, 200, user);
  if (p === "/auth/v1/logout") { res.writeHead(204); return res.end(); }
  if (p === "/api/health") return send(res, 200, { status: "ok" });

  // Signed uploads come straight from the browser, so (like Supabase Storage) answer with CORS headers.
  const upload = p.match(/^\/storage\/v1\/object\/upload\/sign\/documents\/(.+)$/);
  if (upload) {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "PUT, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "content-type, x-upsert");
    if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
    if (req.method === "PUT") { uploads.add(decodeURIComponent(upload[1])); return send(res, 200, { Key: upload[1] }); }
  }
  if (!req.headers.authorization?.startsWith("Bearer ")) return send(res, 401, { detail: "Not authenticated" });
  if (p === "/api/me") return send(res, 200, { id: user.id, email: user.email });
  if (p === "/api/clients" && req.method === "GET") {
    const q = fold(url.searchParams.get("q"));
    return send(res, 200, clients.filter((c) => !q || [c.full_name, c.tax_id, c.email, c.phone].some((f) => fold(f).includes(q))));
  }
  if (p === "/api/clients" && req.method === "POST") {
    if (body.tax_id && clients.some((c) => c.tax_id === body.tax_id)) {
      return send(res, 409, { detail: "A client with this tax ID already exists" });
    }
    const c = { id: randomUUID(), ...body, created_at: now(), updated_at: now() };
    clients.push(c);
    return send(res, 201, c);
  }
  let m = p.match(/^\/api\/clients\/([^/]+)$/);
  if (m) {
    const c = clients.find((x) => x.id === m[1]);
    if (!c) return send(res, 404, { detail: "Client not found" });
    if (req.method === "PATCH") { Object.assign(c, body, { updated_at: now() }); return send(res, 200, c); }
    return send(res, 200, { client: c, matters: matters.filter((x) => x.client_id === c.id) });
  }
  if (p === "/api/matters" && req.method === "GET") {
    const q = fold(url.searchParams.get("q"));
    const st = url.searchParams.get("status");
    return send(res, 200, matters.filter((x) => (!st || x.status === st) && (!q || [x.title, x.client_name, x.reference].some((f) => fold(f).includes(q)))));
  }
  m = p.match(/^\/api\/matters\/([^/]+)$/);
  if (m) {
    const x = matters.find((y) => y.id === m[1]);
    if (!x) return send(res, 404, { detail: "Matter not found" });
    if (req.method === "PATCH") Object.assign(x, body, { updated_at: now() });
    return send(res, 200, x);
  }
  if (p === "/api/agent/chat" && req.method === "POST") {
    const proposal = { id: randomUUID(), tool: "create_deadline", arguments: {}, status: "proposed", summary: "Crear «Preparar la prueba documental» con vencimiento 12/01/2027 en 2027/0001", matter_id: body.matter_id ?? null, proposal_id: null, result: null, created_at: now(), user_id: user.id, user_name: "Lucía Martín" };
    agentActions.push(proposal);
    return send(res, 200, { reply: "Te dejo **preparado** el plazo. Confírmalo si es correcto.", proposals: [proposal], trace: [{ tool: "create_deadline", arguments: {}, ok: true }] });
  }
  const decision = p.match(/^\/api\/agent\/actions\/([^/]+)\/(confirm|reject)$/);
  if (decision && req.method === "POST") {
    const proposal = agentActions.find((a) => a.id === decision[1] && !a.proposal_id);
    if (!proposal) return send(res, 404, { detail: "Action not found" });
    if (agentActions.some((a) => a.proposal_id === proposal.id)) return send(res, 409, { detail: "Action already decided" });
    const row = { ...proposal, id: randomUUID(), proposal_id: proposal.id, status: decision[2] === "confirm" ? "executed" : "rejected", created_at: now(), user_name: "Lucía Martín" };
    agentActions.push(row);
    return send(res, 200, row);
  }
  if (p === "/api/agent/actions") {
    const id = url.searchParams.get("matter_id");
    return send(res, 200, agentActions.filter((a) => !id || a.matter_id === id));
  }
  if (p === "/api/documents/uploads" && req.method === "POST") {
    const path = `${body.client_id}/${randomUUID()}/${body.file_name}`;
    return send(res, 201, { storage_path: path, upload_url: `${BASE}/storage/v1/object/upload/sign/documents/${encodeURIComponent(path)}?token=t` });
  }
  if (p === "/api/documents" && req.method === "POST") {
    if (!uploads.has(body.storage_path)) return send(res, 409, { detail: "File has not been uploaded" });
    const c = clients.find((x) => x.id === body.client_id);
    const m = matters.find((x) => x.id === body.matter_id);
    const d = { id: randomUUID(), client_id: body.client_id, client_name: c?.full_name ?? "", matter_id: body.matter_id ?? null, matter_reference: m?.reference ?? null, matter_title: m?.title ?? null, name: body.name, storage_path: body.storage_path, mime_type: "text/plain", size_bytes: 100, ai_reading: null, created_at: now() };
    documents.push(d);
    return send(res, 201, d);
  }
  if (p === "/api/documents" && req.method === "GET") {
    const id = url.searchParams.get("matter_id");
    return send(res, 200, documents.filter((d) => !id || d.matter_id === id));
  }
  const draft = p.match(/^\/api\/matters\/([^/]+)\/drafts$/);
  if (draft && req.method === "POST") {
    const m = matters.find((x) => x.id === draft[1]);
    if (!m) return send(res, 404, { detail: "Matter not found" });
    if (!body.purpose || body.purpose.length < 3) return send(res, 422, { detail: [{ msg: "purpose too short" }] });
    return send(res, 200, {
      kind: body.kind,
      title: `Escrito: ${body.purpose}`,
      body: `AL JUZGADO\n\n${m.client_name}, en el procedimiento ${m.case_number}, ${body.purpose.toLowerCase()}, conforme al artículo 133 de la LEC.\n\n[FIRMA]`,
      citations: [{ law: "LEC", article: "133", label: "art. 133 LEC", url: "https://www.boe.es/buscar/act.php?id=BOE-A-2000-323#a133" }],
      warnings: ["El borrador cita «art. 9999 de la LEC», que no existe en el BOE: revísalo."],
    });
  }
  if (p === "/api/deadlines") return send(res, 200, []);
  send(res, 404, { detail: "Not Found" });
});

server.listen(MOCK_PORT, "127.0.0.1", () => console.log(`mock on ${BASE}`));
