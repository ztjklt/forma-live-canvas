import { execFileSync, spawnSync } from 'node:child_process'
import { X509Certificate } from 'node:crypto'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'

const codesign = '/usr/bin/codesign'
export const bundleId = 'studio.zhiyu.canvas'
const security = (...args) => execFileSync('/usr/bin/security', args, { encoding: 'utf8' })

// A renewed certificate for the same developer can keep the same designated requirement.
// Never pick between unrelated developers based on Keychain search order.
export function chooseIdentity(candidates, requested) {
  if (requested) {
    const match = candidates.find((c) => c.hash === requested.toUpperCase())
    if (!match) throw Error('ZHIYU_SIGN_IDENTITY 必须指定本机有效的 Apple Development 证书指纹')
    return match.hash
  }
  if (new Set(candidates.map((c) => c.subject)).size > 1)
    throw Error('有多个开发者，请用 ZHIYU_SIGN_IDENTITY 指定 Apple Development 证书的 SHA-1 指纹')
  return candidates.toSorted((a, b) => b.expires - a.expires || a.hash.localeCompare(b.hash))[0]?.hash
}

export function signingIdentity() {
  const valid = security('find-identity', '-v', '-p', 'codesigning')
  const hashes = new Set(
    Array.from(valid.matchAll(/^\s*\d+\) ([0-9A-F]{40}) "Apple Development: /gm), (m) => m[1]),
  )
  const candidates = []
  if (hashes.size) {
    // Public certificates only. codesign uses the private key in place.
    const pem = security('find-certificate', '-a', '-c', 'Apple Development:', '-p')
    for (const [block] of pem.matchAll(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g)) {
      const cert = new X509Certificate(block)
      const hash = cert.fingerprint.replaceAll(':', '')
      if (hashes.has(hash))
        candidates.push({ hash, subject: cert.subject, expires: Date.parse(cert.validTo) })
    }
    if (!candidates.length) throw Error('无法匹配本机开发证书，已停止签名')
  }
  return chooseIdentity(candidates, process.env.ZHIYU_SIGN_IDENTITY)
}

export function signApp(bundle, identity) {
  const resources = join(bundle, 'Contents/Resources/app')
  const frameworks = join(bundle, 'Contents/Frameworks')
  const electron = join(frameworks, 'Electron Framework.framework/Versions/A')
  // Sign the pinned Electron runtime inside out. --deep is for verification only.
  const targets = [
    join(resources, 'node_modules/@napi-rs/keyring-darwin-arm64/keyring.darwin-arm64.node'),
    join(electron, 'Libraries/libffmpeg.dylib'),
    join(electron, 'Libraries/libvk_swiftshader.dylib'),
    join(electron, 'Helpers/chrome_crashpad_handler'),
    join(frameworks, 'Squirrel.framework/Versions/A/Resources/ShipIt'),
    ...readdirSync(frameworks)
      .filter((name) => /\.(app|framework)$/.test(name))
      .map((name) => join(frameworks, name)),
    bundle,
  ]
  const signed = spawnSync(codesign, ['--force', '--sign', identity || '-', '--timestamp=none', ...targets], {
    encoding: 'utf8',
  })
  if (signed.status !== 0) throw Error('织语签名失败。' + signed.stderr?.trim())
  verifyApp(bundle)
}

export function verifyApp(bundle) {
  execFileSync(codesign, ['--verify', '--strict', '--deep', '-R=identifier "' + bundleId + '"', bundle])
}

function designatedRequirement(bundle) {
  const output = execFileSync(codesign, ['-d', '-r-', bundle], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const requirement = output.match(/^(?:# )?designated => (.+)$/m)?.[1]
  if (!requirement) throw Error('无法检查织语的签名身份')
  return requirement
}

export function checkUpdate(previous, next) {
  const requirement = designatedRequirement(previous)
  // The original ad-hoc build is tied to one binary. Allow its one-time migration.
  if (requirement.startsWith('cdhash ')) return
  const check = spawnSync(codesign, ['--verify', '--strict', '-R=' + requirement, next])
  if (check.status !== 0)
    throw Error('新版本的签名无法沿用织语的钥匙串授权，已保留旧版。请使用原开发者的证书重新构建。')
}

export function runningPid(target) {
  const executable = join(target, 'Contents/MacOS/Zhiyu')
  // A background installer may have no locale. BSD ps otherwise escapes 织语 as ASCII.
  const processes = execFileSync('/bin/ps', ['-Aww', '-o', 'pid=,comm='], {
    encoding: 'utf8',
    env: { LC_ALL: 'en_US.UTF-8' },
  })
  for (const line of processes.split('\n')) {
    const row = line.match(/^\s*(\d+)\s+(.+)$/)
    if (row?.[2] === executable) return Number(row[1])
  }
}
