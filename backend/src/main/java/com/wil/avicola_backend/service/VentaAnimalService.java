package com.wil.avicola_backend.service;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.wil.avicola_backend.dto.VentaAnimalDTO;
import com.wil.avicola_backend.error.RequestException;
import com.wil.avicola_backend.model.Lote;
import com.wil.avicola_backend.model.Usuario;
import com.wil.avicola_backend.model.VentaAnimal;
import com.wil.avicola_backend.repository.LoteRepository;
import com.wil.avicola_backend.repository.VentaAnimalRepository;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class VentaAnimalService {

    private final VentaAnimalRepository ventaAnimalRepository;
    private final LoteRepository loteRepository;
    private final PesoCerdoService pesoCerdoService;

    @Transactional
    public VentaAnimal crearVenta(VentaAnimalDTO dto, Usuario vendedor) {
        // Validar cantidad como entero no negativo
        int cantidadAnimales = toCantidadEntera(dto.getCantidad());

        // Resolver lote (por UUID o por código)
        Lote lote = resolveLote(dto.getLoteId(), dto.getLoteCodigo());

        // Validar stock suficiente
        if (lote.getQuantity() < cantidadAnimales) {
            throw new RequestException("Stock insuficiente en el lote '" + lote.getCodigo() + "'. Disponible: " + lote.getQuantity() + ", solicitado: " + cantidadAnimales);
        }

        String sexoNorm = normalizarSexoVenta(dto.getSexo());
        validarVentaChanchosSexo(lote, cantidadAnimales, sexoNorm);

        // Descontar stock
        int cantidadAnterior = lote.getQuantity();
        int nuevoStock = cantidadAnterior - cantidadAnimales;
        lote.setQuantity(nuevoStock);
        ajustarConteoSexoLote(lote, cantidadAnimales, sexoNorm);
        actualizarFechaCierreLote(lote, cantidadAnterior);
        loteRepository.save(lote);
        pesoCerdoService.marcarVendidosPorVenta(lote.getId(), cantidadAnimales, sexoNorm);
        pesoCerdoService.alinearPadronConStockLote(lote.getId());

        BigDecimal total = dto.getTotal();
        if (total == null) {
            total = dto.getPrecioUnit().multiply(dto.getCantidad());
        }

        // Forzar consistencia: animalId/animalName deben provenir del lote
        Long animalIdFromLote = lote.getRace() != null && lote.getRace().getAnimal() != null
                ? lote.getRace().getAnimal().getId()
                : null;
        String animalNameFromLote = lote.getRace() != null && lote.getRace().getAnimal() != null
                ? lote.getRace().getAnimal().getName()
                : null;

        VentaAnimal venta = VentaAnimal.builder()
                .fecha(dto.getFecha())
                .loteId(lote.getId())
                .loteCodigo(lote.getCodigo())
                .animalId(animalIdFromLote)
                .animalName(animalNameFromLote)
                .cantidad(dto.getCantidad())
                .precioUnit(dto.getPrecioUnit())
                .total(total)
                .observaciones(dto.getObservaciones())
                .sexo(sexoNorm)
                .vendedor(vendedor)
                .build();
        return ventaAnimalRepository.save(venta);
    }

    @Transactional(readOnly = true)
    public List<VentaAnimal> listarPorRango(LocalDate from, LocalDate to) {
        if (from != null && to != null) {
            return ventaAnimalRepository.findByFechaBetween(from, to);
        }
        if (from != null) {
            return ventaAnimalRepository.findByFecha(from);
        }
        if (to != null) {
            return ventaAnimalRepository.findByFecha(to);
        }
        return ventaAnimalRepository.findAll();
    }

    @Transactional(readOnly = true)
    public List<VentaAnimal> listarPorLote(String loteId) {
        return ventaAnimalRepository.findByLoteId(loteId);
    }

    @Transactional(readOnly = true)
    public List<VentaAnimal> listarPorLoteEmitidas(String loteId) {
        return ventaAnimalRepository.findByLoteIdAndEstado(loteId, VentaAnimal.Estado.EMITIDA);
    }

    @Transactional
    public VentaAnimal actualizarVenta(Long id, VentaAnimalDTO dto) {
        VentaAnimal existente = ventaAnimalRepository.findById(id)
                .orElseThrow(() -> new RequestException("venta_animal no encontrada: id=" + id));

        // Calcular ajustes de stock si cambian lote y/o cantidad
        String loteIdAnterior = existente.getLoteId();
        String loteCodigoAnterior = existente.getLoteCodigo();
        int cantidadAnterior = existente.getCantidad() != null ? toCantidadEntera(existente.getCantidad()) : 0;

        String loteIdNuevo = dto.getLoteId() != null ? dto.getLoteId() : loteIdAnterior;
        String loteCodigoNuevo = dto.getLoteCodigo() != null ? dto.getLoteCodigo() : existente.getLoteCodigo();
        Integer cantidadNuevaInt = dto.getCantidad() != null ? toCantidadEntera(dto.getCantidad()) : cantidadAnterior;

        String sexoAnteriorNorm = normalizarSexoVenta(existente.getSexo());
        String sexoNuevoNorm = dto.getSexo() != null ? normalizarSexoVenta(dto.getSexo()) : sexoAnteriorNorm;

        boolean cambioDeLote = (loteIdNuevo != null && !loteIdNuevo.equals(loteIdAnterior)) ||
                               (loteCodigoNuevo != null && loteCodigoAnterior != null && !loteCodigoNuevo.equals(loteCodigoAnterior));

        boolean ajustarPadronAnterior = false;
        boolean ajustarPadronNuevo = false;

        if (existente.getEstado() == VentaAnimal.Estado.EMITIDA) {
            if (cambioDeLote) {
                Lote loteAnterior = resolveLote(loteIdAnterior, loteCodigoAnterior);
                reponerStockYSexo(loteAnterior, cantidadAnterior, sexoAnteriorNorm);
                loteRepository.save(loteAnterior);
                ajustarPadronAnterior = true;

                Lote loteNuevo = resolveLote(loteIdNuevo, loteCodigoNuevo);
                validarVentaChanchosSexo(loteNuevo, cantidadNuevaInt, sexoNuevoNorm);
                aplicarDescuentoVentaEnLote(loteNuevo, cantidadNuevaInt, sexoNuevoNorm);
                loteRepository.save(loteNuevo);
                ajustarPadronNuevo = true;
            } else {
                int diffCantidad = cantidadNuevaInt - cantidadAnterior;
                boolean cambioSexo = sexoNuevoNorm != null && sexoAnteriorNorm != null
                        && !sexoNuevoNorm.equalsIgnoreCase(sexoAnteriorNorm);
                boolean cambioCantidad = diffCantidad != 0;
                if (cambioCantidad || cambioSexo
                        || (dto.getSexo() != null && !java.util.Objects.equals(sexoNuevoNorm, sexoAnteriorNorm))
                        || (sexoAnteriorNorm == null && sexoNuevoNorm != null)) {
                    Lote lote = resolveLote(loteIdAnterior, loteCodigoAnterior);
                    reponerStockYSexo(lote, cantidadAnterior, sexoAnteriorNorm);
                    validarVentaChanchosSexo(lote, cantidadNuevaInt, sexoNuevoNorm);
                    aplicarDescuentoVentaEnLote(lote, cantidadNuevaInt, sexoNuevoNorm);
                    loteRepository.save(lote);
                    ajustarPadronNuevo = true;
                }
            }
        }

        // Actualizar campos de la venta
        if (dto.getFecha() != null) existente.setFecha(dto.getFecha());
        if (dto.getLoteId() != null) existente.setLoteId(loteIdNuevo);
        if (dto.getLoteCodigo() != null) existente.setLoteCodigo(loteCodigoNuevo);
        // Forzar consistencia de especie según el lote destino
        Lote loteDestino = resolveLote(loteIdNuevo, loteCodigoNuevo);
        if (loteDestino.getRace() != null && loteDestino.getRace().getAnimal() != null) {
            existente.setAnimalId(loteDestino.getRace().getAnimal().getId());
            existente.setAnimalName(loteDestino.getRace().getAnimal().getName());
        }
        if (dto.getCantidad() != null) existente.setCantidad(dto.getCantidad());
        if (dto.getPrecioUnit() != null) existente.setPrecioUnit(dto.getPrecioUnit());

        BigDecimal total = dto.getTotal();
        if (total == null && existente.getPrecioUnit() != null && existente.getCantidad() != null) {
            total = existente.getPrecioUnit().multiply(existente.getCantidad());
        }
        if (total != null) existente.setTotal(total);

        if (dto.getObservaciones() != null) existente.setObservaciones(dto.getObservaciones());
        if (esLoteChanchos(loteDestino) && dto.getSexo() != null && !dto.getSexo().isBlank()) {
            existente.setSexo(sexoNuevoNorm);
        }

        VentaAnimal guardada = ventaAnimalRepository.saveAndFlush(existente);
        boolean sexoCambioEnRegistro = !java.util.Objects.equals(sexoAnteriorNorm, sexoNuevoNorm);
        if (ajustarPadronAnterior) {
            pesoCerdoService.reaplicarPadronConVentasEmitidas(loteIdAnterior);
        }
        if (ajustarPadronNuevo || (esLoteChanchos(loteDestino) && sexoCambioEnRegistro && sexoNuevoNorm != null)) {
            pesoCerdoService.reaplicarPadronConVentasEmitidas(loteIdNuevo);
        }
        return guardada;
    }

    @Transactional
    public void eliminarVenta(Long id) {
        VentaAnimal venta = ventaAnimalRepository.findById(id)
                .orElseThrow(() -> new RequestException("venta_animal no encontrada: id=" + id));

        // Si estaba emitida, reponer stock antes de eliminar
        if (venta.getEstado() == VentaAnimal.Estado.EMITIDA) {
            Lote lote = resolveLote(venta.getLoteId(), venta.getLoteCodigo());
            int cant = venta.getCantidad() != null ? toCantidadEntera(venta.getCantidad()) : 0;
            reponerStockYSexo(lote, cant, normalizarSexoVenta(venta.getSexo()));
            loteRepository.save(lote);
            String loteIdRepo = lote.getId();
            ventaAnimalRepository.deleteById(id);
            pesoCerdoService.reaplicarPadronConVentasEmitidas(loteIdRepo);
            return;
        }

        ventaAnimalRepository.deleteById(id);
    }

    @Transactional
    public VentaAnimal anularVenta(Long id) {
        VentaAnimal venta = ventaAnimalRepository.findById(id)
                .orElseThrow(() -> new RequestException("venta_animal no encontrada: id=" + id));

        if (venta.getEstado() == VentaAnimal.Estado.EMITIDA) {
            // Reponer stock
            Lote lote = resolveLote(venta.getLoteId(), venta.getLoteCodigo());
            int cant = venta.getCantidad() != null ? toCantidadEntera(venta.getCantidad()) : 0;
            reponerStockYSexo(lote, cant, normalizarSexoVenta(venta.getSexo()));
            loteRepository.save(lote);
            String loteIdRepo = lote.getId();

            venta.setEstado(VentaAnimal.Estado.ANULADA);
            VentaAnimal guardada = ventaAnimalRepository.saveAndFlush(venta);
            pesoCerdoService.reaplicarPadronConVentasEmitidas(loteIdRepo);
            return guardada;
        }
        return ventaAnimalRepository.saveAndFlush(venta);
    }

    // ===== Helpers =====
    private int toCantidadEntera(BigDecimal cantidad) {
        if (cantidad == null) return 0;
        try {
            return cantidad.intValueExact();
        } catch (ArithmeticException ex) {
            throw new RequestException("La cantidad de animales debe ser un número entero.");
        }
    }

    private Lote resolveLote(String loteId, String loteCodigo) {
        if (loteId != null && !loteId.isBlank()) {
            Optional<Lote> opt = loteRepository.findById(loteId);
            if (opt.isPresent()) return opt.get();
        }
        if (loteCodigo != null && !loteCodigo.isBlank()) {
            return loteRepository.findByCodigo(loteCodigo)
                    .orElseThrow(() -> new RequestException("No existe lote con código: " + loteCodigo));
        }
        throw new RequestException("No se pudo resolver el lote (ID o código no provistos válidamente)");
    }

    private void actualizarFechaCierreLote(Lote lote, int cantidadAnterior) {
        int cantidadActual = lote.getQuantity();
        if (cantidadAnterior > 0 && cantidadActual == 0) {
            lote.setFechaCierre(LocalDateTime.now());
        } else if (cantidadAnterior == 0 && cantidadActual > 0) {
            lote.setFechaCierre(null);
        }
    }

    private void validarVentaChanchosSexo(Lote lote, int cantidad, String sexoNorm) {
        if (!esLoteChanchos(lote)) {
            return;
        }
        if (sexoNorm == null) {
            throw new RequestException("Indique si vende Macho (chancho) o Hembra (chancha) para alinear el padrón de peso.");
        }
        if (lote.getQuantity() < cantidad) {
            throw new RequestException("Stock insuficiente en el lote '" + lote.getCodigo() + "'. Disponible: "
                    + lote.getQuantity() + ", solicitado: " + cantidad);
        }
        if (lote.getMaleCount() != null && lote.getFemaleCount() != null) {
            int dispSexo = "Macho".equals(sexoNorm)
                    ? Math.max(0, lote.getMaleCount())
                    : Math.max(0, lote.getFemaleCount());
            if (cantidad > dispSexo) {
                throw new RequestException("Solo hay " + dispSexo + " " + (dispSexo == 1 ? "animal" : "animales")
                        + " disponibles de sexo " + sexoNorm + " en el lote '" + lote.getCodigo() + "'.");
            }
        }
    }

    private void reponerStockYSexo(Lote lote, int cantidad, String sexoNorm) {
        if (cantidad <= 0) {
            return;
        }
        int qtyAnterior = lote.getQuantity();
        lote.setQuantity(qtyAnterior + cantidad);
        reponerConteoSexoLote(lote, cantidad, sexoNorm);
        actualizarFechaCierreLote(lote, qtyAnterior);
    }

    private void aplicarDescuentoVentaEnLote(Lote lote, int cantidad, String sexoNorm) {
        if (lote.getQuantity() < cantidad) {
            throw new RequestException("Stock insuficiente en el lote '" + lote.getCodigo() + "'. Disponible: "
                    + lote.getQuantity() + ", solicitado: " + cantidad);
        }
        int qtyAnterior = lote.getQuantity();
        lote.setQuantity(qtyAnterior - cantidad);
        ajustarConteoSexoLote(lote, cantidad, sexoNorm);
        actualizarFechaCierreLote(lote, qtyAnterior);
    }

    private void reponerConteoSexoLote(Lote lote, int cantidad, String sexoNorm) {
        if (sexoNorm == null || cantidad <= 0) {
            return;
        }
        if ("Macho".equals(sexoNorm) && lote.getMaleCount() != null) {
            lote.setMaleCount(lote.getMaleCount() + cantidad);
        } else if ("Hembra".equals(sexoNorm) && lote.getFemaleCount() != null) {
            lote.setFemaleCount(lote.getFemaleCount() + cantidad);
        }
    }

    private void ajustarConteoSexoLote(Lote lote, int cantidad, String sexoNorm) {
        if (sexoNorm == null || cantidad <= 0) {
            return;
        }
        if ("Macho".equals(sexoNorm) && lote.getMaleCount() != null) {
            lote.setMaleCount(Math.max(0, lote.getMaleCount() - cantidad));
        } else if ("Hembra".equals(sexoNorm) && lote.getFemaleCount() != null) {
            lote.setFemaleCount(Math.max(0, lote.getFemaleCount() - cantidad));
        }
    }

    private boolean esLoteChanchos(Lote lote) {
        if (lote.getRace() == null || lote.getRace().getAnimal() == null) {
            return false;
        }
        Long animalId = lote.getRace().getAnimal().getId();
        if (animalId != null && animalId == 2L) {
            return true;
        }
        String nombre = lote.getRace().getAnimal().getName();
        if (nombre == null) {
            return false;
        }
        String n = nombre.toLowerCase();
        return n.contains("chancho") || n.contains("cerdo") || n.contains("puerco");
    }

    private String normalizarSexoVenta(String sexo) {
        if (sexo == null || sexo.isBlank()) {
            return null;
        }
        String v = sexo.trim();
        if (v.equalsIgnoreCase("Macho") || v.equalsIgnoreCase("Chancho")) {
            return "Macho";
        }
        if (v.equalsIgnoreCase("Hembra") || v.equalsIgnoreCase("Chancha")) {
            return "Hembra";
        }
        return null;
    }
}
