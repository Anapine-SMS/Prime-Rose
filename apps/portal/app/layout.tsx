import type { Metadata, Viewport } from "next";
import { Sora, Fraunces, Fredoka } from "next/font/google";
import { LoadingOverlay, RouteLoader } from "@/components/LoadingOverlay";
import "./globals.css";
import "./sleek.css";

const sora = Sora({
  subsets: ["latin"],
  variable: "--font-sora",
  weight: "variable",
  display: "swap",
});

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
  weight: "variable",
  display: "swap",
});

const fredoka = Fredoka({
  subsets: ["latin"],
  variable: "--font-fredoka",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "School Portal", template: "%s | Prime Rose Academy Portal" },
  description: "School portal for students, parents, teachers, administrators and the proprietor.",
  manifest: "/manifest.json",
  icons: { icon: "/icons/icon-192.png", apple: "/icons/icon-192.png" },
};

export const viewport: Viewport = {
  themeColor: "#3b9fe0",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sora.variable} ${fraunces.variable} ${fredoka.variable}`}>
      <body className="portal-body">
        <RouteLoader />
        <LoadingOverlay />
        {children}
      </body>
    </html>
  );
}
