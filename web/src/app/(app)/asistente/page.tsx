import type { Metadata } from "next";
import { AgentChat } from "@/components/AgentChat";
import { Card, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Asistente IA" };

const suggestions = [
  "¿Qué plazos tengo pendientes esta semana?",
  "¿Qué dice el artículo 133 de la LEC sobre el cómputo de plazos?",
  "¿Qué expedientes laborales tengo abiertos?",
];

export default function AssistantPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader eyebrow="Asistente IA" title="Pregunta a tu despacho" />
      <Card>
        <AgentChat suggestions={suggestions} />
      </Card>
    </div>
  );
}
