"use client";

import { useState } from "react";
import Image, { type ImageProps } from "next/image";

const FALLBACK_SRC = "/images/product-fallback.svg";

// next/image with a local placeholder when the remote product photo fails
// (expired marketplace image, network error). The box size comes from the
// parent, so swapping the source never shifts layout.
export default function ProductImage({ src, alt, ...rest }: ImageProps) {
  const [failed, setFailed] = useState(false);
  return (
    <Image
      {...rest}
      src={failed ? FALLBACK_SRC : src}
      alt={alt}
      unoptimized={failed || rest.unoptimized}
      onError={() => setFailed(true)}
    />
  );
}
