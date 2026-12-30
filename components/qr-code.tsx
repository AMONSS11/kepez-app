import { useMemo } from "react";
import { qrMatrix } from "@/lib/qr";

const BORDER = 4; // The blank margin scanners need.

export function QrCode({ text, label, className }: { text: string; label: string; className?: string }) {
  const { size, path } = useMemo(() => {
    const rows = qrMatrix(text);
    let d = "";
    // One rectangle per run of dark squares, so no hairlines show between them.
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        if (!row[x]) continue;
        const start = x;
        while (row[x + 1]) x++;
        d += `M${start + BORDER} ${y + BORDER}h${x - start + 1}v1h-${x - start + 1}z`;
      }
    });
    return { size: rows.length + BORDER * 2, path: d };
  }, [text]);
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label={label}
      className={className}
    >
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
