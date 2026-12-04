import React, { useEffect, useState } from 'react';
import { THEME_PREFS, getThemePref, setThemePref, applyTheme, onSystemThemeChange } from '../theme';

// Cycles auto -> light -> dark -> auto. The icon shows the current choice;
// "auto" follows the phone / computer setting.
const MODES = {
    auto: { icon: 'brightness_auto', label: 'Temă: automată (după sistem)' },
    light: { icon: 'light_mode', label: 'Temă: luminoasă' },
    dark: { icon: 'dark_mode', label: 'Temă: întunecată' },
};

const ThemeToggle = () => {
    const [pref, setPref] = useState(getThemePref);

    // In auto mode, follow the system setting live.
    useEffect(() => {
        if (pref !== 'auto') return undefined;
        return onSystemThemeChange(() => applyTheme('auto'));
    }, [pref]);

    const next = THEME_PREFS[(THEME_PREFS.indexOf(pref) + 1) % THEME_PREFS.length];
    const { icon, label } = MODES[pref];

    return (
        <button
            type='button'
            className='theme-toggle grey-text text-darken-2'
            onClick={() => { setThemePref(next); setPref(next); }}
            aria-label={`${label}. Schimbă în: ${MODES[next].label.replace('Temă: ', '')}`}
            title={label}
        >
            <i className='material-icons' aria-hidden='true'>{icon}</i>
        </button>
    );
};

export default ThemeToggle;
