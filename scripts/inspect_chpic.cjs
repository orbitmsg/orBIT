const fs = require('fs');
const html = fs.readFileSync('scripts/chpic_sample.html', 'utf8');

const regex = /<a[^>]+href="([^"]+)"[^>]*title="Restricted emoji ([^"]+)"/g;
let m;
const items = [];
while ((m = regex.exec(html)) !== null) {
  items.push({ href: m[1], char: m[2] });
}
console.log('Items on page 1:', items.length);
console.log('First 5:', items.slice(0, 5));
console.log('Last 5:', items.slice(-5));

const paginationRegex = /<a[^>]+href="([^"]*page=[^"]*)"/g;
const pages = [];
while ((m = paginationRegex.exec(html)) !== null) {
  pages.push(m[1]);
}
console.log('Pagination links:', pages);
