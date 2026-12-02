export const MAX_HTML_BYTES = 2 * 1024 * 1024;
export function validateHtmlFile(file) {
  if (!file || !/\.html?$/i.test(file.name)) throw new Error('Vui lòng chọn file .html hoặc .htm.');
  if (!file.size || file.size > MAX_HTML_BYTES) throw new Error('File cần có nội dung và không lớn hơn 2 MB.');
}
export function prepareConcept(html, parser = new DOMParser()) {
  const doc = parser.parseFromString(html, 'text/html');
  // srcdoc has an opaque origin; deny relative URLs falling back to the app origin.
  doc.querySelectorAll('base').forEach(el => el.remove());
  const base = doc.createElement('base'); base.href = 'https://concept-assets.invalid/';
  doc.head.prepend(base);
  return '<!doctype html>\n' + doc.documentElement.outerHTML;
}
