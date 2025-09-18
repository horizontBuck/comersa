// src/app/pages/auth/login.component.ts
import { Component, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import Swal from 'sweetalert2';
import { AuthPocketbaseService } from '../../services/auth-pocketbase.service';
import type { RecordModel } from 'pocketbase';
import { LocationTrackerService } from '../../services/location-tracker.service';
@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.scss']
})
export class LoginComponent {
  private fb = inject(FormBuilder);
  private auth = inject(AuthPocketbaseService);
  private router = inject(Router);
  private tracker = inject(LocationTrackerService);
  loading = signal(false);
  submitted = signal(false);
  errorMsg  = signal<string | null>(null);

  form = this.fb.group({
    emailOrUsername: ['', [Validators.required, Validators.minLength(3)]],
    password:        ['', [Validators.required, Validators.minLength(6)]],
    remember:        [true]
  });

  get f() { return this.form.controls; }
  canSubmit = computed(() => this.form.valid && !this.loading());

  async onSubmit(): Promise<void> {
    this.submitted.set(true);
    this.errorMsg.set(null);
    if (this.form.invalid) return;

    const { emailOrUsername, password } = this.form.value as {
      emailOrUsername: string; password: string;
    };

    this.loading.set(true);
    try {
      // Ahora login devuelve RecordModel (el usuario)
      const user: RecordModel = await this.auth.login(emailOrUsername, password);
      this.tracker.start();
       if ((user['type'] === 'proveedor' || user['type'] === 'repartidor') && !user['status']) {
        await Swal.fire({
          title: 'Cuenta en revisión',
          text: 'Tu cuenta aún no está activa. Te avisaremos por email cuando sea aprobada.',
          icon: 'info',
          confirmButtonText: 'Entendido'
        });
        await this.router.navigate(['/home']);
        return;
      }

      // Redirección por tipo
      const target =
        (user['type'] === 'proveedor' || user['type'] === 'repartidor')
          ? '/homeprofesional'
          : '/home';

      await Swal.fire({
        title: 'Bienvenido',
        text: `Hola ${user['name'] ?? user['username']}!`,
        icon: 'success',
        timer: 1200,
        showConfirmButton: false
      });

      await this.router.navigate([target]);
      return;

    } catch (e: any) {
      const msg = e?.response?.message ?? e?.message ?? 'No se pudo iniciar sesión.';
      this.errorMsg.set(msg);
      await Swal.fire({ title: 'Error', text: msg, icon: 'error', confirmButtonText: 'Reintentar' });
      return;
    } finally {
      this.loading.set(false);
    }
  }

  async onForgotPassword(): Promise<void> {
    const { value: email } = await Swal.fire({
      title: 'Recuperar contraseña',
      input: 'email',
      inputLabel: 'Correo de tu cuenta',
      inputPlaceholder: 'tu@email.com',
      showCancelButton: true,
      confirmButtonText: 'Enviar'
    });
    if (!email) return;

    try {
      await this.auth.requestPasswordReset(email);
      await Swal.fire('Listo', 'Te enviamos instrucciones a tu correo.', 'success');
    } catch (e: any) {
      const msg = e?.response?.message ?? e?.message ?? 'No se pudo enviar el correo.';
      await Swal.fire('Error', msg, 'error');
    }
  }
}
