import { useCallback, useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

import type { RegionTarget } from "../locationPages";
import { OVERWORLD_REGIONS } from "./regions";

const ATTRIBUTION =
  "Rendered from Pokémon HeartGold/SoulSilver map data · Pokémon © Nintendo, Creatures, GAME FREAK";

/** Whether the location index behind the region targets is usable. */
export type RegionStatus = "loading" | "ready" | "failed" | "empty";

type RegionLook = "rest" | "selected";

const LOOKS: Record<RegionLook, L.PathOptions> = {
  rest: { color: "#ffffff", weight: 2, dashArray: "3", opacity: 0, fillOpacity: 0 },
  selected: { color: "#ffffff", weight: 2, dashArray: "3", opacity: 1, fillOpacity: 0 },
};

/** Smallest on-screen width, in px, at which a framed region stays tappable. */
const MIN_REGION_PX = 24;

/**
 * Smallest matrix-cell width, in px, at which the whole-map opening view is
 * still usable; below it (phones) the map opens filling its height instead.
 */
const MIN_OPENING_CELL_PX = 16;

/** One region's compound Leaflet shape and the location it selects. */
interface RegionLayer {
  readonly target: RegionTarget;
  readonly polygon: L.Polygon;
}

function imageBounds(): L.LatLngBounds {
  const { width, height, maxNativeZoom } = OVERWORLD_REGIONS.image;
  return L.latLngBounds(
    L.CRS.Simple.pointToLatLng(L.point(0, height), maxNativeZoom),
    L.CRS.Simple.pointToLatLng(L.point(width, 0), maxNativeZoom),
  );
}

function animate(): boolean {
  return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Apply selection styling without changing the region's hit target. */
function styleRegion(layer: RegionLayer, look: RegionLook): void {
  layer.polygon.setStyle(LOOKS[look]);
  layer.polygon.getElement()?.setAttribute("aria-pressed", String(look === "selected"));
}

function measureDrawerLayout(
  atlas: Element | null,
  detailOpen: boolean,
): {
  readonly sideOverlay: boolean;
  readonly width: number;
  readonly clearance: number;
  readonly top: number | undefined;
  readonly growth: number;
} {
  const shell = atlas?.querySelector<HTMLElement>(".encounter-drawer-shell");
  if (atlas === null || shell === null || shell === undefined) {
    return { sideOverlay: false, width: 0, clearance: 0, top: undefined, growth: 0 };
  }
  const shellRect = shell.getBoundingClientRect();
  const shellStyle = getComputedStyle(shell);
  const clearanceValue = Number.parseFloat(
    shellStyle.getPropertyValue("--encounter-drawer-clearance"),
  );
  const drawer = atlas.querySelector<HTMLElement>(".encounter-drawer");
  // Reserve the expanded height before an area's async tables arrive.
  const growth =
    detailOpen && drawer !== null && shellStyle.position !== "absolute"
      ? Math.max(0, Number.parseFloat(getComputedStyle(drawer).maxHeight) - drawer.offsetHeight)
      : 0;
  return {
    sideOverlay: shellStyle.position === "absolute",
    width: shellRect.width,
    clearance: Number.isFinite(clearanceValue) && clearanceValue >= 0 ? clearanceValue : 0,
    top: shellRect.top,
    growth,
  };
}

/** Keep framed selections clear of the encounter overlay. */
function selectionPadding(map: L.Map, detailOpen: boolean): L.FitBoundsOptions {
  const height = map.getSize().y;
  const atlas = map.getContainer().closest(".map-atlas");
  const mapTop = map.getContainer().getBoundingClientRect().top;
  const controlsBottom = atlas
    ?.querySelector(".overworld-map-controls")
    ?.getBoundingClientRect().bottom;
  const layout = measureDrawerLayout(atlas, detailOpen);
  return {
    paddingTopLeft: L.point(
      24,
      controlsBottom === undefined ? 120 : controlsBottom - mapTop + (layout.sideOverlay ? 48 : 16),
    ),
    paddingBottomRight: L.point(
      detailOpen && layout.sideOverlay ? layout.width + layout.clearance : 24,
      !layout.sideOverlay && layout.top !== undefined
        ? height - (layout.top - mapTop) + layout.growth + 16
        : 100,
    ),
  };
}

function fitsVisibleMap(map: L.Map, bounds: L.LatLngBounds, padding: L.FitBoundsOptions): boolean {
  const northEast = map.latLngToContainerPoint(bounds.getNorthEast());
  const southWest = map.latLngToContainerPoint(bounds.getSouthWest());
  const size = map.getSize();
  const topLeft = L.point(padding.paddingTopLeft ?? [0, 0]);
  const bottomRight = L.point(padding.paddingBottomRight ?? [0, 0]);
  return (
    northEast.x <= size.x - bottomRight.x &&
    southWest.x >= topLeft.x &&
    northEast.y >= topLeft.y &&
    southWest.y <= size.y - bottomRight.y &&
    northEast.x - southWest.x >= MIN_REGION_PX
  );
}

export function OverworldMap({
  targets,
  selectedKey,
  selectedLabel,
  setSelectedKey,
  regionStatus,
  onShowDetail,
  detailOpen,
}: {
  readonly targets: readonly RegionTarget[];
  readonly selectedKey: string;
  /** The Area selector's label for the current choice, if any. */
  readonly selectedLabel: string | null;
  readonly setSelectedKey: (key: string) => void;
  readonly regionStatus: RegionStatus;
  readonly onShowDetail: () => void;
  readonly detailOpen: boolean;
}): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const [layers, setLayers] = useState<readonly RegionLayer[]>([]);
  const [zoomLimits, setZoomLimits] = useState({
    atMin: true,
    atMax: false,
    percent: 0,
  });
  const selectedKeyRef = useRef(selectedKey);
  const panFromKeyRef = useRef<string | null>(null);
  const detailOpenRef = useRef(detailOpen);
  detailOpenRef.current = detailOpen;
  const [emptySelection, setEmptySelection] = useState<{
    readonly label: string;
    readonly whileSelected: string;
  } | null>(null);

  const showWholeMap = useCallback(() => {
    mapRef.current?.fitBounds(imageBounds(), { animate: animate() });
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const image = OVERWORLD_REGIONS.image;
    const bounds = imageBounds();
    const map = L.map(container, {
      crs: L.CRS.Simple,
      zoomControl: false,
      attributionControl: false,
      keyboard: true,
      scrollWheelZoom: true,
      // The map is far wider than tall; quarter-step zoom lets the whole map fit.
      zoomSnap: 0.25,
      maxZoom: image.maxNativeZoom + 2,
      // Edge regions need room to sit above/beside the floating detail panel.
      maxBounds: bounds.pad(0.5),
      maxBoundsViscosity: 1,
    });
    mapRef.current = map;
    const updateZoomLimits = (): void => {
      setZoomLimits({
        atMin: map.getZoom() <= map.getMinZoom(),
        atMax: map.getZoom() >= map.getMaxZoom(),
        percent: Math.round(100 * 2 ** (map.getZoom() - image.maxNativeZoom)),
      });
    };
    const fitWhole = (): void => {
      map.setMinZoom(map.getBoundsZoom(bounds, false));
      if (map.getZoom() < map.getMinZoom()) map.fitBounds(bounds, { animate: false });
      updateZoomLimits();
    };
    // Open on the whole map unless that leaves a matrix cell too small to tap;
    // then fill the map's height instead.
    const wholeZoom = map.getBoundsZoom(bounds, false);
    const cellPx = 512 * 2 ** (wholeZoom - image.maxNativeZoom);
    map.setView(
      bounds.getCenter(),
      cellPx < MIN_OPENING_CELL_PX ? map.getBoundsZoom(bounds, true) : wholeZoom,
      { animate: false },
    );
    fitWhole();
    map.on("zoomend", updateZoomLimits);
    L.tileLayer("/overworld/tiles/{z}/{x}/{y}.webp", {
      maxZoom: image.maxNativeZoom + 2,
      maxNativeZoom: image.maxNativeZoom,
      minNativeZoom: 0,
      tileSize: image.tileSize,
      noWrap: true,
      bounds,
      className: "overworld-tile",
    }).addTo(map);
    const observer = new ResizeObserver(() => {
      map.invalidateSize({ pan: false });
      fitWhole();
    });
    observer.observe(container);
    return () => {
      observer.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Build the region layers once per target set; selection only restyles them,
  // so a keyboard user's focused region survives activating it.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || regionStatus !== "ready") {
      setLayers([]);
      return undefined;
    }
    const targetById = new Map(targets.map((target) => [target.areaId, target]));
    const built: RegionLayer[] = [];
    for (const region of OVERWORLD_REGIONS.regions) {
      const target = targetById.get(region.areaId);
      // An area the published index does not list has no label or selection
      // to offer, so it is not drawn as a region.
      if (!target) continue;
      const noEncounters = target.choiceKey === null;
      const activate = (): void => {
        if (target.choiceKey === null) {
          setEmptySelection({ label: target.label, whileSelected: selectedKeyRef.current });
        } else {
          setEmptySelection(null);
          setSelectedKey(target.choiceKey);
        }
      };
      // One SVG path per area; even-odd rings exclude holes from its hit target
      // and retain disconnected components without inventing connecting cells.
      const polygon = L.polygon(
        region.polygons.map((ring) =>
          ring.map(([x, y]) => map.unproject(L.point(x, y), OVERWORLD_REGIONS.image.maxNativeZoom)),
        ),
        {
          ...LOOKS.rest,
          fillRule: "evenodd",
          smoothFactor: 0,
          className: "overworld-region",
          bubblingMouseEvents: false,
        },
      );
      const layer: RegionLayer = { target, polygon };
      const regionBounds = polygon.getBounds();
      const highlight = (): void => {
        polygon.openTooltip();
      };
      // Leaflet closes a tooltip on mouseout and blur; the selected region
      // keeps its label as the map's "you are here".
      const rest = (): void => {
        if (target.choiceKey === selectedKeyRef.current) {
          polygon.openTooltip();
          return;
        }
        styleRegion(layer, "rest");
        polygon.closeTooltip();
      };
      // Keyboard focus also reveals regions hidden behind the supporting windows.
      const reveal = (): void => {
        const padding = selectionPadding(map, detailOpenRef.current);
        if (fitsVisibleMap(map, regionBounds, padding)) return;
        map.fitBounds(regionBounds, {
          ...padding,
          maxZoom: map.getZoom(),
          animate: animate(),
        });
      };
      const tip = document.createElement("div");
      const label = document.createElement("strong");
      label.textContent = target.label;
      const action = document.createElement("span");
      action.className = "overworld-tooltip-action";
      action.textContent = noEncounters ? "No encounters published" : "Encounters ▸";
      tip.append(label, action);
      polygon.bindTooltip(tip, {
        direction: "auto",
        className: "overworld-tooltip",
        opacity: 1,
      });
      polygon.on("mouseover", highlight);
      polygon.on("mouseout", rest);
      polygon.on("click", activate);
      polygon.addTo(map);
      const element = polygon.getElement();
      if (element) {
        element.setAttribute("tabindex", "0");
        element.setAttribute("role", "button");
        element.setAttribute(
          "aria-label",
          noEncounters ? `${target.label}, no wild encounters published` : target.label,
        );
        element.setAttribute("aria-pressed", "false");
        element.addEventListener("focus", () => {
          reveal();
          highlight();
        });
        element.addEventListener("blur", rest);
        element.addEventListener("keydown", (event) => {
          if (!(event instanceof KeyboardEvent) || (event.key !== "Enter" && event.key !== " "))
            return;
          event.preventDefault();
          event.stopPropagation();
          activate();
        });
      }
      built.push(layer);
    }
    setLayers(built);
    return () => {
      for (const layer of built) layer.polygon.remove();
    };
  }, [regionStatus, setSelectedKey, targets]);

  useEffect(() => {
    selectedKeyRef.current = selectedKey;
    const map = mapRef.current;
    if (!map) return;
    const selected: L.Polygon[] = [];
    for (const layer of layers) {
      const isSelected = layer.target.choiceKey !== null && layer.target.choiceKey === selectedKey;
      styleRegion(layer, isSelected ? "selected" : "rest");
      const polygon = layer.polygon;
      const focused = polygon.getElement() === document.activeElement;
      if (isSelected) {
        selected.push(polygon);
        polygon.openTooltip();
      } else if (!focused) {
        polygon.closeTooltip();
      }
    }
    // Frame the selection only when it changed after the regions first
    // appeared; the initial default selection keeps the opening view.
    const previous = panFromKeyRef.current;
    panFromKeyRef.current = selectedKey;
    if (previous === null || previous === selectedKey || selected.length === 0) return;
    const selectedBounds = L.featureGroup(selected).getBounds();
    const padding = selectionPadding(map, detailOpenRef.current);
    if (!fitsVisibleMap(map, selectedBounds, padding)) {
      map.fitBounds(selectedBounds, {
        ...padding,
        maxZoom: OVERWORLD_REGIONS.image.maxNativeZoom,
        animate: animate(),
      });
    }
  }, [layers, selectedKey]);

  const ready = regionStatus === "ready";
  const selectedTarget =
    layers.find(
      (layer) => layer.target.choiceKey !== null && layer.target.choiceKey === selectedKey,
    )?.target ?? null;
  const empty = emptySelection?.whileSelected === selectedKey ? emptySelection : null;
  const findSelectedArea = (): void => {
    const map = mapRef.current;
    if (!map || selectedTarget === null) return;
    const polygons = layers
      .filter((layer) => layer.target.choiceKey === selectedKey)
      .map((layer) => layer.polygon);
    map.fitBounds(L.featureGroup(polygons).getBounds(), {
      ...selectionPadding(map, detailOpen),
      maxZoom: OVERWORLD_REGIONS.image.maxNativeZoom,
      animate: animate(),
    });
  };
  const showing = selectedLabel === null ? "" : ` · Selected: ${selectedLabel}`;
  const status =
    regionStatus === "loading"
      ? "Loading map regions…"
      : regionStatus === "failed"
        ? "Regions unavailable. Retry in Areas."
        : regionStatus === "empty"
          ? "No regions published."
          : empty !== null
            ? `${empty.label}: no encounters published${showing}.`
            : selectedTarget !== null
              ? selectedTarget.label
              : selectedLabel !== null
                ? `${selectedLabel} · Off-map`
                : "Select an area.";

  return (
    <div className="overworld-map-section">
      <div
        ref={containerRef}
        className="overworld-map"
        role="region"
        aria-label="Johto and Kanto overworld map; arrow keys pan, plus and minus zoom"
      />
      <div className="overworld-map-controls map-overlay" aria-label="Map zoom controls">
        <button
          type="button"
          aria-label="Zoom in"
          title="Zoom in"
          disabled={zoomLimits.atMax}
          onClick={() => mapRef.current?.zoomIn(1, { animate: animate() })}
        >
          <span aria-hidden="true">+</span>
        </button>
        <button
          type="button"
          aria-label="Zoom out"
          title="Zoom out"
          disabled={zoomLimits.atMin}
          onClick={() => mapRef.current?.zoomOut(1, { animate: animate() })}
        >
          <span aria-hidden="true">−</span>
        </button>
        <button type="button" className="whole-map-button" onClick={showWholeMap}>
          Whole map
        </button>
        <span
          className="overworld-zoom-readout"
          title="100% is the native map tile scale"
          aria-live="polite"
        >
          {zoomLimits.percent}%
        </span>
      </div>
      <div className="overworld-map-info map-overlay">
        <div className="overworld-legend">
          <span className="overworld-legend-item">
            <span className="overworld-legend-selected" aria-hidden="true" /> Selected
          </span>
          <details className="map-credits">
            <summary aria-label="Map credits" title="Map credits">
              <span aria-hidden="true">ⓘ</span>
            </summary>
            <p>
              {ATTRIBUTION} · <a href="https://leafletjs.com">Leaflet</a>
            </p>
          </details>
        </div>
        <p className="overworld-map-status" role="status" aria-live="polite">
          {ready && empty === null && selectedLabel !== null && !detailOpen ? (
            <button type="button" className="text-button" onClick={onShowDetail}>
              {status}
            </button>
          ) : (
            status
          )}
        </p>
        <button
          type="button"
          className="find-area-button"
          aria-label="Locate selected area"
          title="Locate selected area"
          disabled={selectedTarget === null}
          onClick={findSelectedArea}
        >
          Locate
        </button>
      </div>
    </div>
  );
}
