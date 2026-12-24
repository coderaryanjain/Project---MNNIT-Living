// Drawn for this site: 24px grid, 2px strokes, square ends to go with the stencil.
const paths = {
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM15.3 15.3 21 21',
  heart: 'M12 20 4 12.2a4.9 4.9 0 0 1 7-6.9l1 1 1-1a4.9 4.9 0 0 1 7 6.9Z',
  share: 'M12 15V3M7 8l5-5 5 5M4 13v8h16v-8',
  flag: 'M5 21V4h14l-3 4.5 3 4.5H5',
  down: 'm6 9 6 6 6-6',
  left: 'M20 12H4M11 5l-7 7 7 7',
  right: 'M4 12h16M13 5l7 7-7 7',
  larger: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM15.3 15.3 21 21M10.5 7.5v6M7.5 10.5h6',
  smaller: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM15.3 15.3 21 21M7.5 10.5h6',
  close: 'M5 5l14 14M19 5 5 19',
  plus: 'M12 4v16M4 12h16',
  check: 'm4 12.5 5.5 5.5L20 6.5',
  camera: 'M3 7h5l2-3h4l2 3h5v13H3ZM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z',
  send: 'M4 20 21 12 4 4v6l9 2-9 2Z',
  dots: 'M5 11v2h2v-2ZM11 11v2h2v-2ZM17 11v2h2v-2Z',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2',
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z',
  inbox: 'M3 4h18v13h-9l-5 4v-4H3Z',
  person: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM4 21c0-4 3.5-6 8-6s8 2 8 6Z',
  shop: 'M3 4h8v8H3ZM13 4h8v5h-8ZM13 12h8v8h-8ZM3 15h8v5H3Z',
  sliders: 'M3 7h10M19 7h2M3 17h2M11 17h10M16 4v6M8 14v6',
  alert: 'M12 3 22 21H2ZM12 10v5M12 17v2',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6',
  pencil: 'M4 20v-4L16 4l4 4L8 20Z',
  print: 'M7 8V3h10v5M7 17H3V8h18v9h-4M7 13h10v8H7Z',
  again: 'M20 5v6h-6M4 19v-6h6M19 11A7.5 7.5 0 0 0 6 7M5 13a7.5 7.5 0 0 0 13 4',
};

export function Icon({ name, size = 24, filled = false }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
