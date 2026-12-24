import { Component, OnInit } from '@angular/core';
import { AuthDirectService } from '../../core/services/auth-direct.service';
import { User } from '../../shared/models/user.model';
import { LoteService } from '../lotes/services/lote.service';
import { PlanEjecucionServiceFront, AlertaRapida } from '../../shared/services/plan-ejecucion.service';
import { CerdoArete, PesoCerdoService } from './services/peso-cerdo.service';

interface FilaReferenciaPeso {
  codigo: string;
  loteLabel: string;
  perimetroCm: number;
  largoCm: number;
  pesoKg: number;
  gananciaDiaria: number | null;
}

@Component({
  selector: 'app-chanchos-dashboard-home',
  templateUrl: './chanchos-dashboard-home.component.html',
  styleUrls: ['./chanchos-dashboard.component.scss']
})
export class ChanchosDashboardHomeComponent implements OnInit {
  user: User | null = null;
  loading = false;

  // Métricas principales
  metricas = {
    totalLotes: 0,
    lotesActivos: 0,
    totalChanchos: 0,
    promedioEdad: 0
  };

  // Datos para gráficos de producción (se alimentan con datos reales)
  produccionMensual: Array<{ mes: string; valor: number }> = [];

  // Distribución de animales (porcentaje sobre adquiridos o sobre vivos+vendidos+muertos)
  estadoSalud = {
    excelente: 0, // Vivos
    bueno: 0,     // Vendidos
    regular: 0,   // Muertos
    critico: 0
  };

  // Resumen global de animales de chanchos
  resumenAnimales = {
    adquiridos: 0,
    actuales: 0,
    vendidos: 0,
    muertos: 0
  };

  // Resumen ejecutivo (calculado con datos reales)
  resumenEjecutivo = {
    tendenciaProduccion: 'Estable',
    alertasActivas: 0,
    eficienciaGeneral: 0
  };

  referenciaPeso = {
    promedioKg: 0,
    gananciaDiaria: null as number | null,
    metaKg: 100
  };

  filasReferenciaPeso: FilaReferenciaPeso[] = [];

  // Alertas rápidas próximas
  alertas: AlertaRapida[] = [];

  constructor(
    private authService: AuthDirectService,
    private loteService: LoteService,
    private planEjecucionServiceFront: PlanEjecucionServiceFront,
    private pesoCerdoService: PesoCerdoService
  ) {
    this.user = this.authService.currentUserValue;
  }

  ngOnInit(): void {
    this.cargarDatos();
  }

  /**
   * Cargar datos del dashboard
   */
  async cargarDatos(): Promise<void> {
    this.loading = true;
    try {
      await this.cargarMetricas();
      await this.cargarReferenciaPeso();
      await this.cargarAlertas();
      this.actualizarResumenEjecutivo();
    } catch (error) {
      console.error('❌ Error al cargar datos del dashboard:', error);
    } finally {
      this.loading = false;
    }
  }

  /**
   * Cargar alertas próximas (por defecto 7 días)
   * Temporalmente desactivado para evitar ruido por errores 500 en el backend.
   */
  async cargarAlertas(): Promise<void> {
    this.alertas = [];
  }

  async cargarReferenciaPeso(): Promise<void> {
    try {
      const cerdos = (await this.pesoCerdoService.getCerdos().toPromise()) || [];
      const activosConPeso = cerdos.filter(
        c => c.estado === 'Activo' && c.ultimoPeso != null && c.ultimoPeso > 0
      );

      this.filasReferenciaPeso = activosConPeso
        .sort((a, b) => (b.ultimoPeso ?? 0) - (a.ultimoPeso ?? 0))
        .map(c => this.mapFilaPeso(c));

      if (activosConPeso.length) {
        const sumPeso = activosConPeso.reduce((acc, c) => acc + (c.ultimoPeso ?? 0), 0);
        this.referenciaPeso.promedioKg = sumPeso / activosConPeso.length;

        const conGmd = activosConPeso.filter(c => c.gananciaDiaria != null && !Number.isNaN(c.gananciaDiaria));
        if (conGmd.length) {
          const sumGmd = conGmd.reduce((acc, c) => acc + (c.gananciaDiaria ?? 0), 0);
          this.referenciaPeso.gananciaDiaria = sumGmd / conGmd.length;
        } else {
          this.referenciaPeso.gananciaDiaria = null;
        }

        const metas = activosConPeso.map(c => c.pesoMetaKg).filter(m => m > 0);
        this.referenciaPeso.metaKg = metas.length
          ? metas.reduce((a, m) => a + m, 0) / metas.length
          : 100;
      } else {
        this.referenciaPeso = { promedioKg: 0, gananciaDiaria: null, metaKg: 100 };
      }

      this.resumenEjecutivo.alertasActivas = cerdos.filter(c => c.estado === 'Activo' && c.alerta).length;
    } catch (e) {
      console.error('❌ Error cargando referencia de peso:', e);
      this.filasReferenciaPeso = [];
      this.referenciaPeso = { promedioKg: 0, gananciaDiaria: null, metaKg: 100 };
    }
  }

  private mapFilaPeso(c: CerdoArete): FilaReferenciaPeso {
    const loteLabel = this.etiquetaLote(c.loteCodigo, c.loteNombre);
    return {
      codigo: c.codigo,
      loteLabel,
      perimetroCm: c.ultimoPt ?? 0,
      largoCm: c.ultimoLargo ?? 0,
      pesoKg: c.ultimoPeso ?? 0,
      gananciaDiaria: c.gananciaDiaria ?? null
    };
  }

  private etiquetaLote(codigo?: string, nombre?: string): string {
    const c = (codigo || '').trim();
    if (c) {
      return nombre ? `${c} · ${nombre}` : c;
    }
    return nombre || '—';
  }

  private actualizarResumenEjecutivo(): void {
    const gmd = this.referenciaPeso.gananciaDiaria;
    if (gmd == null) {
      this.resumenEjecutivo.tendenciaProduccion = 'Estable';
    } else if (gmd >= 0.45) {
      this.resumenEjecutivo.tendenciaProduccion = 'Positiva';
    } else if (gmd > 0) {
      this.resumenEjecutivo.tendenciaProduccion = 'Estable';
    } else {
      this.resumenEjecutivo.tendenciaProduccion = 'Negativa';
    }

    const { adquiridos, actuales, vendidos, muertos } = this.resumenAnimales;
    const base = adquiridos > 0 ? adquiridos : actuales + vendidos + muertos;
    this.resumenEjecutivo.eficienciaGeneral = base > 0
      ? Math.round(((actuales + vendidos) / base) * 100)
      : 0;
  }

  formatoGmd(gmd: number | null | undefined): string {
    if (gmd == null || Number.isNaN(gmd)) {
      return '—';
    }
    return `${gmd >= 0 ? '+' : ''}${gmd.toFixed(2)} kg/d`;
  }

  claseGmd(gmd: number | null | undefined): string {
    if (gmd == null || Number.isNaN(gmd)) {
      return 'text-light-on-surface-variant';
    }
    if (gmd < 0.45) {
      return 'text-warning';
    }
    return 'text-success';
  }

  /**
   * Cargar métricas principales
   */
  async cargarMetricas(): Promise<void> {
    try {
      const lotes = await this.loteService.getLotes().toPromise();
      
      // Filtrar solo lotes de chanchos
      const lotesChanchos = lotes.filter(lote => 
        lote.race?.animal?.name?.toLowerCase().includes('chancho') ||
        lote.race?.animal?.name?.toLowerCase().includes('cerdo') ||
        lote.race?.animal?.id === 2
      );

      this.metricas.totalLotes = lotesChanchos.length;
      this.metricas.lotesActivos = lotesChanchos.filter(lote => lote.quantity > 0).length;
      this.metricas.totalChanchos = lotesChanchos.reduce((total, lote) => total + lote.quantity, 0);

      // Calcular promedio de edad
      const lotesConFecha = lotesChanchos.filter(lote => lote.birthdate);
      if (lotesConFecha.length > 0) {
        const edadTotal = lotesConFecha.reduce((total, lote) => 
          total + this.calcularDiasDeVida(lote.birthdate), 0);
        this.metricas.promedioEdad = Math.round(edadTotal / lotesConFecha.length);
      }
      // Cargar resumen global de animales solo para chanchos (animalId = 2)
      try {
        const resumen: any = await this.loteService.getResumen(2).toPromise();
        const adquiridos = Number(resumen?.animalesAdquiridos ?? 0);
        const actuales = Number(resumen?.animalesActuales ?? 0);
        const vendidos = Number(resumen?.animalesVendidos ?? 0);
        const muertos = Number(resumen?.animalesMuertos ?? 0);

        this.resumenAnimales = { adquiridos, actuales, vendidos, muertos };

        // Gráfico 1: Distribución absoluta de animales (barras)
        this.produccionMensual = [
          { mes: 'Vivos', valor: actuales },
          { mes: 'Vendidos', valor: vendidos },
          { mes: 'Muertos', valor: muertos }
        ];

        // Gráfico 2: Distribución porcentual (vivos / vendidos / muertos)
        const base = adquiridos > 0 ? adquiridos : (actuales + vendidos + muertos);
        const safeBase = base > 0 ? base : 1;
        this.estadoSalud = {
          excelente: Math.round((actuales / safeBase) * 100),
          bueno: Math.round((vendidos / safeBase) * 100),
          regular: Math.round((muertos / safeBase) * 100),
          critico: 0
        };
      } catch (e) {
        console.error('❌ Error cargando resumen de lotes para chanchos:', e);
        this.resumenAnimales = { adquiridos: 0, actuales: 0, vendidos: 0, muertos: 0 };
        this.produccionMensual = [];
        this.estadoSalud = { excelente: 0, bueno: 0, regular: 0, critico: 0 };
      }

      console.log('📊 Métricas de chanchos cargadas:', this.metricas, 'Resumen animales:', this.resumenAnimales);
    } catch (error) {
      console.error('❌ Error al cargar métricas:', error);
    }
  }

  /**
   * Calcular días de vida
   */
  private calcularDiasDeVida(fechaNacimiento: Date | null): number {
    if (!fechaNacimiento) return 0;
    
    const hoy = new Date();
    const fechaNac = new Date(fechaNacimiento);
    const diffTime = Math.abs(hoy.getTime() - fechaNac.getTime());
    return Math.floor(diffTime / (1000 * 60 * 60 * 24));
  }

  /**
   * Obtener el máximo valor de producción para el gráfico
   */
  getMaxProduccion(): number {
    if (!this.produccionMensual.length) {
      return 0;
    }
    return Math.max(...this.produccionMensual.map(item => item.valor), 0);
  }

  /**
   * Obtener porcentaje para barra de gráfico
   */
  getBarHeight(valor: number): number {
    const max = this.getMaxProduccion();
    if (max <= 0) {
      return 0;
    }
    return (valor / max) * 100;
  }

  getChartScaleMax(): number {
    const max = Math.max(
      this.resumenAnimales.actuales,
      this.resumenAnimales.vendidos,
      this.resumenAnimales.muertos,
      1
    );
    const step = Math.ceil(max / 3);
    return Math.max(step * 3, 3);
  }

  getChartTick(level: number): number {
    return Math.round((this.getChartScaleMax() / 3) * level);
  }

  getBarHeightPx(valor: number): number {
    const scale = this.getChartScaleMax();
    const height = (Math.max(valor, 0) / scale) * 105;
    if (valor <= 0) {
      return 4;
    }
    return Math.max(height, 6);
  }

  getBarY(valor: number): number {
    return 125 - this.getBarHeightPx(valor);
  }

  getBarLabelY(valor: number): number {
    return this.getBarY(valor) - 8;
  }

  /**
   * Obtener color de la tendencia
   */
  getTendenciaColor(): string {
    switch (this.resumenEjecutivo.tendenciaProduccion) {
      case 'Positiva': return 'text-success';
      case 'Negativa': return 'text-light-error';
      case 'Estable': return 'text-warning';
      default: return 'text-light-on-surface-variant';
    }
  }

  /**
   * Obtener icono de la tendencia
   */
  getTendenciaIcon(): string {
    switch (this.resumenEjecutivo.tendenciaProduccion) {
      case 'Positiva': return 'trending_up';
      case 'Negativa': return 'trending_down';
      case 'Estable': return 'trending_flat';
      default: return 'trending_flat';
    }
  }
} 