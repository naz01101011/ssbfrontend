// The browsable archive: /arhiva (years and months), /arhiva/YYYY/MM (a month,
// day by day) and /arhiva/YYYY/MM/DD (one day). Every page has its own URL and
// links to its neighbours, so all articles can be reached by following links.
// URLs, ranges and titles: src/archiveDates.mjs, shared with the edge function
// that gives crawlers the same page (netlify/edge-functions/page-meta.ts).
import React, { useEffect, useState } from 'react';
import { Link, useHistory, useLocation } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import Calendar from 'react-calendar';
import 'react-calendar/dist/Calendar.css';
import { getArticlesBetween } from '../data/articles';
import NewsList from '../components/NewsList';
import SideBar from '../components/SideBar';
import NotFound from './NotFound';
import {
    FIRST_YEAR, archivePageMeta, archiveYears, dayPath, formatDay, formatMonth, groupByDay, neighbours, parseArchivePath, pathOf, rangeOf,
} from '../archiveDates.mjs';

const label = (p) => (p.kind === 'day' ? formatDay(p) : formatMonth(p));

const Neighbours = ({ page }) => {
    const { prev, next } = neighbours(page);
    return (
        <p className='archive-nav'>
            {prev && <Link rel='prev' to={pathOf(prev)}>← {label(prev)}</Link>}
            {prev && next && ' · '}
            {next && <Link rel='next' to={pathOf(next)}>{label(next)} →</Link>}
        </p>
    );
};

// Picking a day opens its page. react-calendar hands back local midnight of
// the day that was clicked, so its local date is the one the reader chose.
// `month` ({ y, m }) is the month it opens on when no day is selected.
export const ArchiveCalendar = ({ value, month }) => {
    const history = useHistory();
    const opensOn = value || (month ? new Date(month.y, month.m - 1, 1) : new Date());
    return (
        <Calendar
            key={opensOn.toDateString()}
            defaultActiveStartDate={new Date(opensOn.getFullYear(), opensOn.getMonth(), 1)}
            onChange={(date) => history.push(dayPath({ y: date.getFullYear(), m: date.getMonth() + 1, d: date.getDate() }))}
            value={value}
            minDate={new Date(FIRST_YEAR, 0, 1)}
            maxDate={new Date()}
            calendarType='ISO 8601'
            locale='ro-RO'
        />
    );
};

const YearsAndMonths = () => (
    <div className='archive-years'>
        {archiveYears().map(({ y, months }) => (
            <section key={y}>
                <h2 className='title-h5'>{y}</h2>
                <p>
                    {months.map((m, i) => (
                        <React.Fragment key={m.m}>
                            {i > 0 && ' · '}
                            <Link to={pathOf({ kind: 'month', ...m })}>{formatMonth(m).split(' ')[0]}</Link>
                        </React.Fragment>
                    ))}
                </p>
            </section>
        ))}
    </div>
);

const MonthList = ({ articles }) =>
    groupByDay(articles).map(({ day, articles: list }) => (
        <section key={dayPath(day)}>
            <h2 className='title-h5'><Link to={dayPath(day)}>{formatDay(day)}</Link></h2>
            <ul className='archive-month-list'>
                {list.map((a) => (
                    <li key={a._id}><Link to={'/stiri/' + a.slug}>{a.title}</Link></li>
                ))}
            </ul>
        </section>
    ));

const Arhiva = () => {
    const { pathname } = useLocation();
    const page = parseArchivePath(pathname);
    const key = page ? pathOf(page) : '';

    const [articles, setArticles] = useState([]);
    const [loadedFor, setLoadedFor] = useState(null);
    const [error, setError] = useState(null);

    useEffect(() => {
        const p = parseArchivePath(key);
        if (!p || p.kind === 'index') return;
        let current = true;
        const { start, end } = rangeOf(p);
        setError(null);
        getArticlesBetween(start, end)
            .then((list) => { if (current) { setArticles(list); setLoadedFor(key); } })
            .catch((err) => { if (current) setError(String(err)); });
        return () => { current = false; };
    }, [key]);

    if (!page) return <NotFound />;

    const meta = archivePageMeta(page);
    const loaded = page.kind === 'index' || loadedFor === key;
    const empty = loaded && page.kind !== 'index' && articles.length === 0;

    return (
        <main className='container section'>
            <Helmet>
                <title>{meta.title}</title>
                <meta name="description" content={meta.description} />
                <link rel="canonical" href={meta.canonical} />
                {empty && <meta name="robots" content="noindex" />}
            </Helmet>
            <span>
                <Link to='/'>Știri de Sibiu</Link> › {page.kind === 'index' ? 'Arhivă' : <Link to='/arhiva'>Arhivă</Link>}
                {page.kind === 'day' && <> › <Link to={pathOf({ kind: 'month', y: page.y, m: page.m })}>{formatMonth(page)}</Link></>}
            </span>
            <div className='row section'>
                <div className='col s12 m8'>
                    <h1 className='title-h4'>{meta.heading}</h1>
                    {page.kind !== 'index' && <Neighbours page={page} />}
                    {page.kind === 'index' && <YearsAndMonths />}
                    {error && <p>Nu am putut aduce știrile. Încearcă din nou mai târziu.</p>}
                    {!error && !loaded && <h4 className='center'>Aduc din arhivă...</h4>}
                    {!error && empty && <p>Nicio știre publicată în această {page.kind === 'day' ? 'zi' : 'lună'}.</p>}
                    {!error && loaded && page.kind === 'month' && <MonthList articles={articles} />}
                    {!error && loaded && page.kind === 'day' && <NewsList list={articles} images='false' />}
                    {page.kind === 'day' && (
                        <p><Link to={pathOf({ kind: 'month', y: page.y, m: page.m })}>Toate știrile din {formatMonth(page)}</Link></p>
                    )}
                </div>
                <div className='col s12 m4'>
                    <h5>Alege o zi</h5>
                    <ArchiveCalendar
                        value={page.kind === 'day' ? new Date(page.y, page.m - 1, page.d) : null}
                        month={page.kind === 'month' ? page : null}
                    />
                    <SideBar />
                </div>
            </div>
        </main>
    );
};

export default Arhiva;
