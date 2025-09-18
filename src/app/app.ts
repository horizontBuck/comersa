import { CommonModule } from '@angular/common';
import { AfterViewInit, Component, computed } from '@angular/core';
import { Router, RouterOutlet, NavigationEnd, Event as RouterEvent } from '@angular/router';
import { AuthPocketbaseService } from './services/auth-pocketbase.service';
import { LocationTrackerService } from './services/location-tracker.service';
import Swal from 'sweetalert2';
import { filter } from 'rxjs/operators';              

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, CommonModule],
  templateUrl: './app.html',
  styleUrls: ['./app.scss'],
  standalone: true
})
export class App implements AfterViewInit {
  hideHeader = false;  // también oculta la navbar

  // Rutas donde NO queremos mostrar header + navbar
  private readonly HIDDEN_ROUTES = new Set(['/login', '/register']);

  constructor(
    private router: Router,
    private auth: AuthPocketbaseService,
    private tracker: LocationTrackerService
  ) {
    this.router.events.subscribe(() => {
      this.hideHeader = this.router.url === '/register';
    });
    this.router.events
      .pipe(
        // 👇 Type guard para que RxJS sepa que es NavigationEnd
        filter((ev: RouterEvent): ev is NavigationEnd => ev instanceof NavigationEnd)
      )
      .subscribe((ev: NavigationEnd) => {
        const path = ev.urlAfterRedirects.split('?')[0];
        this.hideHeader = this.HIDDEN_ROUTES.has(path);
      });


    // Si hay sesión ya iniciada al cargar la app, arranca el tracker
    if (this.auth.isLoggedIn()) {
      this.tracker.start();
    }
    
  }

  ngAfterViewInit() {}
 

  get locationText() {
    const p = this.tracker.position();
    return p ? `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}` : 'Cargando...';
  }

  

  async onLogout(): Promise<void> {
    const res = await Swal.fire({
      title: '¿Cerrar sesión?',
      text: 'Tu ubicación dejará de actualizarse',
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Sí, salir',
      cancelButtonText: 'Cancelar'
    });

    if (res.isConfirmed) {
      this.tracker.stop();
      this.auth.logout();
      await this.router.navigate(['/login']);
    }
  }

  toggleGeo() {
    this.tracker.toggleAndPersist().catch(err => {
      console.warn('No se pudo actualizar status en PB', err);
    });
  }
  get trackerActive() { return this.tracker.active(); } // para el template
  
}
