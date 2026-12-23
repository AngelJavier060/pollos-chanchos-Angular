package com.wil.avicola_backend.repository;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

import com.wil.avicola_backend.model.CerdoArete;

public interface CerdoAreteRepository extends JpaRepository<CerdoArete, Long> {
    List<CerdoArete> findAllByOrderByCodigoAsc();
    List<CerdoArete> findByLoteIdOrderByNumeroEnLoteAsc(String loteId);
    Optional<CerdoArete> findByCodigo(String codigo);
    boolean existsByCodigo(String codigo);
    long countByLoteId(String loteId);
}
