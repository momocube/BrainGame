// Both player controls and the illustrated guide use the same projection-safe icons.
export function mineModeIcon(mode) {
  const paths = mode === 'flag'
    ? '<path d="M6 21V3m0 1c4-3 7 3 13 0v10c-6 3-9-3-13 0"/>'
    : '<path d="M2 12s3.8-7 10-7 10 7 10 7-3.8 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>';
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
}
