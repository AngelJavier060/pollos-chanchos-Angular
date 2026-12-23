package com.wil.avicola_backend.model;

import java.time.LocalDate;
import java.time.LocalDateTime;

import org.hibernate.annotations.CreationTimestamp;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
@Entity
@Table(name = "control_peso_cerdo")
public class ControlPesoCerdo {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "cerdo_id", nullable = false)
    private Long cerdoId;

    @Column(nullable = false)
    private LocalDate fecha;

    @Column(name = "perimetro_cm", nullable = false)
    private Double perimetroCm;

    @Column(name = "largo_cm", nullable = false)
    private Double largoCm;

    @Column(name = "peso_kg", nullable = false)
    private Double pesoKg;

    @Column(length = 255)
    private String observaciones;

    @CreationTimestamp
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;
}
