import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

import type { RegionTarget } from "../locationPages";
import { OVERWORLD_REGIONS } from "./regions";

const ATTRIBUTION =
  "Rendered from Pokémon HeartGold/SoulSilver map data · Pokémon © Nintendo, Creatures, GAME FREAK";

const { width, height, maxNativeZoom, tileSize } = OVERWORLD_REGIONS.image;

const IMAGE_BOUNDS = L.latLngBounds(
  L.CRS.Simple.pointToLatLng(L.point(0, height), maxNativeZoom),
  L.CRS.Simple.pointToLatLng(L.point(width, 0), maxNativeZoom),
);

const RESTING_STYLE: L.PathOptions = { color: "#ffffff", weight: 2, dashArray: "3", opacity: 0 };

/** Smallest on-screen width, in px, at which a framed region stays tappable. */
const MIN_REGION_PX = 24;

/**
 * Smallest matrix-cell width, in px, at which the whole-map opening view is
 * still usable; below it (phones) the map opens filling its height instead.
 */
const MIN_OPENING_CELL_PX = 16;

/** A matrix cell's width in image px at `maxNativeZoom`; matches `CELL_SIZE` in scene_geometry.py. */
const MATRIX_CELL_PX = 512;

/** Padding, in px, kept around a region framed by `reveal`. */
const REVEAL_PADDING_PX = 24;

/** One region's compound Leaflet shape and the location it selects. */
interface RegionLayer {
  readonly target: RegionTarget;
  readonly polygon: L.Polygon;
}

function prefersMotion(): boolean {
  return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Bring `bounds` into view, at no more than `maxZoom`, unless it is already visible and tappable. */
function reveal(map: L.Map, bounds: L.LatLngBounds, maxZoom: number): void {
  const west = map.latLngToContainerPoint(bounds.getSouthWest()).x;
  const east = map.latLngToContainerPoint(bounds.getNorthEast()).x;
  if (map.getBounds().contains(bounds) && east - west >= MIN_REGION_PX) return;
  map.fitBounds(bounds, {
    padding: L.point(REVEAL_PADDING_PX, REVEAL_PADDING_PX),
    maxZoom,
    animate: prefersMotion(),
  });
}

/** The overworld map; selecting a region selects the same choice as the Area selector. */
export function OverworldMap({
  targets,
  selectedKey,
  onSelect,
}: {
  readonly targets: readonly RegionTarget[];
  readonly selectedKey: string;
  readonly onSelect: (key: string) => void;
}): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const [layers, setLayers] = useState<readonly RegionLayer[]>([]);
  const selectedKeyRef = useRef(selectedKey);
  const framedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const map = L.map(container, {
      crs: L.CRS.Simple,
      // The map is far wider than tall; quarter-step zoom lets the whole map fit.
      zoomSnap: 0.25,
      maxZoom: maxNativeZoom + 2,
      maxBounds: IMAGE_BOUNDS,
      maxBoundsViscosity: 1,
    });
    mapRef.current = map;
    const wholeZoom = map.getBoundsZoom(IMAGE_BOUNDS, false);
    const openingCellPx = MATRIX_CELL_PX * 2 ** (wholeZoom - maxNativeZoom);
    map.setView(
      IMAGE_BOUNDS.getCenter(),
      openingCellPx < MIN_OPENING_CELL_PX ? map.getBoundsZoom(IMAGE_BOUNDS, true) : wholeZoom,
      { animate: false },
    );
    L.tileLayer("/overworld/tiles/{z}/{x}/{y}.webp", {
      maxZoom: maxNativeZoom + 2,
      maxNativeZoom,
      minNativeZoom: 0,
      tileSize,
      noWrap: true,
      bounds: IMAGE_BOUNDS,
      className: "overworld-tile",
      attribution: ATTRIBUTION,
    }).addTo(map);
    const fitWhole = (): void => {
      map.invalidateSize({ pan: false });
      map.setMinZoom(map.getBoundsZoom(IMAGE_BOUNDS, false));
      if (map.getZoom() < map.getMinZoom()) map.fitBounds(IMAGE_BOUNDS, { animate: false });
    };
    fitWhole();
    const observer = new ResizeObserver(fitWhole);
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
    if (!map) return undefined;
    const targetById = new Map(targets.map((target) => [target.areaId, target]));
    const built: RegionLayer[] = [];
    for (const region of OVERWORLD_REGIONS.regions) {
      const target = targetById.get(region.areaId);
      // An area the published index does not list has no label or selection
      // to offer, so it is not drawn as a region.
      if (!target) continue;
      const { choiceKey, label } = target;
      // One SVG path per area; even-odd rings exclude holes from its hit target
      // and retain disconnected components without inventing connecting cells.
      const polygon = L.polygon(
        region.polygons.map((ring) =>
          ring.map(([x, y]) => map.unproject(L.point(x, y), maxNativeZoom)),
        ),
        {
          ...RESTING_STYLE,
          fillOpacity: 0,
          fillRule: "evenodd",
          smoothFactor: 0,
          className: "overworld-region",
          bubblingMouseEvents: false,
        },
      );
      // Leaflet's datatip opens on hover, focus and tap, so a region without
      // published encounters reports that without changing the selection.
      const tip = document.createElement("div");
      tip.append(Object.assign(document.createElement("strong"), { textContent: label }));
      tip.append(
        Object.assign(document.createElement("span"), {
          className: "overworld-tooltip-action",
          textContent: choiceKey === null ? "No encounters published" : "Encounters ▸",
        }),
      );
      polygon.bindTooltip(tip, { direction: "auto", className: "overworld-tooltip", opacity: 1 });
      const activate = (): void => {
        if (choiceKey !== null) onSelect(choiceKey);
      };
      // The selected region keeps its datatip as the map's "you are here".
      const keepSelectedLabel = (): void => {
        if (choiceKey !== null && choiceKey === selectedKeyRef.current) polygon.openTooltip();
      };
      polygon.on({ click: activate, mouseout: keepSelectedLabel }).addTo(map);
      const element = polygon.getElement();
      if (element) {
        element.setAttribute("tabindex", "0");
        element.setAttribute("role", "button");
        element.setAttribute(
          "aria-label",
          choiceKey === null ? `${label}, no wild encounters published` : label,
        );
        element.setAttribute("aria-pressed", "false");
        element.addEventListener("focus", () => {
          reveal(map, polygon.getBounds(), map.getZoom());
        });
        element.addEventListener("blur", keepSelectedLabel);
        element.addEventListener("keydown", (event) => {
          if (!(event instanceof KeyboardEvent) || (event.key !== "Enter" && event.key !== " "))
            return;
          event.preventDefault();
          event.stopPropagation();
          activate();
        });
      }
      built.push({ target, polygon });
    }
    setLayers(built);
    return () => {
      for (const layer of built) layer.polygon.remove();
    };
  }, [onSelect, targets]);

  useEffect(() => {
    selectedKeyRef.current = selectedKey;
    const map = mapRef.current;
    if (!map) return;
    const selected: L.Polygon[] = [];
    for (const { target, polygon } of layers) {
      const isSelected = target.choiceKey === selectedKey;
      polygon.setStyle({ opacity: isSelected ? 1 : 0 });
      polygon.getElement()?.setAttribute("aria-pressed", String(isSelected));
      if (isSelected) {
        selected.push(polygon);
        polygon.openTooltip();
      } else if (polygon.getElement() !== document.activeElement) {
        polygon.closeTooltip();
      }
    }
    // Frame the selection only when it changed after the regions first
    // appeared; the initial default selection keeps the opening view.
    const previous = framedKeyRef.current;
    framedKeyRef.current = selectedKey;
    if (previous === null || previous === selectedKey || selected.length === 0) return;
    // Opening the encounter panel may have just narrowed the map.
    map.invalidateSize({ pan: false });
    reveal(map, L.featureGroup(selected).getBounds(), maxNativeZoom);
  }, [layers, selectedKey]);

  const isOffMap =
    layers.length > 0 && !layers.some((layer) => layer.target.choiceKey === selectedKey);
  return (
    <div className="overworld-map-section">
      <div
        ref={containerRef}
        className="overworld-map"
        role="region"
        aria-label="Johto and Kanto overworld map; arrow keys pan, plus and minus zoom"
      />
      <button
        type="button"
        className="whole-map-button"
        onClick={() => mapRef.current?.fitBounds(IMAGE_BOUNDS, { animate: prefersMotion() })}
      >
        Whole map
      </button>
      {isOffMap && selectedKey !== "" && (
        <p className="overworld-map-note" role="status">
          The selected area is not on the overworld map.
        </p>
      )}
    </div>
  );
}
