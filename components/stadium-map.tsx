"use client";

import { useId } from "react";
import { contourLines } from "@/lib/contours";
import { MAP, SECTORS, type Sector } from "@/lib/stadium";

const LINES = contourLines(16);

export type Paint = { fill: string; ink: string; faded?: boolean };

type MapProps = {
  /** Turned upright, so it fills a phone screen. */
  upright?: boolean;
  paint(sector: Sector): Paint;
  /** What a screen reader says for a sector. */
  describe(sector: Sector): string;
  selected?: string | null;
  onSelect?(sectorId: string): void;
  pitch?: string;
  /** Draws the mountain around the stadium. */
  contours?: boolean;
  className?: string;
};

function box(s: Sector, upright: boolean) {
  return upright ? { x: MAP.height - s.y - s.h, y: s.x, w: s.h, h: s.w } : { x: s.x, y: s.y, w: s.w, h: s.h };
}

export function StadiumMap({
  upright = false,
  paint,
  describe,
  selected,
  onSelect,
  pitch = "none",
  contours,
  className,
}: MapProps) {
  const [w, h] = upright ? [MAP.height, MAP.width] : [MAP.width, MAP.height];
  // Turns the landscape drawing a quarter clockwise, the same way box() does.
  const turn = upright ? `matrix(0 1 -1 0 ${MAP.height} 0)` : undefined;
  const fade = useId();
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      overflow="visible"
      className={className}
      role={onSelect ? "group" : "img"}
      aria-label="Stadion planı"
    >
      {contours && (
        <g mask={upright ? `url(#${fade})` : undefined} fill="none" stroke="currentColor" aria-hidden="true">
          {/* On phones the lines fade out before they reach the match details above the map. */}
          {upright && (
            <mask id={fade} maskUnits="userSpaceOnUse" x="-1500" y="-1500" width="4000" height="5000">
              <linearGradient id={`${fade}-g`} gradientUnits="userSpaceOnUse" x1="0" y1="-190" x2="0" y2="-20">
                <stop stopColor="#000" />
                <stop offset="1" stopColor="#fff" />
              </linearGradient>
              <rect x="-1500" y="-1500" width="4000" height="5000" fill={`url(#${fade}-g)`} stroke="none" />
            </mask>
          )}
          <g transform={turn}>
            {LINES.map((d, i) => (
              <path key={i} d={d} strokeWidth={i % 5 ? 2 : 3.2} strokeOpacity={i % 5 ? 0.24 : 0.5} />
            ))}
          </g>
        </g>
      )}
      <g transform={turn} fill="none" stroke="currentColor" aria-hidden="true">
        <rect x="170" y="155" width="660" height="390" fill={pitch} strokeWidth="4" />
        <path d="M500 155V545M170 260H262V440H170M830 260H738V440H830" strokeWidth="4" />
        <circle cx="500" cy="350" r="62" strokeWidth="4" />
      </g>
      {SECTORS.map((s) => {
        const b = box(s, upright),
          isSelected = selected === s.id;
        const { fill, ink, faded } = paint(s);
        const pale = faded && !isSelected;
        return (
          <g
            key={s.id}
            className={`group/sector outline-none ${onSelect ? "cursor-pointer" : ""}`}
            {...(onSelect && {
              role: "button",
              tabIndex: 0,
              "aria-pressed": isSelected,
              "aria-label": describe(s),
              onClick: () => onSelect(s.id),
              onKeyDown: (e: React.KeyboardEvent) => {
                if (e.key !== "Enter" && e.key !== " ") return;
                e.preventDefault();
                onSelect(s.id);
              },
            })}
          >
            <rect
              x={b.x}
              y={b.y}
              width={b.w}
              height={b.h}
              fill={isSelected ? "var(--color-sun)" : fill}
              fillOpacity={pale ? 0.28 : 1}
              className={`transition-[fill] duration-150 ${onSelect && !isSelected ? "group-hover/sector:fill-sun group-hover/sector:[fill-opacity:1]" : ""} stroke-transparent group-focus-visible/sector:stroke-ink`}
              strokeWidth="6"
            />
            <text
              x={b.x + b.w / 2}
              y={b.y + b.h / 2 + 9}
              textAnchor="middle"
              fontSize="25"
              fill={isSelected || pale ? "var(--color-ink)" : ink}
              fillOpacity={pale ? 0.7 : 1}
              className={`pointer-events-none font-display ${onSelect && !isSelected ? "group-hover/sector:fill-ink" : ""}`}
            >
              {s.id}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/** Upright on phones, lying down on wider screens. Only the visible one is announced. */
export function ResponsiveStadiumMap({ className = "", ...props }: Omit<MapProps, "upright">) {
  return (
    <>
      <StadiumMap {...props} upright className={`md:hidden ${className}`} />
      <StadiumMap {...props} className={`hidden md:block ${className}`} />
    </>
  );
}
