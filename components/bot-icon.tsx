import { resolveDither, type BotAvatar } from "../lib/appearance";
import { ditherSolid, gridForSize } from "../lib/dither";

const FRAMES = [0, 1, 2, 3] as const;

export function BotIcon({
  avatar,
  size = 30,
  label,
  working = false,
  selected = false,
}: {
  avatar: BotAvatar;
  size?: number;
  label?: string;
  working?: boolean;
  selected?: boolean;
}) {
  const grid = gridForSize(size);
  const { solid, from, to } = resolveDither(avatar);
  // Ordered dithering is deterministic and memoized, so stacking the shimmer
  // frames costs nothing beyond a couple of cached path lookups.
  const frames = FRAMES.map((frame) => ({ frame, ...ditherSolid(solid, grid, frame) }));
  const face = frames[0]!;
  return (
    <svg
      className={`bot-avatar${working ? " bot-state-working" : ""}`}
      width={size}
      height={size}
      viewBox={`0 0 ${grid} ${grid}`}
      shapeRendering="crispEdges"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      data-color={avatar.color}
      data-shape={avatar.shape}
      data-expression={avatar.expression}
      data-motion={avatar.motion}
      data-solid={solid}
      data-gradient-from={from}
      data-gradient-to={to}
    >
      {working ? frames.map(({ frame, shade, light }) => (
        <g key={frame} className="bot-dither-frame" data-frame={frame}>
          <path fill={from} d={shade} />
          <path fill={to} d={light} />
        </g>
      )) : (
        <>
          <path fill={from} d={face.shade} />
          <path fill={to} d={face.light} />
        </>
      )}
      {selected ? <rect className="bot-selected-ring" x="0.375" y="0.375" width={grid - 0.75} height={grid - 0.75} rx="0.5" fill="none" strokeWidth="0.75" /> : null}
    </svg>
  );
}
