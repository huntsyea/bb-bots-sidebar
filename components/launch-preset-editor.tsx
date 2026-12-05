import {
  experimental_ProviderModelPicker as ProviderModelPicker,
  experimental_PermissionModePicker as PermissionModePicker,
} from "@get-bb/plugin-sdk/app";
import type { LaunchPreset } from "../lib/launch-preset";
import { useId, type Dispatch, type SetStateAction } from "react";
import { SettingsRowList, SettingsWithControl } from "./ui/settings-section";
import { COARSE_POINTER_TEXT_BASE_CLASS } from "./ui/coarse-pointer-sizing";

const CHECK_LABEL_CLASS = "flex min-h-8 items-center gap-2.5 text-sm text-foreground";
export const NATIVE_SELECT_CLASS = `h-9 w-full rounded-md border border-input bg-transparent px-2 text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50 max-md:pointer-coarse:h-10 @min-[36rem]/settings:w-56 ${COARSE_POINTER_TEXT_BASE_CLASS}`;
export const TEXT_AREA_CLASS = `block w-full resize-y rounded-md border border-input bg-transparent px-3 py-2 text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50 ${COARSE_POINTER_TEXT_BASE_CLASS}`;

/** The defaults a bot's new conversations start with: model, permissions, workspace and a starter prompt. */
export function LaunchPresetEditor({ value, onChange, hostId, disabled }: {
  value: LaunchPreset;
  onChange: Dispatch<SetStateAction<LaunchPreset>>;
  hostId: string;
  disabled: boolean;
}) {
  const execution = value.execution;
  const routing = hostId ? { kind: "host" as const, hostId } : undefined;
  const promptId = useId();
  return <fieldset disabled={disabled} className="min-w-0">
    <SettingsRowList>
      <div className="space-y-2 py-2.5 first:pt-0">
        <label className={CHECK_LABEL_CLASS}>
          <input type="checkbox" className="size-4 accent-primary" checked={execution !== null} onChange={(event) => onChange({ ...value, execution: event.target.checked ? { providerId: "", model: "", reasoningLevel: "medium", permissionMode: null } : null })} />
          Use a preferred model
        </label>
        {execution ? <div className="space-y-2 pl-[1.625rem]">
          <ProviderModelPicker value={execution} routing={routing} disabled={disabled || !hostId} className="h-9 max-w-full" onChange={(selection) => onChange(current => current.execution ? { ...current, execution: { ...selection, permissionMode: current.execution.permissionMode } } : current)} />
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <label className={`${CHECK_LABEL_CLASS} text-subtle-foreground`}>
              <input type="checkbox" className="size-4 accent-primary" checked={execution.permissionMode !== null} disabled={disabled || !execution.providerId} onChange={(event) => onChange({ ...value, execution: { ...execution, permissionMode: event.target.checked ? "accept-edits" : null } })} />
              Custom permissions
            </label>
            {execution.permissionMode !== null ? <PermissionModePicker providerId={execution.providerId} value={execution.permissionMode} routing={routing} disabled={disabled || !hostId} align="start" className="h-8" onChange={(permissionMode) => onChange(current => current.execution?.providerId === execution.providerId && current.execution.permissionMode !== null ? { ...current, execution: { ...current.execution, permissionMode } } : current)} /> : null}
          </div>
        </div> : <p className="pl-[1.625rem] text-xs leading-snug text-subtle-foreground/75">New conversations use the project’s model and permissions.</p>}
      </div>
      <div className="py-2.5">
        <SettingsWithControl label="Project workspace" description="Used by + when this bot owns a project. Personal chats stay personal.">
          <select aria-label="Project workspace" className={NATIVE_SELECT_CLASS} value={value.workspace} onChange={(event) => onChange({ ...value, workspace: event.target.value as LaunchPreset["workspace"] })}>
            <option value="checkout">Project checkout</option>
            <option value="worktree">Fresh worktree</option>
          </select>
        </SettingsWithControl>
      </div>
      <div className="space-y-2 py-2.5 last:pb-0">
        <div>
          <label htmlFor={promptId} className="text-sm text-foreground">Starter prompt</label>
          <p className="mt-0.5 text-xs leading-snug text-subtle-foreground/75">Prefills an empty draft. You can change everything before sending.</p>
        </div>
        <textarea id={promptId} className={`${TEXT_AREA_CLASS} min-h-24`} value={value.initialPrompt} maxLength={8192} onKeyDown={(event) => event.stopPropagation()} onKeyUp={(event) => event.stopPropagation()} onChange={(event) => onChange({ ...value, initialPrompt: event.target.value })} placeholder="An optional starting point for new conversations…" />
      </div>
    </SettingsRowList>
  </fieldset>;
}
