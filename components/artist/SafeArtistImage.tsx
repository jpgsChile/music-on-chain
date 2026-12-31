import Image from "next/image";
import { isInlineMedia } from "@/lib/artist-profile/publicMedia";

interface SafeArtistImageProps {
  src: string;
  alt?: string;
  className?: string;
  sizes?: string;
  fill?: boolean;
  priority?: boolean;
}

export default function SafeArtistImage({
  src,
  alt = "",
  className,
  sizes,
  fill,
  priority,
}: SafeArtistImageProps) {
  if (isInlineMedia(src) || src.startsWith("http://") || src.startsWith("https://")) {
    if (fill) {
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} className={`absolute inset-0 h-full w-full object-cover ${className ?? ""}`} />
      );
    }
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} alt={alt} className={className} />
    );
  }

  return (
    <Image
      src={src}
      alt={alt}
      fill={fill}
      className={className}
      sizes={sizes}
      priority={priority}
    />
  );
}
