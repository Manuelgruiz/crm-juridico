"""Sets the demo user's credentials and uploads fictitious demo documents (run after the seed).

Usage:
    SUPABASE_URL=... SUPABASE_ANON_KEY=... DATABASE_URL=... \
    DEMO_EMAIL=... DEMO_PASSWORD=... uv run python scripts/seed_documents.py

supabase/seed.sql creates the demo user with a placeholder email and an unusable password, so
no credentials live in the repository. This script gives that user DEMO_EMAIL / DEMO_PASSWORD
(hashed with bcrypt inside Postgres), signs in as it, uploads each PDF through Storage (so
Storage RLS applies) and registers it in public.documents. All content is fictitious.
"""

import os
import sys
from pathlib import Path
import uuid
from datetime import date, timedelta
from urllib.parse import quote

import httpx
import psycopg

# Run as `uv run python scripts/seed_documents.py` from api/: make the `app` package importable.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.services.deadlines_calc import Calendar
from app.services.documents import safe_file_name

FIRM = "f1f1f1f1-0000-4000-8000-000000000001"
DEMO_USER = "d0d0d0d0-0000-4000-8000-000000000001"


def d(days: int) -> str:
    """A date relative to today, moved to a business day (same rule as supabase/seed.sql)."""
    day, step = date.today() + timedelta(days=days), timedelta(days=1 if days >= 0 else -1)
    while Calendar().reason_not_business(day):
        day += step
    return day.strftime("%d/%m/%Y")


def make_pdf(title: str, lines: list[str]) -> bytes:
    """Minimal single-page PDF with extractable text (WinAnsi encoding for Spanish accents)."""

    def esc(text: str) -> bytes:
        return text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)").encode("cp1252")

    content = b"BT /F1 15 Tf 60 780 Td (" + esc(title) + b") Tj /F1 10.5 Tf 0 -30 Td 15 TL"
    for line in lines:
        content += b" (" + esc(line) + b") '"
    content += b" ET"
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
        b"<< /Length " + str(len(content)).encode() + b" >>\nstream\n" + content + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    ]
    out, offsets = bytearray(b"%PDF-1.4\n"), []
    for number, body in enumerate(objects, start=1):
        offsets.append(len(out))
        out += f"{number} 0 obj\n".encode() + body + b"\nendobj\n"
    xref = len(out)
    out += f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode()
    out += b"".join(f"{offset:010d} 00000 n \n".encode() for offset in offsets)
    out += f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
    return bytes(out)


CLIENT_1, CLIENT_2, CLIENT_3, CLIENT_5, CLIENT_7 = (f"c0000000-0000-4000-8000-00000000000{n}" for n in (1, 2, 3, 5, 7))
MATTER = {n: f"a0000000-0000-4000-8000-00000000000{n}" for n in range(1, 9)}

DOCUMENTS = [
    (CLIENT_1, MATTER[1], "Carta de despido.pdf", "CARTA DE DESPIDO DISCIPLINARIO", [
        f"Sevilla, a {d(-45)}",
        "Distribuciones Sur SA comunica a Dña. Carmen Navarro Ruiz, con DNI 00000001R,",
        "su despido disciplinario por disminución continuada y voluntaria del rendimiento",
        "(art. 54.2.e del Estatuto de los Trabajadores), con efectos desde el día de hoy.",
        "Antigüedad reconocida: 9 años. Salario bruto mensual: 2.150 euros con prorrata.",
        "Se pone a su disposición la liquidación de haberes y el finiquito.",
        "Fdo.: Dirección de Recursos Humanos, Distribuciones Sur SA.",
    ]),
    (CLIENT_1, MATTER[1], "Cédula de citación a juicio.pdf", "JUZGADO DE LO SOCIAL Nº 3 DE SEVILLA", [
        f"Procedimiento: Despido 412/{date.today().year}",
        "Demandante: Carmen Navarro Ruiz. Demandada: Distribuciones Sur SA.",
        f"Se cita a las partes a los actos de conciliación y juicio el día {d(22)} a las 10:30 horas",
        "en la Sala de Vistas nº 2 de este Juzgado, con todos los medios de prueba",
        "de que intenten valerse. La incomparecencia injustificada del demandante",
        "supondrá tenerle por desistido de su demanda.",
        f"Notificado mediante LexNET el {d(-12)}.",
    ]),
    (CLIENT_3, MATTER[3], "Diligencia de ordenación - traslado oposición.pdf", "JUZGADO DE PRIMERA INSTANCIA Nº 12 DE SEVILLA", [
        f"Procedimiento monitorio 1033/{date.today().year}",
        "Acreedor: Construcciones Guadalquivir SL. Deudor: Promociones Aljarafe SL.",
        "DILIGENCIA DE ORDENACIÓN. Presentado escrito de oposición por la parte deudora,",
        "se da traslado del mismo a la parte actora para que, en el plazo de DIEZ DÍAS,",
        "impugne la oposición por escrito, conforme al art. 818.2 de la LEC.",
        f"Notificado mediante LexNET el {d(-8)}.",
        "Contra esta resolución cabe recurso de reposición en el plazo de cinco días.",
    ]),
    (CLIENT_3, MATTER[3], "Relación de facturas impagadas.pdf", "RELACIÓN DE FACTURAS PENDIENTES DE PAGO", [
        "Obra: 12 viviendas unifamiliares en Tomares (Sevilla).",
        "Factura 2026-114 - Estructura - 18.200,00 euros - vencida.",
        "Factura 2026-131 - Cerramientos - 16.900,00 euros - vencida.",
        "Factura 2026-147 - Cubiertas - 13.200,00 euros - vencida.",
        "Total adeudado: 48.300,00 euros más intereses de demora.",
    ]),
    (CLIENT_2, MATTER[2], "Borrador convenio regulador.pdf", "PROPUESTA DE CONVENIO REGULADOR", [
        "Cónyuges: D. Javier Morales Díaz y Dña. Elena Castillo Prieto.",
        "Hijos menores: dos (8 y 11 años). Guarda y custodia compartida por semanas alternas.",
        "Vivienda familiar: uso atribuido a los hijos y al progenitor que los tenga en su compañía.",
        "Pensión de alimentos: 250 euros mensuales por hijo, gastos extraordinarios al 50 %.",
        "Pendiente de revisión y firma por ambas partes.",
    ]),
    (CLIENT_5, None, "Hoja de encargo profesional.pdf", "HOJA DE ENCARGO PROFESIONAL", [
        "Cliente: D. Ahmed El Amrani, NIE X0000005H.",
        "Encargo: tramitación de la renovación de la autorización de residencia y trabajo.",
        "Honorarios: 450 euros más IVA. Provisión de fondos: 150 euros.",
        "El cliente autoriza el tratamiento de sus datos conforme al RGPD.",
    ]),
    (CLIENT_7, MATTER[8], "Denuncia.pdf", "ATESTADO - DENUNCIA POR HURTO", [
        f"Fecha de los hechos: {d(-20)}. Lugar: establecimiento comercial en C/ Tetuán, Sevilla.",
        "El vigilante de seguridad manifiesta que la denunciada salió sin abonar",
        "dos prendas valoradas en 84,90 euros. La denunciada niega los hechos y",
        "solicita que se visionen las grabaciones de las cámaras de seguridad.",
    ]),
]


def set_demo_credentials(database_url: str, email: str, password: str) -> None:
    """Gives the seeded demo user its login. The password is hashed by Postgres, never stored here."""
    with psycopg.connect(database_url) as conn:
        updated = conn.execute(
            """
            update auth.users
            set email = %(email)s,
                encrypted_password = extensions.crypt(%(password)s, extensions.gen_salt('bf')),
                email_confirmed_at = coalesce(email_confirmed_at, now()),
                updated_at = now()
            where id = %(id)s
            """,
            {"email": email, "password": password, "id": DEMO_USER},
        ).rowcount
        if updated != 1:
            sys.exit("Demo user not found: run the seed (supabase db reset) first.")
        conn.execute(
            "update auth.identities set identity_data = identity_data || jsonb_build_object('email', %s::text) "
            "where user_id = %s and provider = 'email'",
            (email, DEMO_USER),
        )


def main() -> None:
    names = ("SUPABASE_URL", "SUPABASE_ANON_KEY", "DATABASE_URL", "DEMO_EMAIL", "DEMO_PASSWORD")
    missing = [name for name in names if not os.environ.get(name)]
    if missing:
        sys.exit(f"Missing environment variables: {', '.join(missing)}")
    supabase_url, anon_key, database_url, demo_email, demo_password = (os.environ[name] for name in names)

    set_demo_credentials(database_url, demo_email, demo_password)
    session = httpx.post(
        f"{supabase_url}/auth/v1/token?grant_type=password",
        json={"email": demo_email, "password": demo_password},
        headers={"apikey": anon_key},
        timeout=10,
    )
    session.raise_for_status()
    token = session.json()["access_token"]

    with psycopg.connect(database_url) as conn:
        for client_id, matter_id, name, title, lines in DOCUMENTS:
            pdf = make_pdf(title, lines)
            document_id = str(uuid.uuid4())
            path = f"{FIRM}/{document_id}/{safe_file_name(name)}"
            upload = httpx.post(
                f"{supabase_url}/storage/v1/object/documents/{quote(path)}",
                content=pdf,
                headers={"Authorization": f"Bearer {token}", "apikey": anon_key, "Content-Type": "application/pdf"},
                timeout=20,
            )
            if upload.status_code >= 400:
                sys.exit(f"Upload failed for {name}: {upload.status_code} {upload.text}")
            conn.execute(
                """
                insert into public.documents
                  (id, firm_id, client_id, matter_id, name, storage_path, mime_type, size_bytes, uploaded_by)
                values (%s, %s, %s, %s, %s, %s, 'application/pdf', %s, %s)
                """,
                (document_id, FIRM, client_id, matter_id, name, path, len(pdf), DEMO_USER),
            )
            print(f"uploaded {name}")


if __name__ == "__main__":
    main()
