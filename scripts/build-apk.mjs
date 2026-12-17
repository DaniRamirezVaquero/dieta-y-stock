// Genera el APK de release de Android (fases 12a y 12b): build web → `cap sync` → Gradle `assembleRelease`.
// Falla si falta android/app/google-services.json (Firebase, avisos push): sin él, activar los avisos cierra la app.
// Uso: npm run android:apk. Para compilar hace falta JDK 21: si no es el de la máquina, ponlo en CAP_JAVA_HOME
// (solo se pasa como JAVA_HOME al proceso de Gradle; no toca el del sistema). Sin android/keystore.properties el APK
// sale sin firmar.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join, normalize, resolve } from 'node:path'

const isWindows = process.platform === 'win32'
const root = resolve(import.meta.dirname, '..')
const androidDir = join(root, 'android')

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: 'inherit', shell: isWindows, cwd: root, ...options })
  if (result.status !== 0) {
    console.error(`\nFalló: ${command} ${args.join(' ')}`)
    process.exit(result.status ?? 1)
  }
}

if (!existsSync(join(androidDir, 'app', 'google-services.json'))) {
  console.error(
    'Falta android/app/google-services.json (Firebase, fase 12b). Cópialo de C:\\Users\\usuario\\.secrets\\. Sin él, activar los avisos cerraría la app.',
  )
  process.exit(1)
}

run('npm', ['run', 'build'])
run('npx', ['cap', 'sync', 'android'])

// Con la tilde de la ruta («Gestión»), Gradle a veces no resuelve el sdk.dir de local.properties en los
// subproyectos de los plugins: se le pasa también como ANDROID_HOME si no está definido.
function sdkDirFromLocalProperties() {
  const file = join(androidDir, 'local.properties')
  if (!existsSync(file)) return null
  const line = readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .find((entry) => entry.startsWith('sdk.dir='))
  // normalize: en Windows Gradle solo lo aceptó con barras invertidas.
  return line ? normalize(line.slice('sdk.dir='.length).replace(/\\:/g, ':').replace(/\\\\/g, '\\').trim()) : null
}

const gradleEnv = { ...process.env }
if (process.env.CAP_JAVA_HOME) gradleEnv.JAVA_HOME = process.env.CAP_JAVA_HOME
if (!gradleEnv.ANDROID_HOME) {
  const sdkDir = sdkDirFromLocalProperties()
  if (sdkDir) gradleEnv.ANDROID_HOME = sdkDir
}
run(isWindows ? '.\\gradlew.bat' : './gradlew', ['assembleRelease'], { cwd: androidDir, env: gradleEnv })

const signed = existsSync(join(androidDir, 'keystore.properties'))
const apk = signed ? 'app-release.apk' : 'app-release-unsigned.apk'
console.log(`\nAPK: ${join(androidDir, 'app', 'build', 'outputs', 'apk', 'release', apk)}`)
if (!signed) console.warn('APK sin firmar: crea android/keystore.properties (ver README).')
