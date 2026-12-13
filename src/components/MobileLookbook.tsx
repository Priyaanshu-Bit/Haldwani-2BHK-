import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUpRight,
  MapPin,
  Menu,
  MessageCircle,
  Phone,
  RotateCcw,
  X,
} from 'lucide-react';
import { MobileLookbookSection, PropertyProfile } from '../data/propertyConfig';
import { LeadInquiryForm } from './LeadInquiryForm';

interface MobileLookbookProps {
  profile: PropertyProfile;
}

function formatWhatsAppUrl(raw: string) {
  const digits = raw.replace(/\D/g, '');
  const intl = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${intl}`;
}

interface ChapterVideoCardProps {
  section: MobileLookbookSection;
}

const ChapterVideoCard: React.FC<ChapterVideoCardProps> = ({ section }) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [hasPlayedOnce, setHasPlayedOnce] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);

  useEffect(() => {
    const el = cardRef.current;
    const vid = videoRef.current;
    if (!el || !vid) return;

    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        if (entry.isIntersecting && !hasPlayedOnce) {
          setHasPlayedOnce(true);
          vid.play().catch(() => {
            // Autoplay fallback handled cleanly by crisp poster still
          });
        } else if (!entry.isIntersecting && !vid.paused) {
          vid.pause();
        }
      },
      { threshold: 0.45 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasPlayedOnce]);

  const handleReplay = () => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.currentTime = 0;
    vid.play().catch(() => {});
  };

  return (
    <section
      id={`mobile-sec-${section.id}`}
      ref={cardRef}
      className="px-4 py-6 border-t border-[#DFC7A7]/12 scroll-mt-28"
    >
      <div className="flex items-center justify-between mb-3">
        <div className="font-mono-spec text-[10px] tracking-[0.22em] uppercase text-[#C8A87A]">
          {section.code} / {section.tag}
        </div>
        <div className="font-mono-spec text-[9px] tracking-[0.18em] uppercase text-[#B8B0A4]/80">
          {isPlaying ? 'TOUR PLAYING' : '24 FPS TOUR'}
        </div>
      </div>

      {/* Crisp native 24fps H.264 player framed with delicate obsidian-bronze rim */}
      <div className="relative rounded-md overflow-hidden border border-[#DFC7A7]/20 bg-[#141210] shadow-[0_20px_45px_rgba(0,0,0,0.55)] aspect-video">
        <video
          ref={videoRef}
          src={section.video}
          poster={section.poster}
          playsInline
          muted
          preload="none"
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => setIsPlaying(false)}
          className="w-full h-full object-cover"
        />

        <button
          type="button"
          onClick={handleReplay}
          aria-label={`Replay ${section.title} tour`}
          className="absolute bottom-2.5 right-2.5 glass-panel px-2.5 py-1.5 rounded-full flex items-center gap-1.5 font-mono-spec text-[9px] tracking-[0.16em] uppercase text-[#F5EFE6] hover:text-[#DFC7A7] cursor-pointer"
        >
          <RotateCcw className="w-3 h-3 text-[#C8A87A]" />
          <span>Replay</span>
        </button>
      </div>

      <div className="mt-4 space-y-2.5">
        <h2 className="font-editorial font-normal text-3xl text-[#F5EFE6] leading-tight">
          {section.title}
        </h2>
        <p className="text-[13px] text-[#B8B0A4] leading-relaxed">{section.desc}</p>
        <div className="flex flex-wrap gap-1.5 pt-1">
          {section.highlights.map((tag) => (
            <span
              key={tag}
              className="glass-panel px-2.5 py-1 rounded-sm font-mono-spec text-[9px] tracking-[0.14em] uppercase text-[#DFC7A7]"
            >
              {tag}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
};

export const MobileLookbook: React.FC<MobileLookbookProps> = ({ profile }) => {
  const lookbook = profile.mobileLookbook;
  const [menuOpen, setMenuOpen] = useState(false);
  const [showStickyDock, setShowStickyDock] = useState(false);
  const [activeId, setActiveId] = useState('hero');

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      const inquiryEl = document.getElementById('mobile-inquiry');
      const inquiryTop = inquiryEl ? inquiryEl.getBoundingClientRect().top : 9999;
      setShowStickyDock(y > window.innerHeight * 0.65 && inquiryTop > window.innerHeight * 0.72);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!lookbook) return;
    const targets = lookbook.sections
      .map((s) => document.getElementById(`mobile-sec-${s.id}`))
      .filter((el): el is HTMLElement => Boolean(el));

    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            setActiveId(e.target.id.replace('mobile-sec-', ''));
          }
        }
      },
      { threshold: 0.45 }
    );
    targets.forEach((t) => io.observe(t));
    return () => io.disconnect();
  }, [lookbook]);

  if (!lookbook) return null;

  const scrollToSection = (id: string) => {
    setMenuOpen(false);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const refPrefix = profile.id === 'sitara' ? 'SIT' : 'AUR';
  const storageKey = `${profile.id}_client_leads`;
  const otherProfileHref = profile.id === 'sitara' ? '/?demo=aurelia' : '/';
  const otherProfileLabel =
    profile.id === 'sitara' ? 'View AURELIA Showcase Demo' : 'View SITARA Haldwani Site';

  return (
    <div className="min-h-screen bg-[#0C0B0A] text-[#F5EFE6] pb-20">
      {/* STICKY EDITORIAL TOP HEADER */}
      <header className="sticky top-0 z-40 px-4 py-3 flex items-center justify-between bg-[#0C0B0A]/82 backdrop-blur-md border-b border-[#DFC7A7]/12">
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="text-left cursor-pointer"
        >
          <div className="font-editorial text-2xl tracking-[0.26em] text-[#F5EFE6] leading-none">
            {profile.brand.name}
          </div>
          <div className="font-mono-spec text-[8px] tracking-[0.26em] text-[#C8A87A] uppercase mt-1">
            {profile.brand.subtitle}
          </div>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => scrollToSection('mobile-inquiry')}
            className="btn-bronze font-semibold text-[10px] tracking-[0.18em] uppercase px-3.5 py-2 cursor-pointer"
          >
            BOOK VISIT
          </button>
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="Open menu"
            className="p-2 text-[#B8B0A4] hover:text-[#DFC7A7] cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* VERTICAL 3:4 PORTRAIT HERO COVER */}
      <section className="relative min-h-[88svh] flex flex-col justify-end overflow-hidden">
        <img
          src={lookbook.heroImage}
          alt={`${profile.brand.name} Residences Haldwani`}
          decoding="async"
          className="absolute inset-0 w-full h-full object-cover object-center"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(12,11,10,0.28) 0%, rgba(12,11,10,0.08) 38%, rgba(12,11,10,0.72) 72%, rgba(12,11,10,1) 100%)',
          }}
        />

        <div className="relative z-10 px-5 pb-9 pt-24 space-y-3.5">
          <div className="inline-flex items-center gap-2 font-mono-spec text-[9.5px] tracking-[0.24em] uppercase text-[#C8A87A]">
            <span className="w-4 h-px bg-[#C8A87A]/70" />
            <span>{profile.brand.district}</span>
          </div>

          <h1 className="font-editorial font-light text-[46px] leading-[0.96] tracking-[-0.015em] text-[#F5EFE6]">
            {profile.brand.heroLine1}
            <br />
            <span className="italic font-normal text-champagne">
              {profile.brand.heroLine2Italic}
            </span>
          </h1>

          {profile.brand.priceBadge && (
            <div className="font-mono-spec text-[10.5px] tracking-[0.2em] uppercase text-[#DFC7A7]">
              {profile.brand.priceBadge}
            </div>
          )}

          <div className="pt-1 flex items-center gap-3">
            <button
              type="button"
              onClick={() => scrollToSection('mobile-sec-parking')}
              className="btn-bronze font-semibold text-[10.5px] tracking-[0.18em] uppercase px-5 py-3 inline-flex items-center gap-2 cursor-pointer"
            >
              <span>Explore the 3 BHK</span>
              <ArrowDown className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('mobile-inquiry')}
              className="glass-panel text-[#F5EFE6] font-mono-spec text-[10px] tracking-[0.18em] uppercase px-4 py-3 rounded-full cursor-pointer"
            >
              Inquire
            </button>
          </div>
        </div>
      </section>

      {/* STICKY QUICK CHAPTER RAIL */}
      <nav className="sticky top-[57px] z-30 bg-[#0C0B0A]/90 backdrop-blur-md border-y border-[#DFC7A7]/12 px-3 py-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        {lookbook.sections.map((sec) => {
          const isCurrent = activeId === sec.id;
          return (
            <button
              key={sec.id}
              type="button"
              onClick={() => scrollToSection(`mobile-sec-${sec.id}`)}
              className={`shrink-0 px-3 py-1.5 rounded-full font-mono-spec text-[9.5px] tracking-[0.16em] uppercase transition cursor-pointer ${
                isCurrent
                  ? 'btn-bronze font-semibold'
                  : 'glass-panel text-[#B8B0A4] hover:text-[#F5EFE6]'
              }`}
            >
              {sec.code} · {sec.id}
            </button>
          );
        })}
      </nav>

      {/* EDITORIAL ROOM STORY CHAPTERS */}
      <div className="space-y-2">
        {lookbook.sections.map((sec) => (
          <ChapterVideoCard key={sec.id} section={sec} />
        ))}
      </div>

      {/* PRIME HALDWANI LOCALITY & INQUIRY SECTION */}
      <section
        id="mobile-inquiry"
        className="px-4 pt-8 pb-6 border-t border-[#DFC7A7]/15 scroll-mt-24 space-y-6"
      >
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 font-mono-spec text-[9.5px] tracking-[0.22em] uppercase text-[#C8A87A]">
            <MapPin className="w-3.5 h-3.5" />
            <span>Civil Lines · Haldwani · NH-87</span>
          </div>
          <h2 className="font-editorial font-light text-4xl text-[#F5EFE6] leading-tight">
            Home Awaits <span className="italic text-champagne">at Sitara.</span>
          </h2>
          <div className="grid grid-cols-2 gap-2 pt-2">
            {lookbook.landmarks.map((place) => (
              <div
                key={place}
                className="glass-panel px-3 py-2 rounded-sm font-mono-spec text-[9.5px] tracking-[0.12em] uppercase text-[#F5EFE6]/90"
              >
                {place}
              </div>
            ))}
          </div>
        </div>

        <div className="glass-panel p-5 rounded-sm border border-[#DFC7A7]/30">
          <div className="mb-3 pb-2.5 border-b border-[#DFC7A7]/15">
            <div className="font-mono-spec text-[9px] tracking-[0.22em] uppercase text-[#C8A87A]">
              {profile.brand.priceBadge ?? profile.brand.finaleSubtitle}
            </div>
            <h3 className="font-editorial text-2xl text-[#F5EFE6] mt-0.5">
              Schedule Your Visit
            </h3>
          </div>

          <LeadInquiryForm
            submitLabel="REQUEST PRIVATE CALLBACK"
            inquiryOptions={profile.inquiryOptions}
            timelineOptions={profile.timelineOptions}
            storageKey={storageKey}
            refPrefix={refPrefix}
            phone={profile.brand.phone}
            whatsapp={profile.brand.whatsapp}
          />
        </div>
      </section>

      {/* FLOATING THUMB-REACHABLE CONTACT BAR */}
      <div
        className={`fixed bottom-3 left-3 right-3 z-40 transition-all duration-300 ${
          showStickyDock
            ? 'opacity-100 translate-y-0 pointer-events-auto'
            : 'opacity-0 translate-y-6 pointer-events-none'
        }`}
      >
        <div className="glass-panel rounded-full p-1.5 flex items-center gap-1.5 border border-[#DFC7A7]/30 shadow-[0_14px_35px_rgba(0,0,0,0.7)]">
          {profile.brand.phone && (
            <a
              href={`tel:${profile.brand.phone.replace(/\s+/g, '')}`}
              className="flex-1 py-2.5 rounded-full flex items-center justify-center gap-1.5 font-mono-spec text-[10px] tracking-[0.14em] uppercase text-[#F5EFE6]"
            >
              <Phone className="w-3.5 h-3.5 text-[#C8A87A]" />
              <span>Call</span>
            </a>
          )}
          {profile.brand.whatsapp && (
            <a
              href={formatWhatsAppUrl(profile.brand.whatsapp)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 py-2.5 rounded-full flex items-center justify-center gap-1.5 font-mono-spec text-[10px] tracking-[0.14em] uppercase text-[#F5EFE6]"
            >
              <MessageCircle className="w-3.5 h-3.5 text-[#C8A87A]" />
              <span>WhatsApp</span>
            </a>
          )}
          <button
            type="button"
            onClick={() => scrollToSection('mobile-inquiry')}
            className="btn-bronze flex-1 py-2.5 rounded-full font-semibold text-[10px] tracking-[0.16em] uppercase cursor-pointer"
          >
            Book Tour
          </button>
        </div>
      </div>

      {/* SLIDE-OVER MENU DRAWER */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex justify-end"
          onClick={() => setMenuOpen(false)}
        >
          <div
            className="glass-panel w-full max-w-xs h-full p-6 flex flex-col justify-between border-l border-[#DFC7A7]/20"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <div className="flex items-center justify-between mb-8">
                <div>
                  <div className="font-editorial text-2xl tracking-[0.24em] text-[#F5EFE6]">
                    {profile.brand.name}
                  </div>
                  <div className="font-mono-spec text-[9px] tracking-[0.2em] text-[#C8A87A] uppercase mt-1">
                    {profile.brand.district}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMenuOpen(false)}
                  className="text-[#B8B0A4] hover:text-[#F5EFE6] p-1 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="flex flex-col gap-4">
                {lookbook.sections.map((sec) => (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => scrollToSection(`mobile-sec-${sec.id}`)}
                    className="text-left group cursor-pointer"
                  >
                    <div className="font-mono-spec text-[9.5px] tracking-[0.2em] text-[#C8A87A] uppercase">
                      {sec.code} · {sec.tag}
                    </div>
                    <div className="font-editorial text-2xl text-[#F5EFE6]">
                      {sec.title}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              <a
                href={otherProfileHref}
                className="glass-panel flex items-center justify-between px-4 py-2.5 font-mono-spec text-[10px] tracking-[0.14em] uppercase text-[#B8B0A4]"
              >
                <span>{otherProfileLabel}</span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[#C8A87A]" />
              </a>
              <button
                type="button"
                onClick={() => scrollToSection('mobile-inquiry')}
                className="btn-bronze font-semibold text-xs tracking-[0.18em] uppercase py-3.5 w-full cursor-pointer"
              >
                SCHEDULE YOUR VISIT
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
