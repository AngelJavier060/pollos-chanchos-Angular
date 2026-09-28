import 'dart:convert';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../models/venta_animal_model.dart';

/// Estado de cobro de una venta de animales.
/// El servidor aún no guarda este dato, así que queda en el dispositivo.
class EstadoPagoVenta {
  static const pagado = 'PAGADO';
  static const porCobrar = 'POR_COBRAR';

  static bool esPorCobrar(String? estado) => estado == porCobrar;

  static String normalizar(dynamic raw) {
    final texto = (raw ?? '').toString().trim().toLowerCase();
    if (texto.isEmpty) return pagado;
    if (texto == 'false' ||
        texto == '0' ||
        texto.contains('cobrar') ||
        texto.contains('pendiente') ||
        texto.contains('efectiv')) {
      return porCobrar;
    }
    return pagado;
  }
}

class EstadoPagoVentaStore {
  static const _storage = FlutterSecureStorage();
  static const _clave = 'ventas_animales_estado_pago';

  static Future<Map<String, String>> leer() async {
    try {
      final raw = await _storage.read(key: _clave);
      if (raw == null || raw.isEmpty) return {};
      final decoded = json.decode(raw);
      if (decoded is! Map) return {};
      return decoded.map((k, v) => MapEntry(k.toString(), v.toString()));
    } catch (_) {
      return {};
    }
  }

  static List<String> claves(VentaAnimalModel venta) {
    final claves = <String>[];
    if (venta.id != null) claves.add('id:${venta.id}');
    final montos =
        '${venta.cantidad.toStringAsFixed(2)}|${venta.precioUnit.toStringAsFixed(2)}|${venta.total.toStringAsFixed(2)}';
    final numeros = '${venta.fecha}|$montos';
    final loteId = (venta.loteId ?? '').trim();
    final loteCodigo = (venta.loteCodigo ?? '').trim();
    if (loteId.isNotEmpty) {
      claves.add('fp:$loteId|$numeros');
      claves.add('fp:${venta.fecha}|$loteId|$montos');
    }
    if (loteCodigo.isNotEmpty && loteCodigo != loteId) {
      claves.add('fp:$loteCodigo|$numeros');
      claves.add('fp:${venta.fecha}|$loteCodigo|$montos');
    }
    if (claves.isEmpty) claves.add('fp:$numeros');
    return claves;
  }

  static _CobroLocal? _cobroDe(Map<String, String> mapa, VentaAnimalModel venta) {
    for (final clave in claves(venta)) {
      final valor = mapa[clave];
      if (valor == null || valor.isEmpty) continue;
      return _CobroLocal.parse(valor);
    }
    return null;
  }

  static Future<void> guardar(
    VentaAnimalModel venta,
    String estado, {
    String? fechaPago,
    String? pagador,
    bool registrado = false,
  }) async {
    final mapa = await leer();
    final payload = json.encode({
      'estado': EstadoPagoVenta.normalizar(estado),
      'fechaPago': fechaPago,
      'pagador': pagador,
      'registrado': registrado,
    });
    for (final clave in claves(venta)) {
      mapa[clave] = payload;
    }
    await _storage.write(key: _clave, value: json.encode(mapa));
  }

  static Future<List<VentaAnimalModel>> aplicar(List<VentaAnimalModel> ventas) async {
    final mapa = await leer();
    if (mapa.isEmpty) return ventas;
    return ventas.map((venta) {
      final local = _cobroDe(mapa, venta);
      if (local == null) return venta;
      return venta.copyWith(
        estadoPago: local.estado,
        fechaPago: local.fechaPago,
        pagador: local.pagador,
        pagoRegistrado: local.registrado,
        limpiarPago: local.fechaPago == null && local.pagador == null,
      );
    }).toList();
  }
}

class _CobroLocal {
  final String estado;
  final String? fechaPago;
  final String? pagador;
  final bool registrado;

  const _CobroLocal({
    required this.estado,
    this.fechaPago,
    this.pagador,
    required this.registrado,
  });

  static _CobroLocal parse(String raw) {
    final texto = raw.trim();
    if (texto.startsWith('{')) {
      try {
        final data = json.decode(texto);
        if (data is Map) {
          final fecha = data['fechaPago']?.toString().trim();
          final quien = data['pagador']?.toString().trim();
          return _CobroLocal(
            estado: EstadoPagoVenta.normalizar(data['estado']),
            fechaPago: (fecha == null || fecha.isEmpty) ? null : fecha,
            pagador: (quien == null || quien.isEmpty) ? null : quien,
            registrado: data['registrado'] == true,
          );
        }
      } catch (_) {}
    }
    return _CobroLocal(
      estado: EstadoPagoVenta.normalizar(texto),
      registrado: false,
    );
  }
}
