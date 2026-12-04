import React, { useEffect, useState } from 'react';
import { getArticle } from '../data/articles';
import ArchiveBody from '../components/ArchiveBody';
//import SerializeText from '../serializers/SerializeText'
import SerializeDate from '../serializers/SerializeDate'
import urlFor from '../components/ImgBuilder'
import SideBar from '../components/SideBar';
import BlockContent from '@sanity/block-content-to-react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import getYouTubeId from 'get-youtube-id';
import YouTube from 'react-youtube';
import FacebookEmbed, { isFacebookVideoUrl } from '../components/FacebookEmbed';
import AdsLeaderboard from '../components/AdsLeaderboard';
import { pageTitle, removeEdgeMeta } from '../edgeMeta';
import { dayOf, dayPathOf, formatDay } from '../archiveDates.mjs';

const Article = (props) => {
    const [hasError, setHasError] = useState(false);
    const [body, setBody] = useState('');
    const [excerpt, setExcerpt] = useState('');
    //const [id, setId] = useState('');
    const [title, setTitle] = useState('');
    const [date, setDate] = useState('');
    const [publishedAt, setPublishedAt] = useState(null);
    const [cat, setCat] = useState('');
    const [img, setImg] = useState(null);
    const [articleUrl, setArticleUrl] = useState('');
    const [source, setSource] = useState('sanity'); // 'sanity' | 'archive' (MariaDB)
    const [bodyHtml, setBodyHtml] = useState('');
    const [loaded, setLoaded] = useState(false);
    const [error, setError] = useState('');
    const [notFound, setNotFound] = useState(false);

    useEffect(() => {

        const fetchData = () => {
            let slug = props.match.params.article_slug

            // Sanity first, then the archive (src/data/articles.js)
            getArticle(slug)
                .then(a => {
                    if (!a) {
                        setNotFound(true)
                        return
                    }
                    setSource(a.source)
                    setTitle(a.title)
                    if (a.source === 'archive') {
                        setBodyHtml(a.bodyHtml)
                        setExcerpt(a.description || '')
                        setImg(a.mainImage) // { url, width, height, alt }
                    } else {
                        setBody(a.body)
                        setExcerpt(a.excerpt?.[0]?.children?.[0]?.text || '')
                        setImg(a.mainImage)
                    }
                    setDate(SerializeDate(a.publishedAt))
                    setPublishedAt(a.publishedAt || null)
                    setCat(a.categ)
                    setArticleUrl("https://www.stiridesibiu.ro/stiri/" + encodeURIComponent(slug))
                    setLoaded(true);
                })
                .catch(err => {
                    setHasError(true);
                    setError(String(err))
                })
        };

        fetchData();
    }, [props.match.params.article_slug]);

    const serializers = {
        types: {
            mainImage: props => (
                <div style={{ maxWidth: 'max-content', marginLeft: 'auto', marginRight: 'auto' }}>
                    <img className='responsive-img' loading='lazy' src={urlFor(props.node).height(450).fit('crop').crop('focalpoint').quality(60).url()} alt={props.node.alt} key={Math.random()} />
                    <span className='info grey lighten-4 text-darken-1' style={{ display: 'block' }}>{props.node.caption}</span>
                </div>
            ),
            youtube: ({ node }) => {
                const { url } = node
                const id = getYouTubeId(url)
                return (<YouTube videoId={id} />)
            },
            fbvideo: ({ node }) => {
                const url = (node.url || '').trim()
                // a few older fbvideo blocks hold YouTube links (react-player used to play them)
                if (/^https?:\/\/(www\.|m\.)?(youtube\.com|youtu\.be)\//i.test(url)) {
                    const id = getYouTubeId(url)
                    return id ? (<YouTube videoId={id} />) : null
                }
                return (<FacebookEmbed url={url} />)
            },
            // A paragraph that is nothing but a Facebook video/reel link becomes an embed,
            // so editors can simply paste the link into the text.
            block: (props) => {
                const { node } = props
                if ((node.style || 'normal') === 'normal' && !node.listItem) {
                    const text = (node.children || []).map(c => c.text || '').join('').trim()
                    if (isFacebookVideoUrl(text)) return (<FacebookEmbed url={text} />)
                }
                return BlockContent.defaultSerializers.types.block(props)
            }
        },
        marks: {
            strong: props => (
                <span style={{ fontWeight: 'bold' }}>{props.children}</span>
            ),
            link: props => (
                <a href={props.mark.href} rel="dofollow">{props.children}</a>
            )
        }

    }

    // archive images are served as stored (no Sanity image pipeline); the main
    // image is cropped to the same 2:1 frame by CSS
    const isArchive = source === 'archive';
    // link previews use the archive's 1200x630 JPEG copy when it has one
    const ogImage = !img ? '' : isArchive ? (img.ogUrl || img.url) : urlFor(img).width(900).height(450).fit('crop').crop('focalpoint').quality(60).url();
    const ogSize = !img ? null : isArchive ? (img.ogUrl ? [img.ogWidth, img.ogHeight] : [img.width, img.height]) : [900, 450];

    // our own tags are rendered once the article (or its absence) is known
    useEffect(() => {
        if (loaded || notFound) removeEdgeMeta();
    }, [loaded, notFound]);

    if (notFound) {
        return (
            <main className='container section'>
                <Helmet>
                    <title>Articol negăsit</title>
                    <meta name="robots" content="noindex" />
                </Helmet>
                <h1 className='title-h3'>Articolul nu a fost găsit</h1>
                <p><Link to='/'>Înapoi la prima pagină</Link></p>
            </main>
        )
    }

    if (hasError) {
        return (
            <div className='container section'>
                <h3>Error!</h3>
                <p>{error}</p>
            </div>
        )
    } else {
        return (
            <main className='container section'>

                {loaded && (
                    <Helmet>
                        <title>{pageTitle(title)}</title>
                        <meta name="description" content={excerpt} />
                        <link rel="canonical" href={articleUrl} />

                        <meta property="og:type" content="article" />
                        <meta property="og:url" content={articleUrl} />
                        <meta property="og:title" content={title} />
                        <meta property="og:image" content={ogImage} />
                        <meta property="og:description" content={excerpt} />
                        {ogSize && <meta property="og:image:width" content={String(ogSize[0])} />}
                        {ogSize && <meta property="og:image:height" content={String(ogSize[1])} />}
                        <meta name="twitter:card" content={img ? 'summary_large_image' : 'summary'} />
                    </Helmet>
                )}

                {loaded ? (
                    <div>
                        <span>
                            <Link to='/'>Știri de Sibiu</Link> › <Link to='/arhiva'>Arhivă</Link>
                            {publishedAt && <> › <Link to={dayPathOf(publishedAt)}>{formatDay(dayOf(publishedAt))}</Link></>}
                        </span>
                        <h1 className='title-h3'>{title}</h1>

                        <div className='row section'>
                            <div className='col s12 m8'>
                                {img && isArchive ? (
                                    <img className='responsive-img archive-main-image' width={900} height={450} fetchPriority='high' src={img.url} alt={img.alt || title} />
                                ) : img ? (
                                    <img className='responsive-img' width={900} height={450} fetchPriority='high' src={urlFor(img).width(900).height(450).fit('crop').crop('focalpoint').quality(60).url()} alt={img.alt || title} />
                                ) : (
                                    <span className='info grey lighten-4  grey-text text-darken-2'>Articol fără imagine</span>
                                )}


                                <span className='info grey lighten-4  deep-orange-text text-darken-1'>{publishedAt ? <Link className='deep-orange-text text-darken-1' to={dayPathOf(publishedAt)} title='Alte știri din aceeași zi'>{date}</Link> : date} <span className='deep-orange darken-1'>{cat}</span></span>

                                <AdsLeaderboard position='mid-leaderboard' googleads='true'/>

                                <div className='article-body'>
                                    {isArchive ? (
                                        <ArchiveBody html={bodyHtml} />
                                    ) : (
                                        <BlockContent blocks={body} serializers={serializers} />
                                    )}
                                </div>
                            </div>
                            <div className='col s12 m4'>
                                <SideBar />
                            </div>
                        </div>
                    </div>
                ) : <h3>Aduc Stirea...</h3>}

            </main>
        )
    }
}

export default Article;
