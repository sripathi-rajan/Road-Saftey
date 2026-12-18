'use client';
import { useEffect } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';

const iconCache: Record<string, L.DivIcon> = {};
export function markerIcon(color: string, label?: string): L.DivIcon {
  const key = `${color}-${label ?? ''}`;
  if (!iconCache[key]) {
    iconCache[key] = L.divIcon({
      className: '',
      html: `<div style="width:22px;height:22px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:${color};border:2.5px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4);display:flex;align-items:center;justify-content:center"><span style="transform:rotate(45deg);color:#fff;font:700 10px/1 sans-serif">${label ?? ''}</span></div>`,
      iconSize: [22, 22], iconAnchor: [11, 22], popupAnchor: [0, -22],
    });
  }
  return iconCache[key];
}

export interface MapMarker { id: string; lat: number; lng: number; color: string; label?: string; popup?: string }

function FitBounds({ points }: { points: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (points.length === 1) map.setView(points[0], 14);
    else if (points.length > 1) map.fitBounds(L.latLngBounds(points), { padding: [40, 40] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points.length]);
  return null;
}

function MapClickHandler({ onClick }: { onClick?: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onClick?.(e.latlng.lat, e.latlng.lng) });
  return null;
}

export default function MapView({ markers, route, center, zoom = 13, className = '', onClick }: {
  markers: MapMarker[]; route?: [number, number][]; center?: [number, number]; zoom?: number; className?: string;
  onClick?: (lat: number, lng: number) => void;
}) {
  const pts: [number, number][] = markers.map(m => [m.lat, m.lng] as [number, number]);
  if (route) pts.push(...route);
  const c: [number, number] = center ?? pts[0] ?? [9.925, 78.119];
  return (
    <MapContainer center={c} zoom={zoom} className={className} style={{ height: '100%', width: '100%' }}>
      {onClick && <MapClickHandler onClick={onClick} />}
      <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="© OpenStreetMap" />
      {markers.map(m => (
        <Marker key={m.id} position={[m.lat, m.lng]} icon={markerIcon(m.color, m.label)}>
          {m.popup && <Popup>{m.popup}</Popup>}
        </Marker>
      ))}
      {route && route.length > 1 && <Polyline positions={route} color="#dc2626" weight={4} dashArray="6 8" />}
      <FitBounds points={pts} />
    </MapContainer>
  );
}
