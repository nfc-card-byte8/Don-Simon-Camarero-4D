import type { Metadata, Viewport } from "next";
import { Cormorant_Garamond, Fraunces, Inter, Jost } from "next/font/google";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const fraunces = Fraunces({ variable: "--font-fraunces", subsets: ["latin"] });
// Tipografías de la carta NFC de Don Simón, usadas en los paneles del personal.
const cormorant = Cormorant_Garamond({ variable: "--font-cormorant", subsets: ["latin"], weight: ["500", "600", "700"] });
const jost = Jost({ variable: "--font-jost", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Don Simón", template: "%s · Don Simón" },
  description: "Carta digital y pedidos desde la mesa",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#faf7f2",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className={`${inter.variable} ${fraunces.variable} ${cormorant.variable} ${jost.variable} h-full antialiased`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
