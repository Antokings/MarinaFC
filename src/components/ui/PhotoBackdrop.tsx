import { bannerImages } from '../../config/gallery'

/** Club photo across the top of app-style pages (My bookings, Admin), fading into the page. */
export function PhotoBackdrop({ src = bannerImages.book }: { src?: string }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[66vw] max-h-[460px] overflow-hidden sm:h-[460px]" aria-hidden="true">
      <img src={src} alt="" width={1920} height={1269} className="mx-auto h-full w-full max-w-[2400px] object-cover object-[50%_40%] opacity-80 min-[2400px]:[mask-image:linear-gradient(to_right,transparent,black_10%,black_90%,transparent)]" />
      <div className="absolute inset-0 bg-gradient-to-b from-ink/50 via-ink/40 to-ink" />
    </div>
  )
}
