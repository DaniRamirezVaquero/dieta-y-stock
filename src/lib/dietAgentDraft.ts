import { catalogErrorMessage, LOAD_FAILED, SAVE_FAILED } from '@/lib/catalogErrors'
import { failure, type Result } from '@/lib/result'
import { supabase } from '@/lib/supabase'

// La dieta que un agente (Muse, Claude) dejó por el MCP como borrador de la casa: texto JSON ya validado.
export type AgentDraft = { text: string; createdAt: string }

export async function fetchAgentDraft(householdId: string): Promise<Result<AgentDraft | null>> {
  const { data, error } = await supabase
    .from('diet_import_drafts')
    .select('text, created_at')
    .eq('household_id', householdId)
    .maybeSingle()
  if (error) return failure(LOAD_FAILED)
  return { data: data ? { text: data.text, createdAt: data.created_at } : null, error: null }
}

export async function discardAgentDraft(householdId: string): Promise<Result<null>> {
  const { error } = await supabase.from('diet_import_drafts').delete().eq('household_id', householdId)
  if (error) return failure(catalogErrorMessage(error, SAVE_FAILED))
  return { data: null, error: null }
}
