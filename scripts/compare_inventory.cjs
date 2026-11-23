const fs = require('fs');
const inv = JSON.parse(fs.readFileSync('scripts/tgs_inventory.json'));
const chpicMap = JSON.parse(fs.readFileSync('scripts/chpic_map.json'));

console.log('Total inventory:', inv.length);
let matchCount = 0;
for (const item of inv) {
  const num = item.f.replace('.tgs', '');
  const char = chpicMap[num];
  if (char) {
    matchCount++;
  }
}
console.log('Matches with chpicMap:', matchCount);

for (let i = 0; i < 50; i++) {
  const item = inv[i];
  const num = item.f.replace('.tgs', '');
  console.log(`${num}: f=${item.f}, nm=${item.nm}, chpic=${chpicMap[num] || 'MISSING'}`);
}
