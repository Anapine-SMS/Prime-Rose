import type { Metadata } from "next";
import PageHero from "@/components/PageHero";
import ContactContent from "@/components/pages/ContactContent";
import { school as fallbackSchool } from "@/lib/content";
import { getSiteData } from "@/lib/site-data";
import { assertSitePage } from "@/lib/site-gate";

export const metadata: Metadata = {
  title: "Contact Us",
  description: "Contact Prime Rose Academy and Unicorn Cosmopolitan College, Akobo, Ibadan. Call, email or visit our campus.",
};

// Labels and headings come from the Website content editor; the address,
// phone and email come from School settings.
export default async function ContactPage() {
  await assertSitePage("contact");
  const lat = Number(process.env.NEXT_PUBLIC_SCHOOL_LAT || "7.427");
  const lng = Number(process.env.NEXT_PUBLIC_SCHOOL_LNG || "3.947");
  const { school } = await getSiteData();
  const mapSrc = `https://www.openstreetmap.org/export/embed.html?bbox=${lng - 0.01}%2C${lat - 0.01}%2C${lng + 0.01}%2C${lat + 0.01}&layer=mapnik&marker=${lat}%2C${lng}`;

  return (
    <>
      <PageHero page="contact" />
      <ContactContent
        address={school?.address ?? fallbackSchool.address}
        phone={school?.phone ?? fallbackSchool.phone}
        email={school?.email ?? fallbackSchool.email}
        mapSrc={mapSrc}
      />
    </>
  );
}
