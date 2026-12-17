"use client";

import { useEffect, useState } from "react";
import { Pause, Play } from "lucide-react";
import { EditablePhoto, usePortalContent } from "./portal-editor";
import { useLanguage } from "./language-provider";
import "./hero-cover-carousel.css";

const photos = [
  { key: "home.photo.0", src: "/images/msa-real-hero.jpg", alt: "Real Miami Skate Academy coaching and skater experiences" },
  { key: "home.cover.photo.1", src: "/images/msa-real-family.jpg", alt: "Miami Skate Academy skaters together at the skatepark" },
  { key: "home.cover.photo.2", src: "/images/msa-real-login.jpg", alt: "An MSA skater proudly holding his skateboard" },
];

export default function HeroCoverCarousel() {
  const { editing } = usePortalContent();
  const { t } = useLanguage();
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(true);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(preference.matches);
    update();
    preference.addEventListener("change", update);
    return () => preference.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (paused || hovered || editing || reducedMotion) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") setActive((value) => (value + 1) % photos.length);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [paused, hovered, editing, reducedMotion]);

  // Keep the existing editable cover key and its saved photo adjustments intact.
  const visible = editing ? 0 : active;
  return <div className="hero-cover-carousel" onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
    {photos.map((photo, index) => <EditablePhoto
      key={photo.key} contentKey={photo.key} label={index === 0 ? "Homepage hero" : `Homepage cover photo ${index + 1}`}
      src={photo.src} alt={photo.alt} fill priority={index === 0} loading={index === 0 ? undefined : "eager"}
      sizes="(max-width: 900px) 100vw, 50vw"
      className="hero-cover-photo" data-active={index === visible ? "true" : "false"}
      aria-hidden={index !== visible}
      style={{ opacity: index === visible ? 1 : 0, pointerEvents: index === visible ? "auto" : "none" }}
    />)}
    {!editing && <div className="hero-cover-controls" role="group" aria-label={t("Cover photos")}>
      <button type="button" aria-label={t(paused || reducedMotion ? "Play cover photos" : "Pause cover photos")}
        onClick={() => { setPaused((value) => reducedMotion ? false : !value); setReducedMotion(false); }}>
        {paused || reducedMotion ? <Play size={15} /> : <Pause size={15} />}
      </button>
      {photos.map((photo, index) => <button type="button" key={photo.key}
        aria-label={`${t("Show cover photo")} ${index + 1}`} aria-pressed={index === visible}
        onClick={() => { setActive(index); setPaused(true); }}><span /></button>)}
    </div>}
  </div>;
}
