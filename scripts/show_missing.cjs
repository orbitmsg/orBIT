const list = JSON.parse(require('fs').readFileSync('scripts/missing_full.json'));
for (let i = 75; i < list.length; i++) {
  const x = list[i];
  console.log(`${x.num} | nm="${x.nm}" | layers=[${x.layers}] | ${x.prev} <-> ${x.next}`);
}
