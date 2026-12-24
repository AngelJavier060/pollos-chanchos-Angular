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
import com.wil.avicola_backend.repository.CerdoAreteRepository;
import com.wil.avicola_backend.repository.ControlPesoCerdoRepository;
import com.wil.avicola_backend.repository.LoteRepository;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class PesoCerdoService {

    public static final double FACTOR = 69.3;

    private final CerdoAreteRepository cerdoRepository;
    private final ControlPesoCerdoRepository controlRepository;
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

    public List<Map<String, Object>> listarCerdos() {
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
            codigo = siguienteCodigo(lote);
        }
        if (cerdoRepository.existsByCodigo(codigo)) {
            throw new IllegalArgumentException("Ya existe un cerdo con el arete " + codigo + ".");
        }

        CerdoArete cerdo = CerdoArete.builder()
            .codigo(codigo)
            .loteId(lote.getId())
            .numeroEnLote((int) cerdoRepository.countByLoteId(lote.getId()) + 1)
            .sexo(normalizarSexo(request.getSexo()))
            .estado(normalizarEstado(request.getEstado()))
            .pesoMetaKg(request.getPesoMetaKg() == null || request.getPesoMetaKg() <= 0 ? 100.0 : request.getPesoMetaKg())
            .build();

        CerdoArete guardado = cerdoRepository.save(cerdo);
        return toCerdoDto(guardado, List.of(), true);
    }

    @Transactional
    public Map<String, Object> actualizarCerdo(Long id, CerdoAreteRequestDto request) {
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
        if (request.getSexo() != null) {
            cerdo.setSexo(normalizarSexo(request.getSexo()));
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
    public Map<String, Object> generarFichasDeLote(String loteId) {
        Lote lote = obtenerLoteChanchos(loteId);
        if (lote.getQuantity() <= 0) {
            throw new IllegalArgumentException("El lote ya está cerrado o vendido. No se pueden crear aretes.");
        }
        int objetivo = cantidadObjetivo(lote);
        List<CerdoArete> existentes = cerdoRepository.findByLoteIdOrderByNumeroEnLoteAsc(loteId);
        int creados = 0;

        for (int numero = 1; numero <= objetivo; numero++) {
            final int numeroActual = numero;
            boolean yaExiste = existentes.stream().anyMatch(cerdo -> numeroActual == cerdo.getNumeroEnLote());
            if (yaExiste) {
                continue;
            }
            String codigo = codigoParaNumero(lote, numeroActual);
            while (cerdoRepository.existsByCodigo(codigo)) {
                codigo = codigo + "-" + numeroActual;
            }
            CerdoArete cerdo = CerdoArete.builder()
                .codigo(codigo)
                .loteId(lote.getId())
                .numeroEnLote(numeroActual)
                .sexo(sexoParaNumero(lote, numeroActual))
                .estado(numeroActual <= lote.getQuantity() ? "Activo" : "Vendido")
                .pesoMetaKg(100.0)
                .build();
            cerdoRepository.save(cerdo);
            creados++;
        }

        Map<String, Object> result = new HashMap<>();
        result.put("loteId", lote.getId());
        result.put("creados", creados);
        result.put("totalFichas", cerdoRepository.countByLoteId(lote.getId()));
        result.put("cerdos", listarCerdos().stream()
            .filter(item -> lote.getId().equals(item.get("loteId")))
            .collect(Collectors.toList()));
        return result;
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

    private String siguienteCodigo(Lote lote) {
        int siguiente = (int) cerdoRepository.countByLoteId(lote.getId()) + 1;
        String codigo = codigoParaNumero(lote, siguiente);
        while (cerdoRepository.existsByCodigo(codigo)) {
            siguiente++;
            codigo = codigoParaNumero(lote, siguiente);
        }
        return codigo;
    }

    private String codigoParaNumero(Lote lote, int numero) {
        return etiquetaLoteCodigo(lote) + "-" + String.format("%02d", numero);
    }

    /** Etiqueta legible tipo Lote004 (no el código interno 03004). */
    private String etiquetaLoteCodigo(Lote lote) {
        String raw = lote.getCodigo() == null ? "" : lote.getCodigo().trim();
        String digits = raw.replaceAll("\\D", "");
        if (!digits.isBlank()) {
            String tail = digits.length() > 3 ? digits.substring(digits.length() - 3) : digits;
            try {
                int n = Integer.parseInt(tail);
                return "Lote" + String.format("%03d", n);
            } catch (NumberFormatException ignored) {
                // fallback abajo
            }
        }
        if (lote.getName() != null && !lote.getName().isBlank()) {
            return lote.getName().trim().replaceAll("\\s+", "");
        }
        return "Lote";
    }

    private String sexoParaNumero(Lote lote, int numero) {
        int machos = lote.getMaleCount() == null ? 0 : lote.getMaleCount();
        if (machos > 0 && numero <= machos) {
            return "Macho";
        }
        int hembras = lote.getFemaleCount() == null ? 0 : lote.getFemaleCount();
        if (hembras > 0 && numero <= machos + hembras) {
            return "Hembra";
        }
        return "Sin especificar";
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

    private String normalizarSexo(String sexo) {
        if (sexo == null || sexo.isBlank()) {
            return "Sin especificar";
        }
        return sexo.trim();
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
