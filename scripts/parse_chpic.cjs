const fs = require('fs');
const html = fs.readFileSync('scripts/chpic_all.html', 'utf8');

const allLinks = [];
const regex = /<a[^>]+href="\/en\/emojis\/RestrictedEmoji\/([0-9]+)\/"([^>]*)>/g;
let m;
while ((m = regex.exec(html)) !== null) {
  allLinks.push({ num: m[1], rest: m[2] });
}
console.log('Total a links with numbers:', allLinks.length);
console.log('Unique numbers:', new Set(allLinks.map(x => x.num)).size);
