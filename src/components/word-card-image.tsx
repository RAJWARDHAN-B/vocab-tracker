"use client";

import { useState } from "react";

export function WordCardImage({ src, caption, word }: { src: string; caption: string | null; word: string }) {
  const [failed, setFailed] = useState(false);

  return (
    <figure className={`word-detail-image word-slideshow-image${caption ? " has-caption" : ""}`}>
      {failed ? (
        <div className="image-fallback">Image unavailable</div>
      ) : (
        <img
          src={src}
          alt={caption || `Image for ${word}`}
          onError={() => setFailed(true)}
          ref={(image) => {
            if (image?.complete && image.naturalWidth === 0) setFailed(true);
          }}
        />
      )}
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}
