/**
 * The site's entry: the stylesheet, the shell, and what runs at load (the language, the theme, and the service worker
 * when Save in browser is on, kit/share/offline.ts).
 */
import './styles.css';
import { initLanguage } from './kit/core/i18n.ts';
import { initTheme } from './kit/ui/theme.ts';
import { offlineAtLoad } from './kit/share/offline.ts';
import { drawsMaps } from './kit/draw/maps.ts';
import './kit/core/shell.ts';

// Draws the maps in pictures with MapLibre, fetched with the first one (apps/trip/picture.ts). It is registered here
// because the kit does not import an app, and so that the API's files do not include it.
drawsMaps((box) => import('./apps/trip/picture.ts').then((m) => m.drawMap(box)));

initTheme();
void initLanguage();
if (document.readyState === 'complete') void offlineAtLoad();
else window.addEventListener('load', () => void offlineAtLoad(), { once: true });
