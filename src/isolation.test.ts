import { afterEach, expect, test } from "bun:test"
import { mkdir, mkdtemp, realpath, rm, symlink } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { isolatedProfile } from "./isolation"

const paths: string[] = []
async function fixture() {
  const path = await mkdtemp(join(tmpdir(), "secrets-opt-in-"))
  paths.push(path)
  const root = await realpath(path)
  const project = join(root, "project")
  const config = join(root, "config")
  await Promise.all([mkdir(project), mkdir(config)])
  const env = {
    OPENCODE_SECRETS_ISOLATED_PROFILE: root, OPENCODE_TEST_HOME: root,
    OPENCODE_CONFIG_DIR: config, OPENCODE_DB: join(root, "opencode.db"),
  }
  return { root, project, env }
}
afterEach(async () => { while (paths.length) await rm(paths.pop()!, { recursive: true, force: true }) })

test("activation requires explicit opt-in even if the rest of the profile is disposable", async () => {
  const { project, env } = await fixture()
  expect(await isolatedProfile(project, { ...env, OPENCODE_SECRETS_ISOLATED_PROFILE: undefined })).toBeUndefined()
})
test("all profile paths must be inside or at the expected isolated root", async () => {
  const first = await fixture()
  const second = await fixture()
  expect(await isolatedProfile(first.project, first.env)).toEqual({ root: first.root, vault: join(first.root, "isolated-vault") })
  expect(await isolatedProfile(second.project, first.env)).toBeUndefined()
  expect(await isolatedProfile(first.project, { ...first.env, OPENCODE_DB: second.env.OPENCODE_DB })).toBeUndefined()
  expect(await isolatedProfile(first.project, { ...first.env, OPENCODE_CONFIG_DIR: second.env.OPENCODE_CONFIG_DIR })).toBeUndefined()
  expect(await isolatedProfile(first.project, { ...first.env, OPENCODE_SECRETS_DIR: join(second.root, "vault") })).toBeUndefined()
})
test("refuses a vault path redirected out of the isolated profile", async () => {
  const first = await fixture()
  const second = await fixture()
  await symlink(second.root, join(first.root, "isolated-vault"), process.platform === "win32" ? "junction" : "dir")
  expect(await isolatedProfile(first.project, first.env)).toBeUndefined()
})
