"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";

export type Harbour = {
  site_id: string;
  name: string;
  site_kind: string;
  coastal_sector: string;
  lat_sea: string;
  lon_sea: string;
  verification_status: string;
};

type Props = {
  sites: Harbour[];
  selected: string;
  values: Record<string, number | null>;
  onSelect: (id: string) => void;
};

const TILE = 256;
function project(lon: number, lat: number, zoom: number) {
  const size = TILE * 2 ** zoom;
  const x = ((lon + 180) / 360) * size;
  const sin = Math.sin(
    (Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI) / 180,
  );
  const y = (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size;
  return { x, y, size };
}
function unproject(x: number, y: number, zoom: number): [number, number] {
  const size = TILE * 2 ** zoom;
  const lon = (x / size) * 360 - 180;
  const lat =
    (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / size))) * 180) / Math.PI;
  return [lon, lat];
}

export default function HarbourMap({
  sites,
  selected,
  values,
  onSelect,
}: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 720, height: 440 });
  const [zoom, setZoom] = useState(7);
  const [center, setCenter] = useState<[number, number]>([80.7, 7.85]);
  const drag = useRef<{
    x: number;
    y: number;
    center: [number, number];
  } | null>(null);
  useEffect(() => {
    if (!root.current) return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) setSize({ width: rect.width, height: rect.height });
    });
    observer.observe(root.current);
    return () => observer.disconnect();
  }, []);

  const centerPx = useMemo(
    () => project(center[0], center[1], zoom),
    [center, zoom],
  );
  const tiles = useMemo(() => {
    const minX = Math.floor((centerPx.x - size.width / 2) / TILE);
    const maxX = Math.floor((centerPx.x + size.width / 2) / TILE);
    const minY = Math.floor((centerPx.y - size.height / 2) / TILE);
    const maxY = Math.floor((centerPx.y + size.height / 2) / TILE);
    const grid: {
      x: number;
      y: number;
      left: number;
      top: number;
      key: string;
    }[] = [];
    for (let y = minY; y <= maxY; y += 1)
      for (let x = minX; x <= maxX; x += 1) {
        const wrappedX = ((x % 2 ** zoom) + 2 ** zoom) % 2 ** zoom;
        if (y < 0 || y >= 2 ** zoom) continue;
        grid.push({
          x: wrappedX,
          y,
          left: x * TILE - centerPx.x + size.width / 2,
          top: y * TILE - centerPx.y + size.height / 2,
          key: `${zoom}/${wrappedX}/${y}`,
        });
      }
    return grid;
  }, [centerPx, size, zoom]);

  const pan = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    const dx = event.clientX - drag.current.x;
    const dy = event.clientY - drag.current.y;
    setCenter(
      unproject(drag.current.center[0] - dx, drag.current.center[1] - dy, zoom),
    );
  };
  const startPan = (event: React.PointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest("button")) return;
    const centerPoint = project(center[0], center[1], zoom);
    drag.current = {
      x: event.clientX,
      y: event.clientY,
      center: [centerPoint.x, centerPoint.y],
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const stopPan = () => {
    drag.current = null;
  };
  const zoomTo = (next: number) => setZoom(Math.max(6, Math.min(11, next)));

  return (
    <div
      className="map-wrap"
      ref={root}
      onPointerDown={startPan}
      onPointerMove={pan}
      onPointerUp={stopPan}
      onPointerCancel={stopPan}
      role="group"
      aria-label="Map of the dataset’s offshore sampling locations in Sri Lanka"
    >
      <div className="map-tile-layer" aria-hidden="true">
        {tiles.map((tile) => (
          <Image
            key={tile.key}
            src={`https://tile.openstreetmap.org/${zoom}/${tile.x}/${tile.y}.png`}
            alt=""
            width={TILE}
            height={TILE}
            unoptimized
            draggable={false}
            style={{ left: tile.left, top: tile.top }}
          />
        ))}
      </div>
      <div className="map-shade" aria-hidden="true" />
      {sites.map((site) => {
        const point = project(Number(site.lon_sea), Number(site.lat_sea), zoom);
        const left = point.x - centerPx.x + size.width / 2;
        const top = point.y - centerPx.y + size.height / 2;
        const rate = values[site.site_id];
        const tone =
          rate == null
            ? "unknown"
            : rate > 70
              ? "favourable"
              : rate > 45
                ? "mixed"
                : "exposed";
        return (
          <button
            key={site.site_id}
            type="button"
            className={`map-marker ${tone} ${selected === site.site_id ? "selected" : ""}`}
            style={{ left, top }}
            onClick={() => onSelect(site.site_id)}
            aria-label={`${site.name}, ${rate == null ? "no compatible observations" : `${rate.toFixed(0)} percent of valid days below threshold`}`}
            title={site.name}
          >
            <span className="marker-core" />
            {selected === site.site_id && (
              <span
                className="marker-label"
                style={{ top: top > size.height - 38 ? -32 : -6 }}
              >
                {site.name}
              </span>
            )}
          </button>
        );
      })}
      <div className="map-controls">
        <button aria-label="Zoom in" onClick={() => zoomTo(zoom + 1)}>
          +
        </button>
        <button aria-label="Zoom out" onClick={() => zoomTo(zoom - 1)}>
          −
        </button>
        <button
          aria-label="Center map on Sri Lanka"
          onClick={() => {
            setCenter([80.7, 7.85]);
            setZoom(7);
          }}
        >
          ⌖
        </button>
      </div>
      <div className="map-key">
        <span className="key-dot green" />
        ≥70% <span className="key-dot amber" />
        45–70% <span className="key-dot red" />
        &lt;45% <span className="key-dot gray" />
        No data
      </div>
      <div className="map-attribution">
        ©{" "}
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noreferrer"
        >
          OpenStreetMap
        </a>{" "}
        contributors · offshore sample locations
      </div>
    </div>
  );
}
