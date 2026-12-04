// Read-only access to Sanity's query API through its CDN, with the same
// `Client.fetch(query, params)` the app always used. The full @sanity/client
// (with rxjs, eventsource, …) is ~350 KB of source for features the site
// never uses (writes, listeners, uploads); the edge function queries the same
// endpoint the same way (netlify/edge-functions/lib/meta.ts).
export const SANITY = { projectId: 'w58sh5v7', dataset: 'production', apiVersion: '2024-01-01' };

const API = `https://${SANITY.projectId}.apicdn.sanity.io/v${SANITY.apiVersion}/data/query/${SANITY.dataset}`;

// GROQ parameters go in the URL as $name=<JSON>
export const queryUrl = (query, params = {}) => {
    const url = new URL(API);
    url.searchParams.set('query', query);
    for (const [k, v] of Object.entries(params)) url.searchParams.set('$' + k, JSON.stringify(v));
    return url.toString();
};

const Client = {
    fetch: async (query, params) => {
        const res = await fetch(queryUrl(query, params));
        if (!res.ok) throw new Error(`Sanity responded ${res.status}`);
        return (await res.json()).result;
    },
};

export default Client;
