/* eslint-disable @next/next/no-img-element */
import {
  galleryAvatar,
  initialsOf,
  type GalleryAvatar,
} from "@/lib/coach-avatars";
import { cn } from "@/lib/utils";

/** Dibujo de la galería (SVG, cuadrado). */
export function GalleryAvatarArt({ avatar }: { avatar: GalleryAvatar }) {
  const { bg, skin, hair, shirt, style } = avatar;
  return (
    <svg viewBox="0 0 100 100" className="size-full" aria-hidden="true">
      <rect width="100" height="100" fill={bg} />
      {style === "long" && (
        <path
          d="M29 42 C28 22 40 15 50 15 C61 15 72 22 71 42 L73 70 C64 75 36 75 27 70 Z"
          fill={hair}
        />
      )}
      <path
        d="M12 100 C12 80 28 71 50 71 C72 71 88 80 88 100 Z"
        fill={shirt}
      />
      <rect x="43" y="58" width="14" height="15" rx="4" fill={skin} />
      <path d="M43 66 Q50 71 57 66 L57 73 L43 73 Z" fill="#000" opacity="0.12" />
      <circle cx="32" cy="46" r="4.5" fill={skin} />
      <circle cx="68" cy="46" r="4.5" fill={skin} />
      <ellipse cx="50" cy="44" rx="18" ry="21" fill={skin} />
      {(style === "short" || style === "headband" || style === "long") && (
        <path
          d="M31 43 C29 24 40 17 50 17 C62 17 72 24 69 43 C66 33 59 28 50 28 C41 28 34 33 31 43 Z"
          fill={hair}
        />
      )}
      {style === "bun" && (
        <>
          <circle cx="50" cy="15" r="8" fill={hair} />
          <path
            d="M31 43 C29 24 40 18 50 18 C62 18 72 24 69 43 C66 32 59 27 50 27 C41 27 34 32 31 43 Z"
            fill={hair}
          />
        </>
      )}
      {style === "curly" && (
        <g fill={hair}>
          {[
            [33, 34],
            [36, 26],
            [43, 21],
            [51, 19],
            [59, 21],
            [65, 27],
            [67, 35],
          ].map(([cx, cy]) => (
            <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="7" />
          ))}
        </g>
      )}
      {style === "cap" && (
        <>
          <path
            d="M31 39 C31 22 40 17 50 17 C60 17 69 22 69 39 Z"
            fill={shirt}
          />
          <path d="M48 36 L84 37 C84 41 72 43 48 40 Z" fill={shirt} />
          <circle cx="50" cy="18" r="2" fill={bg} />
        </>
      )}
      {style === "headband" && (
        <rect x="31" y="31" width="38" height="5" rx="2.5" fill="#D6FF38" stroke="#050505" strokeWidth="0.8" />
      )}
      {style === "bald" && (
        <path d="M33 40 C33 30 40 25 46 24" stroke="#fff" strokeOpacity="0.35" strokeWidth="3" fill="none" strokeLinecap="round" />
      )}
      <circle cx="43" cy="47" r="2.2" fill="#1C1C1C" />
      <circle cx="57" cy="47" r="2.2" fill="#1C1C1C" />
      <path
        d="M44 55 Q50 60 56 55"
        stroke="#1C1C1C"
        strokeWidth="2"
        fill="none"
        strokeLinecap="round"
      />
      <circle cx="80" cy="82" r="8" fill="#D6FF38" stroke="#050505" strokeWidth="1" />
      <path d="M73 79 Q80 82 87 79 M73 85 Q80 82 87 85" stroke="#fff" strokeWidth="1.2" fill="none" />
    </svg>
  );
}

/**
 * Foto o avatar del monitor: dibujo de la galería, foto (de la ficha o de su
 * cuenta) o, si no hay nada, sus iniciales.
 */
export function CoachAvatar({
  avatar,
  fallbackImage,
  name,
  className,
}: {
  avatar?: string | null;
  fallbackImage?: string | null;
  name: string;
  className?: string;
}) {
  const art = galleryAvatar(avatar);
  const photo = !art && avatar ? avatar : !avatar ? fallbackImage : null;
  return (
    <span
      className={cn(
        "relative block shrink-0 overflow-hidden rounded-full bg-[#050505] [container-type:inline-size]",
        className
      )}
    >
      {art ? (
        <GalleryAvatarArt avatar={art} />
      ) : photo ? (
        <img
          src={photo}
          alt={name}
          className="size-full object-cover"
          loading="lazy"
        />
      ) : (
        <span className="flex size-full items-center justify-center text-[38cqw] font-black text-[#D6FF38]">
          {initialsOf(name)}
        </span>
      )}
    </span>
  );
}
