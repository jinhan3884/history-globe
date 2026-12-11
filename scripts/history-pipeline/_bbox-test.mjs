import { getEntityBbox, buildOhmQuery } from './03c_collect_ohm';

const bbox = getEntityBbox('Ainu', 'ha:polity:ainu');
console.log(JSON.stringify({ ainuBbox: bbox }));

if (bbox) {
  const result = buildOhmQuery(null, 'Ainu', bbox, null);
  console.log('Query:', result.query);
  console.log('Strategy:', result.strategy);
  console.log('Bbox in query:', result.query.includes(`(${bbox.minLat}`));
}