import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { AVATAR_SOLIDS, GRADIENT_PRESETS, randomAvatar, resolveDither, type AvatarGradient, type BotAvatar } from "../lib/appearance";
import { BotIcon } from "./bot-icon";

const CATEGORIES = [
  { id: "shape", label: "Shape" },
  { id: "gradient", label: "Gradient" },
] as const;

type Category = (typeof CATEGORIES)[number]["id"];

export function AvatarAppearance({ avatar, onChange, showRandomize = true }: { avatar: BotAvatar; onChange: (avatar: BotAvatar) => void; showRandomize?: boolean }) {
  const [category, setCategory] = useState<Category>("shape");
  const { solid, from, to } = resolveDither(avatar);
  const gradient = { from, to };
  // The legacy colour follows the highlight so older clients keep a sane fill.
  const setGradient = (gradient: AvatarGradient) => onChange({ ...avatar, color: gradient.to, gradient });
  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div role="group" aria-label="Appearance category" className="flex min-w-0 flex-wrap gap-1">
          {CATEGORIES.map((entry) => (
            <Button key={entry.id} type="button" variant="ghost" size="sm" className="h-7 px-2" aria-pressed={category === entry.id} onClick={() => setCategory(entry.id)}>
              {entry.label}
            </Button>
          ))}
        </div>
        {showRandomize ? <Button type="button" variant="outline" size="sm" className="h-7 shrink-0" onClick={() => onChange(randomAvatar())}>
          Randomize appearance
        </Button> : null}
      </div>
      {category === "shape" ? (
        <div role="group" aria-label="Shape" className="grid grid-cols-6 gap-1">
          {AVATAR_SOLIDS.map((option) => (
            <Tooltip key={option.id}>
              <TooltipTrigger asChild>
                <Button type="button" variant="ghost" size="icon" className="h-10 w-full [&_svg]:size-8" aria-label={option.label} aria-pressed={solid === option.id} onClick={() => onChange({ ...avatar, solid: option.id })}>
                  <BotIcon avatar={{ ...avatar, solid: option.id }} size={32} />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{option.label}</TooltipContent>
            </Tooltip>
          ))}
        </div>
      ) : null}
      {category === "gradient" ? (
        <fieldset>
          <legend className="mb-1.5 text-xs font-medium text-muted-foreground">Gradient</legend>
          <div role="group" aria-label="Gradient presets" className="flex flex-wrap items-center gap-1.5">
            {GRADIENT_PRESETS.map((preset) => (
              <Tooltip key={preset.id}>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    className="rounded-md p-0.5 ring-offset-2 aria-pressed:ring-2 aria-pressed:ring-foreground"
                    aria-label={preset.label}
                    aria-pressed={from === preset.from && to === preset.to}
                    onClick={() => setGradient({ from: preset.from, to: preset.to })}
                  >
                    <BotIcon avatar={{ ...avatar, solid: "sphere", gradient: { from: preset.from, to: preset.to } }} size={28} />
                  </button>
                </TooltipTrigger>
                <TooltipContent>{preset.label}</TooltipContent>
              </Tooltip>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
              Shadow
              <input type="color" className="size-6 cursor-pointer rounded border-0 bg-transparent p-0" aria-label="Shadow color" value={from} onChange={(event) => setGradient({ ...gradient, from: event.target.value })} />
            </label>
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
              Highlight
              <input type="color" className="size-6 cursor-pointer rounded border-0 bg-transparent p-0" aria-label="Highlight color" value={to} onChange={(event) => setGradient({ ...gradient, to: event.target.value })} />
            </label>
          </div>
        </fieldset>
      ) : null}
    </div>
  );
}
