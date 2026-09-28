import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { VentasAnimalesWidgetComponent } from '../dashboard/widgets/ventas-animales-widget.component';

@Component({
  selector: 'app-ventas-animales-page',
  standalone: true,
  imports: [CommonModule, RouterModule, VentasAnimalesWidgetComponent],
  template: `
  <div class="min-h-full bg-slate-50 -m-4 sm:-m-6">
    <header class="bg-gradient-to-r from-violet-800 via-violet-600 to-purple-500 text-white shadow-lg">
      <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div class="flex items-center gap-3">
          <div class="h-12 w-12 bg-white/15 rounded-2xl flex items-center justify-center text-2xl border border-white/20">🐓</div>
          <div>
            <div class="flex items-center gap-2 flex-wrap">
              <h1 class="text-2xl sm:text-3xl font-extrabold tracking-tight">Venta de Animales</h1>
              <span class="text-xs font-semibold bg-white/20 border border-white/30 rounded-full px-2.5 py-0.5">Analítica</span>
            </div>
            <p class="text-purple-100 text-sm mt-0.5">Ingresos por especie, rendimiento por lote y cobros pendientes</p>
          </div>
        </div>
      </div>
    </header>
    <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <app-ventas-animales-widget></app-ventas-animales-widget>
    </div>
  </div>
  `
})
export class VentasAnimalesPage {}
