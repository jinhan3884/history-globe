import * as Cesium from 'cesium';
import { DATASET_PATH } from './config';
import { createViewer } from './cesium/createViewer';
import { renderGeoJson } from './cesium/renderGeoJson';
import { installInteraction } from './cesium/interaction';
import { GeoJsonLoadError, loadGeoJson } from './geojson/loadGeoJson';
import { diagnoseFeatureCollection } from './geojson/diagnostics';
import { normalizeFeatureCollection } from './geojson/normalize';
import { trimThinOverlaps } from './geojson/trimOverlaps';
import { formatDevSummary, formatDevRepairSummary } from './geojson/report';
import { createLoading } from './ui/loading';
import { createErrorPanel } from './ui/errorPanel';
import { createAboutPanel } from './ui/aboutPanel';
import {
  createKnowledgePanel,
  type KnowledgePanelController,
} from './ui/knowledgePanel';

export type { KnowledgePanelController };
import { createYearSelector } from './ui/yearSelector';
import { createTooltip } from './ui/tooltip';
import { loadYear } from './geojson/loadYear';

/**
 * Mount point #root hosts three children:
 *   - the Cesium canvas (created by createViewer)
 *   - the loading overlay (created by createLoading)
 *   - the error overlay (created by createErrorPanel)
 *   - the tooltip (created by createTooltip)
 *   - the knowledge panel (created by createKnowledgePanel)
 *   - a small attribution credit (created here)
 *
 * Order matters for visual stacking: attribution is appended last so it is
 * above the canvas but below the error overlay (the error overlay is itself
 * appended after the tooltip, so it sits on the very top).
 */
export function mountApp(root: HTMLElement): void {
  const loading = createLoading(root);
  const errorPanel = createErrorPanel(root);
  createAboutPanel(root);
  rendering(root, loading, errorPanel);
}

function rendering(
  root: HTMLElement,
  loading: ReturnType<typeof createLoading>,
  errorPanel: ReturnType<typeof createErrorPanel>,
): void {
  let viewer: Cesium.Viewer;
  try {
    viewer = createViewer(root);
  } catch (createError) {
    loading.hide();
    errorPanel.show(
      'Could not start the 3D globe.',
      describeError(createError),
    );
    return;
  }

  const tooltip = createTooltip(root);
  console.info('[history-atlas] tooltip-created');
  const knowledgePanel = createKnowledgePanel(root);
  console.info('[history-atlas] panel-created-by-app');
  (
    window as unknown as { __historyAtlasPanel?: KnowledgePanelController }
  ).__historyAtlasPanel = knowledgePanel;
  installInteraction(viewer, tooltip, {
    onHoverName(name) {
      void name;
    },
    onClick(name) {
      void knowledgePanel.openForName(name);
    },
  });

  mountAttribution(root);

  // WO-UI1-HF1: visible click hint until the first panel opens (fixes the
  // "no panel visible" UX — the panel only opens on a polygon click).
  const hint = document.createElement('div');
  hint.className = 'panel-open-hint';
  hint.setAttribute('role', 'status');
  hint.textContent = '클릭하여 역사 정보 확인';
  root.append(hint);
  const originalOpen = knowledgePanel.openForEntity.bind(knowledgePanel);
  knowledgePanel.openForEntity = ((entityId) => {
    hint.remove();
    originalOpen(entityId);
  }) as typeof knowledgePanel.openForEntity;
  const originalOpenName = knowledgePanel.openForName.bind(knowledgePanel);
  knowledgePanel.openForName = ((name) => {
    hint.remove();
    originalOpenName(name);
  }) as typeof knowledgePanel.openForName;

  const params = new URLSearchParams(window.location.search);
  const deepEntity = params.get('entity');
  console.info('[history-atlas] deep-link entity:', deepEntity);
  // Deep links accept both the bare slug (historical convention) and the
  // full entity id; resolveFeatureToEntity matches registry names, and the
  // panel's lookups key on 'ha:polity:<slug>'.
  if (deepEntity) {
    knowledgePanel.openForEntity(
      deepEntity.startsWith('ha:') ? deepEntity : `ha:polity:${deepEntity}`,
    );
  }

  // Year selector
  const yearSelector = createYearSelector(root, {
    onYearChange(year: number, file: string) {
      knowledgePanel.setYear(year);
      loading.setText('Loading historical data…');
      loadYear(file)
        .then((collection) => {
          // Remove old data source
          const oldDs = viewer.dataSources.get(0);
          if (oldDs) viewer.dataSources.remove(oldDs, true);
          // Remove old labels
          viewer.entities.removeAll();
          // Render new data
          renderGeoJson(viewer, collection).then(() => {
            loading.hide();
          });
        })
        .catch(() => {
          loading.setText('Failed to load historical data.');
        });
    },
  });

  const deepYearRaw = params.get('year');
  const deepYear =
    deepYearRaw !== null && Number.isFinite(Number(deepYearRaw)) ? Number(deepYearRaw) : null;

  // Fetch years.json and populate selector
  fetch('/data/years.json')
    .then((res) => res.json())
    .then((entries) => {
      yearSelector.setYears(entries);
      if (deepYear !== null) {
        // Deep link (WO-N5 §10.1): the latest dataset slice at or before the
        // deep year carries the panel year; the panel resolves the exact
        // Entity–Time context itself.
        const covered = [...entries]
          .filter((e: { year: number }) => e.year <= deepYear)
          .sort((a: { year: number }, b: { year: number }) => b.year - a.year)[0];
        if (covered) {
          yearSelector.selectYear(covered.year);
          return;
        }
      }
      const defaultEntry =
        entries.find((e: { year: number }) => e.year === 100) ?? entries[0];
      if (defaultEntry) {
        yearSelector.setCurrentYear(defaultEntry.year);
      }
    });

  loading.setText('Loading the historical globe…');
  void loadDataset(viewer, loading, errorPanel);
}

async function loadDataset(
  viewer: Cesium.Viewer,
  loading: ReturnType<typeof createLoading>,
  errorPanel: ReturnType<typeof createErrorPanel>,
): Promise<void> {
  try {
    const result = await loadGeoJson(DATASET_PATH);
    loading.setText(`Loaded ${result.featureCount} features, normalising…`);

    // Diagnostics + normalisation both run in dev so the developer sees
    // before/after summaries and the repair log. In production we still run
    // normalisation (the renderer needs it to suppress the artifact) but
    // skip the dev-only console.info blocks.
    if (import.meta.env.DEV) {
      const preReport = diagnoseFeatureCollection(result.collection);
      console.info(formatDevSummary(preReport.summary));
    }

    const normalized = normalizeFeatureCollection(result.collection);
    const trimmed = trimThinOverlaps(normalized.collection);
    normalized.collection = trimmed.collection;
    if (import.meta.env.DEV && trimmed.entries.length > 0) {
      console.info(
        `[history-atlas] trimmed ${trimmed.entries.length} thin overlaps`,
      );
    }

    if (import.meta.env.DEV) {
      console.info(formatDevRepairSummary(normalized.report));
      const postReport = diagnoseFeatureCollection(normalized.collection);
      console.info('[history-atlas] post-normalisation diagnostics:');
      console.info(formatDevSummary(postReport.summary));
    }

    loading.setText(
      `Drawing ${normalized.collection.features.length} features…`,
    );
    const dataSource = await renderGeoJson(viewer, normalized.collection);
    loading.hide();

    // Start over North America, then fly to the user's geolocation.
    viewer.camera.setView({
      destination: Cesium.Cartesian3.fromDegrees(-100, 40, 15_000_000),
    });

    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          viewer.camera.flyTo({
            destination: Cesium.Cartesian3.fromDegrees(
              pos.coords.longitude,
              pos.coords.latitude,
              9_000_000,
            ),
            duration: 3,
          });
        },
        () => {
          // Geolocation denied/unavailable — fly to dataset overview instead
          viewer.flyTo(dataSource);
        },
        { timeout: 5000 },
      );
    } else {
      viewer.flyTo(dataSource);
    }
  } catch (loadError) {
    loading.hide();
    const message =
      loadError instanceof GeoJsonLoadError
        ? 'The historical dataset failed to load.'
        : 'The globe failed to render the loaded dataset.';
    errorPanel.show(message, describeError(loadError));
  }
}

function mountAttribution(root: HTMLElement): void {
  const credit = document.createElement('div');
  credit.className = 'attribution';
  credit.innerHTML = [
    '<strong>History Atlas</strong> — History has coordinates.',
    ' <img src="/cesiumjs-logomark.svg" alt="CesiumJS" style="height:14px;vertical-align:middle;display:inline-block;margin:0 2px;"> ',
    'Powered by <a href="https://cesium.com/platform/cesiumjs/" target="_blank" rel="noopener">CesiumJS</a>.',
    ' Historical basemap: world, 100 CE.',
    ' Data source and license: see About.',
  ].join(' ');
  root.append(credit);
}

function describeError(error: unknown): string {
  if (error instanceof Error) {
    return error.name === error.message
      ? error.name
      : `${error.name}: ${error.message}`;
  }
  return String(error);
}
