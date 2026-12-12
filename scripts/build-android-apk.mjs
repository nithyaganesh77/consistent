import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const mode = (process.argv[2] || 'both').toLowerCase(); // debug | release | both
const rootDir = process.cwd();
const androidDir = path.join(rootDir, 'android');
const outDir = path.join(rootDir, 'release-apks');

const javaHome = process.env.JAVA_HOME || 'C:\\Program Files\\Android\\Android Studio\\jbr';
const androidHome = process.env.ANDROID_HOME || path.join(os.homedir(), 'AppData', 'Local', 'Android', 'Sdk');
const keytoolBin = path.join(javaHome, 'bin', 'keytool.exe');

if (!fs.existsSync(path.join(javaHome, 'bin', 'java.exe'))) {
  console.error(`❌ JDK not found at ${javaHome}`);
  process.exit(1);
}
if (!fs.existsSync(androidHome)) {
  console.error(`❌ Android SDK not found at ${androidHome}`);
  process.exit(1);
}

const buildEnv = {
  ...process.env,
  JAVA_HOME: javaHome,
  ANDROID_HOME: androidHome,
  ANDROID_SDK_ROOT: androidHome,
  PATH: `${path.join(javaHome, 'bin')};${path.join(androidHome, 'platform-tools')};${process.env.PATH || ''}`,
};

function runStep(cmd, args, cwd = rootDir) {
  console.log(`\n▶ ${cmd} ${args.join(' ')}`);
  const res = spawnSync(cmd, args, {
    cwd,
    env: buildEnv,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if ((res.status ?? 1) !== 0) {
    throw new Error(`Command failed (${res.status}): ${cmd} ${args.join(' ')}`);
  }
}

function ensureReleaseKeystore() {
  const keystoreDir = path.join(os.homedir(), '.duo-android-signing');
  const keystorePath = path.join(keystoreDir, 'duo-release.keystore');
  const propsPath = path.join(androidDir, 'keystore.properties');

  if (fs.existsSync(propsPath) && fs.existsSync(keystorePath)) {
    console.log(`🔐 Reusing existing persistent Android release keystore at: ${keystorePath}`);
    return { keystorePath, propsPath };
  }

  fs.mkdirSync(keystoreDir, { recursive: true });
  const storePassword = crypto.randomBytes(24).toString('hex');
  const keyAlias = 'duo_release_key';

  if (!fs.existsSync(keystorePath)) {
    console.log(`🔐 Generating persistent RSA-2048 Android release keystore outside repo: ${keystorePath}`);
    const gen = spawnSync(
      keytoolBin,
      [
        '-genkeypair',
        '-v',
        '-storetype',
        'PKCS12',
        '-keystore',
        keystorePath,
        '-alias',
        keyAlias,
        '-keyalg',
        'RSA',
        '-keysize',
        '2048',
        '-validity',
        '10000',
        '-storepass',
        storePassword,
        '-keypass',
        storePassword,
        '-dname',
        'CN=DUO Rise Together, OU=Mobile, O=DUO, L=Bengaluru, S=KA, C=IN',
      ],
      { env: buildEnv, encoding: 'utf8' }
    );
    if ((gen.status ?? 1) !== 0) {
      throw new Error(`keytool failed: ${gen.stderr || gen.stdout}`);
    }
  }

  // Write gitignored android/keystore.properties (NEVER printed or committed)
  const escapedStore = keystorePath.replaceAll('\\', '\\\\');
  fs.writeFileSync(
    propsPath,
    `storeFile=${escapedStore}\nstorePassword=${storePassword}\nkeyAlias=${keyAlias}\nkeyPassword=${storePassword}\n`,
    { encoding: 'utf8', mode: 0o600 }
  );
  console.log('🔐 Wrote gitignored android/keystore.properties (credentials kept strictly local).');
  return { keystorePath, propsPath };
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

function findApkSigner() {
  const btDir = path.join(androidHome, 'build-tools');
  if (!fs.existsSync(btDir)) return null;
  const versions = fs.readdirSync(btDir).sort().reverse();
  for (const v of versions) {
    const candidate = path.join(btDir, v, 'apksigner.bat');
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

// 1. Sync latest dist/ into Capacitor Android assets
runStep('npx', ['cap', 'sync', 'android']);

fs.mkdirSync(outDir, { recursive: true });
const artifacts = [];

if (mode === 'debug' || mode === 'both') {
  runStep('gradlew.bat', ['assembleDebug'], androidDir);
  const srcDebug = path.join(androidDir, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
  if (!fs.existsSync(srcDebug)) throw new Error(`Debug APK missing at ${srcDebug}`);
  const dstDebug = path.join(outDir, 'duo-rise-together-v2.0.0-debug.apk');
  fs.copyFileSync(srcDebug, dstDebug);
  artifacts.push({
    kind: 'debug',
    path: dstDebug,
    sizeBytes: fs.statSync(dstDebug).size,
    sha256: sha256File(dstDebug),
  });
}

if (mode === 'release' || mode === 'both') {
  ensureReleaseKeystore();
  runStep('gradlew.bat', ['assembleRelease'], androidDir);
  const srcRel = path.join(androidDir, 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
  if (!fs.existsSync(srcRel)) throw new Error(`Release APK missing at ${srcRel}`);
  const dstRel = path.join(outDir, 'duo-rise-together-v2.0.0-release-signed.apk');
  fs.copyFileSync(srcRel, dstRel);

  const apksigner = findApkSigner();
  let verifiedSignature = false;
  if (apksigner) {
    const v = spawnSync('cmd.exe', ['/c', `"${apksigner}" verify --print-certs "${dstRel}"`], {
      env: buildEnv,
      encoding: 'utf8',
    });
    verifiedSignature = (v.status ?? 1) === 0;
    if (!verifiedSignature) {
      throw new Error(`apksigner verification failed: ${v.stderr || v.stdout}`);
    }
  }
  artifacts.push({
    kind: 'release-signed',
    path: dstRel,
    sizeBytes: fs.statSync(dstRel).size,
    sha256: sha256File(dstRel),
    signatureVerified: verifiedSignature,
  });
}

console.log('\n=== ANDROID APK BUILD SUMMARY ===');
console.log(JSON.stringify({ versionName: '2.0.0', versionCode: 2, artifacts }, null, 2));
