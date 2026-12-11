import { readFileSync, writeFileSync, existsSync, readdirSync, copyFileSync } from 'node:fs';

const CACHE_DIR = 'data/sources/ohm';
const REG = JSON.parse(readFileSync('data/entities.json', 'utf8')).entities;

interface EntityRow { eid: string; name: string; qid: string | null; oldQueryId: string; oldCacheFile: string; newQueryId: string; newCacheFile: string; recoveryMethod: string; groupId: string; reason: string }

const collisions: EntityRow[] = [];
const oldFiles = new Set(readdirSync(CACHE_DIR).filter(f => f.endsWith('.json')));

for (const e of REG) {
  const qid = e.wikidataId || null;
  const oldQid = qid ? `wd:${qid}` : `name:${(e.name || '').replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 60)}`;
  const newQid = qid ? `${e.entityId}:${qid}` : `${e.entityId}:name:${(e.name || '').replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 40)}`;
  const oldFile = oldQid.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) + '.json';
  const newFile = newQid.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) + '.json';
  
  collisions.push({
    eid: e.entityId, name: e.name, qid, oldQueryId: oldQid, oldCacheFile: oldFile,
    newQueryId: newQid, newCacheFile: newFile,
    recoveryMethod: '', groupId: qid || `name:${(e.name || '').replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 60)}`, reason: 'UNIQUE',
  });
}

const groups: Record<string, EntityRow[]> = {};
for (const r of collisions) {
  if (!groups[r.groupId]) groups[r.groupId] = [];
  groups[r.groupId].push(r);
}

const collisionGroups = Object.entries(groups).filter(([, v]) => v.length > 1);
let collisionCount = 0;
for (const [, rows] of collisionGroups) {
  for (let i = 1; i < rows.length; i++) {
    rows[i]!.reason = rows[i]!.qid ? 'SHARED_QID_OLD_KEY' : 'NAME_SLUG_COLLISION';
    collisionCount++;
  }
}

console.log(`Collision groups: ${collisionGroups.length}`);
console.log(`Total collision losses: ${collisionCount}`);
collisionGroups.forEach(([gid, rows]) => {
  console.log(`  ${gid}: ${rows.length} entities (${rows[0]!.qid ? 'SHARED_QID' : 'NAME_SLUG'})`);
  rows.forEach(r => console.log(`    ${r.eid}: ${r.name} → new=${r.newCacheFile}`));
});

// Recover: copy old cache to new unique path for each victim
let recovered = 0;
for (const [, rows] of collisionGroups) {
  const keeper = rows[0]!;
  const oldPath = `${CACHE_DIR}/${keeper.oldCacheFile}`;
  if (!existsSync(oldPath)) { console.log(`Missing source: ${oldPath}`); continue; }
  
  for (let i = 1; i < rows.length; i++) {
    const victim = rows[i]!;
    const newPath = `${CACHE_DIR}/${victim.newCacheFile}`;
    copyFileSync(oldPath, newPath);
    victim.recoveryMethod = 'LOCAL_MIGRATION';
    recovered++;
    console.log(`  Recovered: ${victim.eid} → ${victim.newCacheFile}`);
  }
}
console.log(`\nRecovered: ${recovered}/${collisionCount}`);

// Final inventory
const finalFiles = new Set(readdirSync(CACHE_DIR).filter(f => f.endsWith('.json')));
const inventory = collisions.map(r => ({
  haEntityId: r.eid, registryName: r.name, qid: r.qid,
  activeCachePath: r.newCacheFile,
  activeCacheExists: finalFiles.has(r.newCacheFile),
  recoveryMethod: r.recoveryMethod || (finalFiles.has(r.newCacheFile) ? 'UNCHANGED_EXISTING' : 'MISSING'),
}));

const activeCount = inventory.filter(r => r.activeCacheExists).length;
const paths = new Set(inventory.filter(r => r.activeCacheExists).map(r => r.activeCachePath));
console.log(`\nActive cache: ${activeCount}/${inventory.length}`);
console.log(`Unique paths: ${paths.size}`);

// Check post-repair collisions
const pathGroups: Record<string, number> = {};
for (const r of inventory) {
  if (r.activeCacheExists) pathGroups[r.activeCachePath] = (pathGroups[r.activeCachePath] || 0) + 1;
}
const remainingCollisions = Object.entries(pathGroups).filter(([, v]) => v > 1);
if (remainingCollisions.length > 0) {
  console.log(`\n⚠️ POST-repair collisions: ${remainingCollisions.length}`);
  remainingCollisions.forEach(([p]) => {
    const ents = inventory.filter(r => r.activeCachePath === p).map(r => r.eid);
    console.log(`  ${p}: ${ents.join(', ')}`);
  });
}

writeFileSync('reports/pipeline-script/03c-collision-25-exact-list.json', JSON.stringify(collisionGroups.flatMap(([, v]) => v.slice(1)), null, 2));
writeFileSync('reports/pipeline-script/03c-final-active-cache-inventory.json', JSON.stringify(inventory, null, 2));
writeFileSync('reports/pipeline-script/03c-cache-recovery-summary.json', JSON.stringify({
  totalEntities: collisions.length, collisionGroups: collisionGroups.length,
  collisionLosses: collisionCount, recovered, activeCache: activeCount,
  uniqueCachePaths: paths.size, remainingCollisions: remainingCollisions.length,
}, null, 2));
console.log('\nReports saved.');