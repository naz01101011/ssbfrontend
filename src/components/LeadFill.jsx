import React, {useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import Client from './Client';

// Opening paragraphs of a post's body, shown under the chapeau on the homepage
// to fill the space next to (or under) the image.

const LEAD_QUERY = '*[_id == $id][0].body[_type == "block"][0...12]{ "t": pt::text(@) }';
const LEADS_QUERY = '*[_id in $ids]{ _id, "lead": body[_type == "block"][0...6]{ "t": pt::text(@) } }';

const normalize = (s) => (s || '').replace(/\s+/g, ' ').trim().toLowerCase();

const blocksToText = (blocks) =>
    (Array.isArray(blocks) ? blocks : [])
        .map(b => (b.children || []).map(c => c.text || '').join(''))
        .join(' ');

// Drop empty paragraphs and any that just repeat the excerpt (editors usually
// paste the chapeau as the opening paragraph too).
const leadParagraphs = (blocks, excerpt) => {
    const excerptText = normalize(blocksToText(excerpt));
    return (Array.isArray(blocks) ? blocks : [])
        .map(b => ((b && b.t) || '').trim())
        .filter(t => {
            const n = normalize(t);
            return n && !(excerptText && (n.includes(excerptText) || excerptText.includes(n)));
        });
};

// One post (the main story).
export const useLeadParagraphs = (post) => {
    const [paragraphs, setParagraphs] = useState([]);
    const id = post && post._id;
    const excerpt = post && post.excerpt;

    useEffect(() => {
        if (!id) return undefined;
        let cancelled = false;
        setParagraphs([]);
        Client.fetch(LEAD_QUERY, {id})
            .then(res => { if (!cancelled) setParagraphs(leadParagraphs(res, excerpt)); })
            .catch(() => {});
        return () => { cancelled = true; };
    }, [id, excerpt]);

    return paragraphs;
};

// Several posts in one query: returns { [postId]: paragraphs }.
export const useLeadParagraphsMap = (posts) => {
    const [map, setMap] = useState({});
    const list = useMemo(() => (Array.isArray(posts) ? posts : []), [posts]);
    const key = list.map(p => p._id).join(',');

    useEffect(() => {
        if (!key) return undefined;
        let cancelled = false;
        const excerpts = Object.fromEntries(list.map(p => [p._id, p.excerpt]));
        Client.fetch(LEADS_QUERY, {ids: key.split(',')})
            .then(res => {
                if (cancelled || !Array.isArray(res)) return;
                setMap(Object.fromEntries(res.map(r => [r._id, leadParagraphs(r.lead, excerpts[r._id])])));
            })
            .catch(() => {});
        return () => { cancelled = true; };
    }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

    return map;
};

// Fills whatever vertical space the column has left with body text, never more.
// The box is flex: 1 1 0 / min-height: 0, so it contributes nothing to the row
// height; we then snap the visible height to whole lines and fade the last one.
// Needs a flex-column parent; anywhere else it collapses to nothing.
const LeadFill = ({paragraphs}) => {
    const boxRef = useRef(null);
    const [clipHeight, setClipHeight] = useState(0);
    const items = useMemo(() => (Array.isArray(paragraphs) ? paragraphs : []), [paragraphs]);

    useLayoutEffect(() => {
        const box = boxRef.current;
        if (!box || items.length === 0) return undefined;
        const measure = () => {
            const p = box.querySelector('p');
            if (!p) return;
            const cs = window.getComputedStyle(p);
            const lineHeight = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.5;
            box.style.setProperty('--lh', lineHeight + 'px');
            const lines = Math.floor(box.clientHeight / lineHeight);
            setClipHeight(lines >= 2 ? Math.floor(lines * lineHeight) : 0);
        };
        measure();
        if (typeof ResizeObserver === 'undefined') return undefined;
        const ro = new ResizeObserver(measure);
        ro.observe(box);
        return () => ro.disconnect();
    }, [items]);

    if (items.length === 0) return null;

    return (
        <div className='main-story-fill' ref={boxRef} aria-hidden={clipHeight === 0}>
            <div className='main-story-fill-clip' style={{height: clipHeight}}>
                {items.map((t, i) => <p key={i}>{t}</p>)}
            </div>
        </div>
    );
};

export default LeadFill;
