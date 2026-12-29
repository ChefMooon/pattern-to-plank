/// <reference types="node" />
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const SRC_DIR = path.join(ROOT_DIR, 'src')
const DOMAIN_DIR = path.join(SRC_DIR, 'domain')
const DIST_DIR = path.join(ROOT_DIR, 'dist')
const DIST_INDEX = path.join(DIST_DIR, 'index.html')

function listFiles(dir: string): string[] {
  if (!existsSync(dir)) return []
  const files: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry)
    const stats = statSync(full)
    if (stats.isDirectory()) {
      files.push(...listFiles(full))
    } else {
      files.push(full)
    }
  }
  return files
}

function toPosixRelative(filePath: string): string {
  return path.relative(ROOT_DIR, filePath).replaceAll('\\', '/')
}

function isTestFile(relPath: string): boolean {
  return /\.test\.[cm]?[jt]sx?$/.test(relPath)
}

function isAllowedThreeFile(relPath: string): boolean {
  return (
    relPath === 'src/features/cutting-board/board-3d-viewport.tsx' ||
    relPath.startsWith('src/features/cutting-board/three/')
  )
}

/** Matches static `import ... from '...'`, side-effect `import '...'`, and `export ... from '...'`. */
function findStaticSpecifiers(source: string): string[] {
  const specifiers: string[] = []
  const patterns = [
    /\bimport\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g,
    /\bexport\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g,
  ]
  for (const pattern of patterns) {
    let match: RegExpExecArray | null
    while ((match = pattern.exec(source)) !== null) {
      if (match[1]) specifiers.push(match[1])
    }
  }
  return specifiers
}

/** Matches both static specifiers and dynamic `import('...')` specifiers. */
function findAllSpecifiers(source: string): string[] {
  const specifiers = findStaticSpecifiers(source)
  const dynamicPattern = /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g
  let match: RegExpExecArray | null
  while ((match = dynamicPattern.exec(source)) !== null) {
    if (match[1]) specifiers.push(match[1])
  }
  return specifiers
}

function isThreeSpecifier(specifier: string): boolean {
  return (
    specifier === 'three' ||
    specifier.startsWith('three/') ||
    /(?:^|\/)three(?:\/|$)/.test(specifier)
  )
}

function isBoard3DViewportSpecifier(specifier: string): boolean {
  return /(?:^|\/)board-3d-viewport(?:\.[cm]?[jt]sx?)?$/.test(specifier)
}

function findForbiddenStaticImports(relPath: string, source: string): string[] {
  if (!/\.[cm]?[jt]sx?$/.test(relPath) || isTestFile(relPath) || isAllowedThreeFile(relPath)) {
    return []
  }
  const violations: string[] = []
  for (const specifier of findStaticSpecifiers(source)) {
    if (isThreeSpecifier(specifier) || isBoard3DViewportSpecifier(specifier)) {
      violations.push(`${relPath}: static import "${specifier}"`)
    }
  }
  return violations
}

function isFeaturesSpecifier(specifier: string, filePath: string): boolean {
  if (specifier.startsWith('@/features/') || specifier === '@/features') return true
  if (specifier.startsWith('.')) {
    const resolved = path.resolve(path.dirname(filePath), specifier).replaceAll('\\', '/')
    const featuresDir = path.join(SRC_DIR, 'features').replaceAll('\\', '/')
    return resolved === featuresDir || resolved.startsWith(`${featuresDir}/`)
  }
  return false
}

describe('3D bundle boundary', () => {
  it('forbids static imports of three, ./three/*, or board-3d-viewport outside the lazy 3D viewer', () => {
    const violations: string[] = []
    for (const filePath of listFiles(SRC_DIR)) {
      const rel = toPosixRelative(filePath)
      if (!/\.[cm]?[jt]sx?$/.test(rel) || isTestFile(rel) || isAllowedThreeFile(rel)) {
        continue
      }
      const source = readFileSync(filePath, 'utf8')
      violations.push(...findForbiddenStaticImports(rel, source))
    }
    expect(violations).toEqual([])
  })

  it('rejects simulated relative ./three/* imports outside the lazy 3D viewer', () => {
    const fixture = "import { CAMERA_PRESETS } from './three/camera-presets'\nexport const x = CAMERA_PRESETS"
    expect(
      findForbiddenStaticImports('src/features/cutting-board/board-editor-page.tsx', fixture),
    ).toEqual([
      'src/features/cutting-board/board-editor-page.tsx: static import "./three/camera-presets"',
    ])
  })

  it('keeps src/domain/ free of three and src/features/ imports', () => {
    const violations: string[] = []
    for (const filePath of listFiles(DOMAIN_DIR)) {
      const rel = toPosixRelative(filePath)
      if (!/\.[cm]?[jt]sx?$/.test(rel) || isTestFile(rel)) {
        continue
      }
      const source = readFileSync(filePath, 'utf8')
      for (const specifier of findAllSpecifiers(source)) {
        if (isThreeSpecifier(specifier) || isFeaturesSpecifier(specifier, filePath)) {
          violations.push(`${rel}: import "${specifier}"`)
        }
      }
    }
    expect(violations).toEqual([])
  })

  it.skipIf(!existsSync(DIST_INDEX))(
    'excludes Three.js from initial dist/index.html scripts and modulepreloads, and splits it into an async chunk',
    () => {
      const html = readFileSync(DIST_INDEX, 'utf8')
      const initialHrefs = new Set<string>()

      for (const match of html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi)) {
        if (match[1]) initialHrefs.add(match[1])
      }
      for (const match of html.matchAll(/<link\b[^>]*\brel=["']modulepreload["'][^>]*\bhref=["']([^"']+)["'][^>]*>/gi)) {
        if (match[1]) initialHrefs.add(match[1])
      }
      for (const match of html.matchAll(/<link\b[^>]*\bhref=["']([^"']+)["'][^>]*\brel=["']modulepreload["'][^>]*>/gi)) {
        if (match[1]) initialHrefs.add(match[1])
      }

      expect(initialHrefs.size).toBeGreaterThan(0)

      const initialFiles = new Set<string>()
      for (const href of initialHrefs) {
        expect(href, `initial asset name should not reference three or board-3d-viewport: ${href}`).not.toMatch(
          /three|board-3d-viewport/i,
        )
        const cleanHref = href.split('?')[0]!.split('#')[0]!.replace(/^\//, '')
        const fullPath = path.join(DIST_DIR, cleanHref)
        initialFiles.add(path.resolve(fullPath))
        if (existsSync(fullPath) && cleanHref.endsWith('.js')) {
          const content = readFileSync(fullPath, 'utf8')
          expect(content, `${cleanHref} should not contain WebGLRenderer`).not.toContain('WebGLRenderer')
          expect(content, `${cleanHref} should not contain OrbitControls`).not.toContain('OrbitControls')
        }
      }

      const assetsDir = path.join(DIST_DIR, 'assets')
      const allAssetJs = listFiles(assetsDir).filter((filePath) => filePath.endsWith('.js'))
      for (const filePath of allAssetJs) {
        const base = path.basename(filePath)
        if (/^routes-.*\.js$/.test(base)) {
          const content = readFileSync(filePath, 'utf8')
          expect(content, `${base} should not contain WebGLRenderer`).not.toContain('WebGLRenderer')
        }
      }

      const asyncJsFiles = allAssetJs.filter(
        (filePath) => !initialFiles.has(path.resolve(filePath)),
      )
      const webglChunks = asyncJsFiles.filter((filePath) =>
        readFileSync(filePath, 'utf8').includes('WebGLRenderer'),
      )

      expect(webglChunks.length).toBeGreaterThan(0)
      for (const filePath of webglChunks) {
        expect(path.basename(filePath)).toMatch(/^board-3d-viewport-.*\.js$/)
      }
    },
  )
})
