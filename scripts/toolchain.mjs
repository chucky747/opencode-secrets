import { spawnSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import { cp, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, copyFile } from "node:fs/promises"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const source = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const task = process.argv[2]
const relativeBundle = "dist/gui-experimental.cjs"
const originalOutput = path.resolve(source, process.env.OPENCODE_SECRETS_BUILD_OUTPUT || relativeBundle)
const resolvedSource = await realpath(source)
const windows = process.platform === "win32"
const shareRoot = (p) => {
  const normalized = p.replace(/^\\\\\?\\UNC\\/i, "\\\\")
  return normalized.startsWith("\\\\") && !normalized.startsWith("\\\\?\\")
}

function run(executable, args, cwd, env) {
  const result = spawnSync(executable, args, { cwd, env, windowsHide: true, stdio: "inherit" })
  if (result.error) throw result.error
  if (result.status === null) throw Error(`Build tool terminated (${result.signal ?? "unknown reason"})`)
  return result.status
}

async function execute(root, output) {
  const require = createRequire(path.join(root, "package.json"))
  if (task === "typecheck") {
    // Use the installed compiler's own platform resolver, not the package binary shim.
    const pkg = path.dirname(require.resolve("typescript/package.json"))
    const { default: resolveCompiler } = await import(pathToFileURL(path.join(pkg, "lib", "getExePath.js")).href)
    return run(resolveCompiler(), ["--noEmit"], root, process.env)
  }
  const vitePackage = require.resolve("vite/package.json")
  const { bin } = JSON.parse(await readFile(vitePackage, "utf8"))
  return run(process.execPath, [path.resolve(path.dirname(vitePackage), bin.vite), "build"], root,
    { ...process.env, OPENCODE_SECRETS_BUILD_OUTPUT: output })
}

async function publish(from, to) {
  await mkdir(path.dirname(to), { recursive: true })
  const pending = `${to}.${randomUUID()}.tmp`
  try {
    await copyFile(from, pending)
    await rename(pending, to)
  } finally {
    await rm(pending, { force: true })
  }
}

async function stageDependencies(stage) {
  const from = path.join(source, "node_modules")
  const to = path.join(stage, "node_modules")
  const systemCopy = process.env.SystemRoot && path.join(process.env.SystemRoot, "System32", "robocopy.exe")
  const result = systemCopy ? spawnSync(systemCopy,
    [from, to, "/E", "/MT:32", "/R:0", "/W:0", "/XD", ".bin", "/SL", "/SJ", "/NFL", "/NDL", "/NJH", "/NJS", "/NP"],
    { windowsHide: true, stdio: "inherit" }) : undefined
  if (result && result.error?.code !== "ENOENT") {
    if (result.error) throw result.error
    if (result.status === null || result.status >= 8) throw Error(`Dependency staging failed (${result.status ?? result.signal})`)
    return
  }
  await mkdir(to)
  const entries = (await readdir(from)).filter((file) => file !== ".bin")
  // Let every in-flight copy settle before the caller removes the stage.
  const copies = await Promise.allSettled(Array.from({ length: 24 }, async () => {
    for (let file; (file = entries.pop()) !== undefined;) {
      await cp(path.join(from, file), path.join(to, file), { recursive: true, verbatimSymlinks: true })
    }
  }))
  const failure = copies.find((copy) => copy.status === "rejected")
  if (failure) throw failure.reason
}

async function main() {
  if (task !== "build" && task !== "typecheck") throw Error("Expected build or typecheck")
  if (!windows || (!shareRoot(source) && !shareRoot(resolvedSource) && !shareRoot(originalOutput))) {
    return execute(source, originalOutput)
  }
  const temp = await realpath(tmpdir())
  if (!/^(?:\\\\\?\\)?[a-z]:\\/i.test(temp)) {
    throw Error("Windows UNC build requires TEMP on a native Windows drive")
  }
  const stage = await mkdtemp(path.join(temp, "opencode-secrets-toolchain-"))
  try {
    console.log(`Secrets ${task}: staging this UNC checkout on a native Windows drive`)
    for (const file of ["package.json", "tsconfig.json", "vite.config.ts", "src"]) {
      await cp(path.join(source, file), path.join(stage, file), { recursive: true })
    }
    await stageDependencies(stage)
    const bundle = path.join(stage, relativeBundle)
    const status = await execute(stage, bundle)
    if (status === 0 && task === "build") await publish(bundle, originalOutput)
    return status
  } finally {
    await rm(stage, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 })
  }
}

try {
  process.exitCode = await main()
} catch (error) {
  console.error(`Secrets ${task ?? "toolchain"}: ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
}
