// src/app/services/auth-pocketbase.service.ts
import { Injectable } from '@angular/core';
import PocketBase, { RecordModel } from 'pocketbase';

export type UserType = 'cliente' | 'repartidor';

export interface RegisterMinimalPayload {
  username: string;   // nombre visible
  email: string;
  phone: string;
  type: UserType;     // 'cliente' | 'repartidor'
}

@Injectable({ providedIn: 'root' })
export class AuthPocketbaseService {
  public pb: PocketBase;

  constructor() {
    this.pb = new PocketBase('https://db.buckapi.com:8090');
  }

  private randomPassword(len = 18): string {
    const bytes = new Uint8Array(len);
    crypto.getRandomValues(bytes);
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*_-+=';
    return Array.from(bytes, b => chars[b % chars.length]).join('');
  }

async registerMinimal(payload: RegisterMinimalPayload): Promise<RecordModel> {
    const password = this.randomPassword();
  
    // Mapear UI → schema PB
    const rolwMap: Record<UserType, 'client' | 'provider'> = {
      cliente: 'client',
      repartidor: 'provider',
    };
    const rolwValue = rolwMap[payload.type];
  
    // ✅ status booleano según el tipo
    const isActive = payload.type === 'cliente';
  
    const record = await this.pb.collection('users').create({
      // auth
      email: payload.email,
      emailVisibility: true,
      password,
      passwordConfirm: password,
  
      // datos
      username: payload.username,
      name: payload.username,
      phone: payload.phone,
  
      // roles/categorización
      type: payload.type,   // 'cliente' | 'repartidor' (tu etiquetado)
      rolw: rolwValue,      // 'client' | 'provider'
      status: isActive,     // 👈 cliente=true, repartidor=false
    });
  
    // Autologin solo si es cliente (activo)
    if (isActive) {
      await this.pb.collection('users').authWithPassword(payload.email, password);
    }
  
    // (Opcional) crear perfil
    try {
      const userId = this.pb.authStore.model?.id ?? record.id;
      if (userId) {
        if (payload.type === 'repartidor') {
          await this.pb.collection('repartidores').create({ user: userId, estado: 'incompleto' });
        } else {
          await this.pb.collection('clientes').create({ user: userId });
        }
      }
    } catch (e) {
      console.warn('Perfil post-registro no creado:', e);
    }
  
    return record;
  }
 


  /** Retorna el usuario autenticado (o null). */
  getCurrentUser(): RecordModel | null {
    return this.pb.authStore.model;
  }


  /**
   * Solicita email de reset de contraseña (flujo estándar de PB).
   * Debes tener configuradas plantillas de correo en PB.
   */
  async requestPasswordReset(email: string): Promise<void> {
    await this.pb.collection('users').requestPasswordReset(email);
  }
  getCurrentUserId(): string | null {
    return this.pb.authStore.model?.id ?? null;
  }

  /** Patch de campos del propio usuario y refresca authStore */
  async updateMyFields(patch: Partial<RecordModel>): Promise<RecordModel> {
    const id = this.getCurrentUserId();
    if (!id) throw new Error('No hay usuario autenticado.');
    const rec = await this.pb.collection('users').update(id, patch);
    this.pb.authStore.save(this.pb.authStore.token, rec as any);
    return rec;
  }

  async updateMyLocation(lat: number, long: number): Promise<RecordModel> {
    return this.updateMyFields({ lat, long });
  }

  /** LOGIN: autentica y pone status=true */
  async login(identity: string, password: string): Promise<RecordModel> {
    const { record } = await this.pb.collection('users').authWithPassword(identity, password);
    // status := true al iniciar sesión
    try { await this.updateMyFields({ status: true }); } catch { /* no bloquear login */ }
    return record;
  }

  /** LOGOUT: pone status=false y limpia sesión */
  async logout(): Promise<void> {
    try {
      if (this.getCurrentUserId()) {
        await this.updateMyFields({ status: false });
      }
    } catch { /* si falla, igual limpiamos */ }
    this.pb.authStore.clear();
  }

  isLoggedIn(): boolean {
    return !!this.pb.authStore.token && !!this.pb.authStore.model;
  }


 
}
