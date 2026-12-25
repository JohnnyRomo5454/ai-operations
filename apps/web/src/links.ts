/** A link that ends in "?work" hides the contact: freelance sites do not allow it before a contract. */
export const NO_CONTACT = typeof location !== 'undefined' && new URLSearchParams(location.search).has('work');
export const HOME = `../${NO_CONTACT ? '?work' : ''}`;
export const WHATSAPP = (text: string): string => `https://wa.me/593983322890?text=${encodeURIComponent(text)}`;
