import canyon from "@/assets/course/canyon.webp";
import grove from "@/assets/course/grove.webp";
import lighthouse from "@/assets/course/lighthouse.webp";
import type { Chapter } from "@/game/content";

const PREVIEWS = { forest: grove, crystals: canyon, beacon: lighthouse };

export function CoursePreview({ chapter, className = "" }: { chapter: Chapter; className?: string }) {
  return (
    <div className={`chapter-art ${className}`} aria-hidden="true">
      <img src={PREVIEWS[chapter.icon]} alt="" width={800} height={460} draggable={false} />
      <div className="pointer-events-none absolute inset-0 bg-linear-to-t from-[#120a2c]/75 via-transparent to-transparent" />
    </div>
  );
}