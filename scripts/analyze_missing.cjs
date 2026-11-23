const fs = require('fs');
const zlib = require('zlib');
const inv = JSON.parse(fs.readFileSync('scripts/tgs_inventory.json'));
const chpicMap = JSON.parse(fs.readFileSync('scripts/chpic_map.json'));

const missing = [];
for (let i = 0; i < inv.length; i++) {
  const item = inv[i];
  const num = item.f.replace('.tgs', '');
  if (!chpicMap[num]) {
    const prevNum = String(i).padStart(3, '0');
    const nextNum = String(i + 2).padStart(3, '0');
    
    let layers = [];
    try {
      const buf = fs.readFileSync('public/stickers/RestrictedEmoji_tgs/' + item.f);
      const json = JSON.parse(zlib.gunzipSync(buf).toString('utf8'));
      layers = (json.layers || []).map(l => l.nm).slice(0, 5);
    } catch (e) {}

    missing.push({
      num,
      nm: item.nm,
      prev: `${prevNum}:${chpicMap[prevNum] || '?'}`,
      next: `${nextNum}:${chpicMap[nextNum] || '?'}`,
      layers: layers.join(', ')
    });
  }
}

fs.writeFileSync('scripts/missing_full.json', JSON.stringify(missing, null, 2));
console.log('Saved scripts/missing_full.json, total:', missing.length);
