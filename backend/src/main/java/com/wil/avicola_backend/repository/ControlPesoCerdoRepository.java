package com.wil.avicola_backend.repository;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

import com.wil.avicola_backend.model.ControlPesoCerdo;

public interface ControlPesoCerdoRepository extends JpaRepository<ControlPesoCerdo, Long> {
    List<ControlPesoCerdo> findByCerdoIdOrderByFechaAscIdAsc(Long cerdoId);
    List<ControlPesoCerdo> findByCerdoIdInOrderByFechaAscIdAsc(List<Long> cerdoIds);
    void deleteByCerdoId(Long cerdoId);
}
