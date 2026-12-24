import { Component, OnInit } from '@angular/core';
import { mensajeErrorHttp } from '../../core/utils/http-error.util';
import { CerdoArete, ControlPesoCerdo, LotePesoResumen, PesoCerdoService } from './services/peso-cerdo.service';

type FiltroCerdo = 'Todos' | 'Activo' | 'Alerta' | 'Vendido';
type FormulaPeso = 'both' | 'girth';
type UnidadMedida = 'metric' | 'imperial';
type PasoPeso = 'ficha' | 'calculadora';

interface EtapaPreset {
  id: string;
  label: string;
  pt: number;
  lc: number;
}

@Component({
  selector: 'app-chanchos-peso',
  templateUrl: './chanchos-peso.component.html',
  styleUrls: ['./chanchos-dashboard.component.scss', './chanchos-peso.component.scss']
})
export class ChanchosPesoComponent implements OnInit {
  readonly factorDefault = 69.3;
  readonly cmToIn = 0.393701;
  readonly kgToLb = 2.20462;
  readonly kgPorTonelada = 1000;
  readonly etapas: EtapaPreset[] = [
    { id: 'lechon', label: 'Lechón', pt: 52, lc: 56 },
    { id: 'recria', label: 'Recría', pt: 74, lc: 78 },
    { id: 'crecimiento', label: 'Crecimiento', pt: 92, lc: 96 },
    { id: 'engorde', label: 'Engorde', pt: 100, lc: 105 },
    { id: 'reproductor', label: 'Reproductor', pt: 132, lc: 138 }
  ];

  loading = false;
  saving = false;
  error = '';
  mensaje = '';

  lotes: LotePesoResumen[] = [];
  cerdos: CerdoArete[] = [];
  selected: CerdoArete | null = null;
  filtro: FiltroCerdo = 'Todos';
  loteFiltro = '';
  paso: PasoPeso = 'ficha';
  mostrarRegistrarId = false;
  editandoArete = false;
  areteEdit = '';
  nuevaIdentificacion = {
    loteId: '',
    codigo: '',
    sexo: 'Sin especificar' as string
  };

  ptCm = 100;
  lcCm = 105;
  factor = this.factorDefault;
  formula: FormulaPeso = 'both';
  unidad: UnidadMedida = 'metric';
  etapaActiva = 'engorde';
  pesoRealBalanza: number | null = null;
  fechaControl = this.hoy();
  observaciones = '';

  constructor(private pesoCerdoService: PesoCerdoService) {}

  ngOnInit(): void {
    this.cargarTodo();
  }

  get cerdosFiltrados(): CerdoArete[] {
    return this.cerdos.filter(cerdo => {
      if (this.loteFiltro && cerdo.loteId !== this.loteFiltro) {
        return false;
      }
      if (this.filtro === 'Todos') {
        return true;
      }
      if (this.filtro === 'Alerta') {
        return !!cerdo.alerta;
      }
      return cerdo.estado === this.filtro;
    });
  }

  get lotesOperativos(): LotePesoResumen[] {
    return this.lotes.filter(lote => (lote.quantity ?? 0) > 0);
  }

  get lotesPendientes(): LotePesoResumen[] {
    return this.lotesOperativos.filter(lote => lote.fichasCreadas < lote.fichasObjetivo);
  }

  get controles(): ControlPesoCerdo[] {
    return this.selected?.controles || [];
  }

  get ultimoControl(): ControlPesoCerdo | null {
    return this.controles.length ? this.controles[this.controles.length - 1] : null;
  }

  get controlPrevio(): ControlPesoCerdo | null {
    return this.controles.length > 1 ? this.controles[this.controles.length - 2] : null;
  }

  get gananciaDiaria(): number | null {
    if (!this.ultimoControl || !this.controlPrevio) {
      return null;
    }
    const dias = Math.max(1, this.diffDias(this.controlPrevio.fecha, this.ultimoControl.fecha));
    return (this.ultimoControl.pesoKg - this.controlPrevio.pesoKg) / dias;
  }

  get alertaSeleccionada(): boolean {
    return !!this.selected && this.selected.estado === 'Activo' && this.gananciaDiaria != null && this.gananciaDiaria < 0.45;
  }

  get costoPorAnimal(): number {
    if (!this.selected || !this.selected.cantidadLote) {
      return 0;
    }
    return this.selected.costoLote / this.selected.cantidadLote;
  }

  get pesoEstimadoKg(): number {
    const ptM = this.ptCm / 100;
    if (this.formula === 'girth') {
      return Math.round(73 * Math.pow(ptM, 3) * 10) / 10;
    }
    const lcM = this.lcCm / 100;
    return Math.round(ptM * ptM * lcM * this.factor * 10) / 10;
  }

  get pesoCanalKg(): number {
    return Math.round(this.pesoEstimadoKg * 0.74 * 10) / 10;
  }

  get pesoMinKg(): number {
    return Math.round(this.pesoEstimadoKg * 0.9 * 10) / 10;
  }

  get pesoMaxKg(): number {
    return Math.round(this.pesoEstimadoKg * 1.1 * 10) / 10;
  }

  get etapaActual(): { name: string; note: string } {
    const kg = this.pesoEstimadoKg;
    if (kg < 20) {
      return { name: 'Lechón', note: 'Fase inicial (0–20 kg)' };
    }
    if (kg < 45) {
      return { name: 'Recría', note: 'Destete y recría (20–45 kg)' };
    }
    if (kg < 75) {
      return { name: 'Crecimiento', note: 'Desarrollo muscular (45–75 kg)' };
    }
    if (kg <= 120) {
      return { name: 'Engorde', note: 'Mercado óptimo (90–115 kg)' };
    }
    return { name: 'Reproductor', note: 'Adulto / Reproducción (>120 kg)' };
  }

  get formulaTexto(): string {
    const ptM = (this.ptCm / 100).toFixed(2);
    const lcM = (this.lcCm / 100).toFixed(2);
    if (this.formula === 'girth') {
      return `${ptM}³ × 73.0 = ${this.pesoEstimadoKg.toFixed(1)} kg`;
    }
    return `${ptM}² × ${lcM} × ${this.factor.toFixed(1)} = ${this.pesoEstimadoKg.toFixed(1)} kg`;
  }

  get gaugePct(): number {
    return Math.min(99, Math.max(1, (this.pesoEstimadoKg / 180) * 100));
  }

  get pigScaleX(): number {
    return 0.72 + ((this.lcCm - 40) / 130) * 0.36;
  }

  get pigScaleY(): number {
    return 0.72 + ((this.ptCm - 40) / 125) * 0.36;
  }

  get girthOffset(): number {
    return 14 + ((this.ptCm - 40) / 125) * 20;
  }

  get ptTapeWidth(): number {
    return 3.5 + ((this.ptCm - 40) / 125) * 3.5;
  }

  get ptFrontPath(): string {
    const offset = this.girthOffset;
    return `M 292 86 C ${292 - offset} 86, ${292 - offset} 232, 292 232`;
  }

  get ptBackPath(): string {
    const offset = this.girthOffset;
    return `M 292 86 C ${292 + offset} 86, ${292 + offset} 232, 292 232`;
  }

  get ptDisplay(): number {
    return this.unidad === 'metric' ? Math.round(this.ptCm) : Number((this.ptCm * this.cmToIn).toFixed(1));
  }

  get lcDisplay(): number {
    return this.unidad === 'metric' ? Math.round(this.lcCm) : Number((this.lcCm * this.cmToIn).toFixed(1));
  }

  get unidadLongitud(): string {
    return this.unidad === 'metric' ? 'cm' : 'in';
  }

  get ptMinLabel(): string {
    return this.unidad === 'metric' ? '40 cm' : '15.7 in';
  }

  get ptMaxLabel(): string {
    return this.unidad === 'metric' ? '165 cm' : '65.0 in';
  }

  get lcMinLabel(): string {
    return this.unidad === 'metric' ? '40 cm' : '15.7 in';
  }

  get lcMaxLabel(): string {
    return this.unidad === 'metric' ? '170 cm' : '66.9 in';
  }

  get chartPoints(): string {
    const controles = this.controles;
    if (!controles.length) {
      return '';
    }
    return controles.map((control, index) => `${this.chartX(index)},${this.chartY(control.pesoKg)}`).join(' ');
  }

  get chartMax(): number {
    const meta = this.selected?.pesoMetaKg || 100;
    return Math.max(meta + 10, ...this.controles.map(control => control.pesoKg + 10), 20);
  }

  get cerdosDelLotePesados(): CerdoArete[] {
    if (!this.selected) {
      return [];
    }
    return this.cerdos.filter(cerdo => cerdo.loteId === this.selected?.loteId && cerdo.ultimoPeso != null);
  }

  get resumenLoteSeleccionado(): { animales: number; promedio: number; total: number } {
    const delLote = this.cerdosDelLotePesados;
    const total = delLote.reduce((acc, cerdo) => acc + (cerdo.ultimoPeso || 0), 0);
    return {
      animales: delLote.length,
      promedio: delLote.length ? total / delLote.length : 0,
      total
    };
  }

  cargarTodo(mantenerSeleccion = true): void {
    this.loading = true;
    this.error = '';
    this.pesoCerdoService.getLotes().subscribe({
      next: (lotes) => {
        this.lotes = lotes;
        if (this.loteFiltro && !lotes.some(l => l.id === this.loteFiltro)) {
          this.loteFiltro = '';
        }
        this.pesoCerdoService.getCerdos().subscribe({
          next: (cerdos) => {
            this.cerdos = cerdos;
            const selectedId = mantenerSeleccion ? this.selected?.id : null;
            const siguiente = cerdos.find(cerdo => cerdo.id === selectedId) || this.cerdosFiltrados[0] || cerdos[0] || null;
            if (siguiente) {
              this.seleccionar(siguiente.id);
            } else {
              this.selected = null;
              this.loading = false;
            }
          },
          error: (err) => this.fallar(err, 'No se pudieron cargar las fichas de cerdos.')
        });
      },
      error: (err) => this.fallar(err, 'No se pudieron cargar los lotes.')
    });
  }

  seleccionar(id: number): void {
    this.editandoArete = false;
    this.pesoCerdoService.getCerdo(id).subscribe({
      next: (cerdo) => {
        this.selected = cerdo;
        this.aplicarUltimasMedidas(cerdo);
        this.paso = 'ficha';
        this.loading = false;
      },
      error: (err) => this.fallar(err, 'No se pudo cargar la ficha del cerdo.')
    });
  }

  setFiltro(filtro: FiltroCerdo): void {
    this.filtro = filtro;
    if (this.selected && !this.cerdosFiltrados.some(cerdo => cerdo.id === this.selected?.id)) {
      const primero = this.cerdosFiltrados[0];
      if (primero) {
        this.seleccionar(primero.id);
      }
    }
  }

  generarFichas(lote: LotePesoResumen): void {
    this.saving = true;
    this.error = '';
    this.pesoCerdoService.generarFichas(lote.id).subscribe({
      next: (result) => {
        this.mensaje = `Se crearon ${result?.creados || 0} aretes para ${this.formatLoteEtiqueta(lote)}.`;
        this.saving = false;
        this.cargarTodo(false);
      },
      error: (err) => this.fallar(err, 'No se pudieron generar las fichas del lote.')
    });
  }

  abrirCalculadora(): void {
    if (!this.selected) {
      return;
    }
    this.aplicarUltimasMedidas(this.selected);
    this.paso = 'calculadora';
    this.error = '';
  }

  volverAFicha(): void {
    this.paso = 'ficha';
  }

  setFormula(formula: FormulaPeso): void {
    this.formula = formula;
  }

  setUnidad(unidad: UnidadMedida): void {
    this.unidad = unidad;
  }

  aplicarEtapa(etapa: EtapaPreset): void {
    this.etapaActiva = etapa.id;
    this.ptCm = etapa.pt;
    this.lcCm = etapa.lc;
  }

  onPtRange(value: string | number): void {
    this.ptCm = this.clamp(Number(value), 40, 165);
    this.etapaActiva = '';
  }

  onLcRange(value: string | number): void {
    this.lcCm = this.clamp(Number(value), 40, 170);
    this.etapaActiva = '';
  }

  onPtNumero(value: string | number): void {
    let cm = Number(value);
    if (this.unidad === 'imperial') {
      cm = cm / this.cmToIn;
    }
    this.ptCm = this.clamp(cm, 40, 165);
    this.etapaActiva = '';
  }

  onLcNumero(value: string | number): void {
    let cm = Number(value);
    if (this.unidad === 'imperial') {
      cm = cm / this.cmToIn;
    }
    this.lcCm = this.clamp(cm, 40, 170);
    this.etapaActiva = '';
  }

  calibrarFactor(): void {
    const realKg = Number(this.pesoRealBalanza);
    if (!realKg || realKg <= 0) {
      this.error = 'Ingrese el peso real de la balanza para calibrar.';
      return;
    }
    const ptM = this.ptCm / 100;
    const lcM = this.lcCm / 100;
    const denom = ptM * ptM * lcM;
    if (denom <= 0) {
      return;
    }
    this.factor = this.clamp(realKg / denom, 50, 90);
    this.error = '';
    this.mensaje = `Factor calibrado a ${this.factor.toFixed(1)}.`;
  }

  reiniciarMedidas(): void {
    this.factor = this.factorDefault;
    this.formula = 'both';
    this.unidad = 'metric';
    this.pesoRealBalanza = null;
    this.observaciones = '';
    this.fechaControl = this.hoy();
    this.aplicarEtapa(this.etapas[3]);
  }

  guardarControl(): void {
    if (!this.selected) {
      return;
    }
    if (this.ptCm <= 0 || (this.formula === 'both' && this.lcCm <= 0)) {
      this.error = 'Ajuste el perímetro y el largo antes de guardar.';
      return;
    }
    this.saving = true;
    this.error = '';
    this.pesoCerdoService.agregarControl(this.selected.id, {
      fecha: this.fechaControl,
      perimetroCm: Math.round(this.ptCm),
      largoCm: Math.round(this.lcCm),
      observaciones: this.observaciones,
      factor: this.factor,
      formula: this.formula
    }).subscribe({
      next: (cerdo) => {
        this.selected = cerdo;
        this.observaciones = '';
        this.saving = false;
        this.mensaje = `Peso de ${cerdo.codigo} guardado: ${this.textoTresUnidades(this.pesoEstimadoKg)}.`;
        this.paso = 'ficha';
        this.refrescarLista();
      },
      error: (err) => this.fallar(err, 'No se pudo guardar el control de peso.')
    });
  }

  cambiarEstado(estado: string): void {
    if (!this.selected) {
      return;
    }
    this.pesoCerdoService.actualizarCerdo(this.selected.id, { estado }).subscribe({
      next: (cerdo) => {
        this.selected = cerdo;
        this.refrescarLista();
      },
      error: (err) => this.fallar(err, 'No se pudo actualizar el estado.')
    });
  }

  abrirRegistrarIdentificacion(): void {
    const operativos = this.lotesOperativos;
    this.nuevaIdentificacion = {
      loteId: this.loteFiltro || operativos[0]?.id || '',
      codigo: '',
      sexo: 'Sin especificar'
    };
    this.mostrarRegistrarId = true;
    this.error = '';
  }

  guardarIdentificacion(): void {
    const codigo = (this.nuevaIdentificacion.codigo || '').trim();
    if (!this.nuevaIdentificacion.loteId) {
      this.error = 'Seleccione un lote.';
      return;
    }
    if (!codigo) {
      this.error = 'Escriba el arete o nombre de control del animal.';
      return;
    }
    this.saving = true;
    this.error = '';
    this.pesoCerdoService.crearCerdo({
      loteId: this.nuevaIdentificacion.loteId,
      codigo,
      sexo: this.nuevaIdentificacion.sexo,
      estado: 'Activo',
      pesoMetaKg: 100
    }).subscribe({
      next: (cerdo) => {
        this.saving = false;
        this.mostrarRegistrarId = false;
        this.nuevaIdentificacion.codigo = '';
        this.mensaje = `Animal ${cerdo.codigo} registrado en el padrón.`;
        this.cargarTodo(true);
        this.seleccionar(cerdo.id);
      },
      error: (err) => this.fallar(err, 'No se pudo registrar la identificación.')
    });
  }

  iniciarEdicionArete(): void {
    if (!this.selected) {
      return;
    }
    this.areteEdit = this.selected.codigo;
    this.editandoArete = true;
    this.error = '';
  }

  cancelarEdicionArete(): void {
    this.editandoArete = false;
    this.areteEdit = '';
  }

  guardarArete(): void {
    if (!this.selected) {
      return;
    }
    const codigo = (this.areteEdit || '').trim();
    if (!codigo) {
      this.error = 'Escriba el arete o identificación del animal.';
      return;
    }
    if (codigo === this.selected.codigo) {
      this.editandoArete = false;
      return;
    }
    this.saving = true;
    this.error = '';
    this.pesoCerdoService.actualizarCerdo(this.selected.id, { codigo }).subscribe({
      next: (cerdo) => {
        this.selected = cerdo;
        this.editandoArete = false;
        this.saving = false;
        this.mensaje = `Identificación actualizada a ${cerdo.codigo}.`;
        this.refrescarLista();
      },
      error: (err) => this.fallar(err, 'No se pudo guardar el arete. Verifique que no esté repetido.')
    });
  }

  esCodigoGenerado(codigo?: string | null): boolean {
    const value = (codigo || '').trim();
    if (!value) {
      return false;
    }
    return /^Lote\d{3}-\d{2}$/i.test(value) || /^\d{5}-\d{2}$/.test(value);
  }

  formatLongitud(cm: number): string {
    if (this.unidad === 'metric') {
      return `${Math.round(cm)} cm`;
    }
    return `${(cm * this.cmToIn).toFixed(1)} in`;
  }

  formatPeso(kg: number): string {
    if (this.unidad === 'metric') {
      return `${kg.toFixed(1)} kg`;
    }
    return `${(kg * this.kgToLb).toFixed(1)} lb`;
  }

  formatKg(kg: number): string {
    return `${kg.toFixed(1)} kg`;
  }

  formatLb(kg: number): string {
    return `${(kg * this.kgToLb).toFixed(1)} lb`;
  }

  formatTon(kg: number): string {
    return `${(kg / this.kgPorTonelada).toFixed(4)} t`;
  }

  textoTresUnidades(kg: number): string {
    return `${this.formatKg(kg)} · ${this.formatLb(kg)} · ${this.formatTon(kg)}`;
  }

  gananciaControl(indexFromEnd: number): string {
    const ordered = [...this.controles].reverse();
    const actual = ordered[indexFromEnd];
    const previo = ordered[indexFromEnd + 1];
    if (!actual || !previo) {
      return '—';
    }
    const dias = Math.max(1, this.diffDias(previo.fecha, actual.fecha));
    const ganancia = (actual.pesoKg - previo.pesoKg) / dias;
    return `${ganancia >= 0 ? '+' : ''}${ganancia.toFixed(2)} kg/d`;
  }

  diffLabel(): string {
    if (!this.ultimoControl || !this.controlPrevio) {
      return '';
    }
    return `${Math.max(1, this.diffDias(this.controlPrevio.fecha, this.ultimoControl.fecha))} d`;
  }

  fechaVentaEstimada(): string {
    if (!this.selected || !this.ultimoControl) {
      return 'Sin pesaje';
    }
    if (this.ultimoControl.pesoKg >= this.selected.pesoMetaKg) {
      return 'Meta alcanzada';
    }
    if (this.gananciaDiaria == null || this.gananciaDiaria <= 0.05) {
      return 'Sin proyección';
    }
    const dias = Math.ceil((this.selected.pesoMetaKg - this.ultimoControl.pesoKg) / this.gananciaDiaria);
    const fecha = new Date(this.ultimoControl.fecha);
    fecha.setDate(fecha.getDate() + dias);
    return fecha.toLocaleDateString('es-EC', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  diasParaVenta(): string {
    if (!this.selected || !this.ultimoControl) {
      return 'Registre el primer control';
    }
    if (this.ultimoControl.pesoKg >= this.selected.pesoMetaKg) {
      return `Supera ${this.selected.pesoMetaKg} kg`;
    }
    if (this.gananciaDiaria == null || this.gananciaDiaria <= 0.05) {
      return 'Ganancia insuficiente';
    }
    const dias = Math.ceil((this.selected.pesoMetaKg - this.ultimoControl.pesoKg) / this.gananciaDiaria);
    return `Faltan ~${dias} días`;
  }

  chartX(index: number): number {
    const total = this.controles.length;
    if (total <= 1) {
      return 464;
    }
    return 52 + (index / (total - 1)) * 824;
  }

  chartY(peso: number): number {
    return 24 + 196 - (peso / this.chartMax) * 196;
  }

  chartTicks(): number[] {
    const max = this.chartMax;
    const step = max > 120 ? 25 : 20;
    const ticks: number[] = [];
    for (let value = 0; value <= max; value += step) {
      ticks.push(value);
    }
    return ticks;
  }

  private aplicarUltimasMedidas(cerdo: CerdoArete): void {
    if (cerdo.ultimoPt) {
      this.ptCm = this.clamp(cerdo.ultimoPt, 40, 165);
    }
    if (cerdo.ultimoLargo) {
      this.lcCm = this.clamp(cerdo.ultimoLargo, 40, 170);
    }
    this.etapaActiva = '';
    this.fechaControl = this.hoy();
  }

  private refrescarLista(): void {
    this.pesoCerdoService.getCerdos().subscribe({
      next: (cerdos) => {
        this.cerdos = cerdos;
      }
    });
    this.pesoCerdoService.getLotes().subscribe({
      next: (lotes) => {
        this.lotes = lotes;
      }
    });
  }

  formatLoteEtiqueta(lote: { codigo?: string; name?: string } | null | undefined): string {
    const code = String(lote?.codigo || '').trim();
    const digits = code.replace(/\D/g, '');
    if (digits) {
      const tail = digits.length > 3 ? digits.slice(-3) : digits;
      return `Lote${tail.padStart(3, '0')}`;
    }
    const name = String(lote?.name || '').trim();
    return name || 'Lote';
  }

  etiquetaLoteCerdo(cerdo: CerdoArete | null | undefined): string {
    return this.formatLoteEtiqueta({ codigo: cerdo?.loteCodigo, name: cerdo?.loteNombre });
  }

  private fallar(err: any, fallback: string): void {
    this.loading = false;
    this.saving = false;
    this.error = mensajeErrorHttp(err, fallback);
  }

  private hoy(): string {
    return new Date().toISOString().slice(0, 10);
  }

  private diffDias(desde: string, hasta: string): number {
    const inicio = new Date(desde).getTime();
    const fin = new Date(hasta).getTime();
    return Math.round((fin - inicio) / 86400000);
  }

  private clamp(value: number, min: number, max: number): number {
    if (Number.isNaN(value)) {
      return min;
    }
    return Math.min(max, Math.max(min, value));
  }
}
