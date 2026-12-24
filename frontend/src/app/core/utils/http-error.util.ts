import { HttpErrorResponse } from '@angular/common/http';

/** Mensaje legible cuando el proxy (502) devuelve HTML en lugar de JSON. */
export function mensajeErrorHttp(err: unknown, fallback: string): string {
  const e = err as HttpErrorResponse & { message?: string };
  const status = e?.status;

  if (status === 502 || status === 503 || status === 504) {
    return 'El servidor se está reiniciando o no está disponible. Espere 1–2 minutos y recargue la página.';
  }
  if (status === 0) {
    return 'No se pudo conectar al servidor. Verifique su conexión a internet.';
  }

  const body = e?.error;
  if (body && typeof body === 'object' && 'message' in body && body.message) {
    return String(body.message);
  }
  if (typeof body === 'string' && body.trim() && !body.trim().startsWith('<')) {
    return body;
  }

  const msg = e?.message ?? '';
  if (msg.includes('Unexpected token') && msg.toLowerCase().includes('json')) {
    return 'El servidor no respondió con datos válidos (suele pasar durante un despliegue). Espere y recargue.';
  }

  return fallback;
}