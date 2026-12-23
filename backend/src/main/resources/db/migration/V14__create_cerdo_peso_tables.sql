-- Fichas individuales de cerdos y controles de peso por zoometría.
-- El lote sigue siendo la fuente de raza, fecha y cantidad.

CREATE TABLE IF NOT EXISTS cerdo_arete (
    id BIGSERIAL PRIMARY KEY,
    codigo VARCHAR(50) NOT NULL UNIQUE,
    lote_id VARCHAR(255) NOT NULL,
    numero_en_lote INTEGER NOT NULL,
    sexo VARCHAR(40),
    estado VARCHAR(20) NOT NULL,
    peso_meta_kg DOUBLE PRECISION,
    created_at TIMESTAMP,
    updated_at TIMESTAMP
);

CREATE TABLE IF NOT EXISTS control_peso_cerdo (
    id BIGSERIAL PRIMARY KEY,
    cerdo_id BIGINT NOT NULL REFERENCES cerdo_arete(id) ON DELETE CASCADE,
    fecha DATE NOT NULL,
    perimetro_cm DOUBLE PRECISION NOT NULL,
    largo_cm DOUBLE PRECISION NOT NULL,
    peso_kg DOUBLE PRECISION NOT NULL,
    observaciones VARCHAR(255),
    created_at TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_cerdo_arete_lote ON cerdo_arete(lote_id);
CREATE INDEX IF NOT EXISTS idx_control_peso_cerdo ON control_peso_cerdo(cerdo_id, fecha);
