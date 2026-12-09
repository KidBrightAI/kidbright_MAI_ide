import { useI18n } from "vue-i18n"
import { useWorkspaceStore } from "@/store/workspace"

// The words of the step-by-step help for the project's extension. Several
// extensions share the same help pages (their configs point `instructions`
// at the same files); each names its own words with `instructionsKey`
// (instructions.<x> in src/locales/*/instructions.json), and what that set
// does not have comes from the pages' own set, `base`.
// Returns the key path to give $t or <I18nT>.
export function useInstructionText(base) {
  const { te } = useI18n({ useScope: "global" })
  const workspaceStore = useWorkspaceStore()

  return key => {
    const own = workspaceStore.extension?.instructionsKey
    const path = own ? `${own}.${key}` : null

    return path && te(path) ? path : `${base}.${key}`
  }
}
