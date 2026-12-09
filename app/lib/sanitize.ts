import xss from 'xss';

const ALLOWED_TAGS: Record<string, string[]> = {
  p: [],
  br: [],
  strong: [],
  b: [],
  em: [],
  i: [],
  u: [],
  s: [],
  blockquote: [],
  code: [],
  pre: [],
  h1: [],
  h2: [],
  h3: [],
  h4: [],
  ul: [],
  ol: [],
  li: [],
  hr: [],
  a: ['href', 'title', 'target', 'rel'],
  img: ['src', 'alt', 'title'],
  span: ['class'],
};

/**
 * Sanitize untrusted/rich-text HTML (e.g. TipTap product/blog content) before dangerouslySetInnerHTML.
 */
export function sanitizeHtml(html: string | null | undefined): string {
  if (!html) return '';
  return xss(html, {
    whiteList: ALLOWED_TAGS,
    stripIgnoreTag: true,
    stripIgnoreTagBody: ['script', 'style', 'iframe', 'object', 'embed'],
    onTagAttr(tag, name, value) {
      if ((tag === 'a' && name === 'href') || (tag === 'img' && name === 'src')) {
        const trimmed = value.trim().toLowerCase();
        if (trimmed.startsWith('javascript:') || trimmed.startsWith('data:text/html')) {
          return '';
        }
      }
      if (tag === 'a' && name === 'target' && value === '_blank') {
        return 'target="_blank" rel="noopener noreferrer"';
      }
      return undefined;
    },
  });
}
