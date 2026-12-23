// /echipa: the newsroom, from the Sanity authors ticked "Apare pe pagina
// Echipa" (name, role, photo, bio). Shared definitions: src/newsroom.mjs.
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import BlockContent from '@sanity/block-content-to-react';
import Client from '../components/Client';
import urlFor from '../components/ImgBuilder';
import { NEWSROOM_PAGES, SITE, TEAM_QUERY, teamJsonLd } from '../newsroom.mjs';
import { textSerializers } from './NewsroomPage';

const page = NEWSROOM_PAGES['/echipa'];
const photo = (image, size) => urlFor(image).width(size).height(size).fit('crop').crop('focalpoint').quality(70).url();

const Echipa = () => {
    const [team, setTeam] = useState(null);
    const [error, setError] = useState(false);

    useEffect(() => {
        Client.fetch(TEAM_QUERY)
            .then((res) => setTeam(res || []))
            .catch(() => setError(true));
    }, []);

    return (
        <main className='container section'>
            <Helmet>
                <title>{page.title}</title>
                <meta name="description" content={page.description} />
                <link rel="canonical" href={SITE + '/echipa'} />
                {team && team.length === 0 && <meta name="robots" content="noindex" />}
                {team && team.length > 0 && (
                    <script type="application/ld+json">
                        {JSON.stringify(teamJsonLd(team, (img) => photo(img, 400)))}
                    </script>
                )}
            </Helmet>
            <span><Link to='/'>Știri de Sibiu</Link> › {page.crumb}</span>
            <h1 className='title-h3'>Echipa</h1>
            <p>
                Știrile de pe acest site sunt scrise și verificate de redacția de mai jos. Ne poți scrie la{' '}
                <a href='mailto:redactie@stiridesibiu.ro'>redactie@stiridesibiu.ro</a>. Principiile după care lucrăm sunt
                în <Link to='/politica-editoriala'>politica editorială</Link>.
            </p>
            {error && <p>Nu am putut aduce lista. Încearcă din nou mai târziu.</p>}
            {!error && !team && <h4 className='center'>Aduc conținutul...</h4>}
            {team && (
                <div className='team'>
                    {team.map((m) => (
                        <section className='team-member' key={m.slug || m.name}>
                            {m.image?.asset && (
                                <img src={photo(m.image, 240)} width={120} height={120} alt={m.name} loading='lazy' />
                            )}
                            <div>
                                <h2 className='title-h5'>{m.name}</h2>
                                {m.role && <p className='team-role'>{m.role}</p>}
                                {m.bio && <BlockContent blocks={m.bio} serializers={textSerializers} />}
                            </div>
                        </section>
                    ))}
                </div>
            )}
        </main>
    );
};

export default Echipa;
