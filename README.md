# Club al Día

App Android (Expo / React Native) para que tesoreros y entrenadores de clubes deportivos amateur lleven las cuotas mensuales, sepan quién debe, recuerden por WhatsApp, armen convocatorias, tomen asistencia y lleven la caja del club.

- **100% local:** todo se guarda en SQLite en el teléfono. Sin servidor, sin cuentas, sin internet.
- **Respaldo:** archivo JSON que el usuario guarda donde quiera (Drive, WhatsApp, correo) y restaura en otro teléfono.
- **Pro (suscripción de Google Play vía RevenueCat):** equipos y jugadores ilimitados, recordatorio en serie, cobro a todo un equipo, informes PDF y Excel (CSV), ranking de asistencia.
- **Sin costo por mensaje:** recordatorios, recibos y convocatorias usan enlaces `wa.me`.

## Reglas de cobro
- La cuota se genera una vez por mes y por jugador (índice único). Se rellenan hasta 12 meses hacia atrás si el jugador empezó antes.
- Cada jugador tiene `billed_through`: los meses ya procesados (gratis, becado, de baja) **nunca** se cobran después.
- Cambiar la cuota del club, del equipo o del jugador aplica **desde el mes siguiente**; nunca cambia meses ya cobrados.
- Los pagos se aplican a la deuda más vieja primero (FIFO). Un jugador con pagos no se puede eliminar: se da de baja.

## Desarrollo
```bash
npm install
npm test            # 172 pruebas: lógica, base de datos, respaldo y 16 flujos de pantallas
npm run typecheck
npx expo start      # requiere build de desarrollo por los módulos nativos
npx expo export --platform web   # demo web (sql.js + localStorage, Pro desbloqueado)
```

## Variables de entorno (EAS → Environment variables)
| Variable | Para qué |
|---|---|
| `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY` | Clave pública `goog_...` de RevenueCat |

Publicación paso a paso: [store/PUBLICAR.md](store/PUBLICAR.md).
