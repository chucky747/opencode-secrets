import { realpath } from "node:fs/promises"
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path"
import { ISOLATED_VAULT_FOLDER } from "./settings-state"

function strictlyWithin(root: string, candidate: string) {
  const path = relative(root, candidate)
  return path !== "" && path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path)
}

/** No normal/global-profile activation path. Only explicit, process-local test profiles. */
export async function isolatedProfile(location: string, env: NodeJS.ProcessEnv = process.env) {
  const root = env.OPENCODE_SECRETS_ISOLATED_PROFILE
  const config = env.OPENCODE_CONFIG_DIR
  const database = env.OPENCODE_DB
  if (!root || !config || !database || ![root, config, database, location].every(isAbsolute)) return
  if (!env.OPENCODE_TEST_HOME || resolve(env.OPENCODE_TEST_HOME) !== resolve(root)) return
  try {
    const canonical = await realpath(root)
    if (resolve(root) !== canonical || await realpath(dirname(database)) !== canonical) return
    if (relative(canonical, database) !== "opencode.db" ||
      !strictlyWithin(canonical, await realpath(config)) ||
      !strictlyWithin(canonical, await realpath(location))) return
    const expectedVault = join(canonical, ISOLATED_VAULT_FOLDER)
    if (env.OPENCODE_SECRETS_DIR && resolve(env.OPENCODE_SECRETS_DIR) !== expectedVault) return
    const [actualDatabase, actualVault] = await Promise.all([
      realpath(database).catch((e) => { if (e.code === "ENOENT") return database; throw e }),
      realpath(expectedVault).catch((e) => { if (e.code === "ENOENT") return expectedVault; throw e }),
    ])
    if (actualDatabase !== database || actualVault !== expectedVault) return
    return { root: canonical, vault: expectedVault }
  } catch {
    return undefined
  }
}
