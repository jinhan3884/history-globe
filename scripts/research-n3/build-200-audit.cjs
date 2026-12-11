const fs = require('fs');
const summary = JSON.parse(fs.readFileSync('data/research/n3-finalize-summary.json', 'utf8')).summary;
const sample = JSON.parse(fs.readFileSync('data/change-cause/poc-sample.json', 'utf8')).sample;
const eraBy = new Map(sample.map(s => [s.change_id, s.era]));
const regionBy = new Map(sample.map(s => [s.change_id, s.region]));
const typeBy = new Map(sample.map(s => [s.change_id, s.change_type]));
const index = JSON.parse(fs.readFileSync('data/research/cases/index.json', 'utf8'));
const cFiles = index.cases || [];
let used = 0, inspected = 0, unavail = 0, ambiguous = 0, failed = 0, notAttempted = 0;
let wdFacts = 0, wikiPassages = 0;
for (const c of cFiles) {
  const rc = JSON.parse(fs.readFileSync('data/research/cases/' + c.file, 'utf8'));
  for (const cov of rc.source_coverage) {
    if (cov.retrieval_status === 'USED') used++;
    else if (cov.retrieval_status === 'INSPECTED_NO_RELEVANT_FACTS') inspected++;
    else if (cov.retrieval_status === 'UNAVAILABLE_AFTER_ATTEMPT') unavail++;
    else if (cov.retrieval_status === 'AMBIGUOUS_MAPPING') ambiguous++;
    else if (cov.retrieval_status === 'RETRIEVAL_FAILED') failed++;
    else if (cov.retrieval_status === 'NOT_ATTEMPTED') notAttempted++;
  }
  wdFacts += rc.historical_facts.filter(f => f.fact_type === 'WIKIDATA_STATEMENT').length;
  wikiPassages += (rc.evidence || []).filter(e => e.source_type === 'WIKIPEDIA').length;
}
const byEra = {}, byRegion = {}, byChangeType = {};
for (const row of summary) {
  const id = row.case_id;
  for (const [map, src] of [[byEra, eraBy], [byRegion, regionBy], [byChangeType, typeBy]]) {
    const k = src.get(id) || '?';
    const e = map[k] || { total: 0, pass: 0, review: 0 };
    e.total++;
    row.passed ? e.pass++ : e.review++;
    map[k] = e;
  }
}
const out = {
  generatedAt: new Date().toISOString(),
  cases: summary.length,
  verificationPass: summary.filter(x => x.passed).length,
  manualReview: summary.filter(x => !x.passed).length,
  coverage: { used, inspected, unavailable: unavail, ambiguous, failed, notAttempted },
  wikidataStatementsExtracted: wdFacts,
  wikipediaPassagesUsed: wikiPassages,
  byEra, byRegion, byChangeType,
};
fs.writeFileSync('data/research/n3-200-case-audit.json', JSON.stringify(out, null, 2));
console.log('audit: pass', out.verificationPass, 'review', out.manualReview, '| coverage USED', used, 'INSPECTED', inspected, 'UNAVAIL', unavail, 'AMBIG', ambiguous, 'FAILED', failed, 'NOT_ATTEMPTED', notAttempted);
