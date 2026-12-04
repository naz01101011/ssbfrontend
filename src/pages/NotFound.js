import React from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';

// Any URL the app has no page for. The server answers these with status 404
// too (public/_redirects), so search engines drop them instead of indexing an
// empty page.
const NotFound = () => (
    <main className='container section'>
        <Helmet>
            <title>Pagină negăsită – Știri de Sibiu</title>
            <meta name="robots" content="noindex" />
        </Helmet>
        <h1 className='title-h3'>Pagina nu a fost găsită</h1>
        <p>Adresa nu există sau a fost mutată.</p>
        <p><Link to='/'>Înapoi la prima pagină</Link> · <Link to='/stiri'>Arhiva de știri</Link></p>
    </main>
);

export default NotFound;
