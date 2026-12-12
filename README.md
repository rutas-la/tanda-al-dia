# Tanda al Día

App Android (Expo / React Native) para quien organiza una tanda, junta, pandero o pasanaku: participantes, orden de turnos, aportes, atrasos, entrega del pozo y recordatorios por WhatsApp.

- **100% local:** todo se guarda en SQLite en el teléfono. Sin servidor, sin cuentas.
- **No mueve dinero:** solo lleva las cuentas de la tanda.
- **Respaldo:** archivo JSON que el usuario guarda donde quiera y restaura en otro teléfono.
- **Pro (Google Play vía RevenueCat):** mensual 1,99 USD o pago único 9,99 USD. Tandas activas ilimitadas, recordatorios en serie, estado de cuenta PDF/CSV e historial de cumplimiento.
- **Sin costo por mensaje:** recordatorios, recibos y mensajes de grupo usan enlaces `wa.me`.

## Reglas de la tanda
- N números; el número en la posición k cobra el turno k. Una persona puede tener varios números.
- Cada turno cada número aporta el monto. Opción: quien cobra no aporta su propio turno (pozo = monto × (N − 1)).
- Los pagos de cada número se aplican al turno más viejo primero. Un número nunca puede pagar más que su total.
- Un aporte está atrasado desde el día siguiente a la fecha del turno.
- Los pozos se entregan en orden; solo se puede deshacer la última entrega.
- Desde el primer aporte o entrega, el monto, la frecuencia, el inicio y la cantidad de números quedan fijos; se pueden cambiar turnos no cobrados y quién tiene un número.
- Quincenal: si empieza el 15 o fin de mes, sigue la quincena (15 y último día); si no, el mismo día y 15 días después.

## Desarrollo
```bash
npm install
npm test            # 167 pruebas: fechas, reparto de pagos, base de datos, respaldo, mensajes y 21 flujos de pantallas
npm run typecheck
npx expo start      # requiere build de desarrollo por los módulos nativos
npx expo export --platform web && python3 scripts/inline-demo.py dist demo/index.html   # demo web de un solo archivo
```

## Variables de entorno (EAS → Environment variables)
| Variable | Para qué |
|---|---|
| `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY` | Clave pública `goog_...` de RevenueCat |

Publicación paso a paso: [store/PUBLICAR.md](store/PUBLICAR.md).
