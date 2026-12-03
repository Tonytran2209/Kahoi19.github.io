export const MAX_HTML_BYTES = 2 * 1024 * 1024;
export function validateHtmlFile(file) {
  if (!file || !/\.html?$/i.test(file.name)) throw new Error('Please choose an .html or .htm file.');
  if (!file.size || file.size > MAX_HTML_BYTES) throw new Error('The file must not be empty or larger than 2 MB.');
}
export function prepareConcept(html, parser = new DOMParser()) {
  const doc = parser.parseFromString(html, 'text/html');
  // Keep fragment links inside this srcdoc document, including links created by its scripts.
  // Other relative paths cannot resolve against about:srcdoc or fall back to the app origin.
  doc.querySelectorAll('base').forEach(el => el.remove());
  const base = doc.createElement('base'); base.href = 'about:srcdoc';
  doc.head.prepend(base);
  return '<!doctype html>\n' + doc.documentElement.outerHTML;
}
