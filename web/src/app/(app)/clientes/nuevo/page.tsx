import type { Metadata } from "next";
import { BackLink, Card, PageHeader } from "@/components/ui";
import { ClientForm } from "../ClientForm";

export const metadata: Metadata = { title: "Nuevo cliente" };

export default function NewClientPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <BackLink href="/clientes">Clientes</BackLink>
      <PageHeader eyebrow="Fichas" title="Nuevo cliente" />
      <Card>
        <ClientForm client={null} cancelHref="/clientes" />
      </Card>
    </div>
  );
}
