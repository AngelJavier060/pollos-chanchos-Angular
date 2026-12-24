package com.wil.avicola_backend.dto;

import lombok.Data;

@Data
public class CerdoAreteRequestDto {
    private String codigo;
    private String loteId;
    private String sexo;
    private String estado;
    private Double pesoMetaKg;
    /** Si es true, elimina la ficha del padrón (misma ruta PUT que la edición). */
    private Boolean eliminar;
}
