const fs = require('fs');
const inv = JSON.parse(fs.readFileSync('scripts/tgs_inventory.json'));
const chpicMap = JSON.parse(fs.readFileSync('scripts/chpic_map.json'));

let stats = {
  hasChpic: 0,
  hasEmojiInNm: 0,
  hasRussianInNm: 0
};

const emojiRegex = /[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}\u{1F300}-\u{1FAFF}]/u;
const ruRegex = /[а-яА-Я]/;

for (const item of inv) {
  const num = item.f.replace('.tgs', '');
  const chpic = chpicMap[num];
  const nm = item.nm || '';
  if (chpic) stats.hasChpic++;
  if (emojiRegex.test(nm)) stats.hasEmojiInNm++;
  if (ruRegex.test(nm)) stats.hasRussianInNm++;
}
console.log(stats);
