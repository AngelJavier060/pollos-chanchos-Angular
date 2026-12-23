import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../../environments/environment';

export interface LotePesoResumen {
  id: string;
  codigo?: string;
  name: string;
  quantity: number;
  quantityOriginal?: number;
  birthdate?: string;
  cost: number;
  maleCount?: number;
  femaleCount?: number;
  raza: string;
  fichasCreadas: number;
  fichasObjetivo: number;
}

export interface ControlPesoCerdo {
  id: number;
  fecha: string;
  perimetroCm: number;
  largoCm: number;
  pesoKg: number;
  observaciones?: string;
}

export interface CerdoArete {
  id: number;
  codigo: string;
  loteId: string;
  numeroEnLote: number;
  sexo: string;
  estado: string;
  pesoMetaKg: number;
  loteCodigo?: string;
  loteNombre?: string;
  raza: string;
  birthdate?: string;
  costoLote: number;
  cantidadLote: number;
  ultimoPeso?: number | null;
  ultimoPt?: number | null;
  ultimoLargo?: number | null;
  ultimaFecha?: string | null;
  gananciaDiaria?: number | null;
  alerta?: boolean;
  controles?: ControlPesoCerdo[];
}

@Injectable({
  providedIn: 'root'
})
export class PesoCerdoService {
  private apiUrl = `${environment.apiUrl}/api/peso-cerdos`;

  constructor(private http: HttpClient) {}

  getLotes(): Observable<LotePesoResumen[]> {
    return this.http.get<any>(`${this.apiUrl}/lotes`).pipe(map(res => res?.data || []));
  }

  getCerdos(): Observable<CerdoArete[]> {
    return this.http.get<any>(this.apiUrl).pipe(map(res => res?.data || []));
  }

  getCerdo(id: number): Observable<CerdoArete> {
    return this.http.get<any>(`${this.apiUrl}/${id}`).pipe(map(res => res?.data));
  }

  crearCerdo(payload: Partial<CerdoArete> & { loteId: string }): Observable<CerdoArete> {
    return this.http.post<any>(this.apiUrl, payload).pipe(map(res => res?.data));
  }

  actualizarCerdo(id: number, payload: Partial<CerdoArete>): Observable<CerdoArete> {
    return this.http.put<any>(`${this.apiUrl}/${id}`, payload).pipe(map(res => res?.data));
  }

  generarFichas(loteId: string): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}/generar-lote/${loteId}`, {}).pipe(map(res => res?.data));
  }

  agregarControl(id: number, payload: { fecha: string; perimetroCm: number; largoCm: number; observaciones?: string; factor?: number; formula?: string }): Observable<CerdoArete> {
    return this.http.post<any>(`${this.apiUrl}/${id}/controles`, payload).pipe(map(res => res?.data));
  }
}
