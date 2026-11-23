import type { JSX } from "solid-js"

// A subview supplies reactive heading content while the same pane header
// and tablist stay mounted.
export type PaneHeading = {
  readonly title: string
  back(): void
  actions(): JSX.Element
}
