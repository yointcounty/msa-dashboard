"use client";

import { EditableText, EditablePhoto, EditableSection, VisibleSectionLink } from "./portal-editor";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  CalendarDays,
  Check,
  ChevronDown,
  Menu,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trophy,
  Users,
  X,
} from "lucide-react";
import InstallAppButton from "./install-app";
import HomePhotoCarousel from "./home-photo-carousel";
import { getAccount, ParentAccount } from "./lib/auth";
import "./home-app.css";

const faqs = [
  [
    "Is MSA beginner-friendly?",
    "Absolutely. Coaches meet each skater at their current level and focus first on safety, balance, board control, and confidence.",
  ],
  [
    "Where do lessons happen?",
    "Lessons can take place at local skateparks, nearby public parks, or an appropriate home practice area across Miami, Hollywood, and nearby South Florida communities.",
  ],
  [
    "What can skaters and parents track?",
    "The private dashboard brings upcoming sessions, trick checklists, progress milestones, and coach notes into one easy place.",
  ],
];

export default function Home() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [account, setAccount] = useState<ParentAccount | null>(null);

  useEffect(() => {
    void getAccount().then(setAccount);
  }, []);

  return (
    <main className="site-shell">
      <nav className="topbar" aria-label="Primary navigation">
        <Link href="/" className="brand-lockup" aria-label="Miami Skate Academy home">
          <span className="brand-mark">MSA</span>
          <span><EditableText as="b" contentKey="home.text.0" label="MIAMI SKATE">{"MIAMI SKATE"}</EditableText><EditableText as="small" contentKey="home.text.1" label="ACADEMY">{"ACADEMY"}</EditableText></span>
        </Link>
        <div className="desktop-nav">
          <VisibleSectionLink sectionKey="home.section.programs" href="#programs">Programs</VisibleSectionLink>
          <VisibleSectionLink sectionKey="home.section.app" href="#app">Progress</VisibleSectionLink>
          <VisibleSectionLink sectionKey="home.section.families" href="#families">For families</VisibleSectionLink>
          <VisibleSectionLink sectionKey="home.section.faq" href="#faq">FAQ</VisibleSectionLink>
        </div>
        <div className="nav-actions">
          <InstallAppButton compact />
          <Link href="/coach" className="coach-nav-link">Coach sign in</Link>
          <Link href={account ? "/dashboard" : "/auth/login"} className="text-link">
            {account ? `${account.childName}'s profile` : "Member sign in"}
          </Link>
          <Link href={account ? "/dashboard" : "/auth/signup"} className="button button-small">
            {account ? "Open dashboard" : "Activate access"} <ArrowRight size={16} />
          </Link>
        </div>
        <button className="menu-button" onClick={() => setMenuOpen(!menuOpen)} aria-label="Toggle menu" aria-haspopup="menu" aria-controls="site-menu" aria-expanded={menuOpen}>
          {menuOpen ? <X /> : <Menu />}
        </button>
      </nav>

      {menuOpen && (
        <div id="site-menu" className="mobile-menu" role="menu">
          <VisibleSectionLink sectionKey="home.section.programs" href="#programs" onClick={() => setMenuOpen(false)}>Programs</VisibleSectionLink>
          <VisibleSectionLink sectionKey="home.section.app" href="#app" onClick={() => setMenuOpen(false)}>Progress</VisibleSectionLink>
          <VisibleSectionLink sectionKey="home.section.families" href="#families" onClick={() => setMenuOpen(false)}>For families</VisibleSectionLink>
          <VisibleSectionLink sectionKey="home.section.faq" href="#faq" onClick={() => setMenuOpen(false)}>FAQ</VisibleSectionLink>
          <InstallAppButton />
          <Link href="/coach" className="coach-nav-link" onClick={() => setMenuOpen(false)}>Coach sign in</Link>
          <Link href={account ? "/dashboard" : "/auth/login"} onClick={() => setMenuOpen(false)}>
            {account ? `${account.childName}'s profile` : "Member sign in"}
          </Link>
          <Link href={account ? "/dashboard" : "/auth/signup"} className="button" onClick={() => setMenuOpen(false)}>
            {account ? "Open dashboard" : "Activate access"}
          </Link>
        </div>
      )}

      <EditableSection contentKey="home.section.hero" label="hero" className="hero">
        <div className="hero-copy">
          <p className="eyebrow"><span /> Private member portal</p>
          <EditableText as="h1" contentKey="home.hero.headline" label="home.hero.headline" accentLast>{"YOUR SKATE\nPROGRESS.\nALL HERE."}</EditableText>
          <EditableText as="p" contentKey="home.text.2" label="A private home for enrolled MSA skaters and fami" className="hero-lede">{"A private home for enrolled MSA skaters and families to follow tricks, coach updates, milestones, and upcoming sessions."}</EditableText>
          <div className="hero-actions">
            <Link href={account ? "/dashboard" : "/auth/login"} className="button">
              {account ? "Open skater profile" : "Member sign in"} <ArrowRight size={19} />
            </Link>
            <InstallAppButton />
          </div>
          <div className="trust-row">
            <div className="avatar-stack"><span>JT</span><span>MSA</span><span>YC</span></div>
            <p><EditableText as="b" contentKey="home.text.3" label="Teaching the Art of Skateboarding Is Our Passion">{"Teaching the Art of Skateboarding Is Our Passion"}</EditableText><EditableText as="small" contentKey="home.text.4" label="Growing stronger, one session at a time">{"Growing stronger, one session at a time"}</EditableText></p>
          </div>
        </div>
        <div className="hero-media">
          <EditablePhoto contentKey="home.photo.0" label="Homepage hero" src="/images/msa-real-hero.jpg" alt="Real Miami Skate Academy coaching and skater experiences" fill priority sizes="(max-width: 900px) 100vw, 50vw" />
          <div className="hero-sticker"><Trophy size={24} /><b>SKATE.<br />GROW.<br />BELONG.</b></div>
          <div className="session-card">
            <span className="pulse" />
            <div><EditableText as="small" contentKey="home.text.5" label="NEXT UP">{"NEXT UP"}</EditableText><EditableText as="b" contentKey="home.text.6" label="Weekend Team Session">{"Weekend Team Session"}</EditableText><span>Saturday &amp; Sunday · 9:00 AM</span></div>
            <CalendarDays size={24} />
          </div>
        </div>
      </EditableSection>

      <EditableSection contentKey="home.section.highlights" label="proof strip" className="proof-strip" aria-label="Academy highlights">
        <div><EditableText as="strong" contentKey="home.text.7" label="PASSION">{"PASSION"}</EditableText><span>TEACHING THE ART OF SKATEBOARDING</span></div>
        <div><EditableText as="strong" contentKey="home.text.8" label="2–5">{"2–5"}</EditableText><span>SEMI-PRIVATE GROUP RATIO</span></div>
        <div><EditableText as="strong" contentKey="home.text.9" label="3">{"3"}</EditableText><span>SOUTH FLORIDA AREAS</span></div>
        <div><EditableText as="strong" contentKey="home.text.10" label="ALL">{"ALL"}</EditableText><span>SKILL LEVELS WELCOME</span></div>
      </EditableSection>

      <HomePhotoCarousel />

      <EditableSection contentKey="home.section.programs" label="programs section" className="programs-section" id="programs">
        <div className="programs-intro">
          <p className="eyebrow"><span /> Choose your next step</p>
          <EditableText as="h2" contentKey="home.programs.headline" label="home.programs.headline" accentLast>{"ONE CLEAR\nPATH FORWARD."}</EditableText>
          <EditableText as="p" contentKey="home.text.11" label="Start where your skater is today. We build confi">{"Start where your skater is today. We build confidence first, then turn small wins into a repeatable progression."}</EditableText>
          <a className="button button-dark" href="sms:+17863947314?body=Hi%20JT%2C%20I%27d%20like%20to%20find%20the%20right%20MSA%20program%20for%20my%20skater.">
            Find the right fit <ArrowRight size={18} />
          </a>
        </div>
        <div className="program-grid">
          <article><CalendarDays /><EditableText as="small" contentKey="home.text.12" label="START HERE">{"START HERE"}</EditableText><EditableText as="h3" contentKey="home.text.13" label="First Ride">{"First Ride"}</EditableText><EditableText as="p" contentKey="home.text.14" label="A relaxed first session to learn safety, board f">{"A relaxed first session to learn safety, board feel, and the right next step."}</EditableText></article>
          <article><Trophy /><EditableText as="small" contentKey="home.text.15" label="BUILD FOUNDATIONS">{"BUILD FOUNDATIONS"}</EditableText><EditableText as="h3" contentKey="home.text.16" label="MSA Foundations">{"MSA Foundations"}</EditableText><EditableText as="p" contentKey="home.text.17" label="A focused multi-week path with weekly goals and ">{"A focused multi-week path with weekly goals and a coach update after every session."}</EditableText></article>
          <article><Users /><EditableText as="small" contentKey="home.text.18" label="KEEP PROGRESSING">{"KEEP PROGRESSING"}</EditableText><EditableText as="h3" contentKey="home.text.19" label="Progress Membership">{"Progress Membership"}</EditableText><EditableText as="p" contentKey="home.text.20" label="Consistent coaching, portal access, and a clear ">{"Consistent coaching, portal access, and a clear roadmap that stays with your family."}</EditableText></article>
          <article><Sparkles /><EditableText as="small" contentKey="home.text.21" label="MAKE IT MEMORABLE">{"MAKE IT MEMORABLE"}</EditableText><EditableText as="h3" contentKey="home.text.22" label="Camps & Clinics">{"Camps & Clinics"}</EditableText><EditableText as="p" contentKey="home.text.23" label="School-break sessions, creative skate activities">{"School-break sessions, creative skate activities, and skill-focused clinics for growing skaters."}</EditableText></article>
        </div>
      </EditableSection>

      <EditableSection contentKey="home.section.app" label="app preview section" className="app-preview-section" id="app">
        <div className="app-preview-copy">
          <p className="eyebrow"><span /> The MSA skater app</p>
          <EditableText as="h2" contentKey="home.app.headline" label="home.app.headline" accentLast>{"EVERY TRICK.\nEVERY WIN."}</EditableText>
          <EditableText as="p" contentKey="home.text.24" label="Install the private portal and see exactly what ">{"Install the private portal and see exactly what your skater is learning—from the first drop-in to a clean kickflip. Coaches update progress after sessions; families celebrate the climb."}</EditableText>
          <InstallAppButton />
        </div>
        <div className="phone-preview">
          <div className="phone-top"><span className="brand-mark">MSA</span><EditableText as="small" contentKey="home.text.25" label="ALEX’S ROADMAP">{"ALEX’S ROADMAP"}</EditableText><Smartphone /></div>
          <EditableText as="h3" contentKey="home.text.26" label="MAIN TRICK CHECKLIST">{"MAIN TRICK CHECKLIST"}</EditableText>
          <div className="preview-tricks">
            <div className="preview-trick"><span className="preview-check done"><Check size={17} /></span><span><EditableText as="b" contentKey="home.text.27" label="Kickturn">{"Kickturn"}</EditableText><EditableText as="small" contentKey="home.text.28" label="Strong control both ways">{"Strong control both ways"}</EditableText></span><span className="preview-status green">Mastered</span></div>
            <div className="preview-trick"><span className="preview-check" /><span><EditableText as="b" contentKey="home.text.29" label="Ollie">{"Ollie"}</EditableText><EditableText as="small" contentKey="home.text.30" label="Rolling ollies are landing">{"Rolling ollies are landing"}</EditableText></span><span className="preview-status green">Consistent</span></div>
            <div className="preview-trick"><span className="preview-check" /><span><EditableText as="b" contentKey="home.text.31" label="Drop-in">{"Drop-in"}</EditableText><EditableText as="small" contentKey="home.text.32" label="Building commitment">{"Building commitment"}</EditableText></span><span className="preview-status">Learning</span></div>
            <div className="preview-trick"><span className="preview-check" /><span><EditableText as="b" contentKey="home.text.33" label="Kickflip">{"Kickflip"}</EditableText><EditableText as="small" contentKey="home.text.34" label="Next milestone">{"Next milestone"}</EditableText></span><span className="preview-status">Not started</span></div>
          </div>
        </div>
        <div className="app-badge">INSTALL<br />THE APP</div>
      </EditableSection>

      <EditableSection contentKey="home.section.families" label="family section" className="family-section" id="families">
        <div className="family-photo">
          <EditablePhoto contentKey="home.photo.1" label="Families photo" src="/images/msa-real-family.jpg" alt="Miami Skate Academy skaters together at the skatepark" fill sizes="(max-width: 900px) 100vw, 48vw" />
          <div className="photo-caption"><Sparkles /><span><EditableText as="b" contentKey="home.text.35" label="Real progress.">{"Real progress."}</EditableText><EditableText as="small" contentKey="home.text.36" label="Celebrated together.">{"Celebrated together."}</EditableText></span></div>
        </div>
        <div className="family-copy">
          <p className="eyebrow"><span /> Built for busy families</p>
          <EditableText as="h2" contentKey="home.families.headline" label="home.families.headline" accentLast accentPrefix="JOURNEY, ">{"YOUR SKATER’S\nJOURNEY, IN VIEW."}</EditableText>
          <EditableText as="p" contentKey="home.text.37" label="The MSA Parent Portal keeps the details close an">{"The MSA Parent Portal keeps the details close and the progress clear, so every family can spend less time chasing updates and more time cheering."}</EditableText>
          <ul>
            <li><CalendarDays /><span><EditableText as="b" contentKey="home.text.38" label="Session schedule">{"Session schedule"}</EditableText><EditableText as="small" contentKey="home.text.39" label="See what’s next and stay ready.">{"See what’s next and stay ready."}</EditableText></span></li>
            <li><Trophy /><span><EditableText as="b" contentKey="home.text.40" label="Progress milestones">{"Progress milestones"}</EditableText><EditableText as="small" contentKey="home.text.41" label="Follow skills as they click.">{"Follow skills as they click."}</EditableText></span></li>
            <li><ShieldCheck /><span><EditableText as="b" contentKey="home.text.42" label="Coach updates">{"Coach updates"}</EditableText><EditableText as="small" contentKey="home.text.43" label="Stay connected after every session.">{"Stay connected after every session."}</EditableText></span></li>
          </ul>
          <Link href={account ? "/dashboard" : "/auth/login"} className="button button-dark">
            {account ? "Open skater profile" : "Open parent portal"} <ArrowRight size={18} />
          </Link>
        </div>
      </EditableSection>

      <EditableSection contentKey="home.section.faq" label="section faq section" className="section faq-section" id="faq">
        <div>
          <p className="eyebrow"><span /> Good to know</p>
          <EditableText as="h2" contentKey="home.faq.headline" label="home.faq.headline" accentLast>{"FAMILY\nQUESTIONS."}</EditableText>
          <p>Everything you need before the first session. Still wondering? Call or text <a href="tel:+17863947314">786-394-7314</a>.</p>
        </div>
        <div className="faq-list">
          {faqs.map(([q, a], index) => (
            <button key={q} className="faq-item" onClick={() => setOpenFaq(openFaq === index ? null : index)} aria-expanded={openFaq === index}>
              <span><EditableText as="b" contentKey={"home.faq.question." + index} label={"FAQ question " + (index + 1)}>{q}</EditableText>{openFaq === index && <EditableText as="p" contentKey={"home.faq.answer." + index} label={"FAQ answer " + (index + 1)}>{a}</EditableText>}</span>
              <ChevronDown className={openFaq === index ? "rotated" : ""} />
            </button>
          ))}
        </div>
      </EditableSection>

      <EditableSection contentKey="home.section.final" label="final cta" className="final-cta">
        <div><Users /><span><EditableText as="small" contentKey="home.text.44" label="ALREADY PART OF THE CREW?">{"ALREADY PART OF THE CREW?"}</EditableText><EditableText as="h2" contentKey="home.text.45" label="OPEN YOUR SKATER PORTAL.">{"OPEN YOUR SKATER PORTAL."}</EditableText></span></div>
        <div className="final-links">
          <Link href="/coach" className="coach-footer-link">Coach sign in</Link>
          <Link href={account ? "/dashboard" : "/auth/login"} className="button button-light">
            {account ? "Open skater profile" : "Member sign in"} <ArrowRight size={19} />
          </Link>
        </div>
      </EditableSection>

      <EditableSection contentKey="home.section.enrollment" label="new family strip" className="new-family-strip">
        <p><EditableText as="b" contentKey="home.text.46" label="Ready to become a Rad Family?">{"Ready to become a Rad Family?"}</EditableText> Enrollment happens outside this private member portal.</p>
        <div>
          <a href="https://miamiskateacademy.com" target="_blank" rel="noreferrer">Visit MiamiSkateAcademy.com</a>
          <a href="sms:+17863947314">Text 786-394-7314</a>
        </div>
      </EditableSection>

      <EditableSection contentKey="home.section.video" label="video footer strip" className="video-footer-strip" aria-label="Miami Skate Academy session video">
        <video autoPlay muted loop playsInline preload="metadata" aria-hidden="true"><source src="/videos/msa-skate.mp4" type="video/mp4" /></video>
        <div className="video-footer-overlay" />
      </EditableSection>

      <footer>
        <div className="brand-lockup"><span className="brand-mark">MSA</span><span><EditableText as="b" contentKey="home.text.47" label="MIAMI SKATE">{"MIAMI SKATE"}</EditableText><EditableText as="small" contentKey="home.text.48" label="ACADEMY">{"ACADEMY"}</EditableText></span></div>
        <EditableText as="p" contentKey="home.text.49" label="Miami Skate Academy · Part of Yoint County">{"Miami Skate Academy · Part of Yoint County"}</EditableText>
        <div><a href="tel:+17863947314">786-394-7314</a><a href="mailto:jt@yointcounty.com">jt@yointcounty.com</a></div>
      </footer>
    </main>
  );
}
