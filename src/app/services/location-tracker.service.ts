// src/app/services/location-tracker.service.ts
import { Injectable, OnDestroy, signal } from '@angular/core';
import { AuthPocketbaseService } from './auth-pocketbase.service';

type LatLng = { lat: number; lng: number };
const MANAGUA: LatLng = { lat: 12.114993, lng: -86.236174 };

@Injectable({ providedIn: 'root' })
export class LocationTrackerService implements OnDestroy {
  position = signal<LatLng | null>(null);
  active   = signal<boolean>(true);   // se sobre-escribe con status de PB

  private watchId: number | null = null;
  private tickId: any = null;
  private lastSent: LatLng | null = null;

  private readonly INTERVAL_MS = 1000;
  private readonly MIN_MOVE_METERS = 5;
  private readonly QUEUE_KEY = 'loc_queue_v1';

  constructor(private auth: AuthPocketbaseService) {
    // inicializa desde el modelo autenticado si existe
    const m = this.auth.pb.authStore.model as any;
    if (m && typeof m.status === 'boolean') this.active.set(!!m.status);
    window.addEventListener('online', this.flushQueue);
  }
  ngOnDestroy(): void {
    this.stop();
    window.removeEventListener('online', this.flushQueue);
  }

  /** Alterna y persiste en DB (optimista) */
  async toggleAndPersist(): Promise<void> {
    const prev = this.active();
    const next = !prev;
    this.active.set(next);
    try {
      await this.auth.updateMyFields({ status: next }); // 👈 guarda boolean en DB
    } catch (e) {
      this.active.set(prev); // rollback si falla
      throw e;
    }
  }

  start(): void {
    // vuelve a leer status por si cambió fuera
    const m = this.auth.pb.authStore.model as any;
    if (m && typeof m.status === 'boolean') this.active.set(!!m.status);

    this.position.set({ ...MANAGUA });
    void this.commitIfNeeded();

    if (!('geolocation' in navigator)) { this.startCommitInterval(); return; }

    this.watchId = navigator.geolocation.watchPosition(
      ({ coords }) => {
        const pos = { lat: coords.latitude, lng: coords.longitude };
        this.position.set(pos);
        void this.commitIfNeeded();
      },
      () => { this.position.set({ ...MANAGUA }); void this.commitIfNeeded(); },
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 8000 }
    );

    this.startCommitInterval();
  }

  private startCommitInterval() {
    if (this.tickId) clearInterval(this.tickId);
    this.tickId = setInterval(() => this.commitIfNeeded(), this.INTERVAL_MS);
  }

  stop(): void {
    if (this.watchId != null && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
    }
    if (this.tickId) { clearInterval(this.tickId); this.tickId = null; }
  }

  private async commitIfNeeded(): Promise<void> {
    const pos = this.position();
    const userId = this.auth.getCurrentUserId();
    if (!pos || !userId) return;

    if (!this.active()) return;         // ⛔ status=false → no enviar
    if (!navigator.onLine) { this.enqueue(pos); return; }
    if (this.lastSent && this.distanceMeters(this.lastSent, pos) < this.MIN_MOVE_METERS) return;

    try {
      await this.auth.updateMyLocation(pos.lat, pos.lng);
      this.lastSent = { ...pos };
      await this.flushQueue();
    } catch { this.enqueue(pos); }
  }

  private enqueue(p: LatLng) {
    const q = this.readQueue(); q.push({ ...p, at: Date.now() });
    localStorage.setItem(this.QUEUE_KEY, JSON.stringify(q));
  }
  private flushQueue = async () => {
    if (!navigator.onLine || !this.active()) return;
    const q = this.readQueue(); if (!q.length) return;
    const last = q[q.length - 1];
    try { await this.auth.updateMyLocation(last.lat, last.lng); this.lastSent = { lat: last.lat, lng: last.lng }; localStorage.removeItem(this.QUEUE_KEY); } catch {}
  };
  private readQueue(): Array<LatLng & { at: number }> {
    try { return JSON.parse(localStorage.getItem(this.QUEUE_KEY) ?? '[]'); } catch { return []; }
  }

  private distanceMeters(a: LatLng, b: LatLng): number {
    const R = 6371000, dLat = this.deg2rad(b.lat - a.lat), dLng = this.deg2rad(b.lng - a.lng);
    const lat1 = this.deg2rad(a.lat), lat2 = this.deg2rad(b.lat);
    const h = Math.sin(dLat/2)**2 + Math.cos(lat1)*Math.cos(lat2)*Math.sin(dLng/2)**2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  private deg2rad(d: number) { return d * (Math.PI / 180); }
}
