const fs = require('fs');
const inv = JSON.parse(fs.readFileSync('scripts/tgs_inventory.json'));
const chpicMap = JSON.parse(fs.readFileSync('scripts/chpic_map.json'));

const flagMissing = [];
for (let i = 700; i < inv.length; i++) {
  const item = inv[i];
  const num = item.f.replace('.tgs', '');
  if (!chpicMap[num]) {
    flagMissing.push({ num, nm: item.nm });
  }
}
console.log('Flag and final missing (>= 700):', flagMissing.length);
console.log(JSON.stringify(flagMissing, null, 2));
