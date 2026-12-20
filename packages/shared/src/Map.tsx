'use client';
import { useEffect } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Polyline, Circle, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';

const iconCache: Record<string, L.DivIcon> = {};
export function markerIcon(color: string, label?: string): L.DivIcon {
  const key = `${color}-${label ?? ''}`;
  if (!iconCache[key]) {
    iconCache[key] = L.divIcon({
      className: '',
      html: `<div style="width:30px;height:30px;display:flex;align-items:center;justify-content:center;border-radius:9999px;background:${color};border:2.5px solid #fff;box-shadow:0 2px 8px rgba(15,23,42,0.38);color:#fff;font:800 11px/1 Inter,system-ui,sans-serif;letter-spacing:-0.01em">${label ?? ''}</div>`,
      iconSize: [30, 30], iconAnchor: [15, 15], popupAnchor: [0, -17],
    });
  }
  return iconCache[key];
}

export interface MapMarker { id: string; lat: number; lng: number; color: string; label?: string; popup?: string }
export interface MapCircle { id: string; lat: number; lng: number; radius: number; color?: string; fillOpacity?: number }

function FitBounds({ points }: { points: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (points.length === 1) map.setView(points[0], 14);
    else if (points.length > 1) map.fitBounds(L.latLngBounds(points), { padding: [44, 44], maxZoom: 15 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points.length]);
  return null;
}

function MapClickHandler({ onClick }: { onClick?: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onClick?.(e.latlng.lat, e.latlng.lng) });
  return null;
}

export default function MapView({ markers, route, center, zoom = 13, className = '', onClick, circles, routeColor = '#dc2626' }: {
  markers: MapMarker[]; route?: [number, number][]; center?: [number, number]; zoom?: number; className?: string;
  onClick?: (lat: number, lng: number) => void; circles?: MapCircle[]; routeColor?: string;
}) {
  const pts: [number, number][] = markers.map(m => [m.lat, m.lng] as [number, number]);
  if (route) pts.push(...route);
  const c: [number, number] = center ?? pts[0] ?? [9.925, 78.119];
  return (
    <MapContainer center={c} zoom={zoom} className={className} style={{ height: '100%', width: '100%' }} zoomControl={false} attributionControl={true}>
      {onClick && <MapClickHandler onClick={onClick} />}
      <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="© OpenStreetMap" />
      {(circles ?? []).map(c2 => (
        <Circle key={c2.id} center={[c2.lat, c2.lng]} radius={c2.radius} pathOptions={{ color: c2.color ?? '#dc2626', fillColor: c2.color ?? '#dc2626', fillOpacity: c2.fillOpacity ?? 0.14, weight: 1.5 }} />
      ))}
      {markers.map(m => (
        <Marker key={m.id} position={[m.lat, m.lng]} icon={markerIcon(m.color, m.label)}>
          {m.popup && <Popup>{m.popup}</Popup>}
        </Marker>
      ))}
      {route && route.length > 1 && <Polyline positions={route} pathOptions={{ color: routeColor, weight: 5, dashArray: '2 10', lineCap: 'round' }} />}
      <FitBounds points={pts} />
    </MapContainer>
  );
}
