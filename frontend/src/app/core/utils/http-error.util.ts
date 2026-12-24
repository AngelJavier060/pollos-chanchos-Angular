import { HttpErrorResponse } from '@angular/common/http';

/** Mensaje legible cuando el proxy (502) devuelve HTML en lugar de JSON. */
export function mensajeErrorHttp(err: unknown, fallback: string): string {
  const e = err as HttpErrorResponse & { message?: string };
  const status = e?.status;
  const body = e?.error;

  if (body && typeof body === 'object' && 'message' in body && body.message) {
    const backendMsg = String(body.message).trim();
    if (backendMsg && backendMsg !== 'No message available') {
      return backendMsg;
    }
  }

  if (status === 404) {
    const url = String(e?.url ?? '');
    if (url.includes('peso-cerdos')) {
      return 'No se pudo eliminar: animal no encontrado o backend desactualizado. Reinicie el backend en el puerto 8088 con el código actual.';
    }
  }
  if (status === 405) {
    return 'El backend del puerto 8088 está desactualizado. Deténgalo y ejecute: cd backend → mvn spring-boot:run. Luego recargue esta página.';
  }
  if (status === 502 || status === 503 || status === 504) {
    return 'El servidor se está reiniciando o no está disponible. Espere 1–2 minutos y recargue la página.';
  }
  if (status === 0) {
    return 'No se pudo conectar al servidor. Verifique su conexión a internet.';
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