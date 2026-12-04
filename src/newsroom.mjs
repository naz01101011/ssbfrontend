// The newsroom pages: who publishes the site, who writes it and by which
// rules. Shared by the app (src/pages/NewsroomPage.jsx, src/pages/Echipa.jsx)
// and the edge function (netlify/edge-functions/page-meta.ts), so readers and
// crawlers get the same titles, text and structured data.
//
//   /despre-noi           text from Sanity: the undated post "despre-noi"
//   /politica-editoriala  text from Sanity: the undated post "politica-editoriala"
//   /echipa               the Sanity authors ticked "Apare pe pagina Echipa"
//
// The two text pages answer 404 until their post exists in Sanity.

export const SITE = 'https://www.stiridesibiu.ro';
export const ORGANIZATION_ID = `${SITE}/#organization`;

export const NEWSROOM_PAGES = {
  '/despre-noi': {
    slug: 'despre-noi',
    title: 'Despre noi – Știri de Sibiu',
    description: 'Cine suntem, ce acoperim și cine publică Știri de Sibiu.',
    crumb: 'Despre noi',
  },
  '/politica-editoriala': {
    slug: 'politica-editoriala',
    title: 'Politica editorială – Știri de Sibiu',
    description: 'Principiile după care lucrează redacția Știri de Sibiu și cum corectăm greșelile.',
    crumb: 'Politica editorială',
  },
  '/echipa': {
    title: 'Echipa – Știri de Sibiu',
    description: 'Redacția Știri de Sibiu: cine scrie știrile pe care le citești.',
    crumb: 'Echipa',
  },
};

// Undated Sanity posts that are really pages, and where each one lives. Their
// /stiri/<slug> copies redirect there (public/_redirects), and the sitemap
// lists only the page.
export const PAGE_SLUGS = {
  'politica-de-cookies': '/cookies',
  'politica-de-confidentialitate': '/confidentialitate',
  'despre-noi': '/despre-noi',
  'politica-editoriala': '/politica-editoriala',
};

const PUBLISHED = '!(_id in path("drafts.**"))';
export const PAGE_QUERY = `*[_type == "post" && slug.current == $slug && ${PUBLISHED}][0]{ title, body }`;
export const TEAM_QUERY =
  `*[_type == "author" && onTeamPage == true && defined(name) && ${PUBLISHED}] | order(name asc) { name, role, "slug": slug.current, image, bio }`;

// Plain text of Portable Text (a bio), for structured data
export const plainText = (blocks) =>
  (blocks || [])
    .map((b) => (b.children || []).map((c) => c.text || '').join(''))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

// The team as schema.org Persons working for the organization. `imageUrl`
// turns a Sanity image into a URL (it differs between app and edge).
export const teamJsonLd = (members, imageUrl = () => '') => ({
  '@context': 'https://schema.org',
  '@type': 'ProfilePage',
  url: `${SITE}/echipa`,
  name: NEWSROOM_PAGES['/echipa'].title,
  mainEntity: {
    '@type': 'ItemList',
    itemListElement: members.map((m, i) => {
      const image = m.image ? imageUrl(m.image) : '';
      const bio = plainText(m.bio);
      return {
        '@type': 'ListItem',
        position: i + 1,
        item: {
          '@type': 'Person',
          name: m.name.trim(),
          ...(m.role?.trim() && { jobTitle: m.role.trim() }),
          ...(bio && { description: bio }),
          ...(image && { image }),
          worksFor: { '@id': ORGANIZATION_ID },
        },
      };
    }),
  },
});

// Added to the organization's structured data: where its principles,
// corrections policy and masthead are (Google uses these for news sites)
export const ORGANIZATION_POLICIES = {
  publishingPrinciples: `${SITE}/politica-editoriala`,
  correctionsPolicy: `${SITE}/politica-editoriala`,
  masthead: `${SITE}/echipa`,
};
