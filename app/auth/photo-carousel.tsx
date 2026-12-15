"use client";

import { EditablePhoto } from "../portal-editor";
import { useEffect, useState } from "react";

// Only approved real MSA photo-bank images belong in rotating website carousels.
const photos = [
  "/images/msa-real-login.jpg",
  "/images/msa-real-hero.jpg",
  "/images/msa-real-family.jpg",
];

export default function AuthPhotoCarousel() {
  const [active, setActive] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setActive((current) => (current + 1) % photos.length);
    }, 3000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="auth-photo-carousel" aria-hidden="true">
      {photos.map((src, index) => (
        <EditablePhoto contentKey={"auth.carousel.photo." + index} label={"Sign-in carousel photo " + (index + 1)}
          key={src}
          src={src}
          alt=""
          fill
          priority={index === 0}
          sizes="100vw"
          className={index === active ? "active" : ""}
        />
      ))}
      <div className="auth-photo-wash" />
    </div>
  );
}
