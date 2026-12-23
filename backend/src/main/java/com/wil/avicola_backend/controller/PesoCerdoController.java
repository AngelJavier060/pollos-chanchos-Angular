package com.wil.avicola_backend.controller;

import java.util.HashMap;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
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

    @PutMapping("/{id}")
    public ResponseEntity<Map<String, Object>> actualizarCerdo(@PathVariable Long id, @RequestBody CerdoAreteRequestDto request) {
        try {
            return ok(pesoCerdoService.actualizarCerdo(id, request));
        } catch (IllegalArgumentException e) {
            return error(e.getMessage(), HttpStatus.BAD_REQUEST);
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
