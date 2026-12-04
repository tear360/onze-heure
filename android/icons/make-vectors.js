#!/usr/bin/env node
/*
 * Génère les icônes vectorielles (res/drawable/ic_*.xml) à partir d'un jeu de
 * tracés 24x24. Les icônes sont monochromes : la teinte est appliquée à
 * l'exécution (ImageView.setImageTintList).
 *
 *   node icons/make-vectors.js
 */
const fs = require('node:fs');
const path = require('node:path');

const OUT = path.join(__dirname, '..', 'app', 'res', 'drawable');

/** trait = contour 1.6dp ; plein = remplissage. */
const ICONS = {
  play: { fill: 'M8 5.5v13l10.5-6.5z' },
  pause: { fill: 'M8.5 5h2.6v14H8.5zM12.9 5h2.6v14h-2.6z' },
  prev: { stroke: 'M6.5 5v14', fill: 'M19 5.6 8.8 12 19 18.4z' },
  next: { stroke: 'M17.5 5v14', fill: 'M5 5.6 15.2 12 5 18.4z' },
  shuffle: { stroke: 'M16 4h4.5v4.5M4 20 20.5 4M20.5 15.5V20H16M14.8 14.8 20.5 20M4 4l4.2 4.2' },
  repeat: { stroke: 'M17 3.5 20.5 7 17 10.5M3.5 12V9.8A2.8 2.8 0 0 1 6.3 7h14M7 20.5 3.5 17 7 13.5M20.5 12v2.2a2.8 2.8 0 0 1-2.8 2.8h-14' },
  repeat_one: { stroke: 'M17 3.5 20.5 7 17 10.5M3.5 12V9.8A2.8 2.8 0 0 1 6.3 7h14M7 20.5 3.5 17 7 13.5M20.5 12v2.2a2.8 2.8 0 0 1-2.8 2.8h-14M11.6 10.4 13 9.5V15' },
  heart: { stroke: 'M20.3 5.7a5.1 5.1 0 0 0-7.2 0l-1.1 1.1-1.1-1.1a5.1 5.1 0 0 0-7.2 7.2l1.1 1.1L12 20.9l7.2-7 1.1-1.1a5.1 5.1 0 0 0 0-7.1z' },
  heart_fill: { fill: 'M20.3 5.7a5.1 5.1 0 0 0-7.2 0l-1.1 1.1-1.1-1.1a5.1 5.1 0 0 0-7.2 7.2l1.1 1.1L12 20.9l7.2-7 1.1-1.1a5.1 5.1 0 0 0 0-7.1z' },
  home: { stroke: 'M4 10.4 12 4l8 6.4V19a1.6 1.6 0 0 1-1.6 1.6h-3.9V15H9.5v5.6H5.6A1.6 1.6 0 0 1 4 19z' },
  search: { stroke: 'M10.8 4.2a6.6 6.6 0 1 0 0 13.2 6.6 6.6 0 0 0 0-13.2zM15.8 15.8 20 20' },
  clock: { stroke: 'M12 3.6a8.4 8.4 0 1 0 0 16.8 8.4 8.4 0 0 0 0-16.8zM12 12 8.6 8.2M12 12V7.2' },
  library: { stroke: 'M4.5 4.5h3v15h-3zM9.7 4.5h3v15h-3zM14.9 5.7l2.9.8-3.9 13.9-2.9-.8z' },
  album: { stroke: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 9.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4z' },
  music: { stroke: 'M9 17.5V5.8l10-1.8v11M6.2 15a2.6 2.6 0 1 0 0 5.2 2.6 2.6 0 0 0 0-5.2zM16.2 13.2a2.6 2.6 0 1 0 0 5.2 2.6 2.6 0 0 0 0-5.2z' },
  artist: { stroke: 'M12 4.7a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6zM4.8 20.2a7.4 7.4 0 0 1 14.4 0' },
  plus: { stroke: 'M12 5.5v13M5.5 12h13' },
  more: { fill: 'M6.2 10.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM12 10.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM17.8 10.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z' },
  close: { stroke: 'M17.5 6.5 6.5 17.5M6.5 6.5l11 11' },
  check: { stroke: 'M5 12.5 9.5 17 19 7.5' },
  trash: { stroke: 'M4.5 7h15M9.5 7V4.8h5V7M18 7l-.9 13H6.9L6 7' },
  queue: { stroke: 'M4 7h10M4 12h10M4 17h6M17 11v8M16.2 18.4a2 2 0 1 1 1.6-1' },
  volume: { stroke: 'M11 5 6.8 8.6H3.4v6.8h3.4L11 19zM14.8 9.2a4 4 0 0 1 0 5.6M17.6 6.6a7.6 7.6 0 0 1 0 10.8' },
  mute: { stroke: 'M11 5 6.8 8.6H3.4v6.8h3.4L11 19zM16 9.5l5 5M21 9.5l-5 5' },
  settings: { stroke: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 3.5v2.2M12 18.3v2.2M4.9 7.8l1.9 1.1M17.2 15.1l1.9 1.1M4.9 16.2l1.9-1.1M17.2 8.9l1.9-1.1' },
  logout: { stroke: 'M14.5 4.5h4a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5h-4M10 8.5 13.5 12 10 15.5M13.5 12H4' },
  back: { stroke: 'M19 12H5M11 6l-6 6 6 6' },
  chevron: { stroke: 'M9.5 6l5.5 6-5.5 6' },
  user: { stroke: 'M12 4.4a3.6 3.6 0 1 0 0 7.2 3.6 3.6 0 0 0 0-7.2zM5.2 20a6.8 6.8 0 0 1 13.6 0' },
  users: { stroke: 'M9.5 4.9a3.3 3.3 0 1 0 0 6.6 3.3 3.3 0 0 0 0-6.6zM3.4 19.4a6.1 6.1 0 0 1 12.2 0M16 5.2a3.3 3.3 0 0 1 0 6M17.4 13.6a5.2 5.2 0 0 1 3.2 4.8' },
  lock: { stroke: 'M5 10.4h14v9.6H5zM8.4 10.4V7.8a3.6 3.6 0 0 1 7.2 0v2.6' },
  download: { stroke: 'M12 4v11M7.5 11 12 15.5 16.5 11M4.5 19.5h15' },
  alert: { stroke: 'M12 4.5 21 19.5H3zM12 10v4M12 16.6v.4' },
  edit: { stroke: 'M12.5 19.5H20M16.2 4.3a2.1 2.1 0 0 1 3 3L7.6 18.9l-4 .9.9-4z' },
  key: { stroke: 'M8.2 12.4a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8zM10.6 13.4l8-8M16.4 7.6l2 2M13.9 10.1l2 2' },
};

fs.mkdirSync(OUT, { recursive: true });

for (const [name, icon] of Object.entries(ICONS)) {
  const parts = [];
  if (icon.fill) parts.push(`    <path\n        android:fillColor="#FFFFFFFF"\n        android:pathData="${icon.fill}" />`);
  if (icon.stroke) {
    parts.push(`    <path\n        android:strokeColor="#FFFFFFFF"\n        android:strokeWidth="1.6"\n        android:strokeLineCap="round"\n        android:strokeLineJoin="round"\n        android:pathData="${icon.stroke}" />`);
  }
  const xml = `<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp"
    android:height="24dp"
    android:viewportWidth="24"
    android:viewportHeight="24">
${parts.join('\n')}
</vector>
`;
  fs.writeFileSync(path.join(OUT, `ic_${name}.xml`), xml, 'utf8');
}

console.log(`✅ ${Object.keys(ICONS).length} icônes vectorielles dans app/res/drawable`);
