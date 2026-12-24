package com.wil.avicola_backend.config;

import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/** Garantiza columna sexo aunque Flyway esté desactivado. */
@Component
@RequiredArgsConstructor
@Slf4j
public class VentaAnimalSchemaPatch implements ApplicationRunner {

    private final JdbcTemplate jdbcTemplate;

    @Override
    public void run(ApplicationArguments args) {
        try {
            jdbcTemplate.execute("ALTER TABLE venta_animal ADD COLUMN IF NOT EXISTS sexo VARCHAR(20)");
            log.info("venta_animal.sexo: columna verificada");
        } catch (Exception ex) {
            log.warn("No se pudo verificar venta_animal.sexo: {}", ex.getMessage());
        }
    }
}