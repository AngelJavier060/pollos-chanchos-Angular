package com.wil.avicola_backend.dto;

import java.time.LocalDate;

import lombok.Data;

@Data
public class ControlPesoCerdoRequestDto {
    private LocalDate fecha;
    private Double perimetroCm;
    private Double largoCm;
    private String observaciones;
    private Double factor;
    private String formula;
}
