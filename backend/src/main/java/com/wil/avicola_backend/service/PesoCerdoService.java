package com.wil.avicola_backend.service;

import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.wil.avicola_backend.dto.CerdoAreteRequestDto;
import com.wil.avicola_backend.dto.ControlPesoCerdoRequestDto;
import com.wil.avicola_backend.model.CerdoArete;
import com.wil.avicola_backend.model.ControlPesoCerdo;
import com.wil.avicola_backend.model.Lote;
import com.wil.avicola_backend.model.VentaAnimal;
import com.wil.avicola_backend.repository.CerdoAreteRepository;
import com.wil.avicola_backend.repository.ControlPesoCerdoRepository;
import com.wil.avicola_backend.repository.LoteRepository;
import com.wil.avicola_backend.repository.VentaAnimalRepository;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class PesoCerdoService {

    public static final double FACTOR = 69.3;

    private final CerdoAreteRepository cerdoRepository;
    private final ControlPesoCerdoRepository controlRepository;
    private final VentaAnimalRepository ventaAnimalRepository;
    private final LoteRepository loteRepository;

    public List<Map<String, Object>> listarLotes() {
        List<Lote> lotes = new ArrayList<>();
        loteRepository.findAll().forEach(lotes::add);
        return lotes.stream()
            .filter(this::esLoteChanchosActivo)
            .sorted(Comparator.comparing(lote -> lote.getCodigo() == null ? "" : lote.getCodigo()))
            .map(this::toLoteResumen)
            .collect(Collectors.toList());
    }

    @Transactional
    public List<Map<String, Object>> listarCerdos() {
        sincronizarPadronesConStockLotes();
        Set<String> lotesActivos = idsLotesChanchosActivos();
        List<CerdoArete> cerdos = cerdoRepository.findAllByOrderByCodigoAsc();
        Map<Long, List<ControlPesoCerdo>> controlesPorCerdo = cargarControles(cerdos);
        return cerdos.stream()
            .filter(cerdo -> lotesActivos.contains(cerdo.getLoteId()))
            .map(cerdo -> toCerdoDto(cerdo, controlesPorCerdo.getOrDefault(cerdo.getId(), List.of()), false))
            .collect(Collectors.toList());
    }

    public Map<String, Object> obtenerCerdo(Long id) {
        CerdoArete cerdo = cerdoRepository.findById(id)
            .orElseThrow(() -> new IllegalArgumentException("No se encontró el cerdo."));
        List<ControlPesoCerdo> controles = controlRepository.findByCerdoIdOrderByFechaAscIdAsc(id);
        return toCerdoDto(cerdo, controles, true);
    }

    @Transactional
    public Map<String, Object> crearCerdo(CerdoAreteRequestDto request) {
        Lote lote = obtenerLoteChanchos(request.getLoteId());
        String codigo = normalizarCodigo(request.getCodigo());
        if (codigo.isBlank()) {
            throw new IllegalArgumentException("Indique el arete o la identificación del animal.");
        }
        if (cerdoRepository.existsByCodigo(codigo)) {
            throw new IllegalArgumentException("Ya existe un cerdo con el arete " + codigo + ".");
        }
        int objetivo = cantidadObjetivo(lote);
        long enPadron = cerdoRepository.countByLoteId(lote.getId());
        if (objetivo > 0 && enPadron >= objetivo) {
            throw new IllegalArgumentException(
                "El lote ya tiene " + objetivo + " animales en el padrón de peso. Revise identificaciones duplicadas.");
        }

        String sexo = normalizarSexo(request.getSexo());
        validarSexoEnLote(lote, sexo, null);

        CerdoArete cerdo = CerdoArete.builder()
            .codigo(codigo)
            .loteId(lote.getId())
            .numeroEnLote((int) enPadron + 1)
            .sexo(sexo)
            .estado(normalizarEstado(request.getEstado()))
            .pesoMetaKg(request.getPesoMetaKg() == null || request.getPesoMetaKg() <= 0 ? 100.0 : request.getPesoMetaKg())
            .build();

        CerdoArete guardado = cerdoRepository.save(cerdo);
        return toCerdoDto(guardado, List.of(), true);
    }

    @Transactional
    public Map<String, Object> actualizarCerdo(Long id, CerdoAreteRequestDto request) {
        if (request != null && Boolean.TRUE.equals(request.getEliminar())) {
            eliminarCerdo(id);
            Map<String, Object> result = new HashMap<>();
            result.put("id", id);
            result.put("eliminado", true);
            return result;
        }

        CerdoArete cerdo = cerdoRepository.findById(id)
            .orElseThrow(() -> new IllegalArgumentException("No se encontró el cerdo."));

        if (request.getCodigo() != null && !request.getCodigo().isBlank()) {
            String codigo = normalizarCodigo(request.getCodigo());
            cerdoRepository.findByCodigo(codigo).ifPresent(existente -> {
                if (!existente.getId().equals(id)) {
                    throw new IllegalArgumentException("Ya existe un cerdo con el arete " + codigo + ".");
                }
            });
            cerdo.setCodigo(codigo);
        }
        if (request.getSexo() != null && !request.getSexo().isBlank()) {
            String sexo = normalizarSexo(request.getSexo());
            String sexoAnterior = normalizarSexo(cerdo.getSexo());
            // Cambiar arete/código u otros datos sin cambiar sexo no debe bloquearse por cupos llenos.
            if (!sexo.equalsIgnoreCase(sexoAnterior)) {
                Lote lote = obtenerLoteChanchos(cerdo.getLoteId());
                validarSexoEnLote(lote, sexo, id);
            }
            cerdo.setSexo(sexo);
        }
        if (request.getEstado() != null) {
            cerdo.setEstado(normalizarEstado(request.getEstado()));
        }
        if (request.getPesoMetaKg() != null && request.getPesoMetaKg() > 0) {
            cerdo.setPesoMetaKg(request.getPesoMetaKg());
        }

        CerdoArete guardado = cerdoRepository.save(cerdo);
        return toCerdoDto(guardado, controlRepository.findByCerdoIdOrderByFechaAscIdAsc(id), true);
    }

    @Transactional
    public void eliminarCerdo(Long id) {
        CerdoArete cerdo = cerdoRepository.findById(id)
            .orElseThrow(() -> new IllegalArgumentException("No se encontró el animal en el padrón."));
        controlRepository.deleteByCerdoId(cerdo.getId());
        cerdoRepository.delete(cerdo);
    }

    @Transactional
    public Map<String, Object> generarFichasDeLote(String loteId) {
        obtenerLoteChanchos(loteId);
        throw new IllegalArgumentException(
            "Ya no se generan códigos automáticos. Use «Registrar identificación» con el arete o código interno de cada animal.");
    }

    @Transactional
    public Map<String, Object> agregarControl(Long cerdoId, ControlPesoCerdoRequestDto request) {
        CerdoArete cerdo = cerdoRepository.findById(cerdoId)
            .orElseThrow(() -> new IllegalArgumentException("No se encontró el cerdo."));
        boolean soloPerimetro = request.getFormula() != null && request.getFormula().equalsIgnoreCase("girth");
        if (request.getPerimetroCm() == null || request.getPerimetroCm() <= 0) {
            throw new IllegalArgumentException("El perímetro debe ser mayor a 0.");
        }
        if (!soloPerimetro && (request.getLargoCm() == null || request.getLargoCm() <= 0)) {
            throw new IllegalArgumentException("El perímetro y el largo deben ser mayores a 0.");
        }

        double largoCm = request.getLargoCm() == null ? 0.0 : request.getLargoCm();
        double factor = request.getFactor() == null || request.getFactor() <= 0 ? FACTOR : request.getFactor();

        ControlPesoCerdo control = ControlPesoCerdo.builder()
            .cerdoId(cerdo.getId())
            .fecha(request.getFecha() == null ? LocalDate.now() : request.getFecha())
            .perimetroCm(request.getPerimetroCm())
            .largoCm(largoCm)
            .pesoKg(calcularPeso(request.getPerimetroCm(), largoCm, factor, request.getFormula()))
            .observaciones(request.getObservaciones() == null || request.getObservaciones().isBlank()
                ? "Control mensual"
                : request.getObservaciones().trim())
            .build();
        controlRepository.save(control);
        return obtenerCerdo(cerdoId);
    }

    @Transactional
    public Map<String, Object> actualizarControl(Long cerdoId, Long controlId, ControlPesoCerdoRequestDto request) {
        CerdoArete cerdo = cerdoRepository.findById(cerdoId)
            .orElseThrow(() -> new IllegalArgumentException("No se encontró el cerdo."));
        ControlPesoCerdo control = controlRepository.findById(controlId)
            .orElseThrow(() -> new IllegalArgumentException("No se encontró el registro de peso."));
        if (!cerdo.getId().equals(control.getCerdoId())) {
            throw new IllegalArgumentException("El control no pertenece a este animal.");
        }
        aplicarDatosControl(control, request);
        controlRepository.save(control);
        return obtenerCerdo(cerdo.getId());
    }

    @Transactional
    public Map<String, Object> eliminarControl(Long cerdoId, Long controlId) {
        CerdoArete cerdo = cerdoRepository.findById(cerdoId)
            .orElseThrow(() -> new IllegalArgumentException("No se encontró el cerdo."));
        ControlPesoCerdo control = controlRepository.findById(controlId)
            .orElseThrow(() -> new IllegalArgumentException("No se encontró el registro de peso."));
        if (!cerdo.getId().equals(control.getCerdoId())) {
            throw new IllegalArgumentException("El control no pertenece a este animal.");
        }
        controlRepository.delete(control);
        return obtenerCerdo(cerdo.getId());
    }

    private void aplicarDatosControl(ControlPesoCerdo control, ControlPesoCerdoRequestDto request) {
        boolean soloPerimetro = request.getFormula() != null && request.getFormula().equalsIgnoreCase("girth");
        if (request.getPerimetroCm() == null || request.getPerimetroCm() <= 0) {
            throw new IllegalArgumentException("El perímetro debe ser mayor a 0.");
        }
        if (!soloPerimetro && (request.getLargoCm() == null || request.getLargoCm() <= 0)) {
            throw new IllegalArgumentException("El perímetro y el largo deben ser mayores a 0.");
        }
        double largoCm = request.getLargoCm() == null ? 0.0 : request.getLargoCm();
        double factor = request.getFactor() == null || request.getFactor() <= 0 ? FACTOR : request.getFactor();
        if (request.getFecha() != null) {
            control.setFecha(request.getFecha());
        }
        control.setPerimetroCm(request.getPerimetroCm());
        control.setLargoCm(largoCm);
        control.setPesoKg(calcularPeso(request.getPerimetroCm(), largoCm, factor, request.getFormula()));
        if (request.getObservaciones() != null) {
            String obs = request.getObservaciones().isBlank() ? "Control mensual" : request.getObservaciones().trim();
            control.setObservaciones(obs);
        }
    }

    public static double calcularPeso(double perimetroCm, double largoCm) {
        return calcularPeso(perimetroCm, largoCm, FACTOR, "both");
    }

    public static double calcularPeso(double perimetroCm, double largoCm, double factor, String formula) {
        double ptMetros = perimetroCm / 100.0;
        if (formula != null && formula.equalsIgnoreCase("girth")) {
            return Math.round(73.0 * Math.pow(ptMetros, 3) * 10.0) / 10.0;
        }
        double largoMetros = largoCm / 100.0;
        double factorUsado = factor > 0 ? factor : FACTOR;
        return Math.round(ptMetros * ptMetros * largoMetros * factorUsado * 10.0) / 10.0;
    }

    private Map<Long, List<ControlPesoCerdo>> cargarControles(List<CerdoArete> cerdos) {
        if (cerdos.isEmpty()) {
            return Map.of();
        }
        List<Long> ids = cerdos.stream().map(CerdoArete::getId).collect(Collectors.toList());
        return controlRepository.findByCerdoIdInOrderByFechaAscIdAsc(ids).stream()
            .collect(Collectors.groupingBy(ControlPesoCerdo::getCerdoId));
    }

    private Map<String, Object> toLoteResumen(Lote lote) {
        Map<String, Object> dto = new HashMap<>();
        dto.put("id", lote.getId());
        dto.put("codigo", lote.getCodigo());
        dto.put("name", lote.getName());
        dto.put("quantity", lote.getQuantity());
        dto.put("quantityOriginal", lote.getQuantityOriginal());
        dto.put("birthdate", formatBirthdate(lote));
        dto.put("cost", lote.getCost());
        dto.put("maleCount", lote.getMaleCount());
        dto.put("femaleCount", lote.getFemaleCount());
        dto.put("raza", lote.getRace() != null ? lote.getRace().getName() : "Sin raza");
        dto.put("fichasCreadas", cerdoRepository.countByLoteId(lote.getId()));
        dto.put("fichasObjetivo", cantidadObjetivo(lote));
        dto.put("padronMachos", contarSexoEnLote(lote.getId(), "Macho", null));
        dto.put("padronHembras", contarSexoEnLote(lote.getId(), "Hembra", null));
        return dto;
    }

    private Map<String, Object> toCerdoDto(CerdoArete cerdo, List<ControlPesoCerdo> controles, boolean incluirControles) {
        Lote lote = loteRepository.findById(cerdo.getLoteId()).orElse(null);
        Map<String, Object> dto = new HashMap<>();
        dto.put("id", cerdo.getId());
        dto.put("codigo", cerdo.getCodigo());
        dto.put("loteId", cerdo.getLoteId());
        dto.put("numeroEnLote", cerdo.getNumeroEnLote());
        dto.put("sexo", cerdo.getSexo());
        dto.put("estado", cerdo.getEstado());
        dto.put("pesoMetaKg", cerdo.getPesoMetaKg() == null ? 100.0 : cerdo.getPesoMetaKg());
        dto.put("loteCodigo", lote != null ? lote.getCodigo() : null);
        dto.put("loteNombre", lote != null ? lote.getName() : null);
        dto.put("raza", lote != null && lote.getRace() != null ? lote.getRace().getName() : "Sin raza");
        dto.put("birthdate", lote != null ? formatBirthdate(lote) : null);
        dto.put("costoLote", lote != null ? lote.getCost() : 0);
        dto.put("cantidadLote", lote != null ? cantidadObjetivo(lote) : 0);

        ControlPesoCerdo ultimo = controles.isEmpty() ? null : controles.get(controles.size() - 1);
        ControlPesoCerdo previo = controles.size() > 1 ? controles.get(controles.size() - 2) : null;
        dto.put("ultimoPeso", ultimo != null ? ultimo.getPesoKg() : null);
        dto.put("ultimoPt", ultimo != null ? ultimo.getPerimetroCm() : null);
        dto.put("ultimoLargo", ultimo != null ? ultimo.getLargoCm() : null);
        dto.put("ultimaFecha", ultimo != null ? ultimo.getFecha().toString() : null);
        dto.put("gananciaDiaria", calcularGanancia(previo, ultimo));
        dto.put("alerta", "Activo".equals(cerdo.getEstado()) && calcularGanancia(previo, ultimo) != null
            && calcularGanancia(previo, ultimo) < 0.45);

        if (incluirControles) {
            dto.put("controles", controles.stream().map(this::toControlDto).collect(Collectors.toList()));
        }
        return dto;
    }

    private Map<String, Object> toControlDto(ControlPesoCerdo control) {
        Map<String, Object> dto = new HashMap<>();
        dto.put("id", control.getId());
        dto.put("fecha", control.getFecha().toString());
        dto.put("perimetroCm", control.getPerimetroCm());
        dto.put("largoCm", control.getLargoCm());
        dto.put("pesoKg", control.getPesoKg());
        dto.put("observaciones", control.getObservaciones());
        return dto;
    }

    private Double calcularGanancia(ControlPesoCerdo previo, ControlPesoCerdo ultimo) {
        if (previo == null || ultimo == null) {
            return null;
        }
        long dias = Math.max(1, ChronoUnit.DAYS.between(previo.getFecha(), ultimo.getFecha()));
        return Math.round(((ultimo.getPesoKg() - previo.getPesoKg()) / dias) * 100.0) / 100.0;
    }

    private Lote obtenerLoteChanchos(String loteId) {
        if (loteId == null || loteId.isBlank()) {
            throw new IllegalArgumentException("Seleccione un lote.");
        }
        Lote lote = loteRepository.findById(loteId)
            .orElseThrow(() -> new IllegalArgumentException("No se encontró el lote."));
        if (!esLoteChanchos(lote)) {
            throw new IllegalArgumentException("El lote no corresponde a chanchos.");
        }
        return lote;
    }

    private boolean esLoteChanchos(Lote lote) {
        if (lote.getRace() == null || lote.getRace().getAnimal() == null) {
            return false;
        }
        String nombre = lote.getRace().getAnimal().getName();
        Long animalId = lote.getRace().getAnimal().getId();
        if (animalId != null && animalId == 2L) {
            return true;
        }
        if (nombre == null) {
            return false;
        }
        String n = nombre.toLowerCase();
        return n.contains("chancho") || n.contains("cerdo") || n.contains("porc");
    }

    private boolean esLoteChanchosActivo(Lote lote) {
        return esLoteChanchos(lote) && lote.getQuantity() > 0;
    }

    /**
     * Alinea el padrón de peso con ventas del lote: si el stock bajó, marca cerdos como Vendido;
     * si el lote quedó en 0, marca todos (salvo Muerto). No muestra en API lotes cerrados.
     */
    public void sincronizarPadronesConStockLotes() {
        List<Lote> lotes = new ArrayList<>();
        loteRepository.findAll().forEach(lotes::add);
        lotes.stream().filter(this::esLoteChanchos).forEach(l -> alinearPadronConStockLote(l.getId()));
    }

    /** Recalcula padrón del lote según todas las ventas emitidas (útil al editar ventas). */
    public void reaplicarPadronConVentasEmitidas(String loteId) {
        Lote lote = loteRepository.findById(loteId).orElse(null);
        if (lote == null || !esLoteChanchos(lote)) {
            return;
        }
        for (CerdoArete c : cerdoRepository.findByLoteIdOrderByNumeroEnLoteAsc(loteId)) {
            if (!"Muerto".equalsIgnoreCase(c.getEstado())) {
                c.setEstado("Activo");
                cerdoRepository.save(c);
            }
        }
        List<VentaAnimal> ventas = ventaAnimalRepository.findByLoteIdAndEstado(loteId, VentaAnimal.Estado.EMITIDA);
        ventas.sort(Comparator.comparing(VentaAnimal::getId, Comparator.nullsLast(Comparator.naturalOrder())));
        for (VentaAnimal v : ventas) {
            int cant = 0;
            if (v.getCantidad() != null) {
                try {
                    cant = v.getCantidad().intValueExact();
                } catch (ArithmeticException ignored) {
                    cant = v.getCantidad().intValue();
                }
            }
            marcarVendidosPorVenta(loteId, cant, v.getSexo());
        }
        alinearPadronConStockLote(loteId);
    }

    /** Marca como vendidos en el padrón de peso según sexo indicado en la venta. */
    public void marcarVendidosPorVenta(String loteId, int cantidad, String sexoVenta) {
        if (cantidad <= 0) {
            return;
        }
        Lote lote = loteRepository.findById(loteId).orElse(null);
        if (lote == null || !esLoteChanchos(lote)) {
            return;
        }
        String sexo = normalizarSexoVenta(sexoVenta);
        List<CerdoArete> activos = cerdoRepository.findByLoteIdOrderByNumeroEnLoteAsc(loteId).stream()
            .filter(c -> "Activo".equalsIgnoreCase(c.getEstado()))
            .collect(Collectors.toCollection(ArrayList::new));
        if (sexo != null) {
            activos = activos.stream()
                .filter(c -> sexo.equalsIgnoreCase(c.getSexo()))
                .collect(Collectors.toCollection(ArrayList::new));
        }
        int n = Math.min(cantidad, activos.size());
        for (int i = 0; i < n; i++) {
            CerdoArete cerdo = activos.get(i);
            cerdo.setEstado("Vendido");
            cerdoRepository.save(cerdo);
        }
    }

    public void alinearPadronConStockLote(String loteId) {
        Lote lote = loteRepository.findById(loteId).orElse(null);
        if (lote == null || !esLoteChanchos(lote)) {
            return;
        }
        List<CerdoArete> delLote = new ArrayList<>(cerdoRepository.findByLoteIdOrderByNumeroEnLoteAsc(loteId));
        if (delLote.isEmpty()) {
            return;
        }
        int stock = Math.max(lote.getQuantity(), 0);
        if (stock <= 0) {
            for (CerdoArete cerdo : delLote) {
                if (!"Muerto".equalsIgnoreCase(cerdo.getEstado())) {
                    cerdo.setEstado("Vendido");
                    cerdoRepository.save(cerdo);
                }
            }
            return;
        }
        List<CerdoArete> activos = delLote.stream()
            .filter(c -> "Activo".equalsIgnoreCase(c.getEstado()))
            .collect(Collectors.toCollection(ArrayList::new));
        while (activos.size() > stock) {
            CerdoArete cerdo = activos.remove(activos.size() - 1);
            cerdo.setEstado("Vendido");
            cerdoRepository.save(cerdo);
        }
        List<CerdoArete> vendidos = delLote.stream()
            .filter(c -> "Vendido".equalsIgnoreCase(c.getEstado()))
            .collect(Collectors.toCollection(ArrayList::new));
        while (activos.size() < stock && !vendidos.isEmpty()) {
            CerdoArete cerdo = vendidos.remove(0);
            cerdo.setEstado("Activo");
            cerdoRepository.save(cerdo);
            activos.add(cerdo);
        }
    }

    private Set<String> idsLotesChanchosActivos() {
        List<Lote> lotes = new ArrayList<>();
        loteRepository.findAll().forEach(lotes::add);
        return lotes.stream()
            .filter(this::esLoteChanchosActivo)
            .map(Lote::getId)
            .collect(Collectors.toSet());
    }

    private int cantidadObjetivo(Lote lote) {
        if (lote.getQuantityOriginal() != null && lote.getQuantityOriginal() > 0) {
            return lote.getQuantityOriginal();
        }
        return Math.max(lote.getQuantity(), 0);
    }

    private String formatBirthdate(Lote lote) {
        if (lote.getBirthdate() == null) {
            return null;
        }
        if (lote.getBirthdate() instanceof java.sql.Date sqlDate) {
            return sqlDate.toLocalDate().toString();
        }
        return lote.getBirthdate().toInstant().atZone(ZoneId.systemDefault()).toLocalDate().toString();
    }

    private String normalizarCodigo(String codigo) {
        return codigo == null ? "" : codigo.trim().toUpperCase();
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

    private long contarSexoEnLote(String loteId, String sexo, Long excluirCerdoId) {
        return cerdoRepository.findByLoteIdOrderByNumeroEnLoteAsc(loteId).stream()
            .filter(c -> !"Vendido".equalsIgnoreCase(c.getEstado()) && !"Muerto".equalsIgnoreCase(c.getEstado()))
            .filter(c -> sexo.equalsIgnoreCase(c.getSexo()))
            .filter(c -> excluirCerdoId == null || !excluirCerdoId.equals(c.getId()))
            .count();
    }

    private void validarSexoEnLote(Lote lote, String sexo, Long excluirCerdoId) {
        int cupoMachos = lote.getMaleCount() == null ? 0 : lote.getMaleCount();
        int cupoHembras = lote.getFemaleCount() == null ? 0 : lote.getFemaleCount();
        boolean loteConSexo = cupoMachos + cupoHembras > 0;

        if (loteConSexo && "Sin especificar".equalsIgnoreCase(sexo)) {
            throw new IllegalArgumentException("Seleccione Macho o Hembra según el inventario del lote.");
        }
        if ("Macho".equalsIgnoreCase(sexo)) {
            long ya = contarSexoEnLote(lote.getId(), "Macho", excluirCerdoId);
            if (cupoMachos > 0 && ya >= cupoMachos) {
                throw new IllegalArgumentException(
                    "En el padrón ya hay " + ya + " machos registrados de " + cupoMachos + " del lote.");
            }
        } else if ("Hembra".equalsIgnoreCase(sexo)) {
            long ya = contarSexoEnLote(lote.getId(), "Hembra", excluirCerdoId);
            if (cupoHembras > 0 && ya >= cupoHembras) {
                throw new IllegalArgumentException(
                    "En el padrón ya hay " + ya + " hembras registradas de " + cupoHembras + " del lote.");
            }
        }
    }

    private String normalizarSexo(String sexo) {
        if (sexo == null || sexo.isBlank()) {
            return "Sin especificar";
        }
        String valor = sexo.trim();
        if (valor.equalsIgnoreCase("Macho")) {
            return "Macho";
        }
        if (valor.equalsIgnoreCase("Hembra")) {
            return "Hembra";
        }
        return "Sin especificar";
    }

    private String normalizarEstado(String estado) {
        if (estado == null || estado.isBlank()) {
            return "Activo";
        }
        String valor = estado.trim();
        if (valor.equalsIgnoreCase("Vendido") || valor.equalsIgnoreCase("Muerto") || valor.equalsIgnoreCase("Activo")) {
            return valor.substring(0, 1).toUpperCase() + valor.substring(1).toLowerCase();
        }
        return "Activo";
    }
}
