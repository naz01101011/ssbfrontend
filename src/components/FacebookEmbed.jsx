import React, { useEffect, useRef, useState } from 'react';

// facebook.com/reel/<id>, /reels/<id>, /<page>/videos/<id>, /watch/[live/]?[...&]v=<id>,
// /share/r/<code>, /share/v/<code>, and fb.watch/<code>.
// Keep in sync with schemas/objects/fbvideo.js in ssbstudio.
const FB_VIDEO_URL = /^https:\/\/((www|m|web)\.)?(facebook\.com\/(reels?\/|watch\/?(live\/)?\?([^#]*&)?v=|share\/[rv]\/|[^/?#]+\/videos\/|video\.php\?)|fb\.watch\/)\S+$/i;

export const isFacebookVideoUrl = (url) => FB_VIDEO_URL.test((url || '').trim());

const SDK_SRC = 'https://connect.facebook.net/ro_RO/sdk.js#xfbml=0&version=v21.0';
const PORTRAIT_MAX_WIDTH = 360; // px; vertical videos are rendered at most this wide
const MIN_WIDTH = 220;          // Facebook's minimum for the video plugin

// sdk.js is only a loader: it injects the real SDK bundle, which then replaces
// window.FB. So we wait for fbAsyncInit (called once the real SDK is ready)
// rather than the script's onload, and always use the current window.FB.
let sdkPromise = null;
const loadSdk = () => {
    if (!sdkPromise) {
        sdkPromise = new Promise((resolve, reject) => {
            if (!document.getElementById('fb-root')) {
                const root = document.createElement('div');
                root.id = 'fb-root';
                document.body.prepend(root);
            }
            const previousInit = window.fbAsyncInit;
            window.fbAsyncInit = () => {
                if (typeof previousInit === 'function') previousInit();
                resolve();
            };
            const script = document.createElement('script');
            script.src = SDK_SRC;
            script.async = true;
            script.crossOrigin = 'anonymous';
            const fail = (why) => { sdkPromise = null; reject(new Error(why)); };
            script.onerror = () => fail('Facebook SDK blocked');
            setTimeout(() => { if (!(window.FB && window.FB.XFBML)) fail('Facebook SDK timed out'); }, 10000);
            document.body.appendChild(script);
        });
    }
    return sdkPromise;
};
const fb = () => window.FB;

// Facebook's embedded video player (via the JS SDK). /reel/ URLs can be landscape
// or portrait - Facebook files all page videos under /reel/ now - so the URL can't
// tell us the shape. The SDK sizes the player to the actual video; if it turns out
// to be portrait we re-render it narrower so it doesn't fill a whole screen height.
// (react-player, used before, doesn't recognise /reel/ links at all.)
//
// Facebook resizes the player in steps (e.g. 220x1000, 575x124, 575x391, then the
// real size), and players outside the viewport may only finish once scrolled to.
// So the player is always visible but absolutely positioned inside a box that
// starts at 16:9 and clips it; the box only takes the player's height once that
// size has held for a moment and looks like a real video.
const SETTLE_MS = 600;

const FacebookEmbed = ({ url }) => {
    const href = (url || '').trim();
    const valid = isFacebookVideoUrl(href);
    const boxRef = useRef(null);
    const [failed, setFailed] = useState(false);
    const [height, setHeight] = useState(null); // settled player height, px

    useEffect(() => {
        const box = boxRef.current;
        if (!valid || !box) return undefined;
        let cancelled = false;
        let narrowed = false;
        let observer = null;
        let settleTimer = null;
        setFailed(false);
        setHeight(null);

        const settle = () => {
            const frame = box.querySelector('iframe');
            if (cancelled || !frame) return;
            const w = frame.offsetWidth;
            const h = frame.offsetHeight;
            if (h < w * 0.4) return; // a strip much wider than any video: still in between
            if (!narrowed && w > PORTRAIT_MAX_WIDTH && h > w * 1.2) {
                narrowed = true; // portrait video: render it again, narrower
                render(PORTRAIT_MAX_WIDTH);
                return;
            }
            setHeight(h);
        };

        const render = (width) => {
            if (observer) observer.disconnect();
            clearTimeout(settleTimer);
            // a fresh wrapper each time: the SDK won't re-parse a container it has seen
            box.innerHTML = '';
            const wrapper = document.createElement('div');
            wrapper.className = 'fb-embed__player';
            const player = document.createElement('div');
            player.className = 'fb-video';
            player.setAttribute('data-href', href);
            player.setAttribute('data-width', String(width));
            player.setAttribute('data-show-text', 'false');
            player.setAttribute('data-allowfullscreen', 'true');
            wrapper.appendChild(player);
            box.appendChild(wrapper);
            if (typeof ResizeObserver !== 'undefined') {
                observer = new ResizeObserver(() => {
                    clearTimeout(settleTimer);
                    settleTimer = setTimeout(settle, SETTLE_MS);
                });
                observer.observe(wrapper);
            }
            fb().XFBML.parse(wrapper);
        };

        loadSdk()
            .then(() => {
                if (cancelled) return;
                render(Math.max(MIN_WIDTH, Math.floor(box.clientWidth)));
            })
            .catch(() => { if (!cancelled) setFailed(true); });

        return () => {
            cancelled = true;
            if (observer) observer.disconnect();
            clearTimeout(settleTimer);
            box.innerHTML = '';
        };
    }, [href, valid]);

    if (!valid) return null;

    return (
        <figure className='fb-embed'>
            {!failed && (
                <div
                    className={'fb-embed__frame' + (height ? ' fb-embed__frame--sized' : '')}
                    style={height ? { height } : undefined}
                    ref={boxRef}
                />
            )}
            <figcaption>
                <a href={href} target='_blank' rel='noopener noreferrer'>Vezi pe Facebook ↗</a>
            </figcaption>
        </figure>
    );
};

export default FacebookEmbed;
