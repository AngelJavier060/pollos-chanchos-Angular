import { Component, OnInit } from '@angular/core';
import { mensajeErrorHttp } from '../../core/utils/http-error.util';
import { CerdoArete, ControlPesoCerdo, LotePesoResumen, PesoCerdoService } from './services/peso-cerdo.service';

type FiltroCerdo = 'Todos' | 'Activo' | 'Alerta';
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
  filtro: FiltroCerdo = 'Activo';
  loteFiltro = '';
  busquedaPadron = '';
  filtroSexoPadron: '' | 'Macho' | 'Hembra' = '';
  mostrarHistoricoPadron = false;
  paso: PasoPeso = 'ficha';
  mostrarRegistrarId = false;
  editandoArete = false;
  areteEdit = '';
  sexoEdit = 'Sin especificar';
  nuevaIdentificacion = {
    loteId: '',
    codigo: '',
    sexo: '' as string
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

  editingControlId: number | null = null;
  controlEditModel = { fecha: '', perimetroCm: 0, largoCm: 0, observaciones: '' };

  constructor(private pesoCerdoService: PesoCerdoService) {}

  ngOnInit(): void {
    this.cargarTodo();
  }

  /** Solo animales de lotes con stock activo (no vendidos/cerrados en inventario). */
  get cerdosPadronOperativo(): CerdoArete[] {
    const ids = new Set(this.lotesOperativos.map(l => l.id));
    return this.cerdos.filter(c => ids.has(c.loteId));
  }

  /** Padrón en operación: solo activos (peso / identificación vigente). */
  get cerdosPadronActivos(): CerdoArete[] {
    return this.cerdosPadronOperativo.filter(c => c.estado === 'Activo');
  }

  /** Histórico del lote activo: vendidos o muertos tras ventas. */
  get cerdosHistoricoPadron(): CerdoArete[] {
    return this.cerdosPadronOperativo.filter(c => c.estado === 'Vendido' || c.estado === 'Muerto');
  }

  get cerdosFiltrados(): CerdoArete[] {
    let lista = this.aplicarFiltrosComunesPadron(this.cerdosPadronActivos);
    if (this.filtro === 'Alerta') {
      lista = lista.filter(c => c.alerta);
    }
    return lista;
  }

  get cerdosHistoricoFiltrados(): CerdoArete[] {
    return this.aplicarFiltrosComunesPadron(this.cerdosHistoricoPadron);
  }

  get resumenPadronFiltrado(): { machos: number; hembras: number; otros: number } {
    const lista = this.cerdosFiltrados;
    return {
      machos: lista.filter(c => c.sexo === 'Macho').length,
      hembras: lista.filter(c => c.sexo === 'Hembra').length,
      otros: lista.filter(c => c.sexo !== 'Macho' && c.sexo !== 'Hembra').length
    };
  }

  get padronConFiltrosActivos(): boolean {
    return !!(this.busquedaPadron.trim() || this.filtroSexoPadron || this.loteFiltro || this.filtro !== 'Todos');
  }

  setFiltroSexoPadron(sexo: '' | 'Macho' | 'Hembra'): void {
    this.filtroSexoPadron = sexo;
    this.ajustarSeleccionTrasFiltro();
  }

  limpiarFiltrosPadron(): void {
    this.busquedaPadron = '';
    this.filtroSexoPadron = '';
    this.loteFiltro = '';
    this.filtro = 'Activo';
    this.mostrarHistoricoPadron = false;
    this.ajustarSeleccionTrasFiltro();
  }

  toggleHistoricoPadron(): void {
    this.mostrarHistoricoPadron = !this.mostrarHistoricoPadron;
  }

  private aplicarFiltrosComunesPadron(lista: CerdoArete[]): CerdoArete[] {
    return lista.filter(cerdo => {
      if (this.loteFiltro && cerdo.loteId !== this.loteFiltro) {
        return false;
      }
      if (this.filtroSexoPadron && cerdo.sexo !== this.filtroSexoPadron) {
        return false;
      }
      return this.coincideBusquedaPadron(cerdo);
    });
  }

  private ajustarSeleccionTrasFiltro(): void {
    if (
      this.selected &&
      (this.cerdosFiltrados.some(c => c.id === this.selected?.id) ||
        this.cerdosHistoricoFiltrados.some(c => c.id === this.selected?.id))
    ) {
      return;
    }
    const primero = this.cerdosFiltrados[0];
    if (primero) {
      this.seleccionar(primero.id);
    } else {
      this.selected = null;
    }
  }

  private coincideBusquedaPadron(cerdo: CerdoArete): boolean {
    const q = (this.busquedaPadron || '').trim().toLowerCase();
    if (!q) {
      return true;
    }
    const haystack = [
      cerdo.codigo,
      cerdo.sexo,
      cerdo.estado,
      cerdo.raza,
      cerdo.loteCodigo,
      cerdo.loteNombre,
      this.etiquetaLoteCerdo(cerdo),
      this.formatLoteEtiqueta({ codigo: cerdo.loteCodigo, name: cerdo.loteNombre })
    ]
      .filter((v): v is string => !!v && String(v).trim().length > 0)
      .join(' ')
      .toLowerCase();
    const partes = q.split(/\s+/).filter(Boolean);
    return partes.every(parte => haystack.includes(parte));
  }

  get lotesOperativos(): LotePesoResumen[] {
    return this.lotes.filter(lote => (lote.quantity ?? 0) > 0);
  }

  /** Lotes con menos identificaciones en padrón que animales del lote (según quantityOriginal). */
  get lotesSinPadronCompleto(): LotePesoResumen[] {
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
    this.editingControlId = null;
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
    this.ajustarSeleccionTrasFiltro();
  }

  onBusquedaPadronChange(): void {
    this.ajustarSeleccionTrasFiltro();
  }

  onLoteFiltroPadronChange(): void {
    this.ajustarSeleccionTrasFiltro();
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

  iniciarEdicionControl(control: ControlPesoCerdo): void {
    this.editingControlId = control.id;
    this.controlEditModel = {
      fecha: control.fecha,
      perimetroCm: control.perimetroCm,
      largoCm: control.largoCm,
      observaciones: control.observaciones || ''
    };
  }

  cancelarEdicionControl(): void {
    this.editingControlId = null;
  }

  guardarEdicionControl(): void {
    if (!this.selected || this.editingControlId == null) {
      return;
    }
    if (this.controlEditModel.perimetroCm <= 0) {
      this.error = 'El perímetro debe ser mayor que cero.';
      return;
    }
    this.saving = true;
    this.error = '';
    this.pesoCerdoService.actualizarControl(this.selected.id, this.editingControlId, {
      fecha: this.controlEditModel.fecha,
      perimetroCm: Math.round(this.controlEditModel.perimetroCm),
      largoCm: Math.round(this.controlEditModel.largoCm),
      observaciones: this.controlEditModel.observaciones,
      factor: this.factor,
      formula: this.formula
    }).subscribe({
      next: (cerdo) => {
        this.selected = cerdo;
        this.editingControlId = null;
        this.saving = false;
        this.mensaje = `Peso actualizado (${cerdo.codigo}).`;
        this.refrescarLista();
      },
      error: (err) => this.fallar(err, 'No se pudo actualizar el registro de peso.')
    });
  }

  eliminarControlPeso(control: ControlPesoCerdo): void {
    if (!this.selected) {
      return;
    }
    const msg = `¿Eliminar el peso del ${control.fecha} (${control.pesoKg} kg)?`;
    if (!confirm(msg)) {
      return;
    }
    this.saving = true;
    this.error = '';
    this.pesoCerdoService.eliminarControl(this.selected.id, control.id).subscribe({
      next: (cerdo) => {
        if (this.editingControlId === control.id) {
          this.editingControlId = null;
        }
        this.selected = cerdo;
        this.saving = false;
        this.mensaje = `Registro de peso eliminado (${cerdo.codigo}).`;
        this.refrescarLista();
      },
      error: (err) => {
        this.saving = false;
        alert(mensajeErrorHttp(err, 'No se pudo eliminar el registro de peso.'));
      }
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

  abrirRegistrarIdentificacion(loteId?: string): void {
    const operativos = this.lotesOperativos;
    const loteIdElegido = loteId || this.loteFiltro || operativos[0]?.id || '';
    this.nuevaIdentificacion = {
      loteId: loteIdElegido,
      codigo: '',
      sexo: this.sexoSugeridoParaLote(loteIdElegido)
    };
    this.mostrarRegistrarId = true;
    this.error = '';
  }

  onLoteRegistroChange(): void {
    this.nuevaIdentificacion.sexo = this.sexoSugeridoParaLote(this.nuevaIdentificacion.loteId);
    this.error = '';
  }

  get resumenLoteRegistroActivo() {
    return this.cuposSexoLote(this.nuevaIdentificacion.loteId || '');
  }

  get cuposEdicionActivo() {
    if (!this.selected) {
      return this.cuposSexoLote('');
    }
    return this.cuposSexoLote(this.selected.loteId, this.selected.id);
  }

  get puedeRegistrarIdentificacion(): boolean {
    const loteId = this.nuevaIdentificacion.loteId;
    if (!loteId || this.saving) {
      return false;
    }
    const c = this.cuposSexoLote(loteId);
    if (c.objetivo > 0 && c.total >= c.objetivo) {
      return false;
    }
    if (!this.loteRequiereSexo(loteId)) {
      return true;
    }
    const sexo = this.nuevaIdentificacion.sexo;
    if (sexo === 'Macho') {
      return c.disponiblesMachos > 0;
    }
    if (sexo === 'Hembra') {
      return c.disponiblesHembras > 0;
    }
    return c.disponiblesMachos > 0 || c.disponiblesHembras > 0;
  }

  lotePorId(loteId: string): LotePesoResumen | undefined {
    return this.lotes.find(l => l.id === loteId);
  }

  resumenPadronLote(loteId: string) {
    return this.cuposSexoLote(loteId);
  }

  cuposSexoLote(loteId: string, excluirCerdoId?: number) {
    const lote = this.lotePorId(loteId);
    const enLote = this.cerdosPadronOperativo.filter(c => c.loteId === loteId);
    let machos = enLote.filter(c => c.sexo === 'Macho').length;
    let hembras = enLote.filter(c => c.sexo === 'Hembra').length;
    const total = enLote.length;
    const cupoMachos = lote?.maleCount ?? 0;
    const cupoHembras = lote?.femaleCount ?? 0;
    const objetivo = lote?.fichasObjetivo ?? 0;

    if (excluirCerdoId != null) {
      const actual = enLote.find(c => c.id === excluirCerdoId);
      if (actual?.sexo === 'Macho') {
        machos = Math.max(0, machos - 1);
      }
      if (actual?.sexo === 'Hembra') {
        hembras = Math.max(0, hembras - 1);
      }
    }

    const disponiblesMachos = cupoMachos > 0 ? Math.max(0, cupoMachos - machos) : 0;
    const disponiblesHembras = cupoHembras > 0 ? Math.max(0, cupoHembras - hembras) : 0;
    const disponiblesTotal =
      objetivo > 0 ? Math.max(0, objetivo - total + (excluirCerdoId != null ? 1 : 0)) : 0;

    return {
      lote,
      total,
      machos,
      hembras,
      cupoMachos,
      cupoHembras,
      objetivo,
      disponiblesMachos,
      disponiblesHembras,
      disponiblesTotal
    };
  }

  private sexoSugeridoParaLote(loteId: string): string {
    const r = this.cuposSexoLote(loteId);
    if (r.disponiblesMachos > 0) {
      return 'Macho';
    }
    if (r.disponiblesHembras > 0) {
      return 'Hembra';
    }
    if (!this.loteRequiereSexo(loteId)) {
      return 'Sin especificar';
    }
    return '';
  }

  loteRequiereSexo(loteId: string): boolean {
    const r = this.cuposSexoLote(loteId);
    return r.cupoMachos + r.cupoHembras > 0;
  }

  loteSinCuposSexo(loteId: string): boolean {
    if (!this.loteRequiereSexo(loteId)) {
      return false;
    }
    const r = this.cuposSexoLote(loteId);
    return r.disponiblesMachos <= 0 && r.disponiblesHembras <= 0;
  }

  onSexoRegistroChange(): void {
    const loteId = this.nuevaIdentificacion.loteId;
    const c = this.cuposSexoLote(loteId);
    const sexo = this.nuevaIdentificacion.sexo;
    if (sexo === 'Macho' && c.disponiblesMachos <= 0) {
      this.nuevaIdentificacion.sexo = c.disponiblesHembras > 0 ? 'Hembra' : '';
    } else if (sexo === 'Hembra' && c.disponiblesHembras <= 0) {
      this.nuevaIdentificacion.sexo = c.disponiblesMachos > 0 ? 'Macho' : '';
    }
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
    const loteId = this.nuevaIdentificacion.loteId;
    const cupos = this.cuposSexoLote(loteId);
    if (cupos.objetivo > 0 && cupos.total >= cupos.objetivo) {
      this.error = 'Este lote ya tiene todos los animales registrados en el padrón de peso.';
      return;
    }
    const sexo = (this.nuevaIdentificacion.sexo || '').trim();
    if (this.loteRequiereSexo(loteId) && sexo !== 'Macho' && sexo !== 'Hembra') {
      this.error = 'Seleccione si el animal es Macho o Hembra.';
      return;
    }
    if (sexo === 'Macho' && cupos.cupoMachos > 0 && cupos.disponiblesMachos <= 0) {
      this.error = 'No quedan machos por registrar en este lote.';
      return;
    }
    if (sexo === 'Hembra' && cupos.cupoHembras > 0 && cupos.disponiblesHembras <= 0) {
      this.error = 'No quedan hembras por registrar en este lote.';
      return;
    }
    if (this.loteRequiereSexo(loteId) && this.loteSinCuposSexo(loteId)) {
      this.error = 'No hay cupo de machos ni hembras disponible en este lote.';
      return;
    }
    this.saving = true;
    this.error = '';
    this.pesoCerdoService.crearCerdo({
      loteId: this.nuevaIdentificacion.loteId,
      codigo,
      sexo: sexo || 'Sin especificar',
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
    this.sexoEdit = this.selected.sexo || 'Sin especificar';
    this.editandoArete = true;
    this.error = '';
  }

  cancelarEdicionArete(): void {
    this.editandoArete = false;
    this.areteEdit = '';
    this.sexoEdit = 'Sin especificar';
  }

  eliminarDelPadron(cerdo: CerdoArete, event: Event): void {
    event.stopPropagation();
    event.preventDefault();
    let mensajeConfirm = `¿Eliminar «${cerdo.codigo}» del padrón de peso?\n\nLibera cupo en el lote para volver a registrar manualmente.`;
    if (cerdo.ultimoPeso != null || (cerdo.controles && cerdo.controles.length > 0)) {
      mensajeConfirm += '\n\nTambién se borrarán sus controles de peso guardados.';
    }
    mensajeConfirm += '\n\nEsta acción no se puede deshacer.';
    if (!confirm(mensajeConfirm)) {
      return;
    }
    this.saving = true;
    this.error = '';
    this.pesoCerdoService.eliminarCerdo(cerdo.id).subscribe({
      next: () => {
        this.saving = false;
        this.mensaje = `«${cerdo.codigo}» eliminado del padrón.`;
        if (this.selected?.id === cerdo.id) {
          this.selected = null;
          this.editandoArete = false;
        }
        this.cargarTodo(false);
      },
      error: (err) => {
        const msg = mensajeErrorHttp(err, 'No se pudo eliminar del padrón.');
        console.warn('[Peso] No se eliminó del padrón:', msg);
        this.fallar(err, 'No se pudo eliminar del padrón.');
      }
    });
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
    const sexo = (this.sexoEdit || '').trim() || 'Sin especificar';
    const cupos = this.cuposEdicionActivo;
    if (
      this.loteRequiereSexo(this.selected.loteId) &&
      sexo !== 'Macho' &&
      sexo !== 'Hembra'
    ) {
      this.error = 'Seleccione si el animal es Macho o Hembra.';
      return;
    }
    if (sexo === 'Macho' && cupos.cupoMachos > 0 && cupos.disponiblesMachos <= 0 && sexo !== this.selected.sexo) {
      this.error = 'No quedan machos por registrar en este lote.';
      return;
    }
    if (sexo === 'Hembra' && cupos.cupoHembras > 0 && cupos.disponiblesHembras <= 0 && sexo !== this.selected.sexo) {
      this.error = 'No quedan hembras por registrar en este lote.';
      return;
    }
    if (codigo === this.selected.codigo && sexo === this.selected.sexo) {
      this.editandoArete = false;
      return;
    }
    this.saving = true;
    this.error = '';
    const payload: { codigo: string; sexo?: string } = { codigo };
    if (sexo !== this.selected.sexo) {
      payload.sexo = sexo;
    }
    this.pesoCerdoService.actualizarCerdo(this.selected.id, payload).subscribe({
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
    return (
      /^Lote\d{3}-\d{2}$/i.test(value) ||
      /^\d{4,5}-\d{2}$/.test(value) ||
      /^0\d{4}-\d{2}$/.test(value)
    );
  }

  lineaDatosAnimal(cerdo: CerdoArete | null | undefined): string {
    if (!cerdo) {
      return '';
    }
    const partes = [cerdo.raza];
    if (cerdo.sexo && cerdo.sexo !== 'Sin especificar') {
      partes.push(cerdo.sexo);
    }
    if (cerdo.birthdate) {
      partes.push(`Nac./Compra: ${cerdo.birthdate}`);
    }
    return partes.join(' · ');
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
