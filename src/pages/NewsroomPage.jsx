// /despre-noi and /politica-editoriala: text written in Sanity Studio as an
// undated post (like the cookies page). Not found until that post exists.
// Titles and slugs: src/newsroom.mjs, shared with the edge function.
import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import BlockContent from '@sanity/block-content-to-react';
import Client from '../components/Client';
import NotFound from './NotFound';
import { NEWSROOM_PAGES, PAGE_QUERY, SITE } from '../newsroom.mjs';

export const textSerializers = {
    list: (props) => <ul style={{ marginLeft: '1em' }}>{props.children}</ul>,
    listItem: (props) => (
        <li style={{ listStyleType: 'initial', marginTop: '0.5em', marginBottom: '0.5em' }}>{props.children}</li>
    ),
    marks: {
        strong: (props) => <strong>{props.children}</strong>,
        link: (props) => {
            const href = props.mark.href || '';
            const external = /^https?:\/\//.test(href) && !href.startsWith(SITE);
            return external
                ? <a href={href} target='_blank' rel='noopener noreferrer'>{props.children}</a>
                : <a href={href}>{props.children}</a>;
        },
    },
};

const NewsroomPage = () => {
    const { pathname } = useLocation();
    const path = pathname.replace(/\/+$/, '');
    const page = NEWSROOM_PAGES[path];
    const [doc, setDoc] = useState(undefined); // undefined: loading, null: not in Sanity
    const [error, setError] = useState(false);

    useEffect(() => {
        let current = true;
        setDoc(undefined);
        Client.fetch(PAGE_QUERY, { slug: page.slug })
            .then((res) => { if (current) setDoc(res || null); })
            .catch(() => { if (current) setError(true); });
        return () => { current = false; };
    }, [page.slug]);

    if (doc === null) return <NotFound />;

    return (
        <main className='container section'>
            <Helmet>
                <title>{page.title}</title>
                <meta name="description" content={page.description} />
                <link rel="canonical" href={SITE + path} />
            </Helmet>
            <span><Link to='/'>Știri de Sibiu</Link> › {page.crumb}</span>
            {error && <p>Nu am putut aduce pagina. Încearcă din nou mai târziu.</p>}
            {!error && doc === undefined && <h4 className='center'>Aduc conținutul...</h4>}
            {doc && (
                <article className='row section'>
                    <div className='col s12 m10 l8 article-body'>
                        <h1 className='title-h3'>{doc.title}</h1>
                        <BlockContent blocks={doc.body} serializers={textSerializers} />
                    </div>
                </article>
            )}
        </main>
    );
};

export default NewsroomPage;
