/** Colours and helpers shared by the chat screens. */
import { getLanguage } from '../i18n';

export const chatC = {
  bg: '#050e1f', surface: '#0a1628', card: '#0d1f3c', border: '#12305a', accent: '#00d4aa',
  blue: '#4fc3f7', amber: '#ffb74d', red: '#ef5350', text: '#ddeeff', sub: '#6a9fc0', dim: '#2a4a6a',
};

const pad = n => String(n).padStart(2, '0');

/** "14:05" today, otherwise a short date in the app's language. */
export function timeLabel(iso) {
  if (!iso) return '';
  const d = new Date(iso), now = new Date();
  if (d.toDateString() === now.toDateString()) return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  try { return d.toLocaleDateString(getLanguage() === 'tl' ? 'fil' : getLanguage(), { day: 'numeric', month: 'short' }); }
  catch { return `${d.getDate()}/${d.getMonth() + 1}`; }
}
