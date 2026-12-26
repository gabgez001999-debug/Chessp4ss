// Line icons, 24x24, drawn for this game.
const P = {
  star: '<path d="M12 1.8l3.1 6.7 7.3.8-5.4 5 1.5 7.2L12 17.8l-6.5 3.7L7 14.3l-5.4-5 7.3-.8z" fill="currentColor" stroke="none"/>',
  fist: '<path d="M5 11V8.2a1.7 1.7 0 0 1 3.4 0V7a1.7 1.7 0 0 1 3.4 0v.4a1.7 1.7 0 0 1 3.4 0v1a1.6 1.6 0 0 1 3.2 0V14c0 3.6-2.4 6-6 6-3.200 0-4.900-1.200-6-3.400L4.600 14c-.6-1.200.2-2.200 1.200-2.200h5a1.700 1.700 0 0 1 0 3.400H9"/>',
  aim: '<circle cx="12" cy="12" r="6.500"/><path d="M12 2.500v6M12 15.500v6M2.500 12h6M15.500 12h6"/>',
  jump: '<path d="M6 13.500l6-6 6 6M6 19l6-6 6 6"/>', dive: '<path d="M6 10.500l6 6 6-6M6 5l6 6 6-6"/>',
  door: '<path d="M6 20V9.500L10.500 4H18v16zM6 12h12M14.500 15h1.500"/>', out: '<path d="M10 20V9l3.500-5H19v16zM10 12h9M7 15l-3-3 3-3"/>',
  reload: '<path d="M19 12a7 7 0 1 1-2.100-5M19.500 3v4.500H15"/>', next: '<path d="M4 9h13l-3.500-3.500M20 15H7l3.500 3.500"/>',
  gas: '<path d="M9 3.500h6l1.500 17h-9zM9.500 8h5M9 12h6M8.700 16h6.600"/>', brake: '<path d="M4.500 7h15v8h-15zM8.500 7v8M12 7v8M15.500 7v8M12 15v5"/>',
  left: '<path d="M14.500 5l-7 7 7 7"/>', right: '<path d="M9.500 5l7 7-7 7"/>', hand: '<circle cx="12" cy="12" r="6"/><path d="M3.500 6.500a10 10 0 0 0 0 11M20.500 6.500a10 10 0 0 1 0 11M10.500 15V9h2.200a1.800 1.800 0 0 1 0 3.600h-2.200"/>',
  horn: '<path d="M4 10v4h3l8 4V6l-8 4zM18.500 9.500a4 4 0 0 1 0 5"/>', cam: '<path d="M4 7.500h10v9H4zM14 11l6-3.500v9L14 13"/>', note: '<path d="M9 17.500V6l9-2v11.500"/><circle cx="6.800" cy="17.500" r="2.200"/><circle cx="15.800" cy="15.500" r="2.200"/>',
  rec: '<rect x="3" y="6.500" width="18" height="11" rx="3"/><circle cx="12" cy="12" r="3.100" fill="currentColor"/><path d="M9.500 6.500V4h5v2.500"/>', phone: '<rect x="7" y="2.500" width="10" height="19" rx="2.200"/><path d="M10.800 18.700h2.400"/>', film: '<path d="M3.500 5h17v14h-17zM10 9v6l5-3z"/>', lock: '<path d="M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3"/>', bin: '<path d="M5 7h14M9.500 7V4.500h5V7M7 7l1 13h8l1-13"/>', save: '<path d="M12 4v10M8 10.500l4 4 4-4M5 18.500h14"/>', play: '<path d="M8 5l11 7-11 7z" fill="currentColor"/>',
  pause: '<path d="M8 5v14M16 5v14"/>', map: '<path d="M3.500 6l5.500-2 6 2 5.500-2v14L15 20l-6-2-5.500 2zM9 4v14M15 6v14"/>', siren: '<path d="M7 18v-5a5 5 0 0 1 10 0v5M5 20.500h14M12 4.500V2.500M4.500 8L3 7M19.500 8L21 7"/>',
  pistol: '<path d="M3 7h17v4h-8l-1.500 3H8.500L7 20H3.500L5 11H3z"/>', smg: '<path d="M2.500 8H21v3h-4v2h-2.500v-2H12l-1 7H8.500l.5-7H8l-1.500 5H4l1-5H2.500z"/>', shotgun: '<path d="M1.500 9.500H22v1.800h-7V13H9.500l-1.200-1.700L5 14.500l-3.500 1z"/>', rocket: '<path d="M2 9h15l4-2v7l-4-2H2zM8 12v5h2.500v-5M13 12v3h2v-3"/>',
};
export const icon = (k, c = '') => `<svg viewBox="0 0 24 24" class="ic ${c}" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[k] || ''}</svg>`;
