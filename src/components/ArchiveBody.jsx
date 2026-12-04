import React from 'react';
import FacebookEmbed from './FacebookEmbed';

// Body of an archive (MariaDB) article. The HTML comes from our own converter
// (ssbarchive/mariadb-import/sanity_to_mariadb.py): text escaped, links limited
// to http(s)/mailto/tel/site paths, images pointing at the image storage.
// Facebook videos are stored as
//   <figure class="embed embed-facebook" data-url="..."><a ...>...</a></figure>
// and get the site's own player here, like Sanity articles.
const FB_FIGURE = /<figure class="embed embed-facebook" data-url="([^"]*)">[\s\S]*?<\/figure>/g;

const decode = (s) =>
  s.replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

export const splitBody = (html) => {
  const parts = [];
  let last = 0;
  for (const m of (html || '').matchAll(FB_FIGURE)) {
    if (m.index > last) parts.push({ html: html.slice(last, m.index) });
    parts.push({ facebook: decode(m[1]) });
    last = m.index + m[0].length;
  }
  if (last < (html || '').length) parts.push({ html: html.slice(last) });
  return parts;
};

const ArchiveBody = ({ html }) => (
  <div className='archive-body'>
    {splitBody(html).map((p, i) =>
      p.facebook ? (
        <FacebookEmbed key={i} url={p.facebook} />
      ) : (
        <div key={i} dangerouslySetInnerHTML={{ __html: p.html }} />
      )
    )}
  </div>
);

export default ArchiveBody;
