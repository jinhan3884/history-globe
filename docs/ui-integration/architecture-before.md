# Architecture — before WO-UI1

```text
index.html
  └─ src/main.ts
      └─ mountApp(root)                       [src/app.ts]
          ├─ createLoading / createErrorPanel / createAboutPanel
          └─ rendering(root, loading, error)
              ├─ createViewer(root)           Cesium canvas
              ├─ createTooltip(root)
              ├─ createKnowledgePanel(root)   1-tab knowledge panel
              │    └─ knowledgeService
              │         ├─ /data/entities.json
              │         └─ /data/knowledge/entities-knowledge.json
              ├─ installInteraction(viewer, { onHoverName, onClick: name })
              │    └─ (pick → entity.name = NAME) → panel.openForName(name)
              ├─ createYearSelector(root, { onYearChange })
              │    └─ /data/years.json → slice swap on the Cesium data source
              └─ loadDataset(viewer): /data/world_<default>.geojson
                   → normalize → trim → renderGeoJson
```

Consumed knowledge (pre): entity registry + Wikidata/Wikipedia knowledge.
Unused (pre): temporal-change, events, relationships, patterns artifacts.
