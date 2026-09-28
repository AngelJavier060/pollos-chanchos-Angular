import 'package:flutter/material.dart';
import 'package:fl_chart/fl_chart.dart';

import '../models/venta_animal_model.dart';
import '../services/estado_pago_venta_store.dart';
import '../services/ventas_service.dart';
import '../services/lote_service.dart';
import 'venta_animal_form_page.dart';

class VentaAnimalesDashboardPage extends StatefulWidget {
  const VentaAnimalesDashboardPage({super.key});

  @override
  State<VentaAnimalesDashboardPage> createState() => _VentaAnimalesDashboardPageState();
}

class _VentaAnimalesDashboardPageState extends State<VentaAnimalesDashboardPage> {
  final _loteSrv = LoteServiceMobile();
  List<VentaAnimalModel> _ventas = [];
  List<LoteDto> _lotes = [];
  bool _cargando = true;
  String? _error;
  DateTimeRange? _rangoFiltro;
  
  // Filtro por tipo de animal: null = todos, 'pollo' = pollos, 'chancho' = chanchos
  String? _filtroAnimal;
  
  // Paginación
  static const int _registrosPorPagina = 10;
  int _paginaActual = 1;

  @override
  void initState() {
    super.initState();
    _cargarVentas();
    _cargarLotes();
  }

  Future<void> _cargarVentas({String? from, String? to}) async {
    setState(() {
      _cargando = true;
      _error = null;
    });
    try {
      final list = await VentasServiceMobile.listarVentasAnimales(from: from, to: to);
      final conCobro = await EstadoPagoVentaStore.aplicar(list);
      if (!mounted) return;
      setState(() {
        _ventas = conCobro;
        _cargando = false;
      });
      await _sincronizarPendienteLote003();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString();
        _cargando = false;
      });
    }
  }

  Future<void> _cargarLotes() async {
    try {
      final todos = await _loteSrv.getAll();
      List<LoteDto> historico = [];
      try {
        historico = await _loteSrv.getHistorico();
      } catch (_) {}
      final porId = <String, LoteDto>{};
      for (final lote in [...todos, ...historico]) {
        final clave = lote.id.isNotEmpty ? lote.id : lote.codigo;
        porId[clave] = lote;
      }
      if (!mounted) return;
      setState(() {
        _lotes = porId.values.toList();
      });
      await _sincronizarPendienteLote003();
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _lotes = [];
      });
    }
  }

  /// Solo lo ya cobrado. Lo que está por pagar no entra a las estadísticas.
  Iterable<VentaAnimalModel> get _ventasEfectivas => _ventas.where((v) => !v.porCobrar);

  // Cálculos de estadísticas (dinero y animales ya efectivos)
  int get _pollosVendidos => _ventasEfectivas
      .where((v) => (v.animalName ?? '').toLowerCase().contains('pollo'))
      .fold<int>(0, (sum, v) => sum + v.cantidad.toInt());

  int get _chanchosVendidos => _ventasEfectivas
      .where((v) => (v.animalName ?? '').toLowerCase().contains('chancho') ||
                    (v.animalName ?? '').toLowerCase().contains('cerdo'))
      .fold<int>(0, (sum, v) => sum + v.cantidad.toInt());

  bool _esPollo(VentaAnimalModel v) {
    final name = (v.animalName ?? '').toLowerCase();
    return name.contains('pollo') || name.contains('ave') || name.contains('gallina');
  }

  bool _esChancho(VentaAnimalModel v) {
    final name = (v.animalName ?? '').toLowerCase();
    return name.contains('chancho') || name.contains('cerdo') || name.contains('puerco');
  }

  // Suma solo ventas efectivas (ya pagadas)
  double get _totalPollos => _ventasEfectivas
      .where((v) => _esPollo(v))
      .fold<double>(0, (sum, v) => sum + v.total);

  double get _totalChanchos => _ventasEfectivas
      .where((v) => _esChancho(v))
      .fold<double>(0, (sum, v) => sum + v.total);

  double get _montoTotal => _totalPollos + _totalChanchos;

  double get _montoCobrado => _ventas
      .where((v) => !v.porCobrar)
      .fold<double>(0, (sum, v) => sum + v.total);

  double get _montoPorCobrar => _ventas
      .where((v) => v.porCobrar)
      .fold<double>(0, (sum, v) => sum + v.total);

  int get _ventasPorCobrar => _ventas.where((v) => v.porCobrar).length;

  int get _totalAnimales => _pollosVendidos + _chanchosVendidos;

  // Ventas filtradas por tipo de animal. Las más recientes quedan primero.
  List<VentaAnimalModel> get _ventasFiltradas {
    final Iterable<VentaAnimalModel> origen;
    if (_filtroAnimal == 'pollo') {
      origen = _ventas.where(_esPollo);
    } else if (_filtroAnimal == 'chancho') {
      origen = _ventas.where(_esChancho);
    } else {
      origen = _ventas;
    }
    final list = origen.toList();
    list.sort((a, b) {
      final porFecha = b.fecha.compareTo(a.fecha);
      if (porFecha != 0) return porFecha;
      return (b.id ?? 0).compareTo(a.id ?? 0);
    });
    return list;
  }

  /// Rendimiento real por lote: vendidos, stock que queda y monto.
  List<_StatLote> get _estadisticasPorLote {
    final acumulado = <String, _AccLote>{};
    for (final venta in _ventas) {
      final nombre = _etiquetaLoteVenta(venta);
      final item = acumulado.putIfAbsent(nombre, _AccLote.new);
      item.vendidos += venta.cantidad;
      item.total += venta.total;
      item.ventas += 1;
      if (venta.porCobrar) item.porCobrar += venta.total;
      if (_esPollo(venta)) item.esPollo = true;
      final lote = _buscarLote(venta);
      if (lote != null) {
        item.restantes = lote.quantity;
        item.tieneStock = true;
        if (lote.esPollo) item.esPollo = true;
        if (lote.esChancho) item.esPollo = false;
      }
    }
    final stats = acumulado.entries
        .map((e) => _StatLote(
              nombre: e.key,
              vendidos: e.value.vendidos,
              total: e.value.total,
              ventas: e.value.ventas,
              restantes: e.value.tieneStock ? e.value.restantes : 0,
              esPollo: e.value.esPollo,
              porCobrar: e.value.porCobrar,
            ))
        .toList();
    stats.sort((a, b) => a.nombre.toLowerCase().compareTo(b.nombre.toLowerCase()));
    return stats;
  }

  // Ventas para la sección de "Ventas Recientes" con paginación
  List<VentaAnimalModel> get _ventasRecientesPaginadas {
    final filtradas = _ventasFiltradas;
    final inicio = (_paginaActual - 1) * _registrosPorPagina;
    final fin = inicio + _registrosPorPagina;
    if (inicio >= filtradas.length) return [];
    return filtradas.sublist(inicio, fin.clamp(0, filtradas.length));
  }

  int get _totalPaginas {
    final total = _ventasFiltradas.length;
    return (total / _registrosPorPagina).ceil().clamp(1, 999);
  }

  // Datos para gráfica de barras por fecha
  Map<String, Map<String, double>> get _ventasPorFecha {
    final Map<String, Map<String, double>> result = {};
    for (final v in _ventasEfectivas) {
      final fecha = v.fecha;
      if (!result.containsKey(fecha)) {
        result[fecha] = {'Pollos': 0, 'Chanchos': 0};
      }
      final animal = (v.animalName ?? '').toLowerCase();
      if (animal.contains('pollo')) {
        result[fecha]!['Pollos'] = (result[fecha]!['Pollos'] ?? 0) + v.total;
      } else if (animal.contains('chancho') || animal.contains('cerdo')) {
        result[fecha]!['Chanchos'] = (result[fecha]!['Chanchos'] ?? 0) + v.total;
      }
    }
    return result;
  }

  String _formatoIso(DateTime d) {
    final y = d.year.toString().padLeft(4, '0');
    final m = d.month.toString().padLeft(2, '0');
    final day = d.day.toString().padLeft(2, '0');
    return '$y-$m-$day';
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Container(
        decoration: const BoxDecoration(
          gradient: LinearGradient(
            colors: [Color(0xFFFFFBEB), Color(0xFFFFEDD5)],
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
          ),
        ),
        child: SafeArea(
          child: Column(
            children: [
              _buildAppBar(),
              Expanded(
                child: _cargando
                    ? const Center(child: CircularProgressIndicator())
                    : _error != null
                        ? _buildError()
                        : RefreshIndicator(
                            onRefresh: () => _cargarVentas(),
                            child: SingleChildScrollView(
                              physics: const AlwaysScrollableScrollPhysics(),
                              padding: const EdgeInsets.all(16),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.stretch,
                                children: [
                                  _buildActionButton(),
                                  const SizedBox(height: 20),
                                  _buildKpiCards(),
                                  const SizedBox(height: 16),
                                  _buildAnimalCards(),
                                  const SizedBox(height: 20),
                                  _buildChartsSection(),
                                  const SizedBox(height: 20),
                                  _buildEstadisticasPorLoteSection(),
                                  const SizedBox(height: 20),
                                  _buildCobrosCard(),
                                  const SizedBox(height: 20),
                                  _buildRecentSalesSection(),
                                  const SizedBox(height: 40),
                                ],
                              ),
                            ),
                          ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildAppBar() {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      decoration: BoxDecoration(
        color: Colors.white,
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.05),
            blurRadius: 10,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      child: Row(
        children: [
          IconButton(
            onPressed: () => Navigator.pop(context),
            icon: const Icon(Icons.arrow_back_ios, color: Color(0xFF374151)),
          ),
          const Expanded(
            child: Text(
              'Venta de Animales',
              style: TextStyle(
                fontSize: 22,
                fontWeight: FontWeight.bold,
                color: Color(0xFF111827),
              ),
            ),
          ),
          IconButton(
            onPressed: () => _cargarVentas(),
            icon: const Icon(Icons.refresh, color: Color(0xFF2563EB)),
          ),
        ],
      ),
    );
  }

  Widget _buildActionButton() {
    return Container(
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: [Color(0xFF2563EB), Color(0xFF1D4ED8)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(20),
        boxShadow: [
          BoxShadow(
            color: const Color(0xFF2563EB).withOpacity(0.4),
            blurRadius: 20,
            offset: const Offset(0, 8),
          ),
        ],
      ),
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          onTap: _navigateToForm,
          borderRadius: BorderRadius.circular(20),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 20),
            child: Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: Colors.white.withOpacity(0.2),
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: const Icon(
                    Icons.add_shopping_cart,
                    color: Colors.white,
                    size: 28,
                  ),
                ),
                const SizedBox(width: 16),
                const Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Ingreso de Venta de Animal',
                        style: TextStyle(
                          fontSize: 18,
                          fontWeight: FontWeight.bold,
                          color: Colors.white,
                        ),
                      ),
                      SizedBox(height: 4),
                      Text(
                        'Registrar nueva venta',
                        style: TextStyle(
                          fontSize: 14,
                          color: Colors.white70,
                        ),
                      ),
                    ],
                  ),
                ),
                const Icon(
                  Icons.arrow_forward_ios,
                  color: Colors.white70,
                  size: 20,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  void _navigateToForm() async {
    final result = await Navigator.push(
      context,
      MaterialPageRoute(builder: (context) => const VentaAnimalFormPage()),
    );
    if (result == true) {
      _cargarVentas();
    }
  }

  Widget _buildKpiCards() {
    return Row(
      children: [
        Expanded(
          child: _buildKpiCard(
            title: 'TOTAL VENTAS',
            value: _ventas.length.toString(),
            subtitle: 'Registros',
            icon: Icons.receipt_long,
            gradient: const [Color(0xFF8B5CF6), Color(0xFF7C3AED)],
          ),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: _buildKpiCard(
            title: 'ANIMALES',
            value: _totalAnimales.toString(),
            subtitle: 'Vendidos',
            icon: Icons.pets,
            gradient: const [Color(0xFF10B981), Color(0xFF059669)],
          ),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: _buildKpiCard(
            title: 'INGRESOS',
            value: 'S/${_montoTotal.toStringAsFixed(0)}',
            subtitle: 'Total',
            icon: Icons.attach_money,
            gradient: const [Color(0xFFF59E0B), Color(0xFFD97706)],
          ),
        ),
      ],
    );
  }

  Widget _buildKpiCard({
    required String title,
    required String value,
    required String subtitle,
    required IconData icon,
    required List<Color> gradient,
  }) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        gradient: LinearGradient(colors: gradient),
        borderRadius: BorderRadius.circular(16),
        boxShadow: [
          BoxShadow(
            color: gradient[0].withOpacity(0.3),
            blurRadius: 12,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, color: Colors.white.withOpacity(0.8), size: 22),
          const SizedBox(height: 10),
          Text(
            value,
            style: const TextStyle(
              fontSize: 22,
              fontWeight: FontWeight.bold,
              color: Colors.white,
            ),
          ),
          const SizedBox(height: 2),
          Text(
            subtitle,
            style: TextStyle(
              fontSize: 12,
              color: Colors.white.withOpacity(0.8),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildAnimalCards() {
    return Row(
      children: [
        Expanded(
          child: _buildAnimalCard(
            animal: 'Pollos',
            emoji: '🐔',
            cantidad: _pollosVendidos,
            monto: _totalPollos,
            color: const Color(0xFF3B82F6),
          ),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: _buildAnimalCard(
            animal: 'Chanchos',
            emoji: '🐷',
            cantidad: _chanchosVendidos,
            monto: _totalChanchos,
            color: const Color(0xFFEC4899),
          ),
        ),
      ],
    );
  }

  Widget _buildAnimalCard({
    required String animal,
    required String emoji,
    required int cantidad,
    required double monto,
    required Color color,
  }) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.06),
            blurRadius: 12,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Column(
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(emoji, style: const TextStyle(fontSize: 32)),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(
                  color: color.withOpacity(0.1),
                  borderRadius: BorderRadius.circular(20),
                ),
                child: Text(
                  animal,
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.bold,
                    color: color,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    cantidad.toString(),
                    style: TextStyle(
                      fontSize: 28,
                      fontWeight: FontWeight.bold,
                      color: color,
                    ),
                  ),
                  const Text(
                    'Vendidos',
                    style: TextStyle(
                      fontSize: 12,
                      color: Color(0xFF6B7280),
                    ),
                  ),
                ],
              ),
              Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Text(
                    'S/ ${monto.toStringAsFixed(2)}',
                    style: const TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.bold,
                      color: Color(0xFF111827),
                    ),
                  ),
                  const Text(
                    'Ingresos',
                    style: TextStyle(
                      fontSize: 12,
                      color: Color(0xFF6B7280),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildChartsSection() {
    return Column(
      children: [
        _buildBarChart(),
        const SizedBox(height: 16),
        _buildPieChart(),
      ],
    );
  }

  Widget _buildBarChart() {
    final data = _ventasPorFecha;
    if (data.isEmpty) {
      return _buildEmptyChart('Ventas por Fecha', 'No hay datos para mostrar');
    }

    final sortedDates = data.keys.toList()..sort();
    final lastDates = sortedDates.length > 7 
        ? sortedDates.sublist(sortedDates.length - 7) 
        : sortedDates;

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.06),
            blurRadius: 12,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Row(
            children: [
              Icon(Icons.bar_chart, color: Color(0xFF2563EB), size: 22),
              SizedBox(width: 8),
              Text(
                'Ventas por Fecha',
                style: TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.bold,
                  color: Color(0xFF111827),
                ),
              ),
            ],
          ),
          const SizedBox(height: 20),
          SizedBox(
            height: 200,
            child: BarChart(
              BarChartData(
                alignment: BarChartAlignment.spaceAround,
                maxY: _getMaxY(data, lastDates),
                barTouchData: BarTouchData(
                  enabled: true,
                  touchTooltipData: BarTouchTooltipData(
                    getTooltipColor: (group) => Colors.blueGrey.shade800,
                    getTooltipItem: (group, groupIndex, rod, rodIndex) {
                      final fecha = lastDates[group.x.toInt()];
                      final tipo = rodIndex == 0 ? 'Pollos' : 'Chanchos';
                      return BarTooltipItem(
                        '$fecha\n$tipo: S/ ${rod.toY.toStringAsFixed(2)}',
                        const TextStyle(color: Colors.white, fontSize: 12),
                      );
                    },
                  ),
                ),
                titlesData: FlTitlesData(
                  show: true,
                  bottomTitles: AxisTitles(
                    sideTitles: SideTitles(
                      showTitles: true,
                      getTitlesWidget: (value, meta) {
                        if (value.toInt() >= lastDates.length) return const SizedBox();
                        final fecha = lastDates[value.toInt()];
                        final parts = fecha.split('-');
                        return Padding(
                          padding: const EdgeInsets.only(top: 8),
                          child: Text(
                            '${parts[2]}/${parts[1]}',
                            style: const TextStyle(fontSize: 10, color: Color(0xFF6B7280)),
                          ),
                        );
                      },
                      reservedSize: 30,
                    ),
                  ),
                  leftTitles: AxisTitles(
                    sideTitles: SideTitles(
                      showTitles: true,
                      reservedSize: 40,
                      getTitlesWidget: (value, meta) {
                        return Text(
                          'S/${value.toInt()}',
                          style: const TextStyle(fontSize: 10, color: Color(0xFF6B7280)),
                        );
                      },
                    ),
                  ),
                  topTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                  rightTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                ),
                gridData: FlGridData(
                  show: true,
                  drawVerticalLine: false,
                  horizontalInterval: _getMaxY(data, lastDates) / 4,
                  getDrawingHorizontalLine: (value) => FlLine(
                    color: Colors.grey.shade200,
                    strokeWidth: 1,
                  ),
                ),
                borderData: FlBorderData(show: false),
                barGroups: List.generate(lastDates.length, (index) {
                  final fecha = lastDates[index];
                  final pollos = data[fecha]?['Pollos'] ?? 0;
                  final chanchos = data[fecha]?['Chanchos'] ?? 0;
                  return BarChartGroupData(
                    x: index,
                    barRods: [
                      BarChartRodData(
                        toY: pollos,
                        color: const Color(0xFF3B82F6),
                        width: 12,
                        borderRadius: const BorderRadius.only(
                          topLeft: Radius.circular(4),
                          topRight: Radius.circular(4),
                        ),
                      ),
                      BarChartRodData(
                        toY: chanchos,
                        color: const Color(0xFFEC4899),
                        width: 12,
                        borderRadius: const BorderRadius.only(
                          topLeft: Radius.circular(4),
                          topRight: Radius.circular(4),
                        ),
                      ),
                    ],
                  );
                }),
              ),
            ),
          ),
          const SizedBox(height: 16),
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              _buildLegendItem('Pollos', const Color(0xFF3B82F6)),
              const SizedBox(width: 24),
              _buildLegendItem('Chanchos', const Color(0xFFEC4899)),
            ],
          ),
        ],
      ),
    );
  }

  double _getMaxY(Map<String, Map<String, double>> data, List<String> dates) {
    double max = 0;
    for (final fecha in dates) {
      final pollos = data[fecha]?['Pollos'] ?? 0;
      final chanchos = data[fecha]?['Chanchos'] ?? 0;
      if (pollos > max) max = pollos;
      if (chanchos > max) max = chanchos;
    }
    return max == 0 ? 100 : max * 1.2;
  }

  Widget _buildPieChart() {
    if (_totalPollos == 0 && _totalChanchos == 0) {
      return _buildEmptyChart('Distribución de Ventas', 'No hay datos para mostrar');
    }

    final total = _totalPollos + _totalChanchos;
    final pollosPct = total > 0 ? (_totalPollos / total * 100) : 0;
    final chanchosPct = total > 0 ? (_totalChanchos / total * 100) : 0;

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.06),
            blurRadius: 12,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Row(
            children: [
              Icon(Icons.pie_chart, color: Color(0xFF10B981), size: 22),
              SizedBox(width: 8),
              Text(
                'Distribución de Ventas',
                style: TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.bold,
                  color: Color(0xFF111827),
                ),
              ),
            ],
          ),
          const SizedBox(height: 20),
          SizedBox(
            height: 200,
            child: Row(
              children: [
                Expanded(
                  flex: 3,
                  child: PieChart(
                    PieChartData(
                      sectionsSpace: 3,
                      centerSpaceRadius: 40,
                      sections: [
                        PieChartSectionData(
                          value: _totalPollos,
                          title: '${pollosPct.toStringAsFixed(0)}%',
                          color: const Color(0xFF3B82F6),
                          radius: 60,
                          titleStyle: const TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.bold,
                            color: Colors.white,
                          ),
                        ),
                        PieChartSectionData(
                          value: _totalChanchos,
                          title: '${chanchosPct.toStringAsFixed(0)}%',
                          color: const Color(0xFFEC4899),
                          radius: 60,
                          titleStyle: const TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.bold,
                            color: Colors.white,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                Expanded(
                  flex: 2,
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      _buildPieLegendItem(
                        'Pollos',
                        const Color(0xFF3B82F6),
                        'S/ ${_totalPollos.toStringAsFixed(2)}',
                      ),
                      const SizedBox(height: 16),
                      _buildPieLegendItem(
                        'Chanchos',
                        const Color(0xFFEC4899),
                        'S/ ${_totalChanchos.toStringAsFixed(2)}',
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildLegendItem(String label, Color color) {
    return Row(
      children: [
        Container(
          width: 12,
          height: 12,
          decoration: BoxDecoration(
            color: color,
            borderRadius: BorderRadius.circular(3),
          ),
        ),
        const SizedBox(width: 6),
        Text(
          label,
          style: const TextStyle(
            fontSize: 12,
            color: Color(0xFF6B7280),
          ),
        ),
      ],
    );
  }

  Widget _buildPieLegendItem(String label, Color color, String value) {
    return Row(
      children: [
        Container(
          width: 14,
          height: 14,
          decoration: BoxDecoration(
            color: color,
            borderRadius: BorderRadius.circular(4),
          ),
        ),
        const SizedBox(width: 8),
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              label,
              style: const TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w600,
                color: Color(0xFF374151),
              ),
            ),
            Text(
              value,
              style: const TextStyle(
                fontSize: 12,
                color: Color(0xFF6B7280),
              ),
            ),
          ],
        ),
      ],
    );
  }

  Widget _buildEmptyChart(String title, String message) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.06),
            blurRadius: 12,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Column(
        children: [
          Text(
            title,
            style: const TextStyle(
              fontSize: 16,
              fontWeight: FontWeight.bold,
              color: Color(0xFF111827),
            ),
          ),
          const SizedBox(height: 40),
          Icon(Icons.insert_chart_outlined, size: 48, color: Colors.grey.shade300),
          const SizedBox(height: 12),
          Text(
            message,
            style: TextStyle(color: Colors.grey.shade500),
          ),
          const SizedBox(height: 40),
        ],
      ),
    );
  }

  Widget _buildRecentSalesSection() {
    final recentSales = _ventasRecientesPaginadas;

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.06),
            blurRadius: 12,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Título y contador
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Row(
                children: const [
                  Icon(Icons.history, color: Color(0xFF2563EB), size: 22),
                  SizedBox(width: 8),
                  Text(
                    'Ventas Recientes',
                    style: TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.bold,
                      color: Color(0xFF111827),
                    ),
                  ),
                ],
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(
                  color: const Color(0xFFDBEAFE),
                  borderRadius: BorderRadius.circular(20),
                ),
                child: Text(
                  '${_ventasFiltradas.length} registros',
                  style: const TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w600,
                    color: Color(0xFF1D4ED8),
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          // Filtros por tipo de animal - DEBAJO del título
          Row(
            children: [
              _buildAnimalFilterButton(
                emoji: '🐔',
                label: 'Pollos',
                value: 'pollo',
                color: const Color(0xFF3B82F6),
              ),
              const SizedBox(width: 8),
              _buildAnimalFilterButton(
                emoji: '🐷',
                label: 'Chanchos',
                value: 'chancho',
                color: const Color(0xFFEC4899),
              ),
              const SizedBox(width: 8),
              _buildAnimalFilterButton(
                emoji: '📋',
                label: 'Todos',
                value: null,
                color: const Color(0xFF6B7280),
              ),
            ],
          ),
          const SizedBox(height: 16),
          if (recentSales.isEmpty)
            Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  children: [
                    Icon(Icons.inbox_outlined, size: 48, color: Colors.grey.shade300),
                    const SizedBox(height: 12),
                    Text(
                      _filtroAnimal != null 
                          ? 'No hay ventas de ${_filtroAnimal == 'pollo' ? 'pollos' : 'chanchos'}'
                          : 'No hay ventas registradas',
                      style: TextStyle(color: Colors.grey.shade500),
                    ),
                  ],
                ),
              ),
            )
          else ...[
            // Lista con scroll para máximo 10 elementos visibles
            ConstrainedBox(
              constraints: const BoxConstraints(maxHeight: 600), // ~10 items
              child: ListView.builder(
                shrinkWrap: true,
                itemCount: recentSales.length,
                itemBuilder: (context, index) => _buildSaleItem(recentSales[index]),
              ),
            ),
            // Paginación
            if (_totalPaginas > 1) ...[
              const SizedBox(height: 16),
              _buildPaginationControls(),
            ],
          ],
        ],
      ),
    );
  }

  Widget _buildAnimalFilterButton({
    required String emoji,
    required String label,
    required String? value,
    required Color color,
  }) {
    final isSelected = _filtroAnimal == value;
    return GestureDetector(
      onTap: () {
        setState(() {
          _filtroAnimal = value;
          _paginaActual = 1; // Reset página al cambiar filtro
        });
      },
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
        decoration: BoxDecoration(
          color: isSelected ? color.withOpacity(0.15) : Colors.grey.shade100,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(
            color: isSelected ? color : Colors.grey.shade300,
            width: isSelected ? 2 : 1,
          ),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(emoji, style: const TextStyle(fontSize: 14)),
            const SizedBox(width: 4),
            Text(
              label,
              style: TextStyle(
                fontSize: 11,
                fontWeight: isSelected ? FontWeight.bold : FontWeight.w500,
                color: isSelected ? color : Colors.grey.shade600,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildPaginationControls() {
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        // Botón anterior
        IconButton(
          onPressed: _paginaActual > 1
              ? () => setState(() => _paginaActual--)
              : null,
          icon: Icon(
            Icons.chevron_left,
            color: _paginaActual > 1 ? const Color(0xFF2563EB) : Colors.grey.shade300,
          ),
        ),
        // Indicador de página
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
          decoration: BoxDecoration(
            color: const Color(0xFFEFF6FF),
            borderRadius: BorderRadius.circular(20),
          ),
          child: Text(
            'Página $_paginaActual de $_totalPaginas',
            style: const TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w600,
              color: Color(0xFF1D4ED8),
            ),
          ),
        ),
        // Botón siguiente
        IconButton(
          onPressed: _paginaActual < _totalPaginas
              ? () => setState(() => _paginaActual++)
              : null,
          icon: Icon(
            Icons.chevron_right,
            color: _paginaActual < _totalPaginas ? const Color(0xFF2563EB) : Colors.grey.shade300,
          ),
        ),
      ],
    );
  }

  LoteDto? _buscarLote(VentaAnimalModel venta) {
    final id = venta.loteId?.trim() ?? '';
    final codigo = venta.loteCodigo?.trim() ?? '';
    if (id.isNotEmpty) {
      for (final l in _lotes) {
        if (l.id == id) return l;
      }
    }
    if (codigo.isNotEmpty) {
      for (final l in _lotes) {
        if (l.codigo.trim() == codigo) return l;
      }
    }
    return null;
  }

  String _nombreAnimalVisible(VentaAnimalModel venta) {
    if (_esPollo(venta)) return 'Pollos';
    if (_esChancho(venta)) return 'Chanchos';
    final name = (venta.animalName ?? '').trim();
    return name.isEmpty ? 'Animal' : name;
  }

  /// Nombre visible del lote (el campo Lote), no el código interno (03003).
  String _etiquetaLoteVenta(VentaAnimalModel venta) {
    final lote = _buscarLote(venta);
    final codigo = venta.loteCodigo?.trim() ?? '';
    final nombre = _etiquetaLoteVisible(lote?.name ?? '');
    if (nombre.isNotEmpty) return nombre;
    final desdeCodigo = _etiquetaLoteVisible(codigo.isNotEmpty ? codigo : (lote?.codigo ?? ''));
    if (desdeCodigo.isNotEmpty) return desdeCodigo;
    return 'Sin lote';
  }

  /// "Lote003" si llega el código interno; el nombre del lote se deja igual.
  String _etiquetaLoteVisible(String raw) {
    final value = raw.trim();
    if (value.isEmpty) return '';
    if (value.toLowerCase().contains('lote')) return value;
    if (RegExp(r'^\d+$').hasMatch(value)) {
      final last3 = value.length > 3 ? value.substring(value.length - 3) : value;
      final n = int.tryParse(last3);
      if (n != null) return 'Lote${n.toString().padLeft(3, '0')}';
    }
    return value;
  }

  /// Solo la venta de Lote003 del 30/09/2026 por S/ 190. El resto ya está pagado.
  bool _esVentaPendienteLote003(VentaAnimalModel venta) {
    if (venta.pagoRegistrado) return false;
    if (venta.fecha != '2026-09-30') return false;
    final monto = venta.total != 0 ? venta.total : venta.precioUnit;
    if ((monto - 190).abs() > 0.05) return false;
    if (!_esPollo(venta)) return false;
    final nombre = _etiquetaLoteVenta(venta).toLowerCase().replaceAll(' ', '');
    final codigo = (venta.loteCodigo ?? '').replaceAll(RegExp(r'\D'), '');
    return nombre.contains('lote003') || codigo.endsWith('003');
  }

  Future<void> _sincronizarPendienteLote003() async {
    if (_ventas.isEmpty || !mounted) return;
    var cambio = false;
    final actualizadas = <VentaAnimalModel>[];
    for (final venta in _ventas) {
      if (_esVentaPendienteLote003(venta) && !venta.porCobrar) {
        await EstadoPagoVentaStore.guardar(venta, EstadoPagoVenta.porCobrar);
        actualizadas.add(venta.copyWith(
          estadoPago: EstadoPagoVenta.porCobrar,
          pagoRegistrado: false,
          limpiarPago: true,
        ));
        cambio = true;
      } else {
        actualizadas.add(venta);
      }
    }
    if (!cambio || !mounted) return;
    setState(() => _ventas = actualizadas);
  }

  Future<void> _registrarPago(VentaAnimalModel venta) async {
    final nombreCtrl = TextEditingController();
    var fechaPago = DateTime.now();
    final confirmar = await showDialog<bool>(
      context: context,
      builder: (dialogContext) {
        return StatefulBuilder(
          builder: (dialogContext, setLocal) {
            return AlertDialog(
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
              title: const Text('Registrar pago'),
              content: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    '${_etiquetaLoteVenta(venta)} • S/ ${venta.total.toStringAsFixed(2)}',
                    style: const TextStyle(fontWeight: FontWeight.w600),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: nombreCtrl,
                    textCapitalization: TextCapitalization.words,
                    decoration: const InputDecoration(
                      labelText: 'Quién paga',
                      hintText: 'Nombre de quien paga',
                    ),
                  ),
                  const SizedBox(height: 8),
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    title: const Text('Cuándo paga'),
                    subtitle: Text(_formatoIso(fechaPago)),
                    trailing: const Icon(Icons.calendar_today, color: Color(0xFF2563EB)),
                    onTap: () async {
                      final elegida = await showDatePicker(
                        context: dialogContext,
                        initialDate: fechaPago,
                        firstDate: DateTime(2020),
                        lastDate: DateTime(2100),
                      );
                      if (elegida != null) setLocal(() => fechaPago = elegida);
                    },
                  ),
                ],
              ),
              actions: [
                TextButton(
                  onPressed: () => Navigator.pop(dialogContext, false),
                  child: const Text('Cancelar'),
                ),
                ElevatedButton(
                  onPressed: () {
                    if (nombreCtrl.text.trim().isEmpty) return;
                    Navigator.pop(dialogContext, true);
                  },
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF059669),
                    foregroundColor: Colors.white,
                  ),
                  child: const Text('Hacer efectivo'),
                ),
              ],
            );
          },
        );
      },
    );
    final pagador = nombreCtrl.text.trim();
    nombreCtrl.dispose();
    if (confirmar != true || pagador.isEmpty) return;
    final fecha = _formatoIso(fechaPago);
    await EstadoPagoVentaStore.guardar(
      venta,
      EstadoPagoVenta.pagado,
      fechaPago: fecha,
      pagador: pagador,
      registrado: true,
    );
    if (!mounted) return;
    final clavesVenta = EstadoPagoVentaStore.claves(venta).toSet();
    setState(() {
      _ventas = _ventas
          .map((v) => EstadoPagoVentaStore.claves(v).any(clavesVenta.contains)
              ? v.copyWith(
                  estadoPago: EstadoPagoVenta.pagado,
                  fechaPago: fecha,
                  pagador: pagador,
                  pagoRegistrado: true,
                )
              : v)
          .toList();
    });
  }

  Widget _buildCobrosCard() {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.06),
            blurRadius: 12,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Row(
            children: [
              Icon(Icons.payments_outlined, color: Color(0xFFD97706), size: 22),
              SizedBox(width: 8),
              Text(
                'Estado de cobro',
                style: TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.bold,
                  color: Color(0xFF111827),
                ),
              ),
            ],
          ),
          const SizedBox(height: 4),
          const Text(
            'Las estadísticas de arriba solo suman lo efectivo. Lo por pagar queda aparte.',
            style: TextStyle(fontSize: 12, color: Color(0xFF6B7280)),
          ),
          const SizedBox(height: 14),
          Row(
            children: [
              Expanded(
                child: _miniCobro(
                  'Efectivo',
                  _montoCobrado,
                  const Color(0xFF059669),
                  const Color(0xFFECFDF5),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: _miniCobro(
                  'Por pagar',
                  _montoPorCobrar,
                  const Color(0xFFD97706),
                  const Color(0xFFFFFBEB),
                  detalle: '$_ventasPorCobrar pendientes',
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _miniCobro(String titulo, double monto, Color color, Color fondo, {String? detalle}) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: fondo,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            titulo,
            style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: color),
          ),
          const SizedBox(height: 4),
          Text(
            'S/ ${monto.toStringAsFixed(2)}',
            style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: color),
          ),
          if (detalle != null)
            Text(
              detalle,
              style: const TextStyle(fontSize: 11, color: Color(0xFF6B7280)),
            ),
        ],
      ),
    );
  }

  Widget _buildSaleItem(VentaAnimalModel venta) {
    final isPollo = (venta.animalName ?? '').toLowerCase().contains('pollo');
    final color = isPollo ? const Color(0xFF3B82F6) : const Color(0xFFEC4899);
    final emoji = isPollo ? '🐔' : '🐷';

    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: Colors.grey.shade50,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: Colors.grey.shade200),
      ),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: color.withOpacity(0.1),
              borderRadius: BorderRadius.circular(10),
            ),
            child: Text(emoji, style: const TextStyle(fontSize: 24)),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  _nombreAnimalVisible(venta),
                  style: const TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w600,
                    color: Color(0xFF111827),
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  '${_etiquetaLoteVenta(venta)} • ${venta.fecha}',
                  style: const TextStyle(
                    fontSize: 12,
                    color: Color(0xFF6B7280),
                  ),
                ),
                if ((venta.pagador ?? '').trim().isNotEmpty) ...[
                  const SizedBox(height: 2),
                  Text(
                    'Pagó ${venta.pagador!.trim()}${(venta.fechaPago ?? '').isNotEmpty ? ' • ${venta.fechaPago}' : ''}',
                    style: const TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                      color: Color(0xFF374151),
                    ),
                  ),
                ],
                const SizedBox(height: 6),
                Wrap(
                  spacing: 8,
                  runSpacing: 4,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    _badgeCobro(venta),
                    if (venta.porCobrar)
                      TextButton(
                        onPressed: () => _registrarPago(venta),
                        style: TextButton.styleFrom(
                          foregroundColor: const Color(0xFF059669),
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 0),
                          minimumSize: Size.zero,
                          tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                        ),
                        child: const Text(
                          'Registrar pago',
                          style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
                        ),
                      ),
                  ],
                ),
              ],
            ),
          ),
          Column(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Text(
                'S/ ${venta.total.toStringAsFixed(2)}',
                style: TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.bold,
                  color: color,
                ),
              ),
              Text(
                'S/ ${venta.precioUnit.toStringAsFixed(2)} c/u',
                style: const TextStyle(
                  fontSize: 11,
                  color: Color(0xFF9CA3AF),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _badgeCobro(VentaAnimalModel venta) {
    final pendiente = venta.porCobrar;
    final color = pendiente ? const Color(0xFFD97706) : const Color(0xFF059669);
    final fondo = pendiente ? const Color(0xFFFFFBEB) : const Color(0xFFECFDF5);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: fondo,
        borderRadius: BorderRadius.circular(20),
      ),
      child: Text(
        pendiente ? 'Por pagar' : 'Efectivo',
        style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: color),
      ),
    );
  }

  String _fmtCantidad(double n) {
    if (n == n.roundToDouble()) return n.toInt().toString();
    return n.toStringAsFixed(1);
  }

  int _porcentajeLiquidado(_StatLote item) {
    final base = item.vendidos + item.restantes;
    if (base <= 0) return 0;
    final pct = (item.vendidos / base) * 100;
    return pct.round().clamp(0, 100);
  }

  _StatLote? _loteMayorIngreso(List<_StatLote> stats) {
    _StatLote? mayor;
    for (final item in stats) {
      if (item.restantes <= 0) continue;
      if (mayor == null || item.total > mayor.total) mayor = item;
    }
    return mayor;
  }

  Widget _buildEstadisticasPorLoteSection() {
    final stats = _estadisticasPorLote;
    if (stats.isEmpty) {
      return _buildEmptyChart('Rendimiento por lotes', 'No hay ventas para agrupar por lote');
    }

    final vendidos = stats.fold<double>(0, (sum, s) => sum + s.vendidos);
    final restantes = stats.fold<int>(0, (sum, s) => sum + s.restantes);
    final activos = stats.where((s) => s.restantes > 0).length;
    final base = vendidos + restantes;
    final eficiencia = base <= 0 ? 0 : ((vendidos / base) * 100).round().clamp(0, 100);
    final mayor = _loteMayorIngreso(stats);

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.06),
            blurRadius: 12,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Icon(Icons.layers_outlined, color: Color(0xFF2563EB), size: 22),
              const SizedBox(width: 8),
              const Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Rendimiento por lotes',
                      style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.bold,
                        color: Color(0xFF111827),
                      ),
                    ),
                    SizedBox(height: 2),
                    Text(
                      'Control de ventas y liquidación de stock',
                      style: TextStyle(fontSize: 12, color: Color(0xFF9CA3AF)),
                    ),
                  ],
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(
                  color: const Color(0xFFEFF6FF),
                  borderRadius: BorderRadius.circular(20),
                ),
                child: Text(
                  '${stats.length} lotes',
                  style: const TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w600,
                    color: Color(0xFF2563EB),
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          Container(
            padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 8),
            decoration: BoxDecoration(
              color: const Color(0xFFFAFBFE),
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: const Color(0xFFF1F5F9)),
            ),
            child: Row(
              children: [
                Expanded(child: _miniMetricaLote('${stats.length}', 'Total lotes', const Color(0xFF111827))),
                Container(width: 1, height: 28, color: const Color(0xFFE2E8F0)),
                Expanded(child: _miniMetricaLote('$activos', 'Activos', const Color(0xFF059669))),
                Container(width: 1, height: 28, color: const Color(0xFFE2E8F0)),
                Expanded(child: _miniMetricaLote('$eficiencia%', 'Eficiencia', const Color(0xFF2563EB))),
              ],
            ),
          ),
          const SizedBox(height: 8),
          ...stats.map((item) => _buildLoteRendimientoCard(item, mayor)),
        ],
      ),
    );
  }

  Widget _miniMetricaLote(String valor, String etiqueta, Color color) {
    return Column(
      children: [
        Text(
          valor,
          style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: color),
        ),
        const SizedBox(height: 2),
        Text(
          etiqueta.toUpperCase(),
          textAlign: TextAlign.center,
          style: const TextStyle(
            fontSize: 9,
            fontWeight: FontWeight.w600,
            color: Color(0xFF9CA3AF),
            letterSpacing: 0.3,
          ),
        ),
      ],
    );
  }

  Widget _buildLoteRendimientoCard(_StatLote item, _StatLote? mayorIngreso) {
    final pct = _porcentajeLiquidado(item);
    final completado = item.restantes <= 0 && item.vendidos > 0;
    final faltaCobro = item.porCobrar > 0;
    final esMayor = !completado && !faltaCobro && mayorIngreso != null && identical(item, mayorIngreso);
    final Color barra;
    final Color badgeBg;
    final Color badgeFg;
    final String badge;
    if (faltaCobro) {
      barra = const Color(0xFFD97706);
      badgeBg = const Color(0xFFFEF3C7);
      badgeFg = const Color(0xFFB45309);
      badge = 'Por pagar';
    } else if (completado) {
      barra = const Color(0xFF10B981);
      badgeBg = const Color(0xFFD1FAE5);
      badgeFg = const Color(0xFF047857);
      badge = 'Completado';
    } else if (esMayor) {
      barra = const Color(0xFF7C3AED);
      badgeBg = const Color(0xFFEDE9FE);
      badgeFg = const Color(0xFF6D28D9);
      badge = 'Mayor ingreso';
    } else {
      barra = item.esPollo ? const Color(0xFF3B82F6) : const Color(0xFFEC4899);
      badgeBg = item.esPollo ? const Color(0xFFEFF6FF) : const Color(0xFFFDF2F8);
      badgeFg = item.esPollo ? const Color(0xFF2563EB) : const Color(0xFFDB2777);
      badge = 'En existencia';
    }

    return Container(
      margin: const EdgeInsets.only(top: 10),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: const Color(0xFFFAFBFE),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: const Color(0xFFF1F5F9)),
      ),
      child: Column(
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(item.esPollo ? '🐔' : '🐷', style: const TextStyle(fontSize: 22)),
              const SizedBox(width: 8),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Wrap(
                      crossAxisAlignment: WrapCrossAlignment.center,
                      spacing: 6,
                      children: [
                        Text(
                          item.nombre,
                          style: const TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w700,
                            color: Color(0xFF111827),
                          ),
                        ),
                        if (completado && faltaCobro)
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                            decoration: BoxDecoration(
                              color: const Color(0xFFF3F4F6),
                              borderRadius: BorderRadius.circular(6),
                            ),
                            child: const Text(
                              'Histórico',
                              style: TextStyle(
                                fontSize: 10,
                                fontWeight: FontWeight.w600,
                                color: Color(0xFF4B5563),
                              ),
                            ),
                          ),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                          decoration: BoxDecoration(
                            color: badgeBg,
                            borderRadius: BorderRadius.circular(6),
                          ),
                          child: Text(
                            badge,
                            style: TextStyle(fontSize: 10, fontWeight: FontWeight.w600, color: badgeFg),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 2),
                    Text(
                      faltaCobro
                          ? '${_fmtCantidad(item.vendidos)} vendidos • ${item.restantes} restantes • falta cobrar S/ ${item.porCobrar.toStringAsFixed(2)}'
                          : '${_fmtCantidad(item.vendidos)} vendidos • ${item.restantes} restantes',
                      style: const TextStyle(fontSize: 11, color: Color(0xFF9CA3AF)),
                    ),
                  ],
                ),
              ),
              Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Text(
                    'S/ ${(item.total - item.porCobrar).toStringAsFixed(2)}',
                    style: const TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w800,
                      color: Color(0xFF111827),
                    ),
                  ),
                  Text(
                    '$pct% liquidado',
                    style: TextStyle(fontSize: 10, fontWeight: FontWeight.w700, color: barra),
                  ),
                ],
              ),
            ],
          ),
          const SizedBox(height: 8),
          ClipRRect(
            borderRadius: BorderRadius.circular(6),
            child: LinearProgressIndicator(
              value: pct / 100,
              minHeight: 6,
              backgroundColor: const Color(0xFFE5E7EB),
              color: barra,
            ),
          ),
        ],
      ),
    );
  }


  Widget _buildError() {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const Icon(Icons.error_outline, size: 64, color: Color(0xFFDC2626)),
            const SizedBox(height: 16),
            const Text(
              'Error al cargar datos',
              style: TextStyle(
                fontSize: 18,
                fontWeight: FontWeight.bold,
                color: Color(0xFF111827),
              ),
            ),
            const SizedBox(height: 8),
            Text(
              _error ?? 'Error desconocido',
              textAlign: TextAlign.center,
              style: const TextStyle(color: Color(0xFF6B7280)),
            ),
            const SizedBox(height: 24),
            ElevatedButton.icon(
              onPressed: () => _cargarVentas(),
              icon: const Icon(Icons.refresh),
              label: const Text('Reintentar'),
              style: ElevatedButton.styleFrom(
                backgroundColor: const Color(0xFF2563EB),
                foregroundColor: Colors.white,
                padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 12),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(10),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _AccLote {
  double vendidos = 0;
  double total = 0;
  double porCobrar = 0;
  int ventas = 0;
  int restantes = 0;
  bool esPollo = false;
  bool tieneStock = false;
}

class _StatLote {
  final String nombre;
  final double vendidos;
  final double total;
  final int ventas;
  final int restantes;
  final bool esPollo;
  final double porCobrar;

  const _StatLote({
    required this.nombre,
    required this.vendidos,
    required this.total,
    required this.ventas,
    required this.restantes,
    required this.esPollo,
    required this.porCobrar,
  });
}
