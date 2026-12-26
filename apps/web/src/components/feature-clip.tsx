import { useEffect, useRef } from "react"

/**
 * One theme's recording of a feature. It loads and plays only while on
 * screen, as a page of autoplaying videos would download them all. With
 * reduced motion it waits to be played instead, showing its poster.
 */
function Clip({
  src,
  poster,
  label,
  className,
}: {
  src: string
  poster: string
  label: string
  className: string
}) {
  const ref = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    const video = ref.current
    if (!video) return
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      video.controls = true
      return
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        // The other theme's clip is display:none, so it never intersects and
        // is never fetched.
        if (entry?.isIntersecting) {
          // Autoplay blocked: the poster stays up.
          video.play().catch(() => {})
        } else {
          video.pause()
        }
      },
      { threshold: 0.25 }
    )
    observer.observe(video)
    return () => observer.disconnect()
  }, [])

  return (
    <video
      ref={ref}
      src={src}
      poster={poster}
      width={1264}
      height={432}
      muted
      loop
      playsInline
      preload="none"
      aria-label={label}
      className={className}
    />
  )
}

/**
 * A feature's recording in both themes, toggled by the theme class for the
 * same reason the stills are (see Feature).
 */
export function FeatureClip({ clip, label }: { clip: string; label: string }) {
  return (
    <>
      <Clip
        src={`/features/light/${clip}.mp4`}
        poster={`/features/light/${clip}.png`}
        label={label}
        className="block h-auto w-full dark:hidden"
      />
      <Clip
        src={`/features/dark/${clip}.mp4`}
        poster={`/features/dark/${clip}.png`}
        label={label}
        className="hidden h-auto w-full dark:block"
      />
    </>
  )
}
