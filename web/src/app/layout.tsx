import type { Metadata, Viewport } from "next";
import { Fraunces, Manrope, Oswald } from "next/font/google";
import "./globals.css";

const fraunces = Fraunces({ variable: "--font-fraunces", subsets: ["latin"] });
const manrope = Manrope({ variable: "--font-manrope", subsets: ["latin"] });
const oswald = Oswald({ variable: "--font-oswald", subsets: ["latin"], weight: ["500", "700"] });

export const metadata: Metadata = {
  title: { default: "Despacho Virtual · CRM jurídico", template: "%s · Despacho Virtual" },
  description: "Clientes, expedientes, documentos y plazos de tu despacho, con un asistente de IA.",
};

export const viewport: Viewport = { themeColor: "#1a0f0a" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="es"
      className={`${fraunces.variable} ${manrope.variable} ${oswald.variable} h-full antialiased`}
    >
      <body className="min-h-full font-sans">{children}</body>
    </html>
  );
}
