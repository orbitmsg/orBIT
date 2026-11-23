const fs = require('fs');
const inv = JSON.parse(fs.readFileSync('scripts/tgs_inventory.json'));
const chpicMap = JSON.parse(fs.readFileSync('scripts/chpic_map.json'));

const nonFlagMissing = [];
for (let i = 0; i < 700; i++) {
  const item = inv[i];
  const num = item.f.replace('.tgs', '');
  if (!chpicMap[num]) {
    nonFlagMissing.push({ num, nm: item.nm });
  }
}
console.log('Non-flag missing (< 700):', nonFlagMissing.length);
console.log(JSON.stringify(nonFlagMissing, null, 2));
