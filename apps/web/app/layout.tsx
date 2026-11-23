import type { Metadata } from "next";
import { Playfair_Display, Inter, Fredoka } from "next/font/google";
import "./globals.css";
import "./sleek.css";
import "./homes.css";
import "./pages.css";
import "./unicorn-home.css";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";
import { school, siteUrl } from "@/lib/content";
import { getSiteData, mergeContent } from "@/lib/site-data";
import { BrandProvider } from "@/lib/brand-context";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const playfair = Playfair_Display({
  subsets: ["latin"],
  variable: "--font-playfair",
  display: "swap",
});

// Shared playful display font for both sub-brands — only the color differs.
const fredoka = Fredoka({
  subsets: ["latin"],
  variable: "--font-fredoka",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: `${school.name} — Akobo, Ibadan`,
    template: `%s | ${school.name}`,
  },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/icon-192.png" },
  description:
    "Prime Rose Academy and Unicorn Cosmopolitan College is a co-educational Kindergarten, Nursery, Primary and Secondary school in Akobo, Ibadan, given to raising and nurturing the prime of this generation.",
  keywords: [
    "Prime Rose Academy and Unicorn Cosmopolitan College",
    "Unicorn Cosmopolitan College",
    "school in Akobo Ibadan",
    "primary school Ibadan",
    "secondary school Ibadan",
    "Nigerian schools",
  ],
  openGraph: {
    title: `${school.name} — Akobo, Ibadan`,
    description: "Where learning is as pleasant as the scent of roses, and excellence is pursued with the strength of a unicorn.",
    locale: "en_NG",
    type: "website",
  },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { website, school: schoolInfo, content } = await getSiteData();
  const { site } = mergeContent(content);
  const logoUrl = schoolInfo?.logoUrl || "/images/logo.png";

  return (
    <html lang="en" className={`${inter.variable} ${playfair.variable} ${fredoka.variable}`}>
      <body>
        <div className="mkt-grain" aria-hidden="true" />
        {website.enabled ? (
          <BrandProvider blocks={site} sectionLogos={schoolInfo?.sectionLogos}>
            <div className="mkt-shell">
              <SiteHeader />
              <main className="mkt-main">{children}</main>
              <SiteFooter />
            </div>
          </BrandProvider>
        ) : (
          <div className="mkt-maintenance">
            <div className="mkt-maintenance-card">
              <span className="mkt-logo-badge">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={logoUrl} alt="" />
              </span>
              <h1>{school.name}</h1>
              <p>{website.notice || "This website is currently offline. Please check back soon."}</p>
              <a href="mailto:primeroseandunicorn@gmail.com" className="duga-btn duga-btn--outline duga-btn--sm">
                Contact the school
              </a>
            </div>
          </div>
        )}
      </body>
    </html>
  );
}
