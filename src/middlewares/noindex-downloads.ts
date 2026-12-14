// GPX-, PDF- en andere downloadbestanden in /uploads/ horen niet in Google:
// Search Console toonde er honderden als "Gecrawld - momenteel niet
// geïndexeerd" en "Dubbele pagina" (dec 2026). Met X-Robots-Tag: noindex
// blijven ze gewoon te downloaden, maar neemt Google ze niet op.
// Foto's laten we indexeerbaar (Google Afbeeldingen).

const DOWNLOAD_FILE = /^\/uploads\/.+\.(gpx|pdf|kml|kmz|fit|tcx|zip)$/i;

export default () => {
  return async (ctx: any, next: () => Promise<void>) => {
    await next();
    if (DOWNLOAD_FILE.test(ctx.path || '')) {
      ctx.set('X-Robots-Tag', 'noindex');
    }
  };
};
