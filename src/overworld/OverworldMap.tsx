import { useCallback, useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

import type { RegionTarget } from "../locationPages";
import { OVERWORLD_REGIONS } from "./regions";

const ATTRIBUTION =
  "Rendered from Pokémon HeartGold/SoulSilver map data · Pokémon © Nintendo, Creatures, GAME FREAK";

/** Whether the location index behind the region targets is usable. */
export type RegionStatus = "loading" | "ready" | "failed" | "empty";

type RegionLook = "rest" | "highlight" | "selected";

const LOOKS: Record<RegionLook, L.PathOptions> = {
  rest: { color: "#ffffff", weight: 1.5, opacity: 0.75, fillColor: "#ffffff", fillOpacity: 0 },
  highlight: { color: "#ffffff", weight: 3, opacity: 1, fillColor: "#ffffff", fillOpacity: 0.22 },
  selected: { color: "#ffd23f", weight: 4, opacity: 1, fillColor: "#ffd23f", fillOpacity: 0.3 },
};

/** Smallest on-screen width, in px, at which a framed region stays tappable. */
const MIN_REGION_PX = 24;

/**
 * Smallest matrix-cell width, in px, at which the whole-map opening view is
 * still usable; below it (phones) the map opens filling its height instead.
 */
const MIN_OPENING_CELL_PX = 16;

/** One region's Leaflet polygons and the location it selects. */
interface RegionLayer {
  readonly target: RegionTarget;
  readonly polygons: readonly L.Polygon[];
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

/** Apply the resting, highlighted, or selected look to one region's polygons. */
function styleRegion(layer: RegionLayer, look: RegionLook): void {
  for (const polygon of layer.polygons) {
    polygon.setStyle(LOOKS[look]);
    polygon.getElement()?.setAttribute("aria-pressed", String(look === "selected"));
  }
}

/** Keep framed selections clear of the encounter overlay. */
function selectionPadding(map: L.Map, detailOpen: boolean): L.FitBoundsOptions {
  const { x: width, y: height } = map.getSize();
  const wide = window.matchMedia("(min-width: 70rem)").matches;
  const atlas = map.getContainer().closest(".map-atlas");
  const mapTop = map.getContainer().getBoundingClientRect().top;
  const controlsBottom = atlas
    ?.querySelector(".overworld-map-controls")
    ?.getBoundingClientRect().bottom;
  const drawerTop = atlas?.querySelector(".encounter-drawer-shell")?.getBoundingClientRect().top;
  const drawer = atlas?.querySelector<HTMLElement>(".encounter-drawer");
  // Reserve the expanded height before an area's async tables arrive.
  const growth =
    detailOpen && drawer && !wide
      ? Math.max(0, Number.parseFloat(getComputedStyle(drawer).maxHeight) - drawer.offsetHeight)
      : 0;
  return {
    paddingTopLeft: L.point(
      24,
      controlsBottom === undefined ? 120 : controlsBottom - mapTop + (wide ? 48 : 16),
    ),
    paddingBottomRight: L.point(
      detailOpen && wide ? Math.min(544, width * 0.42) + 40 : 24,
      !wide && drawerTop !== undefined ? height - (drawerTop - mapTop) + growth + 16 : 100,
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
      attribution: ATTRIBUTION,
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
      const polygons = region.polygons.map((ring) =>
        L.polygon(
          ring.map(([x, y]) => map.unproject(L.point(x, y), OVERWORLD_REGIONS.image.maxNativeZoom)),
          {
            ...LOOKS.rest,
            dashArray: noEncounters ? "6 4" : undefined,
            className: "overworld-region",
            bubblingMouseEvents: false,
          },
        ),
      );
      const layer: RegionLayer = { target, polygons };
      const regionBounds = L.featureGroup([...polygons]).getBounds();
      const highlight = (): void => {
        if (target.choiceKey !== selectedKeyRef.current) styleRegion(layer, "highlight");
        for (const polygon of polygons) polygon.openTooltip();
      };
      // Leaflet closes a tooltip on mouseout and blur; the selected region
      // keeps its label as the map's "you are here".
      const rest = (): void => {
        if (target.choiceKey === selectedKeyRef.current) {
          for (const polygon of polygons) polygon.openTooltip();
          return;
        }
        styleRegion(layer, "rest");
        for (const polygon of polygons) polygon.closeTooltip();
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
      // A region split into several rings (cells at different ground heights)
      // gets one label and one keyboard stop, on its first ring; the other
      // rings respond to the pointer the same way.
      for (const [index, polygon] of polygons.entries()) {
        if (index === 0) {
          const tip = document.createElement("div");
          const label = document.createElement("strong");
          label.textContent = target.label;
          const action = document.createElement("span");
          action.className = "overworld-tooltip-action";
          action.textContent = noEncounters
            ? "No wild encounters published"
            : "View wild Pokémon ▸";
          tip.append(label, action);
          polygon.bindTooltip(tip, {
            direction: "top",
            className: "overworld-tooltip",
            opacity: 1,
          });
        }
        polygon.on("mouseover", highlight);
        polygon.on("mouseout", rest);
        polygon.on("click", activate);
        polygon.addTo(map);
        const element = polygon.getElement();
        if (!element) continue;
        if (index > 0) {
          element.setAttribute("aria-hidden", "true");
          continue;
        }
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
      for (const layer of built) for (const polygon of layer.polygons) polygon.remove();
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
      for (const polygon of layer.polygons) {
        const focused = polygon.getElement() === document.activeElement;
        if (isSelected) {
          selected.push(polygon);
          polygon.openTooltip();
        } else if (!focused) {
          polygon.closeTooltip();
        }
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
      .flatMap((layer) => layer.polygons);
    map.fitBounds(L.featureGroup(polygons).getBounds(), {
      ...selectionPadding(map, detailOpen),
      maxZoom: OVERWORLD_REGIONS.image.maxNativeZoom,
      animate: animate(),
    });
  };
  const showing = selectedLabel === null ? "" : `; still showing ${selectedLabel}`;
  const status =
    regionStatus === "loading"
      ? "Loading map regions…"
      : regionStatus === "failed"
        ? "Map regions are unavailable. Use Retry in the Areas & time panel."
        : regionStatus === "empty"
          ? "No published datasets, so the map has no regions."
          : empty !== null
            ? `${empty.label} has no published wild encounters${showing}.`
            : selectedTarget !== null
              ? `Selected: ${selectedTarget.label}`
              : selectedLabel !== null
                ? `${selectedLabel} is not an overworld region; its encounters are shown in the Wild Pokémon panel.`
                : "Select a region to view its published wild encounters.";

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
          Zoom {zoomLimits.percent}%
        </span>
      </div>
      <div className="overworld-map-info map-overlay">
        <p className="overworld-legend">
          <span className="overworld-legend-item">
            <span className="overworld-legend-line" aria-hidden="true" /> Wild encounters published
          </span>
          <span className="overworld-legend-item">
            <span className="overworld-legend-line overworld-legend-dashed" aria-hidden="true" />{" "}
            None published
          </span>
          <span className="overworld-legend-item">
            <span className="overworld-legend-line overworld-legend-selected" aria-hidden="true" />{" "}
            Selected
          </span>
        </p>
        <p className="overworld-gesture-hint">
          Drag to pan; use the zoom buttons or pinch to zoom.
        </p>
        <p className="overworld-map-status" role="status" aria-live="polite">
          {status}
          {ready && empty === null && selectedLabel !== null && (
            <>
              {" "}
              <button type="button" className="text-button" onClick={onShowDetail}>
                Show wild Pokémon
              </button>
            </>
          )}
        </p>
        <button
          type="button"
          className="find-area-button"
          disabled={selectedTarget === null}
          onClick={findSelectedArea}
        >
          Find selected area
        </button>
      </div>
    </div>
  );
}
