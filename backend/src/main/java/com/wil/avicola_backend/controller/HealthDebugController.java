package com.wil.avicola_backend.controller;

import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import javax.sql.DataSource;

import org.springframework.jdbc.core.JdbcTemplate;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.wil.avicola_backend.repository.VentaHuevoRepository;
import com.wil.avicola_backend.repository.VentaAnimalRepository;

import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/health")
@RequiredArgsConstructor
public class HealthDebugController {

    private final DataSource dataSource;
    private final JdbcTemplate jdbcTemplate;
    private final VentaHuevoRepository ventaHuevoRepository;
    private final VentaAnimalRepository ventaAnimalRepository;

    @GetMapping("/db")
    public ResponseEntity<Map<String, Object>> dbInfo() throws SQLException {
        Map<String, Object> info = new HashMap<>();
        try (Connection c = dataSource.getConnection()) {
            DatabaseMetaData md = c.getMetaData();
            info.put("url", md.getURL());
            info.put("user", md.getUserName());
            info.put("dbProduct", md.getDatabaseProductName());
            info.put("dbVersion", md.getDatabaseProductVersion());
            info.put("schema", c.getSchema());
        }
        info.put("venta_huevo_count", ventaHuevoRepository.count());
        info.put("venta_animal_count", ventaAnimalRepository.count());
        info.put("venta_animal_tiene_columna_sexo", columnaSexoVentaAnimal());
        info.put("venta_animal_muestra_sexo", muestraSexoVentas());
        return ResponseEntity.ok(info);
    }

    private boolean columnaSexoVentaAnimal() {
        try (Connection c = dataSource.getConnection()) {
            DatabaseMetaData md = c.getMetaData();
            try (ResultSet rs = md.getColumns(null, null, "venta_animal", "sexo")) {
                return rs.next();
            }
        } catch (SQLException ex) {
            return false;
        }
    }

    private List<Map<String, Object>> muestraSexoVentas() {
        try {
            return jdbcTemplate.queryForList(
                    "SELECT id, animal_name, sexo FROM venta_animal ORDER BY id LIMIT 10");
        } catch (Exception ex) {
            return List.of(Map.of("error", ex.getMessage()));
        }
    }
}
