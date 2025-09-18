import { Component, OnInit, signal, ViewChild, inject, effect, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { GoogleMap, MapInfoWindow, MapMarker } from '@angular/google-maps';
import { LocationTrackerService } from '@app/services/location-tracker.service';



type Marker = {
  position: google.maps.LatLngLiteral;
  title: string;
  infoContent?: string;
  icon?: google.maps.Icon | google.maps.Symbol | string;
};
const MANAGUA: google.maps.LatLngLiteral = { lat: 12.114993, lng: -86.236174 };

@Component({
  selector: 'app-maps',
  standalone: true,
  imports: [CommonModule, GoogleMap, MapMarker, MapInfoWindow],
  template: `
    <div class="w-full h-full">
      <!-- Autocomplete opcional -->
      <input
        *ngIf="useAutocomplete"
        #search
        class="autocomplete"
        type="text"
        placeholder="Buscar ubicación"
        (focus)="initAutocomplete(search)"
      />

      <google-map
        height="90vh"
        width="100%"
        [center]="center()"
        [zoom]="zoom()"
        [options]="mapOptions"
      >
        <map-marker
          *ngFor="let m of markers()"
          [position]="m.position"
          [title]="m.title"
          (mapClick)="openInfo(m, marker)"
          #marker="mapMarker"
        ></map-marker>

        <map-info-window>{{ selectedInfo }}</map-info-window>
      </google-map>
    </div>
  `,
  styles: [`
    .autocomplete {
      position: absolute;
      z-index: 10;
      top: 95px;
      left: 50%;
      transform: translateX(-50%);
      width: min(90%, 480px);
      padding: 10px 14px;
      border: 1px solid #ddd;
      border-radius: 12px;
      background: #fff;
      box-shadow: 0 4px 16px rgba(0,0,0,.08);
    }
  `]
})
export class MapsComponent implements OnInit{
  @ViewChild(MapInfoWindow) infoWindow!: MapInfoWindow;

  private tracker = inject(LocationTrackerService);
  trackingActive = computed(() => this.tracker.active()); // para el template
  // ✅ Managua por defecto
  center = signal<google.maps.LatLngLiteral>(MANAGUA);
  zoom = signal(13);

  markers = signal<Marker[]>([
    { position: MANAGUA, title: 'Inicio en Managua', infoContent: 'Ubicación por defecto' },
  ]);

  selectedInfo: string | null = null;
  private userPosition: google.maps.LatLngLiteral | null = null;

  mapOptions: google.maps.MapOptions = {
    mapTypeControl: false,
    streetViewControl: false,
    fullscreenControl: false,
  };

  useAutocomplete = true;

  
  initAutocomplete(input: HTMLInputElement) {
    if (!('google' in window) || !(google as any).maps?.places) return;
    const ac = new google.maps.places.Autocomplete(input, { fields: ['geometry', 'name'] });
    ac.addListener('place_changed', () => {
      const place = ac.getPlace();
      const loc = place.geometry?.location;
      if (loc) {
        const position = { lat: loc.lat(), lng: loc.lng() };
        this.center.set(position);
        this.zoom.set(15);
        this.markers.update(arr => [
          ...arr,
          { position, title: place.name ?? 'Búsqueda', infoContent: place.name ?? '' }
        ]);
      }
    });
  }
  
  /** Botón para recentrar al último punto del usuario (si existe) */
  recenterToUser(): void {
    if (this.userPosition) {
      this.center.set(this.userPosition);
      this.zoom.set(15);
    } else {
      // Si aún no había permiso o no se obtuvo, reintenta
      this.tryGetUserLocation();
    }
  }

  ngOnInit() {
    // 1. Intento inicial
    this.tryGetUserLocation();

    // 2. Vincular tracker en tiempo real
    effect(() => {
      const pos = this.tracker.position();
      if (!pos) return;
      this.center.set(pos);
      this.zoom.set(15);
      this.upsertMyLocationMarker(pos);
    });
  }
  toggleTracking() {
    this.tracker.toggleAndPersist().catch(err => console.warn('No se pudo actualizar status', err));
    }
  
  private tryGetUserLocation(): void {
    if (!('geolocation' in navigator)) return;
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const pos = { lat: coords.latitude, lng: coords.longitude };
        this.userPosition = pos;
        this.center.set(pos);
        this.zoom.set(15);
        this.upsertMyLocationMarker(pos);
      },
      (err) => {
        console.warn('No se pudo obtener ubicación, usando Managua:', err);
        this.center.set(MANAGUA);
        this.zoom.set(13);
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 }
    );
  }

  private upsertMyLocationMarker(pos: google.maps.LatLngLiteral): void {
    const icon: google.maps.Symbol = {
      path: google.maps.SymbolPath.CIRCLE,
      scale: 6,
      fillOpacity: 1,
      strokeWeight: 2,
    };
    this.markers.update((list) => {
      const idx = list.findIndex((m) => m.title === 'Mi ubicación');
      const myMarker: Marker = {
        position: pos,
        title: 'Mi ubicación',
        infoContent: 'Estás aquí',
        icon,
      };
      if (idx >= 0) {
        const copy = [...list];
        copy[idx] = myMarker;
        return copy;
      }
      return [...list, myMarker];
    });
  }

  openInfo(m: Marker, markerRef: MapMarker): void {
    this.selectedInfo = m.infoContent ?? m.title;
    this.infoWindow.open(markerRef);
  }
}