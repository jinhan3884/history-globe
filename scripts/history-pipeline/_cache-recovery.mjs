/**
 * WO-SCRIPT-13-R2 — Identify the 25 cache-collision entities.
 * Builds the exact list of entities whose cache was shared/overwritten
 * under the old naming scheme, and recovers their cache.
 */
import { readFileSync, writeFileSync, existsSync, renameSync, readdirSync, copyFileSync } from 'node:fs';

const CACHE_DIR = 'data/sources/ohm';
const REG = JSON.parse(readFileSync('data/entities.json', 'utf8')).entities;

// Build new-format queryId and old-format queryId for each entity
interface EntityRow {
  eid: string;
  name: string;
  qid: string | null;
  oldQueryId: string;         // the old cache key (wd:QID or name:slug)
  oldCacheFile: string;       // old filename
  newQueryId: string;         // new cache key (ha:entity:QID or ha:entity:name:slug)
  newCacheFile: string;       // new filename
  recoveryMethod: string;
  groupId: string;
  reason: string;
}

const collisions: EntityRow[] = [];
const oldFiles = new Set(readdirSync(CACHE_DIR).filter(f => f.endsWith('.json')));

for (const e of REG) {
  const qid = e.wikidataId || null;
  const oldQid = qid ? `wd:${qid}` : `name:${e.name.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 60)}`;
  const newQid = qid ? `${e.entityId}:${qid}` : `${e.entityId}:name:${e.name.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 40)}`;
  const oldFile = oldQid.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) + '.json';
  const newFile = newQid.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) + '.json';
  const hasOld = oldFiles.has(oldFile);
  const hasNew = oldFiles.has(newFile);
  
  collisions.push({
    eid: e.entityId, name: e.name, qid, oldQueryId: oldQid, oldCacheFile: oldFile,
    newQueryId: newQid, newCacheFile: newFile,
    recoveryMethod: '',
    groupId: qid || `name:${e.name.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 60)}`,
    reason: 'UNIQUE',
  });
}

// Find groups (same old-format queryId)
const groups: Record<string, EntityRow[]> = {};
for (const r of collisions) {
  if (!groups[r.groupId]) groups[r.groupId] = [];
  groups[r.groupId].push(r);
}

const collisionGroups = Object.entries(groups).filter(([k, v]) => v.length > 1);
console.log(`Collision groups: ${collisionGroups.length}`);
let collisionCount = 0;
for (const [gid, rows] of collisionGroups) {
  const reason = rows[0]!.qid ? 'SHARED_QID_OLD_KEY' : 'NAME_SLUG_COLLISION';
  for (const r of rows) {
    r.reason = reason;
    // Group member 0 keeps the old cache; others need recovery
    if (r !== rows[0]) { r.reason = reason; collisionCount++; }
  }
  console.log(`  ${gid}: ${rows.length} entities (${reason})`);
  rows.forEach(r => console.log(`    ${r.eid}: ${r.name} old=${r.oldCacheFile}`));
}

console.log(`\nTotal collision losses: ${collisionCount}`);

// For each collision victim, try to recover
let recovered = 0;
for (const [gid, rows] of collisionGroups) {
  const keeper = rows[0]!;  // the one that has the old cache
  const oldPath = `${CACHE_DIR}/${keeper.oldCacheFile}`;
  
  for (let i = 1; i < rows.length; i++) {
    const victim = rows[i]!;
    const newPath = `${CACHE_DIR}/${victim.newCacheFile}`;
    
    if (!existsSync(oldPath)) {
      victim.recoveryMethod = 'MISSING_SOURCE';
      continue;
    }
    
    // Copy the cache to the new unique path
    copyFileSync(oldPath, newPath);
    victim.recoveryMethod = 'LOCAL_MIGRATION';
    recovered++;
  }
}

console.log(`Recovered: ${recovered} entities`);

// Build the collision list JSON
const collisionList = Object.entries(groups).filter(([k, v]) => v.length > 1).flatMap(([k, v]) => v);
writeFileSync('reports/pipeline-script/03c-collision-25-exact-list.json', JSON.stringify(collisionList.filter(r => r.reason !== 'UNIQUE'), null, 2));
console.log('Saved collision list');

// Build cache inventory for all 3004 entities
const finalFiles = new Set(readdirSync(CACHE_DIR).filter(f => f.endsWith('.json')));
const inventory = collisions.map(r => ({
  haEntityId: r.eid, registryName: r.name, qid: r.qid,
  activeCachePath: r.newCacheFile,
  activeCacheExists: finalFiles.has(r.newCacheFile) || existsSync(`${CACHE_DIR}/${r.newCacheFile}`),
  resultCount: finalFiles.has(r.newCacheFile) ? 0 : -1,
  recoveryMethod: r.recoveryMethod || (finalFiles.has(r.newCacheFile) ? 'UNCHANGED_EXISTING' : 'MISSING'),
}));

// Check active cache count
const activeCount = inventory.filter(r => r.activeCacheExists).length;
console.log(`\nActive cache: ${activeCount} / ${collisions.length}`);

// Count unique paths
const paths = new Set(inventory.filter(r => r.activeCacheExists).map(r => r.activeCachePath));
console.log(`Unique cache paths: ${paths.size}`);

// Check for different-query collisions
const pathGroups: Record<string, number> = {};
for (const r of inventory) {
  if (r.activeCacheExists) {
    pathGroups[r.activeCachePath] = (pathGroups[r.activeCachePath] || 0) + 1;
  }
}
const collisions2 = Object.entries(pathGroups).filter(([k, v]) => v > 1);
if (collisions2.length > 0) {
  console.log(`\n⚠️ POST-repair collisions still exist: ${collisions2.length}`);
  collisions2.forEach(([path, count]) => {
    const entities = inventory.filter(r => r.activeCachePath === path).map(r => r.haEntityId);
    console.log(`  ${path}: ${entities.join(', ')}`);
  });
} else {
  console.log('\n✅ No POST-repair cache collisions');
}

writeFileSync('reports/pipeline-script/03c-final-active-cache-inventory.json', JSON.stringify(inventory, null, 2));
writeFileSync('reports/pipeline-script/03c-cache-recovery-summary.json', JSON.stringify({
  totalEntities: collisions.length,
  collisionGroups: collisionGroups.length,
  collisionLosses: collisionCount,
  recovered,
  activeCache: activeCount,
  uniqueCachePaths: paths.size,
  remainingCollisions: collisions2.length,
}, null, 2));
console.log('Saved inventory and summary');