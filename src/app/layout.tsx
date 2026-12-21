import type { Metadata, Viewport } from "next";
import { Nunito } from "next/font/google";
import { SoundEffectsProvider } from "@/components/sound-effects";
import { PronunciationProvider } from "@/components/pronunciation";
import "./globals.css";

const nunito = Nunito({
  subsets: ["latin", "latin-ext"],
  weight: ["500", "700", "800", "900"],
  variable: "--font-display",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Fern",
  description: "A private vocabulary garden for daily practice.",
};

export const viewport: Viewport = {
  themeColor: "#15122e",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={nunito.variable}>
      <body>
        <SoundEffectsProvider><PronunciationProvider>{children}</PronunciationProvider></SoundEffectsProvider>
      </body>
    </html>
  );
}
