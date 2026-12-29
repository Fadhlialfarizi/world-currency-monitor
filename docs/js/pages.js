/** The address decides the page: #overview opens a dashboard page, #IDR opens that currency, no hash opens the landing page. */
export const PAGES = ['home', 'overview', 'explorer', 'compare', 'method'];
/** An address that means nothing here keeps the page that is open. */
export function pageOf(hash, isCurrency, open = 'home') {
  const h = hash.replace(/^#/, '');
  if (!h) return 'home';
  return PAGES.includes(h) ? h : isCurrency(h.toUpperCase()) ? 'explorer' : open;
}
