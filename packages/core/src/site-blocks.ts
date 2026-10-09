// ---------------------------------------------------------------------------
// Website content, organised the way the website is actually built:
//
//   School (Prime Rose Academy / Unicorn Cosmopolitan College)
//     → Page (Home, About, Academics, …, Header & footer)
//       → Section (hero banner, story, values, …)
//         → Fields (headings, paragraphs, photos, links) and card lists
//
// Each school has its own copy of every page, so what the portal editor shows
// for a school is exactly what that school's pages render. The defaults below
// are the site's current wording and photos — the website looks the same
// until someone edits it. Shared by the portal (editor + save validation) and
// the public web (rendering), so both always agree on keys and defaults.
// ---------------------------------------------------------------------------

export type SiteBrand = "PRIMARY" | "SECONDARY";
export const SITE_BRANDS: SiteBrand[] = ["PRIMARY", "SECONDARY"];
export const SITE_BRAND_LABELS: Record<SiteBrand, string> = {
  PRIMARY: "Prime Rose Academy",
  SECONDARY: "Unicorn Cosmopolitan College",
};

export type BlockFieldType = "text" | "area" | "image" | "list" | "link" | "select" | "toggle" | "cards";

export interface BlockFieldDef {
  key: string;
  label: string;
  type: BlockFieldType;
  hint?: string;
  /** "select" only. */
  options?: string[];
  /** "cards" only — what one card is called ("value", "step", …). */
  cardLabel?: string;
  /** "cards" only — the fields inside each card (never nested cards). */
  cardFields?: BlockFieldDef[];
  /** "cards" only — upper bound on the number of cards. */
  maxCards?: number;
}

export interface BlockSectionDef {
  id: string;
  label: string;
  hint?: string;
  /** A fixed section (e.g. the page banner) can't be hidden. */
  fixed?: boolean;
  fields: BlockFieldDef[];
}

export interface BlockPageDef {
  slug: string;
  label: string;
  /** Where the page lives on the website ("" for header/footer). */
  path: string;
  hint?: string;
  sections: BlockSectionDef[];
}

export interface BlockCard {
  id: string;
  [key: string]: string | string[];
}

export type BlockValue = string | string[] | BlockCard[];

export interface BlockSection {
  hidden: boolean;
  values: Record<string, BlockValue>;
}

export type BrandBlocks = Record<string, Record<string, BlockSection>>;
export type SiteBlocks = Record<SiteBrand, BrandBlocks>;

export const BLOCK_ICONS = [
  "Cap", "Book", "Users", "Trophy", "Target", "Shield", "Spark", "Leaf", "Home",
  "Monitor", "Beaker", "Globe", "Heart", "Ruler", "Bus", "Quote",
];

// ---- field helpers --------------------------------------------------------

const text = (key: string, label: string, hint?: string): BlockFieldDef => ({ key, label, type: "text", hint });
const area = (key: string, label: string, hint?: string): BlockFieldDef => ({ key, label, type: "area", hint });
const image = (key: string, label: string, hint?: string): BlockFieldDef => ({ key, label, type: "image", hint });
const list = (key: string, label: string, hint = "One per line."): BlockFieldDef => ({ key, label, type: "list", hint });
const link = (key: string, label: string): BlockFieldDef => ({
  key,
  label,
  type: "link",
  hint: "A page such as /apply, a full web address, or the word portal for the school portal.",
});
const select = (key: string, label: string, options: string[]): BlockFieldDef => ({ key, label, type: "select", options });
const toggle = (key: string, label: string, hint?: string): BlockFieldDef => ({ key, label, type: "toggle", hint });
const cards = (key: string, label: string, cardLabel: string, cardFields: BlockFieldDef[], hint?: string, maxCards = 40): BlockFieldDef => ({
  key,
  label,
  type: "cards",
  cardLabel,
  cardFields,
  hint,
  maxCards,
});

const PARAGRAPHS = "Leave an empty line between paragraphs.";
const icon = select("icon", "Icon", BLOCK_ICONS);
const photoCards = (key = "photos", label = "Photos", withCaption = true) =>
  cards(key, label, "photo", withCaption ? [image("image", "Photo"), text("caption", "Caption")] : [image("image", "Photo")], undefined, 12);

const heroSection = (hint?: string): BlockSectionDef => ({
  id: "hero",
  label: "Page banner",
  hint,
  fixed: true,
  fields: [text("kicker", "Small label above the title"), text("title", "Title"), area("subtitle", "Subtitle")],
});

// ---- page structures ------------------------------------------------------

function homePage(brand: SiteBrand): BlockPageDef {
  if (brand === "PRIMARY") {
    return {
      slug: "home",
      label: "Home",
      path: "/",
      sections: [
        {
          id: "hero",
          label: "Welcome banner",
          fixed: true,
          fields: [
            text("title", "Title"),
            area("text", "Introduction"),
            text("button1Label", "Main button"),
            link("button1Link", "Main button goes to"),
            text("button2Label", "Second button"),
            link("button2Link", "Second button goes to"),
            image("button2Image", "Small photo on the second button"),
            image("image", "Main photo"),
            text("imageAlt", "Main photo description (for screen readers)"),
          ],
        },
        {
          id: "offer",
          label: "What we offer",
          fields: [
            text("heading", "Heading"),
            area("text", "Text"),
            photoCards("photos", "Rotating photos", false),
            cards("tags", "Highlight tags", "tag", [text("title", "Tag"), select("tone", "Colour", ["green", "blue", "gold", "outline"])], undefined, 8),
            image("bubble1", "Round photo 1"),
            image("bubble2", "Round photo 2"),
          ],
        },
        {
          id: "discover",
          label: "Discover our school",
          fields: [
            text("heading", "Heading"),
            area("text", "Text"),
            text("buttonLabel", "Button"),
            link("buttonLink", "Button goes to"),
            text("statValue", "Highlight figure (e.g. 2009 – Today)"),
            text("statLabel", "Highlight label"),
            text("avatarsText", "Line beside the round badges"),
            image("image", "Photo"),
          ],
        },
        {
          id: "testimonials",
          label: "Parent testimonials",
          hint: "The quotes and background photos are edited on the Testimonials page.",
          fields: [text("heading", "Heading"), area("text", "Text")],
        },
        {
          id: "cta",
          label: "Admissions call-to-action",
          fields: [
            text("heading", "Heading"),
            area("text", "Text"),
            text("buttonLabel", "Button"),
            link("buttonLink", "Button goes to"),
            text("avatarsText", "Line beside the round badges"),
          ],
        },
      ],
    };
  }
  return {
    slug: "home",
    label: "Home",
    path: "/",
    sections: [
      {
        id: "hero",
        label: "Welcome banner",
        fixed: true,
        fields: [
          text("eyebrow", "Small label above the title"),
          text("title", "Title"),
          area("text", "Introduction"),
          text("button1Label", "Main button"),
          link("button1Link", "Main button goes to"),
          text("button2Label", "Second button"),
          link("button2Link", "Second button goes to"),
          photoCards("photos", "Background photos (rotate)", false),
        ],
      },
      {
        id: "strip",
        label: "Quick links strip",
        fields: [cards("tiles", "Links", "link", [text("title", "Label"), link("link", "Goes to")], undefined, 6)],
      },
      {
        id: "director",
        label: "Director's message",
        fields: [
          text("heading", "Heading"),
          area("text", "Message", PARAGRAPHS),
          image("image1", "Large photo"),
          image("image2", "Small photo (top)"),
          image("image3", "Small photo (bottom)"),
        ],
      },
      {
        id: "offer",
        label: "What we offer",
        fields: [
          text("kicker", "Small label"),
          text("heading", "Heading"),
          cards("items", "Programmes", "programme", [text("title", "Title"), area("text", "Text"), icon]),
        ],
      },
      {
        id: "why",
        label: "Why choose us",
        fields: [
          text("kicker", "Small label"),
          text("heading", "Heading"),
          cards("items", "Reasons", "reason", [text("title", "Title"), area("text", "Text"), icon]),
        ],
      },
      {
        id: "testimonials",
        label: "Parent testimonials",
        hint: "The quotes and background photos are edited on the Testimonials page.",
        fields: [text("kicker", "Small label"), text("heading", "Heading")],
      },
      {
        id: "advert",
        label: "Admissions banner",
        fields: [
          text("eyebrow", "Small label"),
          text("heading", "Heading"),
          area("text", "Text"),
          text("buttonLabel", "Button"),
          link("buttonLink", "Button goes to"),
          image("image", "Background photo"),
        ],
      },
      {
        id: "cta",
        label: "Closing call-to-action",
        fields: [
          text("heading", "Heading"),
          area("text", "Text"),
          text("button1Label", "Main button"),
          link("button1Link", "Main button goes to"),
          text("button2Label", "Second button"),
          link("button2Link", "Second button goes to"),
        ],
      },
    ],
  };
}

function pageDefs(brand: SiteBrand): BlockPageDef[] {
  const subjects: BlockSectionDef =
    brand === "PRIMARY"
      ? {
          id: "subjects",
          label: "Subjects offered",
          fields: [text("kicker", "Small label"), text("heading", "Heading"), list("subjects", "Subjects")],
        }
      : {
          id: "subjects",
          label: "Subjects offered",
          fields: [
            text("kicker", "Small label"),
            text("heading", "Heading"),
            text("jssHeading", "Junior Secondary heading"),
            list("jss", "Junior Secondary subjects"),
            text("sssHeading", "Senior Secondary heading"),
            list("sss", "Senior Secondary subjects"),
          ],
        };

  return [
    homePage(brand),
    {
      slug: "about",
      label: "About",
      path: "/about",
      sections: [
        heroSection(),
        {
          id: "story",
          label: "Our story",
          fields: [
            text("kicker", "Small label"),
            text("heading", "Heading"),
            area("text", "Story", PARAGRAPHS),
            text("buttonLabel", "Button"),
            link("buttonLink", "Button goes to"),
            image("image", "Photo"),
            text("caption", "Photo caption"),
          ],
        },
        {
          id: "purpose",
          label: "Vision & mission",
          fields: [
            text("kicker", "Small label"),
            text("heading", "Heading"),
            area("text", "Text"),
            cards("cards", "Cards (flip through)", "card", [text("title", "Heading"), area("text", "Text"), icon], undefined, 6),
          ],
        },
        {
          id: "values",
          label: "Core values",
          fields: [text("kicker", "Small label"), text("heading", "Heading"), cards("cards", "Values", "value", [text("title", "Value"), area("text", "Text")])],
        },
        {
          id: "founder",
          label: "Founder's message",
          fields: [
            text("kicker", "Small label"),
            text("heading", "Heading"),
            area("message", "Message"),
            text("name", "Name"),
            text("title", "Title"),
            image("image", "Photo", "Leave empty to show initials."),
          ],
        },
        {
          id: "accreditation",
          label: "Accreditation",
          fields: [
            text("kicker", "Small label"),
            text("heading", "Heading"),
            cards("cards", "Accreditations", "accreditation", [text("title", "Name"), image("image", "Badge or logo (optional)")], undefined, 12),
            text("buttonLabel", "Button"),
            link("buttonLink", "Button goes to"),
          ],
        },
      ],
    },
    {
      slug: "academics",
      label: "Academics",
      path: "/academics",
      sections: [
        heroSection(),
        {
          id: "programmes",
          label: brand === "PRIMARY" ? "Primary programmes" : "Secondary programmes",
          fields: [
            text("kicker", "Small label"),
            text("heading", "Heading"),
            area("text", "Text"),
            cards("cards", "Programmes", "programme", [text("title", "Title"), text("subtitle", "Tag (e.g. age or classes)"), list("list", "Highlights")], undefined, 12),
            photoCards(),
          ],
        },
        subjects,
        {
          id: "beyond",
          label: "Beyond the classroom",
          fields: [
            text("kicker", "Small label"),
            text("heading", "Heading"),
            area("text", "Text"),
            cards("cards", "Activities", "activity", [text("title", "Title"), area("text", "Text"), icon]),
            photoCards(),
          ],
        },
        {
          id: "cta",
          label: "Call-to-action",
          fields: [text("kicker", "Small label"), text("heading", "Heading"), text("buttonLabel", "Button"), link("buttonLink", "Button goes to")],
        },
      ],
    },
    {
      slug: "admissions",
      label: "Admissions",
      path: "/admissions",
      sections: [
        heroSection(),
        {
          id: "steps",
          label: "How to apply",
          fields: [text("kicker", "Small label"), text("heading", "Heading"), cards("cards", "Steps", "step", [text("title", "Step"), area("text", "Text")], undefined, 12)],
        },
        {
          id: "requirements",
          label: "Requirements",
          fields: [text("kicker", "Small label"), text("heading", "Heading"), list("items", "Requirements")],
        },
        {
          id: "applyBox",
          label: "Ready-to-apply box",
          fields: [text("title", "Title"), area("text", "Text"), text("buttonLabel", "Button"), link("buttonLink", "Button goes to")],
        },
        {
          id: "fees",
          label: "Fees & payment",
          fields: [
            text("kicker", "Small label"),
            text("heading", "Heading"),
            area("text", "Text"),
            cards("cards", "Payment options", "option", [text("title", "Title"), area("text", "Text"), icon], undefined, 9),
            image("image", "Photo"),
            text("caption", "Photo caption"),
          ],
        },
      ],
    },
    {
      slug: "apply",
      label: "Apply",
      path: "/apply",
      hint: "The questions on the form itself are edited under “Admission application form” below.",
      sections: [
        heroSection(),
        { id: "form", label: "Application form box", fixed: true, fields: [text("heading", "Heading")] },
        {
          id: "prep",
          label: "Before you begin",
          fields: [
            text("kicker", "Small label"),
            text("heading", "Heading"),
            list("items", "Things to have ready"),
            area("note", "Note under the list"),
            image("image", "Photo"),
            text("caption", "Photo caption"),
          ],
        },
      ],
    },
    {
      slug: "contact",
      label: "Contact",
      path: "/contact",
      hint: "The address, phone number and email come from School settings. Office hours are under Header & footer.",
      sections: [
        heroSection(),
        { id: "form", label: "Message form box", fixed: true, fields: [text("heading", "Heading")] },
        {
          id: "details",
          label: "Contact details labels",
          fixed: true,
          fields: [text("visitLabel", "Address label"), text("callLabel", "Phone label"), text("emailLabel", "Email label"), text("hoursLabel", "Office hours label")],
        },
      ],
    },
    {
      slug: "gallery",
      label: "Gallery",
      path: "/gallery",
      hint: "Photos are added and removed on the Gallery page of the portal.",
      sections: [
        heroSection(),
        {
          id: "photos",
          label: "Photo grid",
          fixed: true,
          fields: [text("emptyHeading", "Heading when there are no photos"), area("emptyText", "Text when there are no photos"), text("footnote", "Note under the photos")],
        },
      ],
    },
    {
      slug: "news",
      label: "News",
      path: "/news",
      hint: "News posts are written on the News & Events page of the portal.",
      sections: [
        heroSection(),
        {
          id: "posts",
          label: "News list",
          fixed: true,
          fields: [text("emptyHeading", "Heading when there is no news"), area("emptyText", "Text when there is no news")],
        },
      ],
    },
    {
      slug: "testimonials",
      label: "Testimonials",
      path: "/testimonials",
      hint: "These quotes also appear on the home page.",
      sections: [
        heroSection(),
        {
          id: "quotes",
          label: "Quotes",
          fixed: true,
          fields: [cards("cards", "Testimonials", "testimonial", [area("text", "Quote"), text("title", "Name"), text("subtitle", "Who they are (e.g. Parent of two pupils)")])],
        },
        { id: "backdrop", label: "Background photos", fixed: true, fields: [photoCards("photos", "Photos (rotate behind the quotes)", false)] },
      ],
    },
    {
      slug: "graduates",
      label: "Graduates",
      path: "/graduates",
      sections: [
        heroSection(),
        { id: "stats", label: "Figures band", fields: [cards("cards", "Figures", "figure", [text("title", "Figure (e.g. 96%)"), text("subtitle", "Label")], undefined, 6)] },
        {
          id: "intro",
          label: "Graduates list",
          fields: [
            text("kicker", "Small label"),
            text("heading", "Heading"),
            text("emphasis", "Heading ending (in italics)"),
            area("text", "Text"),
            cards(
              "cards",
              "Graduates",
              "graduate",
              [text("title", "Name"), text("subtitle", "Class & year"), area("text", "Achievement"), text("meta", "Where they went next")],
            ),
            area("emptyText", "Text shown when the list is empty"),
          ],
        },
        {
          id: "voices",
          label: "Alumni voices",
          fields: [
            text("kicker", "Small label"),
            text("heading", "Heading"),
            cards("cards", "Quotes", "quote", [area("text", "Quote"), text("title", "Name"), text("subtitle", "Year & where they are now")], undefined, 12),
          ],
        },
      ],
    },
    {
      slug: "pta",
      label: "PTA",
      path: "/pta",
      hint: "PTA executives and meetings are managed on the PTA page of the portal.",
      sections: [
        heroSection(),
        { id: "executives", label: "Executives & meetings", fixed: true, fields: [text("kicker", "Small label"), text("heading", "Heading"), area("joinText", "Note under the list")] },
      ],
    },
    {
      slug: "site",
      label: "Header & footer",
      path: "",
      hint: "Shown on every page of this school's website.",
      sections: [
        {
          id: "identity",
          label: "School name & logo",
          fixed: true,
          fields: [text("name", "Full name"), text("shortName", "Short name (header)"), text("tagline", "Motto / tagline"), image("logo", "Logo")],
        },
        {
          id: "announcement",
          label: "Announcement bar",
          fixed: true,
          fields: [toggle("show", "Show the announcement bar"), text("text", "Announcement")],
        },
        {
          id: "footerCta",
          label: "Footer call-to-action",
          fields: [text("kicker", "Small label"), text("heading", "Heading"), text("button1Label", "Main button"), link("button1Link", "Main button destination"), text("button2Label", "Second button"), link("button2Link", "Second button destination")],
        },
        {
          id: "footer",
          label: "Footer content & links",
          hint: "Edit the footer description and add, reorder, rename or remove footer links. The contact address, phone and email come from School Settings.",
          fixed: true,
          fields: [
            area("about", "About the school"),
            text("hours", "Office hours", "Also shown on the Contact page."),
            text("exploreHeading", "Explore column heading"),
            cards("exploreLinks", "Explore links", "link", [text("title", "Link label"), link("link", "Destination")], undefined, 12),
            text("portalsHeading", "Portals column heading"),
            cards("portalLinks", "Portal links", "link", [text("title", "Link label"), link("link", "Destination")], undefined, 12),
            text("contactHeading", "Contact column heading"),
            text("addressLabel", "Address label"),
            text("phoneLabel", "Phone label"),
            text("emailLabel", "Email label"),
            text("hoursLabel", "Office hours label"),
            text("copyrightSuffix", "Copyright text"),
          ],
        },
      ],
    },
  ];
}

export const SITE_SCHEMA: Record<SiteBrand, BlockPageDef[]> = {
  PRIMARY: pageDefs("PRIMARY"),
  SECONDARY: pageDefs("SECONDARY"),
};

// ---- defaults (the site's current content) -------------------------------

type Vals = Record<string, string | string[] | Array<Record<string, string | string[]>>>;

function withIds(prefix: string, rows: Array<Record<string, string | string[]>>): BlockCard[] {
  return rows.map((r, i) => ({ id: `${prefix}-${i + 1}`, ...r }));
}

function sections(page: string, map: Record<string, Vals>): Record<string, BlockSection> {
  const out: Record<string, BlockSection> = {};
  for (const [id, vals] of Object.entries(map)) {
    const values: Record<string, BlockValue> = {};
    for (const [k, v] of Object.entries(vals)) {
      values[k] = Array.isArray(v) && v.length > 0 && typeof v[0] === "object" ? withIds(`${page}-${id}-${k}`, v as Array<Record<string, string>>) : (v as string | string[]);
    }
    out[id] = { hidden: false, values };
  }
  return out;
}

const REQUIREMENTS = [
  "Completed application form",
  "Birth certificate or sworn affidavit",
  "Previous school transfer certificate / report card",
  "Four (4) recent passport photographs",
  "Parent / guardian identification",
  "Medical / immunization records",
];
const BECE_REQUIREMENT = "BECE result (for JSS 1 & SSS 1 applicants, if available)";

const STEPS = [
  { title: "Fill the application form", text: "Complete the online application form or pick up a physical form at the school office." },
  { title: "Submit required documents", text: "Birth certificate, previous school report card, passport photograph and guardian ID." },
  { title: "Assessment / interview", text: "Candidates sit a short entrance assessment; parents meet with the admissions team." },
  { title: "Acceptance & payment", text: "Successful applicants receive an acceptance letter and fee schedule." },
  { title: "Resumption", text: "Confirm your admission on the portal and resume on the announced date." },
];

const VALUES = [
  { title: "Academic Excellence", text: "We set high standards and support every learner to meet them." },
  { title: "Integrity", text: "We teach honesty, fairness and accountability in all things." },
  { title: "Character", text: "Discipline, respect and godly values shape our daily life." },
  { title: "Service", text: "We raise leaders who serve their communities and nation." },
];

const PURPOSE = [
  {
    title: "Our Vision",
    text: "To raise and to nurture the prime of our generation — producing disciplined, creative and God-fearing leaders who transform their communities and the nation.",
    icon: "Spark",
  },
  {
    title: "Our Mission",
    text: "To provide a holistic, affordable and high-quality education that nurtures the intellectual, moral and physical potential of every child — preparing them to excel in national examinations and in life.",
    icon: "Target",
  },
];

const FOUNDER = {
  kicker: "A Word From Our Founder",
  heading: "Every child, our priority",
  message:
    "When we opened our gates in 2009, we made a promise to every family in Akobo — that their child would be seen, known and nurtured, not just taught. That promise still guides everything we do today. Thank you for trusting us with the prime of your generation.",
  name: "The Proprietor",
  title: "Founder & Director",
  image: "",
};

const FEE_PLANS = [
  { title: "Flexible Payment Plans", text: "Fees can be paid in installments with approval from the school office.", icon: "Leaf" },
  { title: "Online Payments", text: "Pay tuition, hostel and transport fees securely via Paystack — card, transfer or USSD.", icon: "Spark" },
];

const TESTIMONIALS = {
  okonkwo: {
    text: "What I love about Prime Rose Academy is the way the teachers know my children by name and push them to be their best — academically and as people. The results speak for themselves.",
    title: "Mrs. A. Okonkwo",
    subtitle: "Parent of two pupils",
  },
  ibrahim: {
    text: "The boarding house gives me total peace of mind. Night study, caring housemasters and regular updates from the portal — my daughter is safe, happy and focused.",
    title: "Mr. E. Ibrahim",
    subtitle: "Parent of a boarding student",
  },
  dangana: {
    text: "From phonics to common entrance, the primary section laid a solid foundation. My son moved to secondary fully prepared and confident.",
    title: "Mrs. F. Dangana",
    subtitle: "Alumna parent",
  },
};

const commonPages = (b: { shortName: string; name: string }) => ({
  contact: sections("contact", {
    hero: {
      kicker: `Contact · ${b.shortName}`,
      title: "We would love to hear from you",
      subtitle: "Reach out to our admissions office for any enquiries — we respond within one working day.",
    },
    form: { heading: "Send us a message" },
    details: { visitLabel: "Visit us", callLabel: "Call us", emailLabel: "Email us", hoursLabel: "Office hours" },
  }),
  gallery: sections("gallery", {
    hero: {
      kicker: `Gallery · ${b.shortName}`,
      title: "School life, in pictures",
      subtitle: `A look at campus life, events, students and facilities at ${b.name}.`,
    },
    photos: {
      emptyHeading: "Photos coming soon",
      emptyText: `We are busy capturing school life at ${b.name}. Photos from campus, events and classrooms will appear here as soon as they are ready.`,
      footnote: "New photos are added regularly. Follow us on social media for the latest.",
    },
  }),
  news: sections("news", {
    hero: {
      kicker: `News & Announcements · ${b.shortName}`,
      title: "The latest from our campus",
      subtitle: `Announcements, achievements and updates from ${b.name}.`,
    },
    posts: {
      emptyHeading: "No news yet",
      emptyText: `Announcements, achievements and updates from ${b.name} will be posted here soon. Check back shortly.`,
    },
  }),
  pta: sections("pta", {
    hero: {
      kicker: `PTA · ${b.shortName}`,
      title: "Working together for every child",
      subtitle: "Our Parent-Teacher Association brings parents and teachers together to support the school community.",
    },
    executives: {
      kicker: "Our Executive",
      heading: "Meet the PTA executive",
      joinText: "All parents and guardians of enrolled pupils are automatic members. Join us at our next meeting.",
    },
  }),
});

const PRIMARY_LEAD =
  "Here, learning is made as pleasant as the scent of roses. A co-educational Kindergarten, Nursery and Primary school in Akobo, Ibadan, raising and nurturing the prime of this generation.";
const SECONDARY_LEAD =
  "Excellence pursued with the strength of a unicorn. A co-educational Secondary school in Akobo, Ibadan, preparing students for BECE, WAEC, NECO and beyond.";

const PRIMARY_DEFAULTS: BrandBlocks = {
  home: sections("home", {
    hero: {
      title: "Welcome to Prime Rose Academy",
      text: PRIMARY_LEAD,
      button1Label: "Get Started Now",
      button1Link: "/apply",
      button2Label: "Enjoy Class",
      button2Link: "/gallery",
      button2Image: "/images/prime-rose/avatar-pupil.jpg",
      image: "/images/prime-rose/hands-up-paint.jpg",
      imageAlt: "Prime Rose Academy pupils with painted hands raised",
    },
    offer: {
      heading: "What We Offer For Students",
      text: "Our expert-designed activities help children grow their minds, build confidence, and fall in love with learning.",
      photos: [
        { image: "/images/prime-rose/art-class-teacher.jpg" },
        { image: "/images/prime-rose/colouring-fun.jpg" },
        { image: "/images/prime-rose/teacher-guiding.jpg" },
        { image: "/images/prime-rose/music-ensemble.jpg" },
      ],
      tags: [
        { title: "Interactive Lessons", tone: "green" },
        { title: "Progress Tracking For Parents", tone: "outline" },
        { title: "Safe Environment", tone: "blue" },
        { title: "Fun Learning Games", tone: "gold" },
      ],
      bubble1: "/images/prime-rose/avatar-colouring.jpg",
      bubble2: "/images/prime-rose/avatar-handprint.jpg",
    },
    discover: {
      heading: "Discover a World of Wonder & Learning",
      text: "Our lessons are crafted by teachers as well as child development experts to nurture real-world skills as long as boost your child’s brainpower ability learn.",
      buttonLabel: "About Us",
      buttonLink: "/about",
      statValue: "2009 – Today",
      statLabel: "Prime Rose Academy Established",
      avatarsText: "Students success by joining Prime Rose",
      image: "/images/prime-rose/music-lesson.jpg",
    },
    testimonials: {
      heading: "Parents Love to Share Their Story",
      text: "We believe every child deserves access to joyful, meaningful learning experiences.",
    },
    cta: {
      heading: "Your Child’s Learning Journey Starts Today!",
      text: "Join our admissions this term and watch your child fall in love with learning.",
      buttonLabel: "Apply for Admission",
      buttonLink: "/apply",
      avatarsText: "Over 150 students have learned and continue learning with us",
    },
  }),
  about: sections("about", {
    hero: {
      kicker: "About · Prime Rose",
      title: "Our story, told with pride",
      subtitle: "Almost two decades of raising leaders in Akobo, Ibadan — with a mission that has never changed.",
    },
    story: {
      kicker: "Our Story",
      heading: "It began with a simple vision",
      text:
        "Prime Rose Academy is a school given to raising and nurturing the prime of this generation. Here, learning is made as pleasant as the scent of roses. We have been blazing the trail for almost two decades, and our state and national achievements are a testament to the quality of our work.\n\n" +
        "Founded in the year 2009, Prime Rose Academy has distinguished itself and become reputable for standard and excellence — running a full Kindergarten, Nursery and Primary programme with modern classrooms, boarding facilities and school transport.",
      buttonLabel: "Begin your child's journey",
      buttonLink: "/apply",
      image: "/images/prime-rose/hands-up-tall.jpg",
      caption: "Our campus family",
    },
    purpose: {
      kicker: "Our Purpose",
      heading: "What drives us, every day",
      text: "Our vision and mission, side by side — tap the arrow to flip between them.",
      cards: PURPOSE,
    },
    values: { kicker: "Core Values", heading: "The principles we instil, every day", cards: VALUES },
    founder: FOUNDER,
    accreditation: {
      kicker: "Accreditation",
      heading: "Recognised & accredited",
      cards: [{ title: "Ministry of Education — Oyo State", image: "" }],
      buttonLabel: "Begin your child's journey",
      buttonLink: "/apply",
    },
  }),
  academics: sections("academics", {
    hero: {
      kicker: "Academics · Prime Rose",
      title: "From first steps to final exams",
      subtitle: "Structured, standards-based programmes for Nursery to Grade 5 — building strong foundations, one step at a time.",
    },
    programmes: {
      kicker: "The Primary Section",
      heading: "Nursery to Grade 5 — strong foundations",
      text: "Literacy, numeracy and character, taught with warmth and structure.",
      cards: [
        { title: "Pre-School & Foundation", subtitle: "Nursery – Grade 1", list: ["Early literacy & numeracy", "Phonics-based reading", "Play-based learning", "Character formation"] },
        { title: "Middle Grades", subtitle: "Grade 2 – Grade 3", list: ["Strong English & Maths foundations", "Introduction to sciences", "Moral & civic education", "Creative arts & music"] },
        { title: "Upper Grades", subtitle: "Grade 4 – Grade 5", list: ["Preparation for secondary school", "Coding & robotics", "Project-based learning", "Leadership training"] },
      ],
      photos: [
        { image: "/images/prime-rose/hands-up-class.jpg", caption: "Engaged, eager learners" },
        { image: "/images/prime-rose/writing-class.jpg", caption: "Focused learning" },
      ],
    },
    subjects: {
      kicker: "Subjects Offered",
      heading: "A curriculum that covers everything",
      subjects: [
        "English Studies", "Mathematics", "Basic Science", "Computer Studies",
        "Social Studies", "Civic Education", "Christian Religious Studies", "Quantitative & Verbal Reasoning",
        "Creative Arts", "Physical & Health Education", "Coding & Robotics",
      ],
    },
    beyond: {
      kicker: "Beyond the Classroom",
      heading: "Learning goes far beyond textbooks",
      text: "Clubs, sports, competitions and creative arts — every child finds their spark.",
      cards: [
        { title: "Clubs & Societies", text: "Debate, art, nature and story-time clubs for every interest.", icon: "Users" },
        { title: "Sports & Athletics", text: "Inter-house sports, football and daily physical education.", icon: "Trophy" },
        { title: "Quizzes & Competitions", text: "Spelling bees, abacus and inter-class quiz competitions.", icon: "Target" },
        { title: "Creative Arts", text: "Music, drama, craft and creative expression, every week.", icon: "Spark" },
      ],
      photos: [
        { image: "/images/prime-rose/music-ensemble.jpg", caption: "Clubs & creativity" },
        { image: "/images/prime-rose/handprint-joy.jpg", caption: "Sport & play" },
      ],
    },
    cta: {
      kicker: "Ready to join us?",
      heading: "Give your child access to an education that truly prepares them",
      buttonLabel: "Apply for Admission",
      buttonLink: "/apply",
    },
  }),
  admissions: sections("admissions", {
    hero: {
      kicker: "Admissions · Prime Rose",
      title: "Joining our family is simple",
      subtitle: "Applications are open for the 2026/2027 academic session. Follow the steps below to begin.",
    },
    steps: { kicker: "How to Apply", heading: "Five steps to admission", cards: STEPS },
    requirements: { kicker: "Requirements", heading: "Please have these ready", items: REQUIREMENTS },
    applyBox: {
      title: "Ready to apply?",
      text: "Start your application online now. It takes less than five minutes.",
      buttonLabel: "Start Online Application",
      buttonLink: "/apply",
    },
    fees: {
      kicker: "Fees & Payment",
      heading: "Simple, transparent payment options",
      text: "Transparent fee schedules are shared after acceptance.",
      cards: FEE_PLANS,
      image: "/images/prime-rose/classroom-clapping.jpg",
      caption: "Prime Rose applicants welcome",
    },
  }),
  apply: sections("apply", {
    hero: {
      kicker: "Apply · Prime Rose",
      title: "Begin your child's journey today",
      subtitle: "Complete the application form below. Our admissions team will contact you within 48 hours.",
    },
    form: { heading: "Student Application Form" },
    prep: {
      kicker: "Before you begin",
      heading: "Have these handy",
      items: REQUIREMENTS,
      note: "After submitting, you will receive a confirmation reference. Keep it safe, as you'll need it to track your application.",
      image: "/images/prime-rose/pupil-portrait.jpg",
      caption: "Prime Rose",
    },
  }),
  testimonials: sections("testimonials", {
    hero: {
      kicker: "Testimonials · Prime Rose",
      title: "Words from our school family",
      subtitle: "Parents, pupils and alumni share what Prime Rose Academy means to them.",
    },
    quotes: { cards: [TESTIMONIALS.okonkwo, TESTIMONIALS.ibrahim, TESTIMONIALS.dangana] },
    backdrop: {
      photos: [
        { image: "/images/prime-rose/handprint-joy.jpg" },
        { image: "/images/prime-rose/classroom-clapping.jpg" },
        { image: "/images/prime-rose/hands-up-class.jpg" },
        { image: "/images/prime-rose/reading-class.jpg" },
        { image: "/images/prime-rose/music-lesson.jpg" },
      ],
    },
  }),
  graduates: sections("graduates", {
    hero: {
      kicker: "Our Graduates · Prime Rose",
      title: "Proud of every single one",
      subtitle: "Two decades of young people who passed through Prime Rose and went on to great things. This is their story.",
    },
    stats: { cards: [] },
    intro: {
      kicker: "Primary Leavers",
      heading: "Strong foundations, ",
      emphasis: "every step of the way",
      text: "A selection of our recent Grade 6 leavers and the secondary schools they have proceeded to.",
      cards: [],
      emptyText: "Our Grade 6 leavers’ spotlight is coming soon — check back shortly.",
    },
    voices: { kicker: "Alumni Voices", heading: "What our alumni say", cards: [] },
  }),
  site: sections("site", {
    identity: { name: "Prime Rose Academy", shortName: "Prime Rose", tagline: "Knowledge and Integrity", logo: "/images/logo-prime-rose.png" },
    announcement: { show: "on", text: "Admissions open for the 2026/2027 session" },
    footerCta: { kicker: "Admissions Open · 2026/2027", heading: "Give your child a glorious start", button1Label: "Start Application", button1Link: "/apply", button2Label: "Contact Us", button2Link: "/contact" },
    footer: {
      about: "Prime Rose Academy is a co-educational Kindergarten, Nursery and Primary school in Akobo, Ibadan — building strong foundations in literacy, numeracy and character since 2009.",
      hours: "Mon – Fri · 7:30am – 4:00pm",
      exploreHeading: "Explore", exploreLinks: [
        { title: "About Us", link: "/about" }, { title: "Academics", link: "/academics" }, { title: "Admissions", link: "/admissions" },
        { title: "Gallery", link: "/gallery" }, { title: "Testimonials", link: "/testimonials" }, { title: "News & Events", link: "/news" },
      ],
      portalsHeading: "Portals", portalLinks: [
        { title: "Apply Online", link: "/apply" }, { title: "Parent Portal", link: "portal" }, { title: "Student Portal", link: "portal" },
        { title: "Staff Portal", link: "portal" }, { title: "Contact Us", link: "/contact" },
      ],
      contactHeading: "Contact", addressLabel: "Address", phoneLabel: "Phone", emailLabel: "Email", hoursLabel: "Office hours", copyrightSuffix: "All rights reserved.",
    },
  }),
  ...commonPages({ shortName: "Prime Rose", name: "Prime Rose Academy" }),
};

const SECONDARY_DEFAULTS: BrandBlocks = {
  home: sections("home", {
    hero: {
      eyebrow: "Secondary Education · Akobo, Ibadan",
      title: "Unicorn Cosmopolitan College",
      text: SECONDARY_LEAD,
      button1Label: "Apply Now",
      button1Link: "/apply",
      button2Label: "Explore Academics",
      button2Link: "/academics",
      photos: [
        { image: "/images/unicorn/assembly.jpg" },
        { image: "/images/unicorn/students-laughing.jpg" },
        { image: "/images/unicorn/computer-lab.jpg" },
        { image: "/images/unicorn/flying-colours.jpg" },
      ],
    },
    strip: {
      tiles: [
        { title: "Student Life", link: "/gallery" },
        { title: "School Portal", link: "portal" },
        { title: "Boarding & Day", link: "/academics" },
      ],
    },
    director: {
      heading: "Excellence is our standard",
      text:
        "At Unicorn Cosmopolitan College, we believe every student who walks through our gates has the capacity for greatness. Our role is to draw it out — through rigorous academics, disciplined character formation and a community that pushes each student to be their best.\n\n" +
        "From JSS1 to SSS3, our students are prepared not just for WAEC and NECO, but for the world beyond — confident, capable and ready to lead.",
      image1: "/images/unicorn/classroom-tall.jpg",
      image2: "/images/unicorn/students-chatting.jpg",
      image3: "/images/unicorn/student-portrait.jpg",
    },
    offer: {
      kicker: "Our Programmes",
      heading: "What We Offer",
      items: [
        { title: "Junior Secondary (JSS 1–3)", text: "The 9-year basic education curriculum, built for BECE success.", icon: "Cap" },
        { title: "Senior Secondary (SSS 1–3)", text: "Science, Arts and Commercial streams preparing for WAEC, NECO and JAMB.", icon: "Cap" },
        { title: "Boarding & Pastoral Care", text: "Safe, supervised hostels with night study and 24/7 staff supervision.", icon: "Home" },
        { title: "Sports & Athletics", text: "Inter-house sports, football and daily physical education.", icon: "Trophy" },
        { title: "Clubs & Societies", text: "Debate, press, JETS and literary clubs for every interest.", icon: "Users" },
      ],
    },
    why: {
      kicker: "Why Choose Us",
      heading: "A choice that makes the difference",
      items: [
        { title: "Experienced Teachers", text: "Qualified, dedicated teachers who know every student by name.", icon: "Users" },
        { title: "Proven Results", text: "Consistent, strong performance across national and interstate exams and competitions every year.", icon: "Shield" },
        { title: "Dedicated Pastoral Care", text: "Boarding houses and mentorship that shape character, not just grades.", icon: "Target" },
      ],
    },
    testimonials: { kicker: "Testimonials", heading: "What parents say" },
    advert: {
      eyebrow: "Admissions Open · 2026/2027",
      heading: "Secure your child’s place this session",
      text: "Limited spaces remain across JSS and SSS — apply online in minutes.",
      buttonLabel: "Apply Now",
      buttonLink: "/apply",
      image: "/images/unicorn/students-laughing.jpg",
    },
    cta: {
      heading: "Your child’s future starts here",
      text: "Join a community built on godliness and strength — apply for the 2026/2027 academic session.",
      button1Label: "Apply Now",
      button1Link: "/apply",
      button2Label: "Open the Portal",
      button2Link: "portal",
    },
  }),
  about: sections("about", {
    hero: {
      kicker: "About · Unicorn Cosmopolitan",
      title: "Our story, told with pride",
      subtitle: "Almost two decades of raising leaders in Akobo, Ibadan — with a mission that has never changed.",
    },
    story: {
      kicker: "Our Story",
      heading: "It began with a simple vision",
      text:
        "Unicorn Cosmopolitan College is a school given to raising and nurturing the prime of this generation. Excellence here is pursued with the strength of a unicorn. We have been blazing the trail for almost two decades, and our state and national achievements are a testament to the quality of our work.\n\n" +
        "Founded in the year 2009, Unicorn Cosmopolitan College has distinguished itself and become reputable for standard and excellence — running a full Junior and Senior Secondary programme with modern classrooms, boarding facilities and school transport.",
      buttonLabel: "Begin your child's journey",
      buttonLink: "/apply",
      image: "/images/unicorn/classroom-tall.jpg",
      caption: "Our campus family",
    },
    purpose: {
      kicker: "Our Purpose",
      heading: "What drives us, every day",
      text: "Our vision and mission, side by side — tap the arrow to flip between them.",
      cards: PURPOSE,
    },
    values: { kicker: "Core Values", heading: "The principles we instil, every day", cards: VALUES },
    founder: FOUNDER,
    accreditation: {
      kicker: "Accreditation",
      heading: "Recognised & accredited",
      cards: [{ title: "Ministry of Education — Oyo State", image: "" }],
      buttonLabel: "Begin your child's journey",
      buttonLink: "/apply",
    },
  }),
  academics: sections("academics", {
    hero: {
      kicker: "Academics · Unicorn Cosmopolitan",
      title: "Rigorous academics, real results",
      subtitle: "A structured JSS–SSS curriculum built for BECE, WAEC, NECO and JAMB — sat at accredited centres.",
    },
    programmes: {
      kicker: "The Secondary Section",
      heading: "JSS 1 to SSS 3 — rigorous preparation",
      text: "BECE, WAEC, NECO and JAMB (sat at accredited centres) — plus the study skills to succeed beyond them.",
      cards: [
        { title: "Junior Secondary (JSS 1 – 3)", subtitle: "JSS 1 – JSS 3", list: ["9-year basic education curriculum", "BECE preparation", "Clubs & societies", "Career exploration"] },
        { title: "Senior Secondary (SSS 1 – 3)", subtitle: "SSS 1 – SSS 3", list: ["Preparation for national examinations", "Science, Arts & Commercial streams", "Mock examinations & tutorials", "University counselling"] },
        { title: "Boarding & Pastoral Care", subtitle: "Optional boarding", list: ["Safe, supervised hostels", "Night study & tutorials", "Welfare & mentorship", "24/7 staff supervision"] },
      ],
      photos: [
        { image: "/images/unicorn/classroom.jpg", caption: "Independent study" },
        { image: "/images/unicorn/computer-lab.jpg", caption: "Ambition, daily" },
      ],
    },
    subjects: {
      kicker: "Subjects Offered",
      heading: "A curriculum that covers everything",
      jssHeading: "Junior Secondary (JSS)",
      jss: [
        "English Language", "Mathematics", "Basic Science", "Basic Technology", "Computer Studies",
        "Social Studies", "Civic Education", "CRS", "Business Studies", "Fine Arts", "Physical & Health Education",
        "Coding & Robotics",
      ],
      sssHeading: "Senior Secondary (SSS)",
      sss: [
        "English Language", "Mathematics", "Biology", "Physics", "Chemistry", "Further Mathematics",
        "Economics", "Commerce", "Literature-in-English", "Government", "CRS", "Geography", "Computer Studies",
        "Coding & Robotics",
      ],
    },
    beyond: {
      kicker: "Beyond the Classroom",
      heading: "Learning goes far beyond textbooks",
      text: "Clubs, sports, competitions and creative arts — every child finds their spark.",
      cards: [
        { title: "Digital, Coding & Robotics", text: "Hands-on computing, coding and robotics projects.", icon: "Monitor" },
        { title: "Library & Reading Culture", text: "A well-stocked library and weekly reading periods.", icon: "Book" },
        { title: "Clubs & Societies", text: "Debate, press, JETS, literary and drama clubs.", icon: "Users" },
        { title: "Quizzes & Competitions", text: "Spelling bees, science fairs and maths olympiads.", icon: "Target" },
        { title: "Sports & Athletics", text: "Inter-house sports, football, athletics and PE.", icon: "Trophy" },
      ],
      photos: [
        { image: "/images/unicorn/flying-colours.jpg", caption: "Pride in uniform" },
        { image: "/images/unicorn/students-laughing.jpg", caption: "The joy of learning" },
      ],
    },
    cta: {
      kicker: "Ready to join us?",
      heading: "Give your child access to an education that truly prepares them",
      buttonLabel: "Apply for Admission",
      buttonLink: "/apply",
    },
  }),
  admissions: sections("admissions", {
    hero: {
      kicker: "Admissions · Unicorn Cosmopolitan",
      title: "Joining our family is simple",
      subtitle: "Applications are open for the 2026/2027 academic session. Follow the steps below to begin.",
    },
    steps: { kicker: "How to Apply", heading: "Five steps to admission", cards: STEPS },
    requirements: { kicker: "Requirements", heading: "Please have these ready", items: [...REQUIREMENTS, BECE_REQUIREMENT] },
    applyBox: {
      title: "Ready to apply?",
      text: "Start your application online now. It takes less than five minutes.",
      buttonLabel: "Start Online Application",
      buttonLink: "/apply",
    },
    fees: {
      kicker: "Fees & Payment",
      heading: "Simple, transparent payment options",
      text: "Transparent fee schedules are shared after acceptance.",
      cards: [...FEE_PLANS, { title: "Scholarships", text: "Outstanding students and siblings may qualify for discounts and scholarships.", icon: "Cap" }],
      image: "/images/unicorn/students-chatting.jpg",
      caption: "Unicorn Cosmopolitan applicants welcome",
    },
  }),
  apply: sections("apply", {
    hero: {
      kicker: "Apply · Unicorn Cosmopolitan",
      title: "Begin your child's journey today",
      subtitle: "Complete the application form below. Our admissions team will contact you within 48 hours.",
    },
    form: { heading: "Student Application Form" },
    prep: {
      kicker: "Before you begin",
      heading: "Have these handy",
      items: [...REQUIREMENTS, BECE_REQUIREMENT],
      note: "After submitting, you will receive a confirmation reference. Keep it safe, as you'll need it to track your application.",
      image: "/images/unicorn/student-portrait.jpg",
      caption: "Unicorn Cosmopolitan",
    },
  }),
  testimonials: sections("testimonials", {
    hero: {
      kicker: "Testimonials · Unicorn Cosmopolitan",
      title: "Words from our school family",
      subtitle: "Parents, students and alumni share what Unicorn Cosmopolitan College means to them.",
    },
    quotes: { cards: [TESTIMONIALS.ibrahim, TESTIMONIALS.dangana] },
    backdrop: {
      photos: [
        { image: "/images/unicorn/classroom.jpg" },
        { image: "/images/unicorn/students-chatting.jpg" },
        { image: "/images/unicorn/playground.jpg" },
        { image: "/images/unicorn/computer-lab-2.jpg" },
        { image: "/images/unicorn/playground-2.jpg" },
      ],
    },
  }),
  graduates: sections("graduates", {
    hero: {
      kicker: "Our Graduates · Unicorn Cosmopolitan",
      title: "Proud of every single one",
      subtitle: "Two decades of young people who passed through Unicorn Cosmopolitan and went on to great things. This is their story.",
    },
    stats: {
      cards: [
        { title: "20+", subtitle: "Years of excellence" },
        { title: "1,500+", subtitle: "Graduates & counting" },
        { title: "96%", subtitle: "National exam credit pass" },
        { title: "88%", subtitle: "Furthering to higher education" },
      ],
    },
    intro: {
      kicker: "Recent Graduates",
      heading: "Class of excellence, ",
      emphasis: "year after year",
      text: "A selection of our recent Senior Secondary graduates and the universities they have gone on to.",
      cards: [
        { title: "Grace Adama", subtitle: "SSS 3 · 2025", text: "8 distinctions in WAEC", meta: "University of Jos" },
        { title: "Emeka Okafor", subtitle: "SSS 3 · 2025", text: "Best student in Mathematics", meta: "Ahmadu Bello University" },
        { title: "Fatima Yusuf", subtitle: "SSS 3 · 2024", text: "School dux", meta: "University of Ibadan" },
        { title: "David Musa", subtitle: "SSS 3 · 2024", text: "Outstanding in sciences", meta: "University of Nigeria, Nsukka" },
        { title: "Blessing Adewale", subtitle: "SSS 3 · 2023", text: "Head girl & JAMB merit award", meta: "University of Lagos" },
        { title: "Joseph Okon", subtitle: "SSS 3 · 2023", text: "National maths competition finalist", meta: "Federal University of Technology, Minna" },
        { title: "Sarah Ibrahim", subtitle: "SSS 3 · 2022", text: "Distinctions in all subjects", meta: "Bayero University Kano" },
        { title: "Peter Uche", subtitle: "SSS 3 · 2022", text: "Best in Physics", meta: "University of Benin" },
        { title: "Esther Danladi", subtitle: "SSS 3 · 2021", text: "School dux & model student", meta: "University of Abuja" },
        { title: "Samuel Nwosu", subtitle: "SSS 3 · 2021", text: "Top scorer in WAEC", meta: "Covenant University" },
      ],
      emptyText: "Our graduates’ spotlight is coming soon — check back shortly.",
    },
    voices: {
      kicker: "Alumni Voices",
      heading: "What our alumni say",
      cards: [
        { text: "Unicorn Cosmopolitan gave me more than grades — it gave me discipline and the confidence to dream bigger.", title: "Grace Adama", subtitle: "Class of 2025 · University of Jos" },
        { text: "The teachers believed in me when I doubted myself. That support carried me through WAEC.", title: "Emeka Okafor", subtitle: "Class of 2025 · Ahmadu Bello University" },
        { text: "As head girl I learnt leadership early. Boarding life shaped my character for life.", title: "Blessing Adewale", subtitle: "Class of 2023 · University of Lagos" },
      ],
    },
  }),
  site: sections("site", {
    identity: { name: "Unicorn Cosmopolitan College", shortName: "Unicorn Cosmopolitan", tagline: "Godliness and Strength", logo: "/images/logo-unicorn.png" },
    announcement: { show: "on", text: "Admissions open for the 2026/2027 session" },
    footerCta: { kicker: "Admissions Open · 2026/2027", heading: "Give your child a glorious start", button1Label: "Start Application", button1Link: "/apply", button2Label: "Contact Us", button2Link: "/contact" },
    footer: {
      about: "Unicorn Cosmopolitan College is a co-educational Secondary school in Akobo, Ibadan — preparing students for national examinations and life since 2009.",
      hours: "Mon – Fri · 7:30am – 4:00pm",
      exploreHeading: "Explore", exploreLinks: [
        { title: "About Us", link: "/about" }, { title: "Academics", link: "/academics" }, { title: "Admissions", link: "/admissions" },
        { title: "Gallery", link: "/gallery" }, { title: "Testimonials", link: "/testimonials" }, { title: "News & Events", link: "/news" },
      ],
      portalsHeading: "Portals", portalLinks: [
        { title: "Apply Online", link: "/apply" }, { title: "Parent Portal", link: "portal" }, { title: "Student Portal", link: "portal" },
        { title: "Staff Portal", link: "portal" }, { title: "Contact Us", link: "/contact" },
      ],
      contactHeading: "Contact", addressLabel: "Address", phoneLabel: "Phone", emailLabel: "Email", hoursLabel: "Office hours", copyrightSuffix: "All rights reserved.",
    },
  }),
  ...commonPages({ shortName: "Unicorn Cosmopolitan", name: "Unicorn Cosmopolitan College" }),
};

export const SITE_DEFAULTS: SiteBlocks = { PRIMARY: PRIMARY_DEFAULTS, SECONDARY: SECONDARY_DEFAULTS };

// ---- validation -----------------------------------------------------------

const MAX_TEXT = 300;
const MAX_AREA = 5000;
const MAX_LIST_ITEMS = 80;

function randomId(): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c?.randomUUID) return c.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Only site-relative paths (not protocol-relative) and https URLs. */
export function safeImageUrl(v: unknown): string {
  const s = typeof v === "string" ? v.trim() : "";
  if (!s) return "";
  if (s.startsWith("/") && !s.startsWith("//")) return s.slice(0, 1000);
  if (/^https:\/\/[^\s"'<>]+$/i.test(s)) return s.slice(0, 1000);
  return "";
}

/** Site paths, anchors, http(s), mailto:, tel:, or the word "portal". Never javascript: or data:. */
export function safeLink(v: unknown): string {
  const s = typeof v === "string" ? v.trim() : "";
  if (!s) return "";
  if (s.toLowerCase() === "portal") return "portal";
  if ((s.startsWith("/") && !s.startsWith("//")) || s.startsWith("#")) return s.slice(0, 500);
  if (/^(https?:\/\/|mailto:|tel:)[^\s"'<>]+$/i.test(s)) return s.slice(0, 500);
  return "";
}

function cleanValue(def: BlockFieldDef, v: unknown): BlockValue {
  switch (def.type) {
    case "text":
      return typeof v === "string" ? v.slice(0, MAX_TEXT) : "";
    case "area":
      return typeof v === "string" ? v.replace(/\r\n/g, "\n").slice(0, MAX_AREA) : "";
    case "image":
      return safeImageUrl(v);
    case "link":
      return safeLink(v);
    case "select":
      return typeof v === "string" && def.options?.includes(v) ? v : (def.options?.[0] ?? "");
    case "toggle":
      return v === "off" || v === false ? "off" : "on";
    case "list": {
      const raw = Array.isArray(v) ? v : typeof v === "string" ? v.split("\n") : [];
      return raw
        .map((x) => (typeof x === "string" ? x.trim().slice(0, MAX_TEXT) : ""))
        .filter(Boolean)
        .slice(0, MAX_LIST_ITEMS);
    }
    case "cards": {
      const rows = Array.isArray(v) ? v : [];
      return rows.slice(0, def.maxCards ?? 40).map((row) => {
        const src = row && typeof row === "object" ? (row as Record<string, unknown>) : {};
        const id = typeof src.id === "string" && /^[\w-]{1,64}$/.test(src.id) ? src.id : randomId();
        const card: BlockCard = { id };
        for (const cf of def.cardFields ?? []) card[cf.key] = cleanValue(cf, src[cf.key]) as string | string[];
        return card;
      });
    }
  }
}

/** One section: known fields only, right shapes; a missing field falls back to its default. */
export function sanitizeSection(raw: unknown, def: BlockSectionDef, fallback: BlockSection | undefined): BlockSection {
  const src = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  if (!src) return fallback ?? { hidden: false, values: {} };
  const inValues = src.values && typeof src.values === "object" ? (src.values as Record<string, unknown>) : {};
  const values: Record<string, BlockValue> = {};
  for (const f of def.fields) {
    values[f.key] = f.key in inValues ? cleanValue(f, inValues[f.key]) : (fallback?.values[f.key] ?? cleanValue(f, undefined));
  }
  return { hidden: def.fixed ? false : src.hidden === true, values };
}

/** Complete, validated content for both schools from whatever is stored. */
export function normalizeSiteBlocks(value: unknown): SiteBlocks {
  const saved = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const out = {} as SiteBlocks;
  for (const brand of SITE_BRANDS) {
    const brandSaved = saved[brand] && typeof saved[brand] === "object" ? (saved[brand] as Record<string, unknown>) : {};
    const brandOut: BrandBlocks = {};
    for (const page of SITE_SCHEMA[brand]) {
      const pageSaved = brandSaved[page.slug] && typeof brandSaved[page.slug] === "object" ? (brandSaved[page.slug] as Record<string, unknown>) : {};
      const pageOut: Record<string, BlockSection> = {};
      for (const section of page.sections) {
        pageOut[section.id] = sanitizeSection(pageSaved[section.id], section, SITE_DEFAULTS[brand][page.slug]?.[section.id]);
      }
      brandOut[page.slug] = pageOut;
    }
    out[brand] = brandOut;
  }
  return out;
}

// ---- reading helpers (used by the website) --------------------------------

export function blockText(section: BlockSection | null | undefined, key: string): string {
  const v = section?.values[key];
  return typeof v === "string" ? v : "";
}

export function blockList(section: BlockSection | null | undefined, key: string): string[] {
  const v = section?.values[key];
  return Array.isArray(v) && v.every((x) => typeof x === "string") ? (v as string[]) : [];
}

export function blockCards(section: BlockSection | null | undefined, key: string): BlockCard[] {
  const v = section?.values[key];
  return Array.isArray(v) && v.every((x) => x && typeof x === "object") ? (v as BlockCard[]) : [];
}

export function cardText(card: BlockCard, key: string): string {
  const v = card[key];
  return typeof v === "string" ? v : "";
}

export function cardList(card: BlockCard, key: string): string[] {
  const v = card[key];
  return Array.isArray(v) ? v : [];
}

/** Split an "area" value into paragraphs on blank lines. */
export function paragraphs(v: string): string[] {
  return v
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}
