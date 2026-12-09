import { Link } from 'react-router';
import type { WorldConfig } from '@/types/world';

/**
 * Preview card for a world. The artwork is a CSS-only "postcard" built from the
 * world's own palette, so cards stay in sync with the 3D scene without
 * shipping screenshots. Real preview renders can replace it later.
 */
export function WorldCard({ world, isLastVisited }: { world: WorldConfig; isLastVisited: boolean }) {
  const env = world.environment;
  const style = world.buildingStyle;

  return (
    <Link
      to={`/world/${world.id}`}
      className="group block overflow-hidden rounded-2xl ring-1 ring-paper/10 transition hover:-translate-y-1 hover:ring-paper/40"
      style={{ backgroundColor: world.ui.surface, color: world.ui.text }}
    >
      <div
        aria-hidden
        className="relative h-48 overflow-hidden"
        style={{ background: `linear-gradient(180deg, ${env.skyColor} 0%, ${env.fogColor} 70%)` }}
      >
        <Skyline wall={style.wallColor} roof={style.roofColor} trim={style.trimColor} shape={style.roofShape} />
        <div className="absolute inset-x-0 bottom-0 h-10" style={{ backgroundColor: env.groundColor }} />
        <div
          className="absolute bottom-0 left-1/2 h-10 w-24 -translate-x-1/2"
          style={{ backgroundColor: env.pathColor, clipPath: 'polygon(35% 0, 65% 0, 100% 100%, 0 100%)' }}
        />
      </div>

      <div className="p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-2xl">{world.name}</h2>
          {isLastVisited && (
            <span
              className="rounded-full px-2.5 py-0.5 text-xs"
              style={{ backgroundColor: world.ui.accent, color: world.ui.surface }}
            >
              Last visited
            </span>
          )}
        </div>
        <p className="mt-1 text-sm opacity-70">{world.tagline}</p>
        <p className="mt-4 text-sm leading-relaxed opacity-85">{world.description}</p>
        <span className="mt-6 inline-block text-sm font-medium" style={{ color: world.ui.accent }}>
          Enter {world.name} <span className="inline-block transition group-hover:translate-x-1">→</span>
        </span>
      </div>
    </Link>
  );
}

function Skyline({
  wall,
  roof,
  trim,
  shape,
}: {
  wall: string;
  roof: string;
  trim: string;
  shape: WorldConfig['buildingStyle']['roofShape'];
}) {
  const houses = [
    { left: '8%', width: 22, height: 46 },
    { left: '38%', width: 26, height: 60 },
    { left: '70%', width: 20, height: 40 },
  ];
  return (
    <>
      {houses.map((h, i) => (
        <div key={i} className="absolute bottom-10" style={{ left: h.left, width: `${h.width}%` }}>
          <div
            style={{
              backgroundColor: roof,
              height: shape === 'flat' ? 6 : 26,
              clipPath:
                shape === 'gable'
                  ? 'polygon(50% 0, 100% 100%, 0 100%)'
                  : shape === 'dome'
                    ? 'ellipse(45% 100% at 50% 100%)'
                    : undefined,
            }}
          />
          <div style={{ backgroundColor: wall, height: h.height, borderTop: `3px solid ${trim}` }} />
        </div>
      ))}
    </>
  );
}
