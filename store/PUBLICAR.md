# Cómo publicar Tanda al Día en Google Play

Todo lo técnico está listo. Estos pasos necesitan tus cuentas, así que los haces tú (o me das acceso y los hago contigo).

## 1. Cuentas (una sola vez; las mismas de Cuaderno de Fiado y Club al Día)
1. **Google Play Console**: https://play.google.com/console (pago único de 25 USD; verificación de identidad).
   - Las cuentas personales nuevas deben hacer una **prueba cerrada con al menos 12 testers durante 14 días** antes de publicar en producción.
   - Para cobrar: Configuración → **Perfil de pagos**.
2. **Expo (EAS)**: https://expo.dev/signup (gratis). Compila y firma la app en la nube.
3. **RevenueCat**: https://app.revenuecat.com (gratis hasta 2.500 USD/mes).

## 2. Sin servidor
La app no tiene backend: los datos quedan en el teléfono y Pro lo valida Google Play a través de RevenueCat. No hay nada que desplegar.

## 3. Compilar el AAB firmado
```bash
npm install
npx eas-cli@latest login
npx eas-cli@latest init
npx eas-cli@latest env:create --name EXPO_PUBLIC_REVENUECAT_ANDROID_KEY --value "goog_..." --environment production --visibility plaintext
npx eas-cli@latest build -p android --profile production
```
Para probar antes en tu teléfono: `npx eas-cli@latest build -p android --profile preview` (APK instalable).

## 4. Crear la app en Play Console
1. Crear app → nombre "Tanda al Día: Juntas y Turnos", idioma español (Latinoamérica), App, Gratis.
2. Completar con `store/ficha-play-store.md`: textos, capturas (`store/capturas/`), icono (`store/icon-512.png`), gráfico (`store/feature-graphic.png`), política de privacidad, seguridad de datos, clasificación de contenido.
3. **Público objetivo: solo 18 años o más.**
4. **Funciones financieras: ninguna** (la app no mueve dinero). Categoría Productividad, no Finanzas.
5. Anuncios: **No**.

## 5. Productos de Pro
1. Subir primero el AAB a **Prueba interna**.
2. Monetizar → **Suscripciones**: crear `tanda_pro_mensual` con plan base `mensual` a 1,99 USD.
3. Monetizar → **Productos integrados**: crear `tanda_pro_vitalicio` (no consumible) a 9,99 USD.
4. Precios locales sugeridos en `store/precios.md`.
5. RevenueCat: añadir la app Android con el paquete `com.rutasla.tandaaldia`, subir la credencial de cuenta de servicio de Play, importar los dos productos, crear el entitlement `pro` con ambos y el offering `default` con dos paquetes: **Monthly** (`$rc_monthly` → `tanda_pro_mensual`) y **Lifetime** (`$rc_lifetime` → `tanda_pro_vitalicio`). Usa esos tipos de paquete: la app los reconoce para mostrar "Mensual" y "Para siempre". Copiar la clave pública `goog_...` a EAS (paso 3) y recompilar.

## 6. Datos legales antes de enviar
- `docs/privacidad.html` y `store/ficha-play-store.md`: correo de contacto (apps.ba.digital@gmail.com) y responsable (BA Digital) ya completados.
- Publicar `docs/privacidad.html` en una URL pública. La app enlaza a `https://rutas-la.github.io/tanda-al-dia/privacidad.html` (GitHub Pages: Settings → Pages → rama `main`, carpeta `/docs`; en repos privados requiere GitHub Pro). Si usas otra URL, cambia `PRIVACY_URL` en `src/domain/plan.ts`.

## 7. Pruebas y lanzamiento
1. Prueba interna → instalar desde Play → comprar con una cuenta de licencia de pruebas (mensual y para siempre).
2. Prueba cerrada con 12+ testers durante 14 días (cuenta personal). Quien organiza tandas en tu familia o trabajo es el tester ideal.
3. Producción → enviar a revisión (normalmente de 1 a 7 días).
