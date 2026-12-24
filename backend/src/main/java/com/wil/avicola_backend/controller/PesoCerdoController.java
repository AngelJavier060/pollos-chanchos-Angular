package com.wil.avicola_backend.controller;

import java.util.HashMap;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.wil.avicola_backend.dto.CerdoAreteRequestDto;
import com.wil.avicola_backend.dto.ControlPesoCerdoRequestDto;
import com.wil.avicola_backend.service.PesoCerdoService;

import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/peso-cerdos")
@RequiredArgsConstructor
public class PesoCerdoController {

    private final PesoCerdoService pesoCerdoService;

    @GetMapping("/lotes")
    public ResponseEntity<Map<String, Object>> listarLotes() {
        return ok(pesoCerdoService.listarLotes());
    }

    @GetMapping
    public ResponseEntity<Map<String, Object>> listarCerdos() {
        return ok(pesoCerdoService.listarCerdos());
    }

    @GetMapping("/{id}")
    public ResponseEntity<Map<String, Object>> obtenerCerdo(@PathVariable Long id) {
        try {
            return ok(pesoCerdoService.obtenerCerdo(id));
        } catch (IllegalArgumentException e) {
            return error(e.getMessage(), HttpStatus.NOT_FOUND);
        }
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> crearCerdo(@RequestBody CerdoAreteRequestDto request) {
        try {
            return ok(pesoCerdoService.crearCerdo(request));
        } catch (IllegalArgumentException e) {
            return error(e.getMessage(), HttpStatus.BAD_REQUEST);
        }
    }

    /** Ruta fija (sin {id} en el path) para evitar 404 con backends o proxies antiguos. */
    @PostMapping("/eliminar")
    public ResponseEntity<Map<String, Object>> eliminarCerdoPorId(@RequestBody Map<String, Object> body) {
        Object rawId = body != null ? body.get("id") : null;
        if (rawId == null) {
            return error("Indique el id del animal a eliminar.", HttpStatus.BAD_REQUEST);
        }
        try {
            Long id = Long.valueOf(String.valueOf(rawId));
            return eliminarCerdoInterno(id);
        } catch (NumberFormatException e) {
            return error("Id de animal inválido.", HttpStatus.BAD_REQUEST);
        }
    }

    @PutMapping("/{id}")
    public ResponseEntity<Map<String, Object>> actualizarCerdo(@PathVariable Long id, @RequestBody CerdoAreteRequestDto request) {
        try {
            return ok(pesoCerdoService.actualizarCerdo(id, request));
        } catch (IllegalArgumentException e) {
            return error(e.getMessage(), HttpStatus.BAD_REQUEST);
        }
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Map<String, Object>> eliminarCerdo(@PathVariable Long id) {
        return eliminarCerdoInterno(id);
    }

    /** Misma operación que DELETE; útil si el proxy o un JAR antiguo no expone DELETE. */
    @PostMapping("/{id}/eliminar")
    public ResponseEntity<Map<String, Object>> eliminarCerdoPost(@PathVariable Long id) {
        return eliminarCerdoInterno(id);
    }

    private ResponseEntity<Map<String, Object>> eliminarCerdoInterno(Long id) {
        try {
            pesoCerdoService.eliminarCerdo(id);
            Map<String, Object> data = new HashMap<>();
            data.put("id", id);
            return ok(data);
        } catch (IllegalArgumentException e) {
            return error(e.getMessage(), HttpStatus.NOT_FOUND);
        }
    }

    @PostMapping("/generar-lote/{loteId}")
    public ResponseEntity<Map<String, Object>> generarFichas(@PathVariable String loteId) {
        try {
            return ok(pesoCerdoService.generarFichasDeLote(loteId));
        } catch (IllegalArgumentException e) {
            return error(e.getMessage(), HttpStatus.BAD_REQUEST);
        }
    }

    @PostMapping("/{id}/controles")
    public ResponseEntity<Map<String, Object>> agregarControl(@PathVariable Long id, @RequestBody ControlPesoCerdoRequestDto request) {
        try {
            return ok(pesoCerdoService.agregarControl(id, request));
        } catch (IllegalArgumentException e) {
            return error(e.getMessage(), HttpStatus.BAD_REQUEST);
        }
    }

    @PutMapping("/{cerdoId}/controles/{controlId}")
    public ResponseEntity<Map<String, Object>> actualizarControl(
            @PathVariable Long cerdoId,
            @PathVariable Long controlId,
            @RequestBody ControlPesoCerdoRequestDto request) {
        try {
            return ok(pesoCerdoService.actualizarControl(cerdoId, controlId, request));
        } catch (IllegalArgumentException e) {
            return error(e.getMessage(), HttpStatus.BAD_REQUEST);
        }
    }

    @DeleteMapping("/{cerdoId}/controles/{controlId}")
    public ResponseEntity<Map<String, Object>> eliminarControl(
            @PathVariable Long cerdoId,
            @PathVariable Long controlId) {
        return eliminarControlInterno(cerdoId, controlId);
    }

    @PostMapping("/{cerdoId}/controles/{controlId}/eliminar")
    public ResponseEntity<Map<String, Object>> eliminarControlPost(
            @PathVariable Long cerdoId,
            @PathVariable Long controlId) {
        return eliminarControlInterno(cerdoId, controlId);
    }

    private ResponseEntity<Map<String, Object>> eliminarControlInterno(Long cerdoId, Long controlId) {
        try {
            return ok(pesoCerdoService.eliminarControl(cerdoId, controlId));
        } catch (IllegalArgumentException e) {
            return error(e.getMessage(), HttpStatus.BAD_REQUEST);
        }
    }

    private ResponseEntity<Map<String, Object>> ok(Object data) {
        Map<String, Object> response = new HashMap<>();
        response.put("success", true);
        response.put("data", data);
        return ResponseEntity.ok(response);
    }

    private ResponseEntity<Map<String, Object>> error(String message, HttpStatus status) {
        Map<String, Object> response = new HashMap<>();
        response.put("success", false);
        response.put("message", message);
        return ResponseEntity.status(status).body(response);
    }
}
