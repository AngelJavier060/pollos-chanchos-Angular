import 'dart:convert';

class VentaAnimalModel {
  final int? id;
  final String fecha; // yyyy-MM-dd normalizado
  final String? loteId;
  final String? loteCodigo;
  final int? animalId;
  final String? animalName;
  final double cantidad;
  final double precioUnit;
  final double total;
  final String? clienteNombre;
  /// PAGADO o POR_COBRAR. Si el servidor no lo envía, se asume pagado.
  final String estadoPago;
  final String? fechaPago;
  final String? pagador;
  /// True solo cuando alguien registró el cobro (quién y cuándo).
  final bool pagoRegistrado;

  VentaAnimalModel({
    required this.id,
    required this.fecha,
    required this.loteId,
    required this.loteCodigo,
    required this.animalId,
    required this.animalName,
    required this.cantidad,
    required this.precioUnit,
    required this.total,
    this.clienteNombre,
    this.estadoPago = 'PAGADO',
    this.fechaPago,
    this.pagador,
    this.pagoRegistrado = false,
  });

  bool get porCobrar => estadoPago == 'POR_COBRAR';

  VentaAnimalModel copyWith({
    String? estadoPago,
    String? fechaPago,
    String? pagador,
    bool? pagoRegistrado,
    bool limpiarPago = false,
  }) {
    return VentaAnimalModel(
      id: id,
      fecha: fecha,
      loteId: loteId,
      loteCodigo: loteCodigo,
      animalId: animalId,
      animalName: animalName,
      cantidad: cantidad,
      precioUnit: precioUnit,
      total: total,
      clienteNombre: clienteNombre,
      estadoPago: estadoPago ?? this.estadoPago,
      fechaPago: limpiarPago ? null : (fechaPago ?? this.fechaPago),
      pagador: limpiarPago ? null : (pagador ?? this.pagador),
      pagoRegistrado: pagoRegistrado ?? this.pagoRegistrado,
    );
  }

  static String normalizeFecha(dynamic raw) {
    if (raw == null) return '';
    if (raw is String) {
      if (raw.contains('T')) {
        return raw.split('T').first;
      }
      return raw;
    }
    if (raw is List && raw.length >= 3) {
      final y = int.tryParse(raw[0].toString()) ?? 0;
      final m = int.tryParse(raw[1].toString()) ?? 1;
      final d = int.tryParse(raw[2].toString()) ?? 1;
      return _formatDate(DateTime(y, m, d));
    }
    if (raw is Map<String, dynamic>) {
      final y = raw['year'] as int?;
      final m = raw['month'] as int?;
      final d = raw['day'] as int?;
      if (y != null && m != null && d != null) {
        return _formatDate(DateTime(y, m, d));
      }
    }
    if (raw is int) {
      return _formatDate(DateTime.fromMillisecondsSinceEpoch(raw));
    }
    return raw.toString();
  }

  static String _formatDate(DateTime d) {
    final y = d.year.toString().padLeft(4, '0');
    final m = d.month.toString().padLeft(2, '0');
    final day = d.day.toString().padLeft(2, '0');
    return '$y-$m-$day';
  }

  static String? _clienteNombre(Map<String, dynamic> json) {
    const claves = [
      'clienteNombre',
      'nombreCliente',
      'comprador',
      'nombreComprador',
      'vendidoA',
      'cliente',
      'buyer',
      'customerName',
    ];
    for (final clave in claves) {
      final valor = json[clave];
      if (valor is String && valor.trim().isNotEmpty) return valor.trim();
      if (valor is Map) {
        final nombre = valor['nombre'] ?? valor['name'] ?? valor['razonSocial'];
        if (nombre != null && nombre.toString().trim().isNotEmpty) {
          return nombre.toString().trim();
        }
      }
    }
    return null;
  }

  static String _estadoPago(Map<String, dynamic> json) {
    if (json.containsKey('pagado') && json['pagado'] is bool) {
      return json['pagado'] == true ? 'PAGADO' : 'POR_COBRAR';
    }
    final raw = json['estadoPago'] ?? json['estadoCobro'] ?? json['paymentStatus'];
    if (raw == null) return 'PAGADO';
    final texto = raw.toString().trim().toLowerCase();
    if (texto.contains('cobrar') || texto.contains('pendiente') || texto.contains('efectiv')) {
      return 'POR_COBRAR';
    }
    return 'PAGADO';
  }

  static double _toDouble(dynamic value) {
    if (value == null) return 0.0;
    if (value is num) return value.toDouble();
    return double.tryParse(value.toString()) ?? 0.0;
  }

  factory VentaAnimalModel.fromJson(Map<String, dynamic> json) {
    final rawFecha = json['fecha'];
    final fechaNorm = normalizeFecha(rawFecha);
    final cantidad = _toDouble(json['cantidad']);
    final precioUnit = _toDouble(json['precioUnit']);
    double total = _toDouble(json['total']);
    if (total == 0 && cantidad != 0 && precioUnit != 0) {
      total = cantidad * precioUnit;
    }

    int? parseId(dynamic v) {
      if (v == null) return null;
      if (v is int) return v;
      return int.tryParse(v.toString());
    }

    return VentaAnimalModel(
      id: parseId(json['id']),
      fecha: fechaNorm,
      loteId: json['loteId']?.toString(),
      loteCodigo: json['loteCodigo']?.toString(),
      animalId: (json['animalId'] is num)
          ? (json['animalId'] as num).toInt()
          : int.tryParse(json['animalId']?.toString() ?? ''),
      animalName: json['animalName']?.toString(),
      cantidad: cantidad,
      precioUnit: precioUnit,
      total: total,
      clienteNombre: _clienteNombre(json),
      estadoPago: _estadoPago(json),
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'fecha': fecha,
      'loteId': loteId,
      'loteCodigo': loteCodigo,
      'animalId': animalId,
      'animalName': animalName,
      'cantidad': cantidad,
      'precioUnit': precioUnit,
      'total': total,
      'clienteNombre': clienteNombre,
      'estadoPago': estadoPago,
    };
  }

  String toJsonString() => json.encode(toJson());
}
