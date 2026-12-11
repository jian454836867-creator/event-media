/**
 * tools/shared/canonical-url.mjs
 *
 * Single source of truth for DOI / arXiv extraction and canonical URL normalization
 * (strips tracking query parameters while preserving content-identifying parameters).
 */

const TRACKING_QUERY_PARAMS = new Set([
  'fbclid',
  'gclid',
  'yclid',
  'dclid',
  'msclkid',
  'mc_cid',
  'mc_eid',
  'spm',
  'from',
  'isappinstalled',
  'ref',
  'ref_src',
  'ref_url',
  'share_token',
  'vd_source',
  'buvid',
  'si',
  'igshid',
  'nsukey',
  'scene',
]);

export function extractArxivId(input) {
  const s = String(input || '').trim();
  const urlMatch = s.match(
    /arxiv\.org\/(?:abs|pdf|html|e-print)\/([0-9]{4}\.[0-9]{4,5}(?:v\d+)?|[a-z-]+\/[0-9]{7}(?:v\d+)?)/i,
  );
  if (urlMatch) return urlMatch[1].replace(/\.pdf$/i, '');
  const prefixMatch = s.match(/\barxiv\s*:\s*([0-9]{4}\.[0-9]{4,5}(?:v\d+)?)/i);
  if (prefixMatch) return prefixMatch[1];
  const bareMatch = s.match(/^([0-9]{4}\.[0-9]{4,5}(?:v\d+)?)$/);
  return bareMatch ? bareMatch[1] : '';
}

export function extractDoi(input) {
  const s = String(input || '').trim();
  const m = s.match(/(10\.\d{4,9}\/[-._;()/:<>A-Z0-9]+)/i);
  if (!m) return '';
  let doi = m[1];
  while (doi.length > 0) {
    const last = doi[doi.length - 1];
    if (last === '.' || last === ',' || last === ';') {
      doi = doi.slice(0, -1);
    } else if (last === ')') {
      const opens = (doi.match(/\(/g) || []).length;
      const closes = (doi.match(/\)/g) || []).length;
      if (closes > opens) doi = doi.slice(0, -1);
      else break;
    } else {
      break;
    }
  }
  return doi;
}

export function normalizeCanonicalUrl(url) {
  const s = String(url || '').trim();
  if (!s) return '';
  const doi = extractDoi(s);
  if (doi) return `doi:${doi.toLowerCase()}`;
  const arxiv = extractArxivId(s);
  if (arxiv) return `arxiv:${arxiv.toLowerCase().replace(/v\d+$/, '')}`;
  try {
    const u = new URL(s);
    const kept = [];
    for (const [k, v] of u.searchParams.entries()) {
      const kl = k.toLowerCase();
      if (kl.startsWith('utm_') || TRACKING_QUERY_PARAMS.has(kl)) continue;
      kept.push([kl, v]);
    }
    kept.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
    const qs = kept.length > 0 ? `?${kept.map(([k, v]) => `${k}=${v}`).join('&')}` : '';
    return `${u.hostname.replace(/^www\./, '').toLowerCase()}${u.pathname.replace(/\/+$/, '')}${qs}`;
  } catch {
    return s.toLowerCase();
  }
}
