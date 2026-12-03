// Colour theme. The reader's choice is 'auto' (follow the system setting),
// 'light' or 'dark', stored in localStorage "theme". The resolved theme is set
// as <html data-theme="light|dark">, which colors-dark.css keys off.
// public/index.html runs the same logic inline before first paint.

export const THEME_PREFS = ['auto', 'light', 'dark'];
const STORAGE_KEY = 'theme';
const THEME_COLOR = { light: '#000000', dark: '#292622' };
const darkQuery = () => (window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null);

export function getThemePref() {
    try {
        const v = localStorage.getItem(STORAGE_KEY);
        return THEME_PREFS.includes(v) ? v : 'auto';
    } catch (e) {
        return 'auto';
    }
}

export function resolveTheme(pref) {
    if (pref === 'light' || pref === 'dark') return pref;
    const q = darkQuery();
    return q && q.matches ? 'dark' : 'light';
}

export function applyTheme(pref) {
    const theme = resolveTheme(pref);
    document.documentElement.setAttribute('data-theme', theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', THEME_COLOR[theme]);
    return theme;
}

export function setThemePref(pref) {
    try {
        if (pref === 'auto') localStorage.removeItem(STORAGE_KEY);
        else localStorage.setItem(STORAGE_KEY, pref);
    } catch (e) { /* private mode etc.: still applies for this visit */ }
    return applyTheme(pref);
}

// Calls onChange when the system setting flips; returns an unsubscribe.
export function onSystemThemeChange(onChange) {
    const q = darkQuery();
    if (!q) return () => {};
    q.addEventListener('change', onChange);
    return () => q.removeEventListener('change', onChange);
}
