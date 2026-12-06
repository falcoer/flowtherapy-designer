/** Icônes au trait, 24 × 24, couleur du texte. */
const PATHS: Record<string, string> = {
  'occ-concert': 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3M8 21h8',
  'occ-music': 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  'occ-banner': 'M3 7h18v10H3zM3 15l5-4 4 3 3-2 6 4',
  'occ-logo': 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z',
  'occ-video': 'M4 6h16v12H4zM10 9.5v5l4.5-2.5z',
  'occ-site': 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.7 2.5 15.3 0 18M12 3c-2.5 2.7-2.5 15.3 0 18',
  'occ-story': 'M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2',
  'occ-ticket': 'M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4zM14 7v2M14 11v2M14 15v2',
  'occ-news': 'M4 10v4h3l7 4V6l-7 4zM17 9a4 4 0 0 1 0 6',
  stats: 'M4 20V4M4 20h16M7 15l4-5 3 3 5-7',
  calendar: 'M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM4 10h16M8 3v4M16 3v4',
  fit: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  scissors: 'M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8.1 7.9 20 18M8.1 16.1 20 6',
  // image dont un coin se consume : bord rongé, une flamme au front
  consume: 'M14 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-6M14 4c.5 1.5-1 2 0 3.5s2.5 0 3 1.5 2 1 3 2.5M17.5 2.5c1.4 1.2 2 2.4 1.2 3.6-.5.8-1.7.8-2.1 0-.3-.6 0-1.3.4-1.7M4 16l5-5 4 4 2-2 5 5',
  guard: 'M12 3l7 3v5c0 4.6-3 8.3-7 10-4-1.7-7-5.4-7-10V6zM9 12l2 2 4-4',
  apply: 'M5 12.5l4.5 4.5L19 7.5',
    scalpel: 'M3 21 13.5 10.5M13.5 10.5l3-3c1.7-1.7 3.8-2.6 4.5-2-.6 2-2.5 4.5-4.5 6.5l-1.5 1.5zM11 13l2 2',
  'stamp-wipe': 'M4 8h7v7H4zM11 11.5h9M11 14h6M11 9h4',
  'stamp-sow': 'M5 6l1 2 2 .5-2 1-1 2-1-2-2-1 2-.5zM14 4l.8 1.5 1.7.4-1.7.8-.8 1.6-.8-1.6-1.7-.8 1.7-.4zM11 13l1 2 2 .5-2 1-1 2-1-2-2-1 2-.5zM19 12l.8 1.5 1.7.4-1.7.8-.8 1.6-.8-1.6-1.7-.8 1.7-.4zM3 20c5-2 13-2 18-4',
  spill: 'M10 4H4v16h6M10 4c6 .5 10 3.8 10 8s-4 7.5-10 8M10 8v.01M10 16v.01M6 12h10M12.5 12l2.5-3M12.5 12l2.5 3M16 12l1.5-1.5M16 12l1.5 1.5',
  'stamp-fill': 'M12 3l2.6 5.6 6.1.7-4.5 4.1 1.2 6L12 16.4 6.6 19.4l1.2-6L3.3 9.3l6.1-.7zM8 12h8M9 15h6',
  export: 'M12 3v12M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5',
  brush: 'M18.4 3.6a2 2 0 0 1 2.8 2.8l-8.5 8.5-2.8-2.8zM9.2 13.4l1.4 1.4a3 3 0 0 1-1 4.9c-1.7.7-4.1.6-5.6.3.9-1 1-2.2 1.2-3.4a3 3 0 0 1 4-3.2z',
  move: 'M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM7 7h8v8H7zM15 15l3 3M16.5 18H18v-1.5',
  matter: 'M12 3 21 7.5 12 12 3 7.5zM3 12l9 4.5 9-4.5M3 16.5 12 21l9-4.5',
  transform: 'M4 20 14.5 9.5M13 8l3 3M15 3v2.5M15 12.5V15M19.5 7.5H22M8 7.5h2.5M18.2 4.3l-1.6 1.6M18.2 10.7l-1.6-1.6',
  fx: 'M12 3l1.8 4.6L18.5 9l-4.7 1.6L12 15l-1.8-4.4L5.5 9l4.7-1.4zM18.5 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8zM5.5 15.5l.6 1.5 1.5.6-1.5.6-.6 1.5-.6-1.5L3.4 17.6l1.5-.6z',
  filter: 'M4 6h16v12H4zM4 14l4-4 3 3 3-3 6 6M15 9h.01',
  funnel: 'M4 5h16l-6 7.5V19l-4-2v-4.5z',
  coat: 'M12 3c3 4 6 7.5 6 11a6 6 0 0 1-12 0c0-3.5 3-7 6-11zM9.5 13.5a2.5 2.5 0 0 0 2.5 3',
  tips: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17v.5',
  plus: 'M12 5v14M5 12h14',
  target: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM12 2v3M12 19v3M2 12h3M19 12h3',
  switch: 'M20 8a8 8 0 0 0-14.3-2.3M4 4v4h4M4 16a8 8 0 0 0 14.3 2.3M20 20v-4h-4',
  logout: 'M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10',
  shift: 'M12 4 4 12h4v7h8v-7h4z',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  dry: 'M10 4s-5 6-5 9.5a5 5 0 0 0 10 0C15 10 10 4 10 4zM18 4v2M21 7h-2M20.5 9.5l-1.4-1.4M15.5 4.5l1.4 1.4',
  anchor: 'M12 8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM12 8v13M8 12h8M5 14a7 7 0 0 0 14 0M5 14l-1.5 1.5M19 14l1.5 1.5',
  layout: 'M5 3h14a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM4 9h16M11 9v12',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  pen: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
  material: 'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM4 10l6-6M4 16 16 4M8 20 20 8M14 20l6-6',
  frame: 'M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3zM8 8h8v8H8z',
  'border-stamp':
    'M8 8h8v8H8zM4 3h2a1 1 0 0 0 2 0h2a1 1 0 0 0 2 0h2a1 1 0 0 0 2 0h2a1 1 0 0 0 2 0v2a1 1 0 0 0 0 2v2a1 1 0 0 0 0 2v2a1 1 0 0 0 0 2v2a1 1 0 0 0 0 2v2h-2a1 1 0 0 0-2 0h-2a1 1 0 0 0-2 0h-2a1 1 0 0 0-2 0H8a1 1 0 0 0-2 0H4v-2a1 1 0 0 0 0-2v-2a1 1 0 0 0 0-2v-2a1 1 0 0 0 0-2V9a1 1 0 0 0 0-2V5z',
  'border-burst': 'M12 2l1.8 4.5L18 3.5l-1 5 5 1-4 3 3.5 4.5-5.5-.5L16 22l-4-4-3.5 4 .2-5.5L3 17.5 6.5 13 2 10l5-1-1.5-5.5 4.5 3z',
  'border-double': 'M9 9h6v6H9zM6 6h12v12H6zM3 3h18v18H3z',
  'glow-none': 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM6.3 17.7 17.7 6.3',
  'glow-neon': 'M8 8h8v8H8zM5 5h14v14H5zM2 12h1M21 12h1M12 2v1M12 21v1',
  'glow-laser': 'M3 21 21 3M14 3h7v7M17 7l1.5-1.5M7 8 3 8M8 3v4',
  'glow-fire': 'M12 22a6 6 0 0 0 6-6c0-4-3-6-4-10-1 2-1 4-3 5 0-2-1-4-2-5-1 4-3 6-3 10a6 6 0 0 0 6 6zM12 22a2.5 2.5 0 0 0 2.5-2.5c0-2-2.5-3.5-2.5-5-1 1.5-2.5 3-2.5 5A2.5 2.5 0 0 0 12 22z',
  'glow-electric': 'M13 2 4 14h7l-1 8 9-12h-7z',
  'glow-particles': 'M6 6h.5M12 4h.5M18 7h.5M4 12h.5M19.5 13h.5M7 18h.5M13 20h.5M17 17h.5M12 12h.5',
  'glow-smoke': 'M4 15a4 4 0 0 1 4-4 5 5 0 0 1 9.5 1A3.5 3.5 0 0 1 17 19H8a4 4 0 0 1-4-4z',
  'glow-halo': 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
  'glow-aura': 'M12 2c1 4 5 6 5 11a5 5 0 0 1-10 0c0-3 2-4 2-7 2 1 3 3 3 5 0-3 0-6 0-9z',
  'brush-aquarelle': 'M12 3c3 4.5 6 7.6 6 11a6 6 0 0 1-12 0c0-3.4 3-6.5 6-11zM9 15a3 3 0 0 0 3 3',
  // acrylique : goutte pleine (couvrante), en face de la goutte vide de l'aquarelle (transparente)
  'brush-acrylic': 'M12 3c3 4.5 6 7.6 6 11a6 6 0 0 1-12 0c0-3.4 3-6.5 6-11z',
  'brush-roller': 'M4 4h13v5H4zM17 6.5h3v5h-8v3M11 14.5h2V21h-2z',
  'brush-spray': 'M7 10h6v11H7zM9 10V7h2v3M11 7.5h3M16.5 5h.5M18.5 3h.5M18.5 7h.5M20.5 5h.5M20.5 9h.5M16.5 9h.5',
  'matter-dust': 'M5 7h.01M9 5h.01M13 7.500h.01M17 5.500h.01M7 11h.01M11 10h.01M15.5 11.500h.01M19 9.500h.01M9 14.500h.01M13 14h.01M4 19c2.5-2.5 5-3.5 8-3.500s5.5 1 8 3.500z',
  'matter-light': 'M4 18C9 17 14 13 17 6M17 6l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.100L14 9l2.1-.9zM4 13c3-.5 6-2 8-4.500M9 20c3-.5 6-2 8.5-5',
  'matter-smoke': 'M8 21c-2-2 0-4 2-5s3-3 1-5-1-4 1-6M14 21c-1.5-1.5 0-3 1.5-4s2.5-2.5 1-4M5 12c-1-1.5 0-3 1.5-3.500',
  'matter-bolt': 'M14 2l-5 8 4 2-5 10M11 11l5 3 1 4M9 10L5 8',
  'matter-frost': 'M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M10 4.5l2 2 2-2M10 19.5l2-2 2 2M4 10l2.8-.8L6 6.500M20 14l-2.8.8.8 2.700M4 14l2.8.8L6 17.500M20 10l-2.8-.8.8-2.700',
  'matter-fire': 'M12 22c-4 0-7-3-7-7 0-3 2-5 3-8 1 2 2 3 3 3 0-3 1-6 4-8 0 3 2 5 3 7 1 2 1 4 1 6 0 4-3 7-7 7zM12 22c-2 0-3-1.5-3-3.500 0-2 2-3 2-5 1.5 1 4 3 4 5.500C15 20.500 14 22 12 22z',
  'snuffer': 'M6 13a6 6 0 0 1 12 0zM12 7V3M4 13h16M9 17c0 2 1.500 3 3 3s3-1 3-3c0-1-1-2-1.500-3',
  'matter-spark': 'M5 19L11 11M11 11l1-3.500M11 11l3.5-1M11 11l3 2M11 11l-1 3.500M15.5 6.500l1.5-1.500M18 11.500h2M14.5 16l1.5 2.500M7 7l1 1.500',
  propeller: 'M12.00 10.20C10.20 6.50 11.20 3.00 14.20 3.60C16.60 4.20 15.20 8.20 13.40 10.60M13.56 12.90C17.66 13.19 20.19 15.81 18.17 18.11C16.45 19.88 13.69 16.67 12.51 13.91M10.44 12.90C8.14 16.31 4.61 17.19 3.63 14.29C2.95 11.92 7.11 11.13 10.09 11.49M13.6 12a1.6 1.6 0 1 1-3.2 0 1.6 1.6 0 0 1 3.2 0z',
  // écume : une crête d'où partent trois langues qui rebiquent
  'matter-foam': 'M3 18c3-1 5-3 6.5-6 1-2 3-3.5 5-3.500 2.5 0 4.5 1.500 5.5 3.500M9.5 12c1-.5 2.5-.3 3 .8M13 9c.5-1.5 2-2.5 3.5-2.200M16 11c1.200-.3 2.500.2 3 1.200M3 21h18',
  'matter-water': 'M9 4c2.5 3.5 4.5 6 4.5 8.500a4.5 4.5 0 0 1-9 0C4.5 10 6.5 7.5 9 4zM17.5 12c1.3 1.8 2.5 3.2 2.5 4.700a2.5 2.5 0 0 1-5 0c0-1.5 1.2-2.9 2.5-4.700zM17 4.500v.01M20 8v.01',
  'matter-glitter': 'M12 3l1.8 4.600L18.5 9l-4.7 1.600L12 15l-1.8-4.400L5.5 9l4.7-1.400zM18.5 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8zM5.5 15.500l.6 1.5 1.5.6-1.5.6-.6 1.5-.6-1.500L3.4 17.600l1.5-.6z',
  'brush-glitter': 'M4 14h.01M6.5 9.500h.01M8 17.500h.01M9.5 13h.01M11 6.500h.01M12 10h.01M13 16h.01M6 20h.01M14 12c3-.5 5.5-2 7-5M15 16.500c2.5 0 4.5-.8 6-2.500M12.5 20c2 .3 4-.2 5.5-1.2',
  presets: 'M4 7h10M18 7h2M4 12h4M12 12h8M4 17h12M16 5v4M10 10v4M18 15v4',
  // brûlure : une feuille dont le coin est consumé, bord déchiqueté doublé de sa marge roussie (pas de flamme : c'est le Feu)
  'brush-burn': 'M19 8.5V3H5v18h4.5c.3-1.1 1-1.6 2-1.5.2-1.200.9-1.800 2-1.700 0-1.300.8-2 2-2 .1-1.300.9-2 2-2 0-1.200.6-1.900 1.500-2.300zM7.3 18.200c.6-.9 1.300-1.100 2.100-1 .3-1.100 1-1.600 2-1.600.1-1.200.900-1.900 2-2 .2-1.200.900-1.900 2-2 .1-1 .600-1.600 1.400-1.900',
  'brush-plant': 'M12 22v-8M12 14l-4-3M12 12.5l4-3.5M12 3c4.5 0 7 2.6 7 5.6S16.5 13 12 13 5 11.6 5 8.6 7.5 3 12 3z',
  'brush-branch': 'M12 21v-7M12 14l-5-4M12 14l4-6M7 10l-3 1M7 10V6M16 8l4 1M16 8l-1-4M12 14l5 2',
  'brush-hair': 'M4 20c2-6 3-11 3-16M8 20c1-6 2-10 4-15M12 20c1-5 3-9 6-13M16 20c1-4 2-6 5-9',
  mold: 'M6 6c-3 3-3 8 1 10s4 5 8 4 5-4 3-8-4-3-5-5-4-4-7-1zM13 11l7-7M20 4h-3.5M20 4v3.5',
  settings:
    'M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM10.3 2.8h3.4l.5 2.6 1.9 1.1 2.5-.9 1.7 2.9-2 1.8v2.2l2 1.8-1.7 2.9-2.5-.9-1.9 1.1-.5 2.6h-3.4l-.5-2.6-1.9-1.1-2.5.9-1.7-2.9 2-1.8v-2.2l-2-1.8 1.7-2.9 2.5.9 1.9-1.1z',
  layers: 'M12 3 2.5 8 12 13l9.5-5zM2.5 12.5 12 17.5l9.5-5M2.5 16.5 12 21.5l9.5-5',
  sun: 'M12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM12 2v2M12 20v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M2 12h2M20 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  eyeclosed: 'M3 10c2.6 4.6 15.4 4.6 18 0M6.4 14.2 4.6 17M12 15.4V19M17.6 14.2l1.8 2.8',
  eyeoff: 'M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3 3.8M6.6 6.6A16.6 16.6 0 0 0 2 12s3.6 7 10 7a9.6 9.6 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3M12 14.5v2.5',
  unlock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 6.6-1.6M12 14.5v2.5',
  undo: 'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
  redo: 'M15 14l5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13',
  height: 'M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4',
  order: 'M3 9h10v11H3zM9 9V4h12v11h-8',
  up: 'M6 15l6-6 6 6',
  back: 'M15 18l-6-6 6-6',
  down: 'M6 9l6 6 6-6',
  trash: 'M4 7h16M10 11v6M14 11v6M5 7l1 13h12l1-13M9 7V4h6v3',
  photo: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z',
  // silhouette dans un cadre de visée : le sujet détouré
  subject: 'M12 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6.5 19.5c.7-3.2 2.9-5 5.5-5s4.8 1.8 5.5 5M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2',
  'subject-add': 'M10 10a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM4.5 18c.6-2.8 2.7-4.5 5.5-4.5 1 0 2 .2 2.8.7M18 13v8M14 17h8',
  'subject-remove': 'M10 10a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM4.5 18c.6-2.8 2.7-4.5 5.5-4.5 1 0 2 .2 2.8.7M14 17h8',
  'subject-cut': 'M5 12.5l4.5 4.5L19 7.5',
  magnet: 'M6 3v8a6 6 0 0 0 12 0V3h-4v8a2 2 0 0 1-4 0V3zM6 7h4M14 7h4',
  'edge-contrast': 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 3v18M12 3a9 9 0 0 1 0 18z',
  'edge-color': 'M8 9a3.5 3.5 0 1 0 0-.01zM16 9a3.5 3.5 0 1 0 0-.01zM12 16a3.5 3.5 0 1 0 0-.01z',
  'edge-both': 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 3v18M16.5 9.5a1.5 1.5 0 1 0 0-.01zM16.5 14.5a1.5 1.5 0 1 0 0-.01z',
  'border-none': 'M7 7h10v10H7zM4 20 20 4',
  'border-round': 'M7 7h10v10H7zM9 3h6a6 6 0 0 1 6 6v6a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6V9a6 6 0 0 1 6-6z',
  'border-straight': 'M7 7h10v10H7zM3 3h18v18H3z',
  'border-torn': 'M7 7h10v10H7zM3 4l3-1 2 2 3-2 2 1 3-1 2 2 3-1v3l-1 3 1 2-1 3 1 3-1 3-3-1-2 1-3-1-2 2-3-2-2 1-3-1 1-3-1-2 1-3-1-3z',
  import: 'M12 3v12M7 10l5 5 5-5M4 17v3h16v-3',
  library: 'M4 4h4v16H4zM10 4h4v16h-4zM18 11v8M14 15h8',
  'burn-hole': 'M12 4c3 1 6 3.5 6 7.5a6 6 0 0 1-12 0C6 8 9 6.5 12 4zM10.5 11.5a1.5 2 0 1 0 3 0a1.5 2 0 1 0-3 0',
  duplicate: 'M8 8h11v11H8zM5 16V5h11',
  // Maj + Dupliquer : une page entière (coin plié) posée sur une autre
  'doc-copy': 'M9 7h7l3 3v11H9zM16 7v3h3M6 18V3h8',
  // Maj + Corbeille : une page qui repart à neuf (flèche qui tourne)
  'doc-reset': 'M14 3H6v18h12V7zM14 3v4h4M9.2 14.5a3 3 0 1 0 .8-3.1M9.5 9.5v2h2',
  'paint-reset': 'M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4M9 9l6 6M15 9l-6 6',
  'tip-round': 'M12 7a5 5 0 1 0 0 10a5 5 0 1 0 0-10z',
  'tip-flat': 'M4 10.5h16v3H4z',
  'tip-triangle': 'M12 6l6 10.5H6z',
  'tip-cross': 'M4 12h16M12 4v16',
  'tip-rake2': 'M7 4v8M17 4v8M7 12h10M12 12v8',
  'tip-rake3': 'M6 4v8M12 4v8M18 4v8M6 12h12M12 12v8',
  'tip-rake4': 'M5 4v8M9.5 4v8M14.5 4v8M19 4v8M5 12h14M12 12v8',
  'tip-rake5': 'M4.5 4v8M8.25 4v8M12 4v8M15.75 4v8M19.5 4v8M4.5 12h15M12 12v8',
  'tip-ears': 'M12 19L5.5 9M12.3 19l.9-14.5M12.6 19l5.2-9.5',
  'pen-roll': 'M9 15l6-6M14 6.5l3.5 3.5M7.5 16.5 6 18M4 12a8 8 0 0 1 13.5-5.8M20 12a8 8 0 0 1-13.5 5.8M17.5 3v3.2h-3.2M6.5 21v-3.2h3.2',
  'pen-tilt': 'M5 19l2.5-.8 9.8-9.8-1.7-1.7-9.8 9.8zM14.5 5.8l1.7 1.7M4 21h16M17 13.5a5 5 0 0 1 3 4.5',
  stamp: 'M9 3h6v4l-1 3h4a2 2 0 0 1 2 2v3H4v-3a2 2 0 0 1 2-2h4L9 7zM4 18h16M6 21h12',
  guides: 'M4 4h16v16H4zM4 12h16M12 4v16M8 8h.01M16 8h.01M8 16h.01M16 16h.01',
  finger: 'M9 12V5.5a1.5 1.5 0 0 1 3 0V11M12 10V9a1.5 1.5 0 0 1 3 0v2M15 10.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-.5a6 6 0 0 1-4.7-2.3l-2.5-3.2a1.5 1.5 0 0 1 2.3-1.9L9 16',
  'finger-draw': 'M9 12V5.5a1.5 1.5 0 0 1 3 0V11M12 10V9a1.5 1.5 0 0 1 3 0v2M15 10.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-.5a6 6 0 0 1-4.7-2.3l-2.5-3.2a1.5 1.5 0 0 1 2.3-1.9L9 16M3 6.5c1.2-1.6 2.4-1.6 3 0M17 3.5c1.2 1 2.4 1 3.5 0',
  // dialogue du ＋ : onglets et imports
  'tab-text': 'M5 6V4h14v2M12 4v16M9 20h6',
  film: 'M4 4h16v16H4zM8 4v16M16 4v16M4 8h4M4 12h4M4 16h4M16 8h4M16 12h4M16 16h4',
  model: 'M12 4.5a2 2 0 1 0 0 .1M9.5 20l1-7h3l1 7M10.5 13l-1.5-4h6l-1.5 4M3 13.5c0 1.9 4 3.5 9 3.5s9-1.6 9-3.5c0-1.2-1.6-2.3-4-2.9M17.5 9.5l1.6 1.2-1.8.9',
  'file-add': 'M13 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9zM13 3v6h6M12 12v6M9 15h6',
  'link-add': 'M9 15l6-6M11 6.5l1-1a3.5 3.5 0 0 1 5 5l-1 1M7.5 11.5l-1 1a3.5 3.5 0 0 0 5 5l1-1M19 16v6M16 19h6',
  palettes: 'M5 4h14v6H5zM8 4v6M11 4v6M14 4v6M5 14h14v6H5zM9 17h6',
};

const FILLED = new Set(['brush-acrylic']);
const DROP = 'M12 3c3 4.5 6 7.6 6 11a6 6 0 0 1-12 0c0-3.4 3-6.5 6-11z';

/**
 * `outil+goutte` : un outil (brush, stamp, brush-roller) avec, en bas à droite, une petite goutte vide (aquarelle)
 * ou pleine (`goutte-pleine`, acrylique), pour dire à la fois comment on dépose et quoi.
 */
export function Icon({ name }: { name: string }) {
  // « -all » (Maj + œil, Maj + verrou) : l'icône en double, une copie derrière l'autre, pour « tous les objets »
  if (name.endsWith('-all') && PATHS[name.slice(0, -4)]) {
    const d = PATHS[name.slice(0, -4)]!;
    return (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d={d} transform="translate(6.5 0.5) scale(0.72)" strokeWidth="2.2" opacity="0.5" />
        <path d={d} transform="translate(0.5 6.5) scale(0.72)" strokeWidth="2.4" />
      </svg>
    );
  }
  const [base, mark] = name.split('+');
  if (mark) {
    return (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden overflow="visible">
        <path d={PATHS[base!] ?? ''} transform="scale(0.72)" strokeWidth="2.3" />
        <path d={DROP} transform="translate(8.8 8) scale(0.76)" strokeWidth="2.2" fill={mark === 'drop-solid' ? 'currentColor' : 'none'} />
      </svg>
    );
  }
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill={FILLED.has(name) ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={PATHS[name] ?? ''} />
    </svg>
  );
}
