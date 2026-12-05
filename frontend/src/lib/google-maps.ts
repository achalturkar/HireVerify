export function googleMapsHref(value: string) {
  try {
    const url = new URL(value.trim());
    const hostname = url.hostname.toLowerCase();
    const isGoogleMapsUrl =
      hostname === 'maps.app.goo.gl' ||
      (hostname === 'goo.gl' && url.pathname.startsWith('/maps')) ||
      hostname === 'maps.google.com' ||
      (['google.com', 'www.google.com'].includes(hostname) && url.pathname.startsWith('/maps'));
    return url.protocol === 'https:' && isGoogleMapsUrl ? url.href : '';
  } catch {
    return '';
  }
}

