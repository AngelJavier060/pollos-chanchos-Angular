import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LoteService } from '../../../features/lotes/services/lote.service';
import { Lote } from '../../../features/lotes/interfaces/lote.interface';
import { catchError, forkJoin, of, Subscription } from 'rxjs';
import { VentasService } from '../../../shared/services/ventas.service';
import { ProductService } from '../../../shared/services/product.service';
import { Animal } from '../../../shared/models/product.model';
import { AuthDirectService } from '../../../core/services/auth-direct.service';
import { mensajeErrorHttp } from '../../../core/utils/http-error.util';

@Component({
  selector: 'app-ventas-animales-widget',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
  <div class="space-y-6">
    <!-- Buscador superior por periodo -->
    <div class="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
      <div class="flex flex-col md:flex-row md:items-end md:justify-between gap-3">
        <div class="flex items-center gap-2 flex-wrap">
          <label class="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Periodo</label>
          <select [(ngModel)]="filtroPeriodoAnim" class="border border-slate-200 rounded-xl px-3 py-2 text-sm font-semibold text-slate-800">
            <option value="todos">Todos</option>
            <option value="hoy">Hoy</option>
            <option value="ayer">Ayer</option>
            <option value="semana">Esta semana</option>
            <option value="mes">Mes actual</option>
            <option value="anio">Año actual</option>
            <option value="rango">Rango personalizado</option>
          </select>
          <input *ngIf="filtroPeriodoAnim==='mes'" [(ngModel)]="mesSeleccionAnim" type="month" class="border rounded px-2 py-1" />
          <input *ngIf="filtroPeriodoAnim==='anio'" [(ngModel)]="anioSeleccionAnim" type="number" min="2000" max="2100" placeholder="Año" class="w-28 border rounded px-2 py-1" />
          <input *ngIf="filtroPeriodoAnim==='rango'" [(ngModel)]="fechaDesdeAnim" type="date" class="border rounded px-2 py-1" />
          <input *ngIf="filtroPeriodoAnim==='rango'" [(ngModel)]="fechaHastaAnim" type="date" class="border rounded px-2 py-1" />
          <button (click)="aplicarFiltroVentasAnim()" class="bg-violet-700 text-white px-4 py-2 rounded-xl hover:bg-violet-800 text-sm font-bold">Filtrar</button>
        </div>
      </div>
    </div>

    <!-- Resumen de ventas de animales (periodo seleccionado) -->
    <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
      <article class="bg-white rounded-2xl border border-slate-200 border-l-4 border-l-amber-500 p-5 shadow-sm">
        <div class="text-[11px] font-bold uppercase tracking-wider text-amber-600">Monto pagado</div>
        <div class="text-3xl font-extrabold text-slate-900 mt-2">{{ totalCostoVentasAnim | currency:'USD':'symbol-narrow' }}</div>
        <div class="text-xs text-slate-500 mt-2">Solo ventas con estado Pagado</div>
      </article>
      <article class="bg-white rounded-2xl border border-slate-200 border-l-4 border-l-pink-500 p-5 shadow-sm">
        <div class="text-[11px] font-bold uppercase tracking-wider text-pink-600">🐷 Chanchos</div>
        <div class="text-3xl font-extrabold text-slate-900 mt-2">{{ cantidadChanchosPeriodo }}</div>
        <div class="text-xs text-pink-600 mt-2 font-semibold">{{ montoChanchosPeriodo | currency:'USD':'symbol-narrow' }}</div>
      </article>
      <article class="bg-white rounded-2xl border border-slate-200 border-l-4 border-l-blue-500 p-5 shadow-sm">
        <div class="text-[11px] font-bold uppercase tracking-wider text-blue-600">🐓 Pollos</div>
        <div class="text-3xl font-extrabold text-slate-900 mt-2">{{ cantidadPollosPeriodo }}</div>
        <div class="text-xs text-blue-600 mt-2 font-semibold">{{ montoPollosPeriodo | currency:'USD':'symbol-narrow' }}</div>
      </article>
      <article class="bg-white rounded-2xl border border-slate-200 border-l-4 border-l-amber-400 p-5 shadow-sm">
        <div class="text-[11px] font-bold uppercase tracking-wider text-amber-700">Por cobrar</div>
        <div class="text-3xl font-extrabold text-amber-700 mt-2">{{ montoPorPagar | currency:'USD':'symbol-narrow' }}</div>
        <div class="text-xs text-slate-500 mt-2">{{ cantidadPorPagar }} pendiente(s). No suma arriba.</div>
      </article>
    </div>

    <section class="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div class="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
        <h3 class="text-base font-bold text-slate-900">Evolución de ingresos</h3>
        <p class="text-xs text-slate-500 mt-0.5">Solo ventas pagadas del periodo</p>
        <div class="mt-4 flex items-end gap-3 h-56 overflow-x-auto" *ngIf="barrasIngresos.length; else sinBarras">
          <div *ngFor="let b of barrasIngresos" class="flex flex-col items-center justify-end min-w-[64px] h-full">
            <div class="flex items-end gap-1 h-44">
              <div class="w-4 rounded-t bg-violet-600" [style.height.px]="b.pctChan * 1.7" [title]="'Chanchos ' + (b.chanchos | currency:'USD':'symbol-narrow')"></div>
              <div class="w-4 rounded-t bg-blue-400" [style.height.px]="b.pctPollo * 1.7" [title]="'Pollos ' + (b.pollos | currency:'USD':'symbol-narrow')"></div>
            </div>
            <span class="text-[10px] text-slate-500 mt-2 font-semibold">{{ b.label }}</span>
          </div>
        </div>
        <ng-template #sinBarras><p class="text-sm text-slate-400 py-8 text-center">No hay ingresos pagados en este periodo.</p></ng-template>
        <div class="flex gap-4 text-xs text-slate-600 mt-3">
          <span class="flex items-center gap-1"><span class="w-3 h-3 rounded bg-violet-600"></span> Chanchos</span>
          <span class="flex items-center gap-1"><span class="w-3 h-3 rounded bg-blue-400"></span> Pollos</span>
        </div>
      </div>
      <div class="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
        <h3 class="text-base font-bold text-slate-900">Distribución por especie</h3>
        <p class="text-xs text-slate-500 mt-0.5">Sobre lo ya pagado</p>
        <div class="relative w-40 h-40 mx-auto my-4">
          <svg class="w-full h-full -rotate-90" viewBox="0 0 120 120">
            <circle cx="60" cy="60" r="48" fill="transparent" stroke="#f1f5f9" stroke-width="16"></circle>
            <circle cx="60" cy="60" r="48" fill="transparent" stroke="#ec4899" stroke-width="16" stroke-linecap="round" [attr.stroke-dasharray]="dashChanchos"></circle>
            <circle cx="60" cy="60" r="48" fill="transparent" stroke="#3b82f6" stroke-width="16" stroke-linecap="round" [attr.stroke-dasharray]="dashPollos" [attr.stroke-dashoffset]="offsetPollos"></circle>
          </svg>
          <div class="absolute inset-0 flex flex-col items-center justify-center">
            <span class="text-xl font-black text-slate-800">{{ pctChanchos | number:'1.0-0' }}%</span>
            <span class="text-[10px] font-semibold text-pink-600">Chanchos</span>
          </div>
        </div>
        <div class="text-xs space-y-2">
          <div class="flex justify-between"><span>🐷 Chanchos</span><span class="font-bold">{{ montoChanchosPeriodo | currency:'USD':'symbol-narrow' }}</span></div>
          <div class="flex justify-between"><span>🐓 Pollos</span><span class="font-bold">{{ montoPollosPeriodo | currency:'USD':'symbol-narrow' }}</span></div>
        </div>
      </div>
    </section>

    <section class="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
      <h3 class="text-base font-bold text-slate-900">Rendimiento por lotes</h3>
      <p class="text-xs text-slate-500 mt-0.5">Lo pagado suma. Lo por cobrar se muestra aparte.</p>
      <div class="mt-4 space-y-4" *ngIf="rendimientoLotes.length; else sinLotesRend">
        <div *ngFor="let r of rendimientoLotes">
          <div class="flex justify-between items-center text-xs mb-1 gap-2">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="font-bold text-slate-800">{{ r.nombre }}</span>
              <span *ngIf="r.porPagar > 0" class="text-[10px] font-semibold text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded">Por cobrar {{ r.porPagar | currency:'USD':'symbol-narrow' }}</span>
              <span *ngIf="r.restantes <= 0" class="text-[10px] font-semibold text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded">Histórico</span>
            </div>
            <span class="text-slate-600 font-semibold whitespace-nowrap">{{ r.vendidos }} vendidos • {{ r.efectivo | currency:'USD':'symbol-narrow' }}</span>
          </div>
          <div class="w-full bg-slate-100 rounded-full h-2.5">
            <div class="h-2.5 rounded-full" [class.bg-amber-500]="r.porPagar > 0" [class.bg-violet-600]="r.porPagar <= 0" [style.width.%]="r.pct"></div>
          </div>
          <div class="flex justify-between text-[11px] text-slate-400 mt-1">
            <span>Stock restante: {{ r.restantes }}</span>
            <span>{{ r.pct }}% liquidado</span>
          </div>
        </div>
      </div>
      <ng-template #sinLotesRend><p class="text-sm text-slate-400 mt-4">No hay ventas en este periodo.</p></ng-template>
    </section>
    <!-- Formulario de venta de animales -->
    <div class="bg-white border rounded p-4">
      <div class="flex items-center justify-between mb-3">
        <h2 class="text-lg font-semibold">Venta de animales</h2>
        <button
          *ngIf="!mostrarFormulario"
          (click)="mostrarFormulario = true"
          class="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700 text-sm">
          Ingresar una venta de animales
        </button>
      </div>

      <div *ngIf="mostrarFormulario">
      <h3 class="text-md font-semibold mb-3">Registrar venta</h3>
      <div class="grid grid-cols-1 md:grid-cols-5 gap-3">
        <div>
          <label class="block text-sm text-gray-600 mb-1">Animal</label>
          <select [(ngModel)]="animalSeleccionadoId" (ngModelChange)="onChangeAnimal()" class="w-full border rounded px-3 py-2">
            <option [ngValue]="null">Seleccione animal</option>
            <option *ngFor="let a of animales" [ngValue]="a.id">{{ a.name }}</option>
          </select>
        </div>
        <div>
          <label class="block text-sm text-gray-600 mb-1">Lote</label>
          <select [(ngModel)]="venta.loteId" (ngModelChange)="onSelectLote()" class="w-full border rounded px-3 py-2">
            <option [ngValue]="null">Seleccione un lote</option>
            <ng-container *ngFor="let l of lotesFiltradosPorAnimal">
              <option [ngValue]="l.id">
                {{ loteLabelFrom(l) }} ({{ l.quantity || 0 }} {{ (l.quantity || 0) === 1 ? 'animal' : 'animales' }})
              </option>
            </ng-container>
          </select>
          <div class="mt-1" *ngIf="loteSeleccionado">
            <span class="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-blue-50 text-blue-700">
              Stock: {{ loteSeleccionado.quantity || 0 }} animales
            </span>
          </div>
        </div>
        <div *ngIf="requiereSexoEnVenta">
          <label class="block text-sm text-gray-600 mb-1">Sexo (chancho / chancha)</label>
          <select [(ngModel)]="venta.sexo" (ngModelChange)="recalcularTotal()" class="w-full border rounded px-3 py-2">
            <option [ngValue]="null">Desplegar para ver machos / hembras disponibles</option>
            <option value="Macho">{{ etiquetaOpcionSexo('Macho', opcionMachoDisponibleNueva()) }}</option>
            <option value="Hembra">{{ etiquetaOpcionSexo('Hembra', opcionHembraDisponibleNueva()) }}</option>
          </select>
        </div>
        <div>
          <label class="block text-sm text-gray-600 mb-1">Fecha</label>
          <input [(ngModel)]="venta.fecha" type="date" class="w-full border rounded px-3 py-2" />
        </div>
        <div>
          <label class="block text-sm text-gray-600 mb-1">Cantidad</label>
          <input [(ngModel)]="venta.cantidad" (ngModelChange)="recalcularTotal()" type="number" min="1" [max]="maxCantidadVenta" class="w-full border rounded px-3 py-2" />
        </div>
        <div>
          <label class="block text-sm text-gray-600 mb-1">Precio Unit.</label>
          <input [(ngModel)]="venta.precioUnit" (ngModelChange)="recalcularTotal()" type="number" step="0.01" class="w-full border rounded px-3 py-2" />
        </div>
        <div class="md:col-span-5">
          <label class="block text-sm text-gray-600 mb-1">Estado de pago</label>
          <div class="flex gap-2">
            <button type="button" (click)="cobroAlGuardar='PAGADO'" class="px-3 py-2 rounded-xl text-sm font-semibold border"
              [ngClass]="cobroAlGuardar==='PAGADO' ? 'bg-emerald-50 text-emerald-700 border-emerald-400' : 'bg-white text-slate-600 border-slate-200'">Pagado</button>
            <button type="button" (click)="cobroAlGuardar='POR_COBRAR'" class="px-3 py-2 rounded-xl text-sm font-semibold border"
              [ngClass]="cobroAlGuardar==='POR_COBRAR' ? 'bg-amber-50 text-amber-700 border-amber-400' : 'bg-white text-slate-600 border-slate-200'">Por cobrar</button>
          </div>
        </div>
        <div class="md:col-span-5">
          <label class="block text-sm text-gray-600 mb-1">Observaciones</label>
          <textarea [(ngModel)]="venta.observaciones" rows="3" class="w-full border rounded px-3 py-2" placeholder="Notas adicionales sobre esta venta..."></textarea>
        </div>
      </div>
      <div class="flex items-center justify-between mt-3">
        <div class="text-sm text-gray-700 flex flex-col">
          <span>Total línea: <span class="font-semibold">{{ venta.total || 0 | currency:'USD':'symbol-narrow' }}</span></span>
          <span *ngIf="loteSeleccionado">Animal: <span class="font-medium">{{ loteSeleccionado?.race?.animal?.name || '—' }}</span></span>
        </div>
        <div class="space-x-2">
          <button (click)="guardarVentaActual()" class="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700">Guardar venta</button>
          <button (click)="limpiarFormulario()" class="bg-gray-100 text-gray-700 px-4 py-2 rounded hover:bg-gray-200">Limpiar</button>
          <button (click)="mostrarFormulario = false" class="bg-gray-50 text-gray-600 px-4 py-2 rounded hover:bg-gray-100">Cerrar</button>
        </div>
      </div>
      </div>

      <!-- Ventas guardadas (desde backend) -->
      <div class="mt-6">
        <div class="flex flex-col md:flex-row md:items-end md:justify-between gap-3 mb-3">
          <h3 class="font-semibold">Ventas de animales guardadas
            <span class="ml-2 text-xs bg-blue-50 text-blue-700 px-2 py-1 rounded" *ngIf="ventasAnimalesFiltradas && ventasAnimalesFiltradas.length">{{ ventasAnimalesFiltradas.length }} registros</span>
          </h3>
          <div class="flex items-center gap-2 md:ml-auto">
            <span class="text-sm font-semibold text-gray-600">Filtro:</span>
            <button (click)="filtroTabla='todos'" class="filter-animal-btn px-3 py-2 rounded-lg border text-sm"
                    [ngClass]="{'bg-gradient-to-r from-indigo-500 to-purple-600 text-white border-indigo-500 shadow': filtroTabla==='todos', 'bg-white border-gray-200 text-gray-700': filtroTabla!=='todos'}">🐾 Todos</button>
            <button (click)="filtroTabla='pollos'" class="filter-animal-btn px-3 py-2 rounded-lg border text-sm"
                    [ngClass]="{'bg-gradient-to-r from-indigo-500 to-purple-600 text-white border-indigo-500 shadow': filtroTabla==='pollos', 'bg-white border-gray-200 text-gray-700': filtroTabla!=='pollos'}">🐓 Pollos</button>
            <button (click)="filtroTabla='chanchos'" class="filter-animal-btn px-3 py-2 rounded-lg border text-sm"
                    [ngClass]="{'bg-gradient-to-r from-indigo-500 to-purple-600 text-white border-indigo-500 shadow': filtroTabla==='chanchos', 'bg-white border-gray-200 text-gray-700': filtroTabla!=='chanchos'}">🐷 Chanchos</button>
            <span class="ml-2 text-xs bg-indigo-600 text-white px-2 py-1 rounded-full">Activos</span>
            <input [(ngModel)]="busquedaLote" (ngModelChange)="onBusquedaLoteChange()" type="text" placeholder="Buscar por lote..." class="ml-3 w-44 md:w-56 border rounded px-3 py-2 text-sm" />
            <button *ngIf="busquedaLote?.trim()" (click)="limpiarBusquedaLote()" class="text-xs bg-gray-100 text-gray-700 px-2 py-1 rounded hover:bg-gray-200">Limpiar</button>
          </div>
        </div>
        <!-- KPIs visibles solo cuando hay búsqueda por lote -->
        <div class="grid grid-cols-2 sm:grid-cols-3 gap-3 mt-3" *ngIf="busquedaLote?.trim()">
          <div class="rounded-lg p-3 bg-white border">
            <div class="text-[11px] uppercase tracking-wide text-gray-500">Lotes encontrados</div>
            <div class="text-2xl font-bold">{{ kpiBusquedaNumLotes }}</div>
          </div>
          <div class="rounded-lg p-3 bg-white border">
            <div class="text-[11px] uppercase tracking-wide text-gray-500">Cantidad vendida (registros filtrados)</div>
            <div class="text-2xl font-bold">{{ kpiBusquedaTotalVendidos }}</div>
          </div>
        </div>
        <div class="overflow-auto border rounded" *ngIf="ventasAnimalesFiltradas && ventasAnimalesFiltradas.length; else sinVentasAnim">
          <table class="min-w-full">
            <thead class="bg-gradient-to-r from-indigo-500 to-purple-600 text-left text-xs text-white uppercase">
              <tr>
                <th class="px-4 py-3">ID</th>
                <th class="px-4 py-3">Fecha</th>
                <th class="px-4 py-3">Lote</th>
                <th class="px-4 py-3">Animal</th>
                <th class="px-4 py-3">Sexo</th>
                <th class="px-4 py-3">Cantidad</th>
                <th class="px-4 py-3">Observaciones</th>
                <th class="px-4 py-3">Precio Unit.</th>
                <th class="px-4 py-3">Total</th>
                <th class="px-4 py-3">Estado de pago</th>
                <th class="px-4 py-3">Acciones</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let v of ventasAnimalesFiltradas" class="border-t hover:bg-gray-50 transition">
                <td class="px-4 py-2">{{ v.id }}</td>
                <td class="px-4 py-2">{{ formatFecha(v.fecha) }}</td>
                <td class="px-4 py-2">{{ displayLoteLabel(v) }}</td>
                <td class="px-4 py-2">
                  <span class="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold" [ngClass]="animalTagClass(v)">{{ getAnimalNameVenta(v) }}</span>
                </td>
                <td class="px-4 py-2">
                  <ng-container *ngIf="editingIdAnim===v.id; else viewSexoVenta">
                    <select *ngIf="requiereSexoEnVentaEdit(v); else sexoEditNoAplica"
                            [(ngModel)]="editAnimModel.sexo"
                            class="border rounded px-2 py-1 text-xs min-w-[11rem] max-w-[14rem]">
                      <option [ngValue]="null">Ver machos / hembras disp.</option>
                      <option value="Macho">{{ etiquetaOpcionSexo('Macho', opcionMachoDisponibleEdit(v)) }}</option>
                      <option value="Hembra">{{ etiquetaOpcionSexo('Hembra', opcionHembraDisponibleEdit(v)) }}</option>
                    </select>
                    <ng-template #sexoEditNoAplica>—</ng-template>
                  </ng-container>
                  <ng-template #viewSexoVenta>
                    <span *ngIf="getSexoVenta(v); else sinSexoVenta" class="text-xs font-medium"
                          [ngClass]="getSexoVenta(v) === 'Macho' ? 'text-blue-700' : 'text-pink-700'">{{ etiquetaSexoVenta(getSexoVenta(v)) }}</span>
                    <ng-template #sinSexoVenta>
                      <span *ngIf="esVentaChancho(v)" class="text-xs text-amber-800 font-medium">Sin registrar · use Editar</span>
                      <span *ngIf="!esVentaChancho(v)">—</span>
                    </ng-template>
                  </ng-template>
                </td>
                <td class="px-4 py-2">
                  <ng-container *ngIf="editingIdAnim===v.id; else viewCantA"> 
                    <input type="number" [(ngModel)]="editAnimModel.cantidad" min="1" [max]="maxCantidadEdit(v)" class="w-24 border rounded px-2 py-1" />
                  </ng-container>
                  <ng-template #viewCantA>{{ v.cantidad }}</ng-template>
                </td>
                <td class="px-4 py-2 max-w-xs">
                  <ng-container *ngIf="editingIdAnim===v.id; else viewObsA">
                    <input type="text" [(ngModel)]="editAnimModel.observaciones" class="w-64 border rounded px-2 py-1" [attr.maxlength]="1000" />
                  </ng-container>
                  <ng-template #viewObsA>
                    <span class="block truncate" [title]="v.observaciones || ''">{{ v.observaciones || '—' }}</span>
                  </ng-template>
                </td>
                <td class="px-4 py-2">
                  <ng-container *ngIf="editingIdAnim===v.id; else viewPUA"> 
                    <input type="number" step="0.01" [(ngModel)]="editAnimModel.precioUnit" class="w-28 border rounded px-2 py-1" />
                  </ng-container>
                  <ng-template #viewPUA>{{ v.precioUnit | currency:'USD':'symbol-narrow' }}</ng-template>
                </td>
                <td class="px-4 py-2">{{ (editingIdAnim===v.id ? (editAnimModel.cantidad*editAnimModel.precioUnit) : v.total) | currency:'USD':'symbol-narrow' }}</td>
                <td class="px-4 py-2">
                  <span class="inline-flex w-fit px-2.5 py-0.5 rounded-full text-xs font-semibold"
                    [ngClass]="esPorPagar(v) ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'">
                    {{ etiquetaEstadoPago(v) }}
                  </span>
                  <span *ngIf="!esPorPagar(v) && detallePago(v)" class="block text-[11px] text-slate-500 mt-1">{{ detallePago(v) }}</span>
                </td>
                <td class="px-4 py-2">
                  <ng-container *ngIf="editingIdAnim===v.id; else accionesViewA">
                    <div class="flex items-center gap-2">
                      <button (click)="saveEditAnim(v)" class="px-2 py-1 rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-sm" title="Guardar cambios">Guardar</button>
                      <button (click)="cancelEditAnim()" class="px-2 py-1 rounded bg-gray-100 text-gray-700 hover:bg-gray-200 text-sm" title="Cancelar edición">Cancelar</button>
                    </div>
                  </ng-container>
                  <ng-template #accionesViewA>
                    <div class="flex items-center gap-2 flex-wrap">
                      <button *ngIf="puedeGestionarPago && esPorPagar(v)" type="button" (click)="abrirEstadoPago(v)"
                        class="px-2 py-1 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100"
                        title="Registrar que ya pagaron">
                        Registrar pago
                      </button>
                      <button (click)="startEditAnim(v)" class="p-1 rounded hover:bg-blue-50 focus:outline-none focus:ring-2 focus:ring-blue-200" title="Editar">
                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-5 h-5 text-blue-600">
                          <path d="M12 20h9"/>
                          <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/>
                        </svg>
                      </button>
                      <button (click)="deleteVentaAnim(v)" class="p-1 rounded hover:bg-red-50 focus:outline-none focus:ring-2 focus:ring-red-200" title="Eliminar">
                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-5 h-5 text-red-600">
                          <polyline points="3 6 5 6 21 6"/>
                          <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>
                          <path d="M10 11v6"/>
                          <path d="M14 11v6"/>
                          <path d="M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/>
                        </svg>
                      </button>
                    </div>
                  </ng-template>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <ng-template #sinVentasAnim>
          <div class="text-sm text-gray-500 p-4 text-center bg-gray-50 rounded border">
            <p>No hay ventas de animales registradas para el periodo seleccionado.</p>
            <p class="text-xs mt-1">Prueba cambiando el filtro de periodo a "Todos" para ver todas las ventas.</p>
          </div>
        </ng-template>
      </div>
    <div class="mt-4" *ngIf="borrador.length">
        <div class="flex items-center justify-between mb-2">
          <h3 class="font-semibold">Borrador de venta (local)</h3>
          <div class="text-sm">Total borrador: <span class="font-bold">{{ totalBorrador | currency:'USD':'symbol-narrow' }}</span></div>
        </div>
        <div class="overflow-auto border rounded">
          <table class="min-w-full">
            <thead class="bg-gray-50 text-left text-xs text-gray-500">
              <tr>
                <th class="px-4 py-3">Lote</th>
                <th class="px-4 py-3">Animal</th>
                <th class="px-4 py-3">Fecha</th>
                <th class="px-4 py-3">Cantidad</th>
                <th class="px-4 py-3">Precio Unit.</th>
                <th class="px-4 py-3">Total</th>
                <th class="px-4 py-3">Acciones</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let it of borrador; let i = index" class="border-t">
                <td class="px-4 py-2">{{ formatLoteCodigo(it.loteCodigo || it.loteId) }}</td>
                <td class="px-4 py-2">{{ it.animal }}</td>
                <td class="px-4 py-2">{{ it.fecha }}</td>
                <td class="px-4 py-2">{{ it.cantidad }}</td>
                <td class="px-4 py-2">{{ it.precioUnit | currency:'USD':'symbol-narrow' }}</td>
                <td class="px-4 py-2">{{ it.total | currency:'USD':'symbol-narrow' }}</td>
                <td class="px-4 py-2">
                  <button (click)="guardarLinea(i)" class="text-green-700 hover:underline mr-3">Guardar</button>
                  <button (click)="eliminarLinea(i)" class="text-red-600 hover:underline">Eliminar</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="flex justify-end mt-2">
          <button (click)="vaciarBorrador()" class="bg-red-50 text-red-700 px-3 py-2 rounded hover:bg-red-100 text-sm">Vaciar borrador</button>
        </div>
      </div>
    </div>

    <ng-container *ngIf="mostrarPanelExplorador">
    <div class="flex flex-col md:flex-row md:items-end md:justify-between gap-3">
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1">
        <div>
          <label class="block text-sm text-gray-600 mb-1">Especie</label>
          <select [(ngModel)]="especie" (ngModelChange)="aplicarFiltros()" class="w-full border rounded px-3 py-2">
            <option value="all">Todas</option>
            <option value="pollos">Pollos/Aves</option>
            <option value="chanchos">Chanchos/Cerdos</option>
          </select>
        </div>
        <div>
          <label class="block text-sm text-gray-600 mb-1">Buscar</label>
          <input [(ngModel)]="busqueda" (ngModelChange)="aplicarFiltros()" type="text" placeholder="Código o nombre del lote..." class="w-full border rounded px-3 py-2" />
        </div>
      </div>
      <div class="grid grid-cols-2 sm:grid-cols-3 gap-3 md:w-1/2">
        <div class="bg-white border rounded p-3">
          <div class="text-xs text-gray-500">Lotes</div>
          <div class="text-lg font-semibold">{{ lotesFiltrados.length }}</div>
        </div>
        <div class="bg-white border rounded p-3">
          <div class="text-xs text-gray-500">Total Animales</div>
          <div class="text-lg font-semibold">{{ totalAnimales }}</div>
        </div>
        <div class="bg-white border rounded p-3">
          <div class="text-xs text-gray-500">Especie</div>
          <div class="text-lg font-semibold">{{ especie | titlecase }}</div>
        </div>
      </div>
    </div>
    </ng-container>

    

    <div class="overflow-auto bg-white border rounded" *ngIf="false">
      <table class="min-w-full">
        <thead class="bg-gray-50 text-left text-xs text-gray-500">
          <tr>
            <th class="px-4 py-3">Código</th>
            <th class="px-4 py-3">Lote</th>
            <th class="px-4 py-3">Animal</th>
            <th class="px-4 py-3">Cantidad</th>
            <th class="px-4 py-3">Nacimiento</th>
            <th class="px-4 py-3">Edad</th>
            <th class="px-4 py-3">Costo</th>
          </tr>
        </thead>
        <tbody>
          <tr *ngFor="let l of lotesFiltrados" class="border-t hover:bg-gray-50">
            <td class="px-4 py-2">{{ l.codigo || '—' }}</td>
            <td class="px-4 py-2">{{ l.name }}</td>
            <td class="px-4 py-2">{{ l.race?.animal?.name || 'N/D' }}</td>
            <td class="px-4 py-2">{{ l.quantity }}</td>
            <td class="px-4 py-2">{{ l.birthdate | date:'yyyy-MM-dd' }}</td>
            <td class="px-4 py-2">{{ calcularEdad(l.birthdate) }}</td>
            <td class="px-4 py-2">{{ l.cost | currency:'USD':'symbol-narrow' }}</td>
          </tr>
          <tr *ngIf="!cargando && lotesFiltrados.length === 0">
            <td colspan="7" class="px-4 py-6 text-center text-sm text-gray-500">No hay resultados para los filtros seleccionados.</td>
          </tr>
          <tr *ngIf="cargando">
            <td colspan="7" class="px-4 py-6 text-center text-sm text-gray-500">Cargando...</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div *ngIf="cobroModal" class="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
      <div class="bg-white rounded-2xl shadow-xl w-full max-w-md p-5">
        <h3 class="text-lg font-bold text-slate-900">Registrar pago</h3>
        <p class="text-sm text-slate-500 mt-1">{{ displayLoteLabel(cobroModal.venta) }} • {{ cobroModal.venta.total | currency:'USD':'symbol-narrow' }}</p>
        <p class="mt-3 text-xs text-slate-500">La venta quedará como <span class="font-bold text-emerald-700">Pagado</span> y sumará en las estadísticas.</p>
        <div class="mt-4">
          <label class="block text-sm text-slate-600 mb-1">Quién paga</label>
          <input [(ngModel)]="cobroModal.pagador" class="w-full border rounded-xl px-3 py-2" placeholder="Nombre de quien paga" />
          <label class="block text-sm text-slate-600 mb-1 mt-3">Fecha de pago</label>
          <input [(ngModel)]="cobroModal.fecha" type="date" class="w-full border rounded-xl px-3 py-2" />
        </div>
        <div class="flex justify-end gap-2 mt-5">
          <button type="button" (click)="cobroModal=null" class="px-3 py-2 rounded-xl bg-slate-100 text-slate-700 text-sm">Cancelar</button>
          <button type="button" (click)="confirmarCobro()" class="px-3 py-2 rounded-xl bg-emerald-600 text-white text-sm font-bold">Guardar como pagado</button>
        </div>
      </div>
    </div>
  </div>
  `
})
export class VentasAnimalesWidgetComponent implements OnInit, OnDestroy {
  cargando = false;
  lotes: Lote[] = [];
  lotesFiltrados: Lote[] = [];
  animales: Animal[] = [];
  animalSeleccionadoId: number | null = null;
  // Flag para ocultar el panel de especie/buscar sin afectar el resto
  mostrarPanelExplorador = false;
  // Flag para mostrar/ocultar el formulario de registro
  mostrarFormulario = false;
  // Borrador local de ventas de animales
  borrador: Array<{ loteId: string; loteCodigo?: string; animal: string; fecha: string; cantidad: number; precioUnit: number; total: number; observaciones?: string }>= [];
  venta: { loteId: string | null; fecha: string; cantidad: number; precioUnit: number; total: number; observaciones?: string; sexo?: string | null } = {
    loteId: null,
    fecha: VentasAnimalesWidgetComponent.hoyISO(),
    cantidad: 1,
    precioUnit: 0,
    total: 0,
    observaciones: '',
    sexo: null
  };

  especie: 'all' | 'pollos' | 'chanchos' = 'all';
  busqueda = '';
  busquedaLote: string = '';

  private sub?: Subscription;

  constructor(
    private loteService: LoteService,
    private ventasService: VentasService,
    private productService: ProductService,
    private authService: AuthDirectService
  ) {}

  get puedeGestionarPago(): boolean {
    return this.authService.isAdmin();
  }

  ngOnInit(): void {
    this.cargarCobros();
    this.cargarLotes();
    this.cargarAnimales();
    this.cargarBorradorLocal();
    // Cargar ventas usando el filtro por defecto (todos)
    this.aplicarFiltroVentasAnim();
    // Cargar acumulado global fijo
    this.cargarVentasAnimAcum();
  }

  // Formatea código/ID de lote a 'Lote 01', 'Lote 02', etc. (2 dígitos y con espacio)
  formatLoteCodigo(valor: any): string {
    if (valor == null) return 'Lote 01';
    const raw = String(valor).trim();
    const digits = (raw.match(/\d+/g) || []).join('');
    const last2 = (digits || '1').slice(-2);
    const num = Number(last2) || 1;
    return `Lote ${num.toString().padStart(2, '0')}`;
  }

  // Obtiene etiqueta amigable del lote priorizando el nombre si existe
  loteLabelFrom(l: Lote | null | undefined): string {
    if (!l) return '—';
    const name = (l.name || '').toString().trim();
    if (name) return name;
    return this.formatLoteCodigo(l.codigo || l.id);
  }

  // Busca por id o código y retorna etiqueta amigable para la tabla
  displayLoteLabel(v: any): string {
    const idStr = (v?.loteId != null) ? String(v.loteId) : '';
    const code = v?.loteCodigo;
    const byId = this.lotes.find(l => String(l.id) === idStr);
    const byCode = !byId && code ? this.lotes.find(l => String(l.codigo) === String(code)) : null;
    const lot = byId || byCode || null;
    if (lot) return this.loteLabelFrom(lot);
    // Fallback si no se encuentra en la lista local
    return this.formatLoteCodigo(code || idStr);
  }

  // Helpers para mostrar el animal en ventas guardadas
  private animalNameById(id?: number | null): string | null {
    if (id == null) return null;
    const lote = this.lotes.find(l => l.race?.animal?.id === id);
    return lote?.race?.animal?.name || null;
  }

  getAnimalNameVenta(v: any): string {
    return v?.animalName || this.animalNameById(v?.animalId) || '—';
  }
  // Estado y acciones de edición/eliminación (animales)
  editingIdAnim: number | null = null;
  editAnimModel: { cantidad: number; precioUnit: number; observaciones: string; sexo: string | null } = { cantidad: 0, precioUnit: 0, observaciones: '', sexo: null };

  loteParaVenta(v: any): Lote | null {
    const idStr = v?.loteId != null ? String(v.loteId) : '';
    const code = v?.loteCodigo;
    return this.lotes.find(l => String(l.id) === idStr)
      || (code ? this.lotes.find(l => String(l.codigo) === String(code)) : undefined)
      || null;
  }

  requiereSexoEnVentaEdit(v: any): boolean {
    return this.esVentaChancho(v);
  }

  /** Venta de cerdos/chanchos (padrón por sexo). */
  esVentaChancho(v: any): boolean {
    if (!v) return false;
    if (Number(v.animalId) === 2) return true;
    const l = this.loteParaVenta(v);
    if (l && this.esLoteChancho(l)) return true;
    return this.esChancho(v);
  }

  conteoSexoDisponibleEdit(v: any): { machos: number; hembras: number } {
    const l = this.loteParaVenta(v);
    const cantOriginal = Number(v?.cantidad) || 0;
    const sexoGuardado = this.getSexoVenta(v);
    const machos = this.machosEnLote(l) + (sexoGuardado === 'Macho' ? cantOriginal : 0);
    const hembras = this.hembrasEnLote(l) + (sexoGuardado === 'Hembra' ? cantOriginal : 0);
    return { machos: Math.max(0, machos), hembras: Math.max(0, hembras) };
  }

  etiquetaOpcionSexo(sexo: 'Macho' | 'Hembra', disponibles: number): string {
    const n = Math.max(0, disponibles);
    const tipo = sexo === 'Macho' ? 'Macho (chancho)' : 'Hembra (chancha)';
    const suf = n === 1 ? 'disponible' : 'disponibles';
    return `${tipo}: ${n} ${suf}`;
  }

  private machosEnLote(l: Lote | null | undefined): number {
    if (!l) return 0;
    if (l.maleCount != null) return Math.max(0, l.maleCount);
    return this.esLoteChancho(l) ? Math.max(0, l.quantity ?? 0) : 0;
  }

  private hembrasEnLote(l: Lote | null | undefined): number {
    if (!l) return 0;
    if (l.femaleCount != null) return Math.max(0, l.femaleCount);
    return this.esLoteChancho(l) ? Math.max(0, l.quantity ?? 0) : 0;
  }

  getSexoVenta(v: any): string | null {
    const s = (v?.sexo ?? '').toString().trim();
    if (!s) return null;
    if (s.toLowerCase().startsWith('m') || s.toLowerCase().includes('chancho')) return 'Macho';
    if (s.toLowerCase().startsWith('h') || s.toLowerCase().includes('chancha')) return 'Hembra';
    return s;
  }

  opcionMachoDisponibleNueva(): number {
    const base = this.machosEnLote(this.loteSeleccionado);
    const q = Math.max(0, Number(this.venta.cantidad) || 0);
    if (this.venta.sexo === 'Macho') return Math.max(0, base - q);
    return base;
  }

  opcionHembraDisponibleNueva(): number {
    const base = this.hembrasEnLote(this.loteSeleccionado);
    const q = Math.max(0, Number(this.venta.cantidad) || 0);
    if (this.venta.sexo === 'Hembra') return Math.max(0, base - q);
    return base;
  }

  opcionMachoDisponibleEdit(v: any): number {
    const base = this.conteoSexoDisponibleEdit(v).machos;
    const q = Math.max(0, Number(this.editAnimModel.cantidad) || 0);
    if (this.editAnimModel.sexo === 'Macho') return Math.max(0, base - q);
    return base;
  }

  opcionHembraDisponibleEdit(v: any): number {
    const base = this.conteoSexoDisponibleEdit(v).hembras;
    const q = Math.max(0, Number(this.editAnimModel.cantidad) || 0);
    if (this.editAnimModel.sexo === 'Hembra') return Math.max(0, base - q);
    return base;
  }

  maxCantidadEdit(v: any): number {
    const l = this.loteParaVenta(v);
    if (!l) return 99999;
    const cantOriginal = Number(v?.cantidad) || 0;
    const stockDisp = (l.quantity ?? 0) + cantOriginal;
    if (!this.requiereSexoEnVentaEdit(v)) return stockDisp;
    const sexoEdit = this.editAnimModel.sexo;
    if (!sexoEdit) return stockDisp;
    const { machos: maleDisp, hembras: femaleDisp } = this.conteoSexoDisponibleEdit(v);
    if (sexoEdit === 'Macho') return Math.min(stockDisp, maleDisp);
    if (sexoEdit === 'Hembra') return Math.min(stockDisp, femaleDisp);
    return stockDisp;
  }

  startEditAnim(v: any): void {
    this.editingIdAnim = v.id;
    this.editAnimModel = {
      cantidad: Number(v.cantidad) || 0,
      precioUnit: Number(v.precioUnit) || 0,
      observaciones: v.observaciones || '',
      sexo: this.getSexoVenta(v)
    };
  }

  cancelEditAnim(): void {
    this.editingIdAnim = null;
  }

  saveEditAnim(v: any): void {
    if (this.editingIdAnim !== v.id) return;
    const cantidad = Number(this.editAnimModel.cantidad) || 0;
    const precioUnit = Number(this.editAnimModel.precioUnit) || 0;
    if (cantidad <= 0) {
      alert('La cantidad debe ser al menos 1');
      return;
    }
    if (this.requiereSexoEnVentaEdit(v) && !this.editAnimModel.sexo) {
      alert('Seleccione si la venta es chancho (macho) o chancha (hembra)');
      return;
    }
    const maxCant = this.maxCantidadEdit(v);
    if (cantidad > maxCant) {
      alert(`No hay suficientes animales disponibles. Máximo permitido: ${maxCant}.`);
      return;
    }
    const total = +((cantidad * precioUnit)).toFixed(2);
    const body: any = {
      fecha: this.formatFecha(v.fecha),
      loteId: String(v.loteId || ''),
      loteCodigo: v.loteCodigo,
      animalId: v.animalId,
      animalName: v.animalName,
      cantidad,
      precioUnit,
      total,
      observaciones: (this.editAnimModel.observaciones || '').trim() || undefined,
      sexo: this.requiereSexoEnVentaEdit(v) ? (this.editAnimModel.sexo ?? undefined) : undefined
    };
    this.ventasService.actualizarVentaAnimal(v.id, body).subscribe({
      next: (res) => {
        if (res?.sexo != null) {
          v.sexo = res.sexo;
        } else if (body.sexo) {
          v.sexo = body.sexo;
        }
        v.cantidad = cantidad;
        v.precioUnit = precioUnit;
        v.total = total;
        v.observaciones = body.observaciones;
        this.editingIdAnim = null;
        this.aplicarFiltroVentasAnim();
        this.cargarLotes();
      },
      error: (err) => {
        console.error('Error al actualizar venta de animales', err);
        alert(mensajeErrorHttp(err, 'No se pudo actualizar la venta'));
      }
    });
  }

  deleteVentaAnim(v: any): void {
    if (!confirm(`¿Eliminar venta id=${v.id}?`)) return;
    this.ventasService.eliminarVentaAnimal(v.id).subscribe({
      next: () => this.aplicarFiltroVentasAnim(),
      error: (err) => {
        console.error('Error al eliminar venta de animales', err);
        alert('No se pudo eliminar la venta');
      }
    });
  }

  // Totales de ventas mostradas
  private calcularCostoRealVenta(v: any): number {
    if (!v) return 0;
    const loteIdStr = String(v.loteId || '');
    if (!loteIdStr) return 0;

    const lote = this.lotes.find(l => String(l.id || '') === loteIdStr);
    if (!lote) return 0;

    const cantidadVendida = Number(v.cantidad) || 0;
    if (cantidadVendida <= 0) return 0;

    const qtyOriginal = Number(lote.quantityOriginal ?? lote.quantity ?? 0);
    if (!qtyOriginal || qtyOriginal <= 0) return 0;

    const costoTotalLote = Number(lote.cost) || 0;
    const costoUnitario = costoTotalLote / qtyOriginal;
    return cantidadVendida * costoUnitario;
  }

  get totalCantidadVentasAnim(): number {
    return (this.ventasAnimalesHoy || []).reduce((acc, v) => acc + (Number(v?.cantidad) || 0), 0);
  }

  get totalMontoVentasAnim(): number {
    return (this.ventasAnimalesHoy || []).reduce((acc, v) => acc + (Number(v?.total) || 0), 0);
  }

  get totalCostoVentasAnim(): number {
    // Definimos el total de costo del periodo como la suma de los costos por especie
    // para que coincida exactamente con lo que ves en las tarjetas de Pollos y Chanchos.
    return this.montoPollosPeriodo + this.montoChanchosPeriodo;
  }

  // --- Acumulado global fijo (no depende del filtro) ---
  ventasAnimAll: any[] = [];
  private cargarVentasAnimAcum(): void {
    this.ventasService.listarVentasAnimales().subscribe({
      next: (data) => this.ventasAnimAll = data || [],
      error: () => this.ventasAnimAll = []
    });
  }
  // Filtro visual de la tabla (🐾 todos, 🐓 pollos, 🐷 chanchos)
  filtroTabla: 'todos'|'pollos'|'chanchos' = 'todos';
  get ventasAnimalesFiltradas(): any[] {
    const base = this.ventasAnimalesHoy || [];
    let arr = base;
    if (this.filtroTabla === 'pollos') arr = arr.filter(v => this.esPollo(v));
    if (this.filtroTabla === 'chanchos') arr = arr.filter(v => this.esChancho(v));
    const q = (this.busquedaLote || '').trim().toLowerCase();
    if (q) {
      arr = arr.filter(v => this.coincideVentaConBusqueda(v, q));
    }
    return arr.slice().sort((a, b) => {
      const fa = this.formatFecha(a?.fecha);
      const fb = this.formatFecha(b?.fecha);
      if (fa !== fb) return fb.localeCompare(fa);
      return (Number(b?.id) || 0) - (Number(a?.id) || 0);
    });
  }

  private coincideVentaConBusqueda(v: any, q: string): boolean {
    if (!v) return false;
    const code = (v.loteCodigo || '').toString().toLowerCase();
    const idStr = (v.loteId != null ? String(v.loteId) : '').toLowerCase();
    const label = this.formatLoteCodigo(v.loteCodigo || v.loteId).toLowerCase();
    if (code.includes(q) || idStr.includes(q) || label.includes(q)) return true;
    // Intentar resolver contra el lote cargado
    const byId = this.lotes.find(l => String(l.id).toLowerCase() === idStr);
    const byCode = !byId && code ? this.lotes.find(l => String(l.codigo).toLowerCase() === code) : null;
    const lot = byId || byCode || null;
    if (lot) {
      const nombre = (lot.name || '').toString().toLowerCase();
      const codigo = (lot.codigo || '').toString().toLowerCase();
      const etiqueta = this.formatLoteCodigo(lot.codigo || lot.id).toLowerCase();
      return nombre.includes(q) || codigo.includes(q) || etiqueta.includes(q);
    }
    return false;
  }

  get kpiBusquedaNumLotes(): number {
    const set = new Set<string>();
    for (const v of this.ventasAnimalesFiltradas) {
      const key = String(v.loteId ?? v.loteCodigo ?? '');
      if (key) set.add(key);
    }
    return set.size;
  }

  get kpiBusquedaTotalVendidos(): number {
    return this.ventasAnimalesFiltradas.reduce((acc, v) => acc + (Number(v?.cantidad) || 0), 0);
  }

  onBusquedaLoteChange(): void {
    // No-op: la UI reacciona por getter, pero dejamos hook por si se requiere side-effect
  }

  limpiarBusquedaLote(): void {
    this.busquedaLote = '';
  }
  get totalRegistrosAnimAcum(): number { return (this.ventasAnimAll || []).length; }
  get totalCantidadAnimAcum(): number {
    return (this.ventasAnimAll || []).reduce((acc, v) => acc + (Number(v?.cantidad) || 0), 0);
  }
  get totalMontoAnimAcum(): number {
    return (this.ventasAnimAll || []).reduce((acc, v) => acc + (Number(v?.total) || 0), 0);
  }

  // --- Resúmenes por especie ---
  private esPollo(v: any): boolean {
    if (!v) return false;
    if (v.animalId != null) {
      // Si hay un mapeo de IDs, puedes reemplazar esta lógica por igualdad a ID de pollos
      // Por ahora dejamos por nombre como fallback robusto
    }
    const name = (v.animalName || '').toString().toLowerCase();
    return name.includes('pollo') || name.includes('ave') || name.includes('gallina');
  }

  private esChancho(v: any): boolean {
    if (!v) return false;
    if (Number(v.animalId) === 2) return true;
    const name = (v.animalName || '').toString().toLowerCase();
    return name.includes('chancho') || name.includes('cerdo') || name.includes('puerco') || name.includes('porc');
  }

  // Solo lo ya cobrado entra a las estadísticas reales
  private get ventasEfectivas(): any[] {
    return (this.ventasAnimalesHoy || []).filter(v => !this.esPorPagar(v));
  }

  get totalVentasPollos(): number {
    return this.ventasEfectivas.reduce((acc, v) => acc + (this.esPollo(v) ? (Number(v?.total) || 0) : 0), 0);
  }

  get totalVentasChanchos(): number {
    return this.ventasEfectivas.reduce((acc, v) => acc + (this.esChancho(v) ? (Number(v?.total) || 0) : 0), 0);
  }

  get cantidadPollosPeriodo(): number {
    return this.ventasEfectivas.reduce((acc, v) => acc + (this.esPollo(v) ? (Number(v?.cantidad) || 0) : 0), 0);
  }

  get montoPollosPeriodo(): number {
    return this.totalVentasPollos;
  }

  get cantidadChanchosPeriodo(): number {
    return this.ventasEfectivas.reduce((acc, v) => acc + (this.esChancho(v) ? (Number(v?.cantidad) || 0) : 0), 0);
  }

  get montoChanchosPeriodo(): number {
    return this.totalVentasChanchos;
  }

  // Etiqueta de color según especie
  animalTagClass(v: any): string {
    if (this.esPollo(v)) return 'bg-blue-50 text-blue-700';
    if (this.esChancho(v)) return 'bg-pink-50 text-pink-700';
    return 'bg-gray-100 text-gray-700';
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  private cargarLotes(): void {
    this.cargando = true;
    this.sub = forkJoin({
      activos: this.loteService.getLotes().pipe(catchError(() => of([] as Lote[]))),
      historico: this.loteService.getHistorico().pipe(catchError(() => of([] as Lote[])))
    }).subscribe({
      next: ({ activos, historico }) => {
        const map = new Map<string, Lote>();
        for (const l of [...(activos || []), ...(historico || [])]) {
          const key = String(l?.id ?? l?.codigo ?? '');
          if (key && !map.has(key)) map.set(key, l);
        }
        this.lotes = Array.from(map.values());
        this.aplicarFiltros();
        this.cargando = false;
      },
      error: () => {
        this.lotes = [];
        this.lotesFiltrados = [];
        this.cargando = false;
      }
    });
  }

  private cargarAnimales(): void {
    this.productService.getAnimals().subscribe({
      next: (as) => this.animales = as || [],
      error: () => this.animales = []
    });
  }

  aplicarFiltros(): void {
    const q = this.busqueda.trim().toLowerCase();

    const coincideEspecie = (l: Lote) => {
      if (this.especie === 'all') return true;
      const animalName = l.race?.animal?.name?.toLowerCase?.() || '';
      if (this.especie === 'pollos') {
        return animalName.includes('ave') || animalName.includes('gallina') || animalName.includes('pollo');
      }
      return animalName.includes('cerdo') || animalName.includes('chancho') || animalName.includes('puerco');
    };

    const coincideBusqueda = (l: Lote) => {
      if (!q) return true;
      const codigo = (l.codigo || '').toLowerCase();
      const nombre = (l.name || '').toLowerCase();
      return codigo.includes(q) || nombre.includes(q);
    };

    // Solo lotes activos (animales vivos > 0)
    this.lotesFiltrados = this.lotes
      .filter(l => (l.quantity || 0) > 0)
      .filter(l => coincideEspecie(l))
      .filter(l => coincideBusqueda(l));
  }

  calcularEdad(date: Date | null): string {
    if (!date) return 'N/D';
    const now = new Date();
    const d = new Date(date);
    const diffMs = now.getTime() - d.getTime();
    const days = Math.floor(diffMs / (1000 * 60 * 60 * 24));
    const months = Math.floor(days / 30);
    if (months > 0) return `${months} m`;
    return `${days} d`;
  }

  get totalAnimales(): number {
    return this.lotesFiltrados.reduce((acc, l) => acc + (l.quantity || 0), 0);
  }

  get loteSeleccionado(): Lote | null {
    if (!this.venta.loteId) return null;
    return this.lotes.find(l => l.id === this.venta.loteId) || null;
  }

  // Lotes filtrados por animal seleccionado desde configuración - solo lotes con stock disponible
  // Evitar duplicados (mismos lotes repetidos por id/código)
  get lotesFiltradosPorAnimal(): Lote[] {
    // Requerir selección de animal para listar lotes y evitar errores de especie
    if (this.animalSeleccionadoId == null) return [];
    let list = (this.lotes || []).filter(l => (l.quantity || 0) > 0);
    list = list.filter(l => l.race?.animal?.id === this.animalSeleccionadoId);
    const map = new Map<string, Lote>();
    for (const l of list) {
      const key = String((l as any).id ?? (l as any).codigo ?? (l as any).name ?? '');
      if (key && !map.has(key)) {
        map.set(key, l);
      }
    }
    return Array.from(map.values());
  }

  onSelectLote(): void {
    this.venta.sexo = null;
  }

  onChangeAnimal(): void {
    // al cambiar animal, limpiamos selección de lote
    this.venta.loteId = null;
    this.venta.sexo = null;
  }

  esLoteChancho(l: Lote | null | undefined): boolean {
    const name = (l?.race?.animal?.name || '').toLowerCase();
    const id = l?.race?.animal?.id;
    if (id === 2) return true;
    return name.includes('chancho') || name.includes('cerdo') || name.includes('puerco');
  }

  get requiereSexoEnVenta(): boolean {
    return this.esLoteChancho(this.loteSeleccionado);
  }

  get maxCantidadVenta(): number {
    const l = this.loteSeleccionado;
    if (!l) return 99999;
    if (this.requiereSexoEnVenta && this.venta.sexo === 'Macho') {
      return Math.min(l.quantity ?? 0, this.machosEnLote(l));
    }
    if (this.requiereSexoEnVenta && this.venta.sexo === 'Hembra') {
      return Math.min(l.quantity ?? 0, this.hembrasEnLote(l));
    }
    return l.quantity ?? 0;
  }

  etiquetaSexoVenta(sexo?: string | null): string {
    if (sexo === 'Macho') return 'Chancho (macho)';
    if (sexo === 'Hembra') return 'Chancha (hembra)';
    return sexo || '—';
  }

  recalcularTotal(): void {
    const qty = Number(this.venta.cantidad) || 0;
    const pu = Number(String(this.venta.precioUnit ?? 0).replace(',', '.')) || 0;
    this.venta.total = +(qty * pu).toFixed(2);
  }

  // Guardado directo (sin borrador)
  savingDirect = false;
  guardarVentaActual(): void {
    if (!this.venta.loteId) { alert('Seleccione un lote'); return; }
    const lote = this.lotes.find(l => l.id === this.venta.loteId);
    if (!lote) { alert('Lote inválido'); return; }
    if (!this.venta.fecha) this.venta.fecha = VentasAnimalesWidgetComponent.hoyISO();
    const cantidadNum = Number(this.venta.cantidad ?? 0) || 0;
    const precioNum = Number(String(this.venta.precioUnit ?? 0).replace(',', '.')) || 0;
    if (cantidadNum <= 0 || precioNum < 0) { alert('Ingrese cantidad y precio válidos'); return; }
    if (this.requiereSexoEnVenta && !this.venta.sexo) {
      alert('Seleccione si vende chancho (macho) o chancha (hembra)');
      return;
    }
    if (cantidadNum > this.maxCantidadVenta) {
      alert(`La cantidad supera el disponible (${this.maxCantidadVenta})`);
      return;
    }

    const body = {
      fecha: this.venta.fecha,
      loteId: String(lote.id || ''),
      loteCodigo: lote.codigo,
      animalId: lote.race?.animal?.id,
      animalName: lote.race?.animal?.name,
      cantidad: cantidadNum,
      precioUnit: +precioNum.toFixed(2),
      total: +((cantidadNum * precioNum)).toFixed(2),
      observaciones: (this.venta.observaciones || '').trim() || undefined,
      sexo: this.esLoteChancho(lote) ? (this.venta.sexo ?? undefined) : undefined
    };

    const estadoCobro = this.cobroAlGuardar;
    this.savingDirect = true;
    this.ventasService.crearVentaAnimal(body).subscribe({
      next: (res) => {
        const id = res?.id ?? '—';
        this.guardarCobroRegistro({
          id: res?.id,
          fecha: body.fecha,
          loteId: body.loteId,
          loteCodigo: body.loteCodigo,
          animalName: body.animalName,
          cantidad: body.cantidad,
          precioUnit: body.precioUnit,
          total: body.total
        }, estadoCobro, estadoCobro === 'PAGADO'
          ? { registrado: true, fechaPago: body.fecha }
          : { registrado: true });
        const qtyPrev = Number(lote?.quantity ?? 0);
        const qtyVend = cantidadNum;
        const restantes = Math.max(0, qtyPrev - qtyVend);
        const nombreLote = this.loteLabelFrom(lote);
        if (restantes <= 0 && estadoCobro === 'POR_COBRAR') {
          alert(`Venta guardada (id=${id}). El lote ${nombreLote} llegó a 0 y pasó al Histórico. Quedó por cobrar y no entra a las estadísticas hasta marcarla como pagada.`);
        } else if (restantes <= 0) {
          alert(`Venta guardada (id=${id}). El lote ${nombreLote} llegó a 0 y pasó al Histórico.`);
        } else if (estadoCobro === 'POR_COBRAR') {
          alert(`Venta guardada (id=${id}). Quedó por cobrar y no suma en las estadísticas.`);
        } else {
          alert(`Venta de animales guardada (id=${id})`);
        }
        this.cobroAlGuardar = 'PAGADO';
        // Refrescar según el filtro activo (evita que se muestre solo "hoy")
        this.aplicarFiltroVentasAnim();
        this.cargarLotes();
        // Reset rápido manteniendo lote seleccionado
        const keepLote = this.venta.loteId;
        this.venta = {
          loteId: keepLote,
          fecha: VentasAnimalesWidgetComponent.hoyISO(),
          cantidad: 1,
          precioUnit: 0,
          total: 0,
          observaciones: '',
          sexo: null
        };
        this.savingDirect = false;
      },
      error: (err) => {
        console.error('Error al guardar venta de animales (directo)', err);
        alert('No se pudo guardar la venta');
        this.savingDirect = false;
      }
    });
  }

  agregarLinea(): void {
    if (!this.venta.loteId) return;
    const lote = this.lotes.find(l => l.id === this.venta.loteId);
    if (!lote) return;
    if (!this.venta.fecha) this.venta.fecha = VentasAnimalesWidgetComponent.hoyISO();
    const qty = Number(this.venta.cantidad) || 0;
    if (qty <= 0) return;
    // Validación suave de stock (no bloqueante)
    if (lote.quantity != null && qty > lote.quantity) {
      // Limitamos a stock visualmente
      this.venta.cantidad = lote.quantity;
      this.recalcularTotal();
    }

    const item = {
      loteId: String(lote.id!),
      loteCodigo: lote.codigo,
      animal: lote.race?.animal?.name || 'N/D',
      fecha: this.venta.fecha,
      cantidad: this.venta.cantidad,
      precioUnit: this.venta.precioUnit,
      total: this.venta.total,
      observaciones: (this.venta.observaciones || '').trim()
    };
    this.borrador = [...this.borrador, item];
    this.guardarBorradorLocal();
    this.limpiarFormulario();
  }

  eliminarLinea(index: number): void {
    this.borrador.splice(index, 1);
    this.borrador = [...this.borrador];
    this.guardarBorradorLocal();
  }

  vaciarBorrador(): void {
    this.borrador = [];
    this.guardarBorradorLocal();
  }

  limpiarFormulario(): void {
    const keepLote = this.venta.loteId;
    this.venta = {
      loteId: keepLote || null,
      fecha: VentasAnimalesWidgetComponent.hoyISO(),
      cantidad: 1,
      precioUnit: 0,
      total: 0,
      observaciones: '',
      sexo: null
    };
  }

  get totalBorrador(): number {
    return this.borrador.reduce((acc, it) => acc + (it.total || 0), 0);
  }

  guardarLinea(index: number): void {
    const it = this.borrador[index];
    if (!it) return;
    const loteIdStr = String(it.loteId || '');
    const body = {
      fecha: it.fecha,
      loteId: loteIdStr,
      loteCodigo: it.loteCodigo,
      animalName: it.animal,
      cantidad: it.cantidad,
      precioUnit: it.precioUnit,
      total: it.total,
      observaciones: (it.observaciones || '').trim() || undefined
    };
    this.ventasService.crearVentaAnimal(body).subscribe({
      next: () => {
        this.eliminarLinea(index);
        const lote = this.lotes.find(l => String(l.id) === loteIdStr);
        const qtyPrev = Number(lote?.quantity ?? 0);
        const qtyVend = Number(it.cantidad ?? 0);
        const restantes = Math.max(0, qtyPrev - qtyVend);
        if (restantes <= 0) {
          alert(`Venta de animales guardada correctamente. El lote ${this.loteLabelFrom(lote)} llegó a 0 y pasó al Histórico.`);
        } else {
          alert('Venta de animales guardada correctamente');
        }
        // Refrescar listado de ventas guardadas y lotes según filtro activo
        this.aplicarFiltroVentasAnim();
        this.cargarLotes();
      },
      error: (err) => {
        console.error('Error al guardar venta de animales', err);
        alert('No se pudo guardar la venta');
      }
    });
  }

  private guardarBorradorLocal(): void {
    try { localStorage.setItem('ventas_animales_draft', JSON.stringify(this.borrador)); } catch {}
  }

  private cargarBorradorLocal(): void {
    try {
      const raw = localStorage.getItem('ventas_animales_draft');
      this.borrador = raw ? JSON.parse(raw) : [];
    } catch { this.borrador = []; }
  }

  private static hoyISO(): string {
    const d = new Date();
    const mm = (d.getMonth() + 1).toString().padStart(2, '0');
    const dd = d.getDate().toString().padStart(2, '0');
    return `${d.getFullYear()}-${mm}-${dd}`;
  }

  // --- Ventas del día / por periodo (desde backend) ---
  ventasAnimalesHoy: any[] = [];
  cargarVentasAnimalesHoy(): void {
    const hoy = VentasAnimalesWidgetComponent.hoyISO();
    this.ventasService.listarVentasAnimales(hoy, hoy).subscribe({
      next: (data) => this.ventasAnimalesHoy = data || [],
      error: () => this.ventasAnimalesHoy = []
    });
  }

  // Formatear fecha [yyyy,mm,dd] o ISO para la tabla
  formatFecha(f: any): string {
    if (Array.isArray(f) && f.length >= 3) {
      const [y, m, d] = f;
      const mm = String(m).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      return `${y}-${mm}-${dd}`;
    }
    if (typeof f === 'string') return f.split('T')[0] || f;
    try { return new Date(f).toISOString().slice(0,10); } catch { return String(f ?? ''); }
  }

  // Filtros de periodo (todos/hoy/ayer/semana/mes/año/rango)
  filtroPeriodoAnim: 'todos'|'hoy'|'ayer'|'semana'|'mes'|'anio'|'rango' = 'todos';
  fechaDesdeAnim: string = '';
  fechaHastaAnim: string = '';
  mesSeleccionAnim: string = '';// YYYY-MM
  anioSeleccionAnim: number | null = null;
  aplicarFiltroVentasAnim(): void {
    let from = '';
    let to = '';
    const hoy = new Date();
    const fmt = (d: Date) => `${d.getFullYear()}-${(d.getMonth()+1).toString().padStart(2,'0')}-${d.getDate().toString().padStart(2,'0')}`;
    const startOfWeek = () => {
      const d = new Date(hoy);
      const day = d.getDay();
      const diff = (day === 0 ? 6 : day - 1);
      d.setDate(d.getDate() - diff);
      return d;
    };
    switch (this.filtroPeriodoAnim) {
      case 'todos':
        // Sin filtro de fechas - traer todos los registros
        from = '';
        to = '';
        break;
      case 'hoy':
        from = to = fmt(hoy); break;
      case 'ayer': {
        const a = new Date(hoy); a.setDate(a.getDate()-1);
        from = to = fmt(a); break;
      }
      case 'semana':
        from = fmt(startOfWeek()); to = fmt(hoy); break;
      case 'mes': {
        if (this.mesSeleccionAnim) {
          const [y, m] = this.mesSeleccionAnim.split('-').map(x => Number(x));
          const d1 = new Date(y, (m-1), 1);
          const d2 = new Date(y, (m-1)+1, 0);
          from = fmt(d1); to = fmt(d2);
        } else {
          const d1 = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
          const d2 = new Date(hoy.getFullYear(), hoy.getMonth()+1, 0);
          from = fmt(d1); to = fmt(d2);
        }
        break;
      }
      case 'anio': {
        const y = this.anioSeleccionAnim || hoy.getFullYear();
        const d1 = new Date(y, 0, 1);
        const d2 = new Date(y, 11, 31);
        from = fmt(d1); to = fmt(d2);
        break;
      }
      case 'rango':
        from = this.fechaDesdeAnim || '';
        to = this.fechaHastaAnim || '';
        break;
    }
    this.ventasService.listarVentasAnimales(from || undefined, to || undefined).subscribe({
      next: (data) => this.ventasAnimalesHoy = data || [],
      error: () => this.ventasAnimalesHoy = []
    });
    // Refrescar acumulado fijo en paralelo
    this.cargarVentasAnimAcum();
  }

  cobroAlGuardar: 'PAGADO' | 'POR_COBRAR' = 'PAGADO';
  cobroModal: { venta: any; pagador: string; fecha: string } | null = null;
  private readonly cobroStorageKey = 'ventas_animales_estado_pago';
  private cobrosMap: Record<string, { estado: string; fechaPago?: string; pagador?: string; registrado?: boolean }> = {};
  private readonly donutC = 2 * Math.PI * 48;

  private cargarCobros(): void {
    try {
      const raw = localStorage.getItem(this.cobroStorageKey);
      this.cobrosMap = raw ? JSON.parse(raw) : {};
    } catch {
      this.cobrosMap = {};
    }
  }

  private persistirCobros(): void {
    try { localStorage.setItem(this.cobroStorageKey, JSON.stringify(this.cobrosMap)); } catch {}
  }

  private clavesCobro(v: any): string[] {
    const fecha = this.formatFecha(v?.fecha);
    const loteId = v?.loteId != null ? String(v.loteId) : '';
    const loteCodigo = v?.loteCodigo != null ? String(v.loteCodigo) : '';
    const qty = Number(v?.cantidad) || 0;
    const price = Number(v?.precioUnit) || 0;
    const total = Number(v?.total) || 0;
    const montos = `${qty}|${price}|${total}`;
    return [
      v?.id != null ? `id:${v.id}` : '',
      `fp:${loteId}|${fecha}|${montos}`,
      `fp:${fecha}|${loteId}|${montos}`,
      loteCodigo ? `fp:${loteCodigo}|${fecha}|${montos}` : '',
      loteCodigo ? `fp:${fecha}|${loteCodigo}|${montos}` : ''
    ].filter(Boolean);
  }

  private leerCobro(v: any): { estado: string; fechaPago?: string; pagador?: string; registrado?: boolean } | null {
    for (const k of this.clavesCobro(v)) {
      const rec = this.cobrosMap[k];
      if (rec) return rec;
    }
    return null;
  }

  private guardarCobroRegistro(
    v: any,
    estado: 'PAGADO' | 'POR_COBRAR',
    extra?: { fechaPago?: string; pagador?: string; registrado?: boolean }
  ): void {
    const rec = {
      estado,
      fechaPago: extra?.fechaPago,
      pagador: extra?.pagador,
      registrado: !!extra?.registrado
    };
    for (const k of this.clavesCobro(v)) this.cobrosMap[k] = rec;
    this.persistirCobros();
  }

  private esSemillaLote003(v: any): boolean {
    if (this.formatFecha(v?.fecha) !== '2026-09-30') return false;
    if (!this.esPollo(v)) return false;
    const total = Number(v?.total) || 0;
    const pu = Number(v?.precioUnit) || 0;
    if (Math.abs(total - 190) > 0.05 && Math.abs(pu - 190) > 0.05) return false;
    const label = (this.displayLoteLabel(v) || '').toLowerCase().replace(/\s+/g, '');
    const digits = String(v?.loteCodigo || v?.loteId || '').replace(/\D/g, '');
    return label.includes('lote003') || digits.endsWith('003');
  }

  esPorPagar(v: any): boolean {
    const rec = this.leerCobro(v);
    if (rec?.registrado) return rec.estado === 'POR_COBRAR';
    if (this.esSemillaLote003(v)) return true;
    return rec?.estado === 'POR_COBRAR';
  }

  etiquetaEstadoPago(v: any): string {
    return this.esPorPagar(v) ? 'Por cobrar' : 'Pagado';
  }

  detallePago(v: any): string {
    const pagador = (this.leerCobro(v)?.pagador || '').trim();
    const fecha = this.fechaPagoDe(v);
    if (pagador && fecha) return `${pagador} • ${fecha}`;
    if (pagador) return pagador;
    if (fecha) return fecha;
    return '';
  }

  pagadorDe(v: any): string {
    return (this.leerCobro(v)?.pagador || '').trim();
  }

  fechaPagoDe(v: any): string {
    return this.leerCobro(v)?.fechaPago || '';
  }

  get montoPorPagar(): number {
    return (this.ventasAnimalesHoy || [])
      .filter(v => this.esPorPagar(v))
      .reduce((acc, v) => acc + (Number(v?.total) || 0), 0);
  }

  get cantidadPorPagar(): number {
    return (this.ventasAnimalesHoy || []).filter(v => this.esPorPagar(v)).length;
  }

  get pctChanchos(): number {
    const total = this.montoChanchosPeriodo + this.montoPollosPeriodo;
    return total > 0 ? (this.montoChanchosPeriodo / total) * 100 : 0;
  }

  get dashChanchos(): string {
    const len = this.donutC * (this.pctChanchos / 100);
    return `${len} ${this.donutC}`;
  }

  get dashPollos(): string {
    const len = this.donutC * ((100 - this.pctChanchos) / 100);
    return `${len} ${this.donutC}`;
  }

  get offsetPollos(): string {
    return `${-this.donutC * (this.pctChanchos / 100)}`;
  }

  get barrasIngresos(): Array<{ label: string; chanchos: number; pollos: number; pctChan: number; pctPollo: number }> {
    const map = new Map<string, { chanchos: number; pollos: number }>();
    for (const v of this.ventasEfectivas) {
      const key = (this.formatFecha(v?.fecha) || '').slice(0, 7) || '—';
      const cur = map.get(key) || { chanchos: 0, pollos: 0 };
      const total = Number(v?.total) || 0;
      if (this.esChancho(v)) cur.chanchos += total;
      else if (this.esPollo(v)) cur.pollos += total;
      map.set(key, cur);
    }
    const rows = Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
    const max = Math.max(1, ...rows.map(([, val]) => Math.max(val.chanchos, val.pollos)));
    return rows.map(([label, val]) => ({
      label,
      chanchos: val.chanchos,
      pollos: val.pollos,
      pctChan: val.chanchos > 0 ? Math.max(6, (val.chanchos / max) * 100) : 0,
      pctPollo: val.pollos > 0 ? Math.max(6, (val.pollos / max) * 100) : 0
    }));
  }

  private buscarLoteDeVenta(v: any): Lote | null {
    const idStr = v?.loteId != null ? String(v.loteId) : '';
    const code = v?.loteCodigo != null ? String(v.loteCodigo) : '';
    return this.lotes.find(l => String(l.id) === idStr)
      || (code ? this.lotes.find(l => String(l.codigo) === code) || null : null);
  }

  get rendimientoLotes(): Array<{ nombre: string; vendidos: number; efectivo: number; porPagar: number; restantes: number; pct: number }> {
    const groups = new Map<string, any[]>();
    for (const v of this.ventasAnimalesHoy || []) {
      const key = String(v?.loteId ?? v?.loteCodigo ?? this.displayLoteLabel(v));
      const arr = groups.get(key) || [];
      arr.push(v);
      groups.set(key, arr);
    }
    const out: Array<{ nombre: string; vendidos: number; efectivo: number; porPagar: number; restantes: number; pct: number }> = [];
    for (const [, ventas] of groups) {
      const vendidos = ventas.reduce((acc, v) => acc + (Number(v?.cantidad) || 0), 0);
      const efectivo = ventas.filter(v => !this.esPorPagar(v)).reduce((acc, v) => acc + (Number(v?.total) || 0), 0);
      const porPagar = ventas.filter(v => this.esPorPagar(v)).reduce((acc, v) => acc + (Number(v?.total) || 0), 0);
      const lot = this.buscarLoteDeVenta(ventas[0]);
      const restantes = Number(lot?.quantity || 0);
      const base = vendidos + restantes;
      const pct = base > 0 ? Math.round((vendidos / base) * 100) : 0;
      out.push({
        nombre: this.displayLoteLabel(ventas[0]),
        vendidos,
        efectivo,
        porPagar,
        restantes,
        pct
      });
    }
    return out.sort((a, b) => b.efectivo - a.efectivo);
  }

  abrirEstadoPago(v: any): void {
    if (!this.puedeGestionarPago || !this.esPorPagar(v)) return;
    const rec = this.leerCobro(v);
    this.cobroModal = {
      venta: v,
      pagador: rec?.pagador || '',
      fecha: rec?.fechaPago || VentasAnimalesWidgetComponent.hoyISO()
    };
  }

  confirmarCobro(): void {
    const modal = this.cobroModal;
    if (!modal) return;
    const pagador = (modal.pagador || '').trim();
    if (!pagador || !modal.fecha) {
      alert('Indica quién paga y la fecha de pago');
      return;
    }
    this.guardarCobroRegistro(modal.venta, 'PAGADO', {
      pagador,
      fechaPago: modal.fecha,
      registrado: true
    });
    this.cobroModal = null;
  }
  
}
