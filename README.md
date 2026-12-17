# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `oxlint-tsgolint` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.

## App de Android (fase 12a)

El APK envuelve la web de Vercel con Capacitor y lee peso, % de grasa y actividad de Health Connect.

1. **Requisitos**: JDK 21 (`winget install Microsoft.OpenJDK.21`; su ruta va en la variable `CAP_JAVA_HOME`, sin tocar el `JAVA_HOME` del sistema), Android SDK (compileSdk 36) y `android/local.properties` con `sdk.dir=...`.
2. **URL**: en `.env.local`, `CAP_SERVER_URL=https://<proyecto>.vercel.app` (sin barra final).
3. **Clave de firma** (una vez, la escribes tú; no se guarda en el repo):
   `keytool -genkeypair -v -keystore C:\Users\usuario\.secrets\dieta-y-stock-release.jks -alias dietaystock -keyalg RSA -keysize 2048 -validity 10000`
   y crea `android/keystore.properties` con `storeFile=C:/Users/usuario/.secrets/dieta-y-stock-release.jks`, `storePassword=…`, `keyAlias=dietaystock`, `keyPassword=…`. Sin ese fichero el APK sale sin firmar.
4. **Compilar**: `npm run android:apk` → `android/app/build/outputs/apk/release/app-release.apk`.
5. **Instalar**: copia el APK al móvil o `adb install -r android/app/build/outputs/apk/release/app-release.apk` (permite «instalar apps desconocidas»). En Android 13 o anterior instala antes Health Connect desde Google Play. En RENPHO Health › Yo › Apps › Health Connect, activa peso y grasa.
6. En la app: Más › Salud › «Conectar con Health Connect» y, en tu perfil, «Usar mi actividad real».

El APK solo se rehace si cambia algo nativo; los cambios de la web llegan con cada despliegue.
