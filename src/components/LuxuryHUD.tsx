import React, { useMemo, useState } from 'react';
import { Building2, Menu, X, ArrowUpRight, Pause, Play, RotateCcw } from 'lucide-react';
import { PropertyProfile } from '../data/propertyConfig';
import { LeadInquiryForm } from './LeadInquiryForm';

export type MobileTourState = 'playing' | 'paused' | 'completed';

interface LuxuryHUDProps {
  profile: PropertyProfile;
  activeProgress: number;
  onJumpTo: (progress: number) => void;
  timeModeId: string;
  onChangeTimeMode: (id: string) => void;
  mobileTourState?: MobileTourState;
  onToggleMobileTour?: () => void;
}

function clamp01(v: number) {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(e0: number, e1: number, x: number) {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

export const LuxuryHUD: React.FC<LuxuryHUDProps> = ({
  profile,
  activeProgress,
  onJumpTo,
  timeModeId,
  onChangeTimeMode,
  mobileTourState,
  onToggleMobileTour,
}) => {
  const [bookingOpen, setBookingOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const currentChapter = useMemo(() => {
    return (
      profile.chapters.find(
        (c) => activeProgress >= c.range[0] && activeProgress < c.range[1]
      ) ?? profile.chapters[profile.chapters.length - 1]
    );
  }, [activeProgress, profile.chapters]);

  const refPrefix = profile.id === 'sitara' ? 'SIT' : 'AUR';
  const storageKey = `${profile.id}_client_leads`;
  const otherProfileHref = profile.id === 'sitara' ? '/?demo=aurelia' : '/';
  const otherProfileLabel =
    profile.id === 'sitara' ? 'View AURELIA Showcase Demo' : 'View SITARA Haldwani Site';

  // Smooth scroll-linked visibility weights anchored to each profile's choreography
  const heroVis = 1 - smoothstep(0.015, 0.14, activeProgress);
  const finaleVis = smoothstep(profile.finaleRange[0], profile.finaleRange[1], activeProgress);
  const formVis = smoothstep(profile.formRange[0], profile.formRange[1], activeProgress);

  return (
    <>
      <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-4 sm:p-7 lg:px-12 lg:py-8">
        {/* TOP NAVIGATION BAR */}
        <header className="pointer-events-auto flex items-center justify-between gap-3">
          <button onClick={() => onJumpTo(0)} className="text-left cursor-pointer group shrink-0">
            <div className="font-editorial font-normal text-2xl sm:text-3xl tracking-[0.26em] text-[#F5EFE6] leading-none group-hover:text-[#DFC7A7] transition duration-200">
              {profile.brand.name}
            </div>
            <div className="font-mono-spec text-[8.5px] sm:text-[9px] tracking-[0.30em] text-[#C8A87A] uppercase mt-1">
              {profile.brand.subtitle}
            </div>
          </button>

          <nav className="hidden lg:flex items-center gap-7 text-[11px] tracking-[0.18em] uppercase text-[#B8B0A4]">
            {profile.navLinks.map((item) => {
              const isCurrent = currentChapter.id === item.chapterId;
              return (
                <button
                  key={item.label}
                  onClick={() => onJumpTo(item.target)}
                  className={`relative py-1 transition duration-200 cursor-pointer ${
                    isCurrent ? 'text-[#DFC7A7] font-medium' : 'hover:text-[#F5EFE6]'
                  }`}
                >
                  {item.label}
                  <span
                    className={`absolute left-0 right-0 -bottom-0.5 h-px bg-[#C8A87A] transition-transform duration-300 origin-left ${
                      isCurrent ? 'scale-x-100' : 'scale-x-0'
                    }`}
                  />
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              onClick={() => setBookingOpen(true)}
              className="btn-bronze font-semibold text-[10px] sm:text-[11px] tracking-[0.18em] uppercase px-3.5 sm:px-5 py-2 sm:py-2.5 transition duration-200 cursor-pointer"
            >
              BOOK VIEWING
            </button>
            <button
              onClick={() => setMenuOpen(true)}
              aria-label="Open menu"
              className="p-2 text-[#B8B0A4] hover:text-[#DFC7A7] transition cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* MIDDLE LAYER: HERO / FINALE COPY + RESPONSIVE END-OF-VIDEO FORM */}
        <div className="relative flex-1 flex items-end md:items-center justify-between gap-4 my-2 sm:my-4">
          <div className="relative flex-1 h-full flex items-end pb-3 md:pb-0 md:items-center pr-1 sm:pr-4">
            {/* 1. HERO OVERLAY (positioned below zoomed-out video on mobile, centered-left on desktop) */}
            <div
              className="absolute left-0 bottom-3 md:bottom-auto max-w-xl space-y-2.5 sm:space-y-4 will-change-transform"
              style={{
                opacity: heroVis,
                transform: `translate3d(0, ${(1 - heroVis) * -20}px, 0)`,
                pointerEvents: heroVis > 0.2 ? 'auto' : 'none',
              }}
            >
              <div className="inline-flex items-center gap-2.5 font-mono-spec text-[9.5px] sm:text-[10px] tracking-[0.24em] uppercase text-[#C8A87A]">
                <span className="w-4 sm:w-5 h-px bg-[#C8A87A]/70" />
                <span>{profile.brand.district}</span>
              </div>
              <h1 className="font-editorial font-light text-[42px] sm:text-6xl lg:text-[78px] tracking-[-0.015em] leading-[0.98] text-[#F5EFE6] drop-shadow-2xl">
                {profile.brand.heroLine1}
                <br />
                <span className="italic font-normal text-champagne">
                  {profile.brand.heroLine2Italic}
                </span>
              </h1>
              {profile.brand.priceBadge && (
                <div className="font-mono-spec text-[10px] sm:text-[11px] tracking-[0.22em] uppercase text-[#B8B0A4]">
                  {profile.brand.priceBadge}
                </div>
              )}
              <div className="pt-1 sm:pt-2">
                <button
                  onClick={() => onJumpTo(profile.brand.heroExploreTarget)}
                  className="glass-panel hover:border-[#C8A87A]/65 text-[#F5EFE6] text-[10px] sm:text-[11px] tracking-[0.22em] uppercase px-6 sm:px-7 py-2.5 sm:py-3.5 rounded-full transition duration-200 cursor-pointer"
                >
                  {profile.brand.heroCta}
                </button>
              </div>
            </div>

            {/* 2. RETURN-OUTSIDE-BUILDING FINALE + END-OF-VIDEO INQUIRY CARD */}
            <div className="w-full flex flex-col lg:flex-row lg:items-center justify-between gap-4 sm:gap-6">
              {/* Desktop left finale editorial headline (hidden on small phones so the building + inquiry sheet never overlap) */}
              <div
                className="hidden lg:block max-w-md space-y-4 will-change-transform"
                style={{
                  opacity: finaleVis,
                  transform: `translate3d(0, ${(1 - finaleVis) * 24}px, 0)`,
                  pointerEvents: finaleVis > 0.25 ? 'auto' : 'none',
                }}
              >
                <div className="inline-flex items-center gap-2.5 font-mono-spec text-[10px] tracking-[0.24em] uppercase text-[#C8A87A]">
                  <span className="w-5 h-px bg-[#C8A87A]/70" />
                  <span>{profile.brand.finaleSubtitle}</span>
                </div>
                <h2 className="font-editorial font-light text-5xl lg:text-[64px] tracking-[-0.015em] leading-[1.0] text-[#F5EFE6] drop-shadow-2xl">
                  {profile.brand.finaleLine1}
                  <br />
                  <span className="italic font-normal text-champagne">
                    {profile.brand.finaleLine2Italic}
                  </span>
                </h2>
                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    onClick={() => onJumpTo(profile.brand.finaleExploreTarget)}
                    className="btn-bronze font-semibold text-[11px] tracking-[0.2em] uppercase px-6 py-3 transition duration-200 cursor-pointer"
                  >
                    {profile.brand.finaleCtaLabel}
                  </button>
                </div>
              </div>

              {/* Smoothly gliding End-of-Video Inquiry Card (compact bottom-aligned on phones beneath the building facade) */}
              <div
                className="glass-panel w-full max-w-[360px] mx-auto lg:mx-0 lg:ml-auto p-3.5 sm:p-6 rounded-sm border border-[#DFC7A7]/30 will-change-transform"
                style={{
                  opacity: formVis,
                  transform: `translate3d(0, ${(1 - formVis) * 28}px, 0) scale(${0.97 + formVis * 0.03})`,
                  pointerEvents: formVis > 0.35 ? 'auto' : 'none',
                }}
              >
                <div className="mb-2 sm:mb-3 pb-1.5 sm:pb-2.5 border-b border-[#DFC7A7]/15">
                  <div className="font-mono-spec text-[8.5px] sm:text-[9px] tracking-[0.22em] uppercase text-[#C8A87A]">
                    {profile.brand.priceBadge ?? profile.brand.finaleSubtitle}
                  </div>
                  <h3 className="font-editorial font-normal text-xl sm:text-[26px] tracking-[0.04em] text-[#F5EFE6] mt-0.5 leading-tight">
                    Schedule Your Visit
                  </h3>
                </div>
                <LeadInquiryForm
                  compact
                  submitLabel="REQUEST PRIVATE CALLBACK"
                  inquiryOptions={profile.inquiryOptions}
                  timelineOptions={profile.timelineOptions}
                  storageKey={storageKey}
                  refPrefix={refPrefix}
                  phone={profile.brand.phone}
                  whatsapp={profile.brand.whatsapp}
                />
              </div>
            </div>
          </div>

          {/* RIGHT-EDGE VERTICAL ELEVATOR RAIL (hidden on small mobile phones to maximize canvas) */}
          <aside className="pointer-events-auto hidden sm:flex flex-col items-end pr-1 shrink-0">
            <div className="relative flex flex-col items-end gap-5 lg:gap-6 py-2">
              <div className="absolute right-[5px] top-0 bottom-0 w-px bg-[#C8A87A]/25" />
              <div
                className="absolute right-[2px] w-[7px] h-[7px] rounded-full bg-[#F3E9D8] shadow-[0_0_12px_#C8A87A] transition-all duration-150"
                style={{ top: `calc(${Math.min(activeProgress, 1) * 93}% + 4px)` }}
              />
              {profile.chapters.map((ch) => {
                const isActive = currentChapter.id === ch.id;
                const jumpTarget = (ch.range[0] + ch.range[1]) / 2;
                return (
                  <button
                    key={ch.id}
                    onClick={() => onJumpTo(ch.id === 'hero' ? 0 : jumpTarget)}
                    className="group flex items-center gap-2.5 pr-4 cursor-pointer"
                  >
                    <span
                      className={`font-mono-spec text-[9px] tracking-[0.2em] uppercase transition duration-200 ${
                        isActive ? 'text-[#DFC7A7] opacity-100' : 'text-[#B8B0A4]/55 opacity-0 group-hover:opacity-100'
                      }`}
                    >
                      {ch.railLabel}
                    </span>
                    <span
                      className={`font-mono-spec text-[10px] tracking-[0.12em] font-medium transition duration-200 ${
                        isActive ? 'text-[#F5EFE6]' : 'text-[#B8B0A4]/50 group-hover:text-[#F5EFE6]'
                      }`}
                    >
                      {ch.railCode}
                    </span>
                  </button>
                );
              })}
            </div>
          </aside>
        </div>

        {/* BOTTOM HUD BAR */}
        <footer className="flex items-end justify-between gap-2 sm:gap-4">
          <div className="pointer-events-auto flex flex-col md:flex-row md:items-center gap-2 md:gap-3 min-w-0">
            <div className="hidden md:block glass-panel px-4 py-2.5 rounded-sm truncate">
              <div className="font-mono-spec text-[9px] tracking-[0.2em] uppercase text-[#C8A87A]">
                {currentChapter.leftTag}
              </div>
              <div className="text-[11px] tracking-[0.12em] uppercase text-[#F5EFE6]/95 mt-0.5 truncate">
                {currentChapter.leftSpec}
              </div>
            </div>

            {mobileTourState && onToggleMobileTour ? (
              <button
                type="button"
                onClick={onToggleMobileTour}
                aria-label={
                  mobileTourState === 'playing'
                    ? 'Pause auto tour'
                    : mobileTourState === 'completed'
                      ? 'Replay auto tour'
                      : 'Resume auto tour'
                }
                className="md:hidden glass-panel hover:border-[#C8A87A]/60 px-3 py-2 rounded-sm flex items-center gap-2 font-mono-spec text-[9.5px] tracking-[0.16em] uppercase text-[#DFC7A7] cursor-pointer shrink-0"
              >
                {mobileTourState === 'playing' ? (
                  <>
                    <Pause className="w-3 h-3" />
                    <span>PAUSE</span>
                  </>
                ) : mobileTourState === 'completed' ? (
                  <>
                    <RotateCcw className="w-3 h-3" />
                    <span>REPLAY</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3 h-3" />
                    <span>RESUME</span>
                  </>
                )}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setMenuOpen(true)}
                className="md:hidden glass-panel px-3 py-2 rounded-sm text-left cursor-pointer shrink-0"
              >
                <div className="font-mono-spec text-[8px] tracking-[0.16em] uppercase text-[#C8A87A]">
                  {currentChapter.railCode} · TOUR
                </div>
                <div className="font-mono-spec text-[9.5px] tracking-[0.08em] text-[#F5EFE6] mt-0.5 whitespace-nowrap">
                  {profile.id === 'sitara' ? '₹1.30 CR · 3 BHK' : profile.brand.name}
                </div>
              </button>
            )}

            <div className="hidden md:flex glass-panel px-2.5 py-1.5 rounded-sm items-center gap-1">
              {profile.timeModes.map((mode) => (
                <button
                  key={mode.id}
                  onClick={() => onChangeTimeMode(mode.id)}
                  className={`font-mono-spec text-[10px] tracking-[0.14em] px-2.5 py-1 transition duration-200 cursor-pointer ${
                    timeModeId === mode.id
                      ? 'btn-bronze font-semibold'
                      : 'text-[#B8B0A4] hover:text-[#F5EFE6]'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            className="pointer-events-auto flex items-center gap-2.5 sm:gap-3.5 text-right shrink-0 cursor-pointer group"
          >
            <div>
              <div className="font-mono-spec text-[8.5px] sm:text-[9px] tracking-[0.2em] uppercase text-[#B8B0A4] group-hover:text-[#DFC7A7] transition">
                {currentChapter.floorSubtitle}
              </div>
              <div className="font-editorial font-normal text-lg sm:text-2xl tracking-[0.06em] text-[#F5EFE6]">
                {currentChapter.floorTitle}
              </div>
            </div>
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full glass-bronze flex items-center justify-center shrink-0">
              <Building2 className="w-4 h-4 text-[#DFC7A7]" />
            </div>
          </button>
        </footer>

        {/* SILKY 60FPS PROGRESS HAIRLINE ON MOBILE */}
        <div className="md:hidden absolute bottom-0 left-0 right-0 h-[2px] bg-[#DFC7A7]/12 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-[#A98656] via-[#DFC7A7] to-[#F3E9D8] origin-left will-change-transform"
            style={{ transform: `scaleX(${clamp01(activeProgress)})` }}
          />
        </div>
      </div>

      {/* SLIDE-OVER NAVIGATION DRAWER */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex justify-end"
          onClick={() => setMenuOpen(false)}
        >
          <div
            className="glass-panel w-full max-w-xs h-full p-6 sm:p-8 flex flex-col justify-between border-l border-[#DFC7A7]/20 overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <div className="flex items-center justify-between mb-8">
                <div>
                  <div className="font-editorial text-2xl tracking-[0.24em] text-[#F5EFE6]">
                    {profile.brand.name}
                  </div>
                  <div className="font-mono-spec text-[9px] tracking-[0.22em] text-[#C8A87A] uppercase mt-1">
                    {profile.brand.district}
                  </div>
                </div>
                <button
                  onClick={() => setMenuOpen(false)}
                  className="text-[#B8B0A4] hover:text-[#F5EFE6] cursor-pointer p-1"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="flex flex-col gap-4">
                {profile.chapters.map((ch) => (
                  <button
                    key={ch.id}
                    onClick={() => {
                      setMenuOpen(false);
                      const jumpProgress =
                        ch.id === 'hero'
                          ? 0
                          : ch.id === 'finale'
                            ? 1
                            : (ch.range[0] + ch.range[1]) / 2;
                      onJumpTo(jumpProgress);
                    }}
                    className="text-left group cursor-pointer"
                  >
                    <div className="font-mono-spec text-[9.5px] tracking-[0.2em] text-[#C8A87A] uppercase">
                      {ch.railCode} · {ch.railLabel}
                    </div>
                    <div className="font-editorial text-2xl text-[#F5EFE6] group-hover:text-[#DFC7A7] transition">
                      {ch.floorTitle}
                    </div>
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-3 pt-6">
              <div className="sm:hidden glass-panel p-1.5 rounded-sm grid grid-cols-3 gap-1">
                {profile.timeModes.map((mode) => (
                  <button
                    key={mode.id}
                    onClick={() => onChangeTimeMode(mode.id)}
                    className={`font-mono-spec text-[10px] tracking-[0.14em] py-1.5 transition cursor-pointer ${
                      timeModeId === mode.id
                        ? 'btn-bronze font-semibold'
                        : 'text-[#B8B0A4] hover:text-[#F5EFE6]'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
              <a
                href={otherProfileHref}
                className="glass-panel hover:border-[#C8A87A]/60 flex items-center justify-between px-4 py-2.5 font-mono-spec text-[10px] tracking-[0.16em] uppercase text-[#B8B0A4] hover:text-[#DFC7A7] transition"
              >
                <span>{otherProfileLabel}</span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[#C8A87A]" />
              </a>
              <button
                onClick={() => {
                  setMenuOpen(false);
                  setBookingOpen(true);
                }}
                className="btn-bronze font-semibold text-xs tracking-[0.18em] uppercase py-3.5 w-full cursor-pointer"
              >
                BOOK A VIEWING
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PRIVATE VIEWING MODAL */}
      {bookingOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setBookingOpen(false)}
        >
          <div
            className="glass-panel max-w-md w-full p-6 sm:p-7 relative border border-[#DFC7A7]/30 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setBookingOpen(false)}
              className="absolute top-4 right-4 text-[#B8B0A4] hover:text-[#F5EFE6] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div>
              <div className="font-mono-spec text-[9.5px] tracking-[0.22em] uppercase text-[#C8A87A]">
                {profile.brand.name} · {profile.brand.district}
              </div>
              <h3 className="font-editorial font-normal text-3xl text-[#F5EFE6] mt-1">
                Book a Private Viewing
              </h3>
            </div>

            <LeadInquiryForm
              submitLabel="REQUEST PRIVATE TOUR"
              inquiryOptions={profile.inquiryOptions}
              timelineOptions={profile.timelineOptions}
              storageKey={storageKey}
              refPrefix={refPrefix}
              phone={profile.brand.phone}
              whatsapp={profile.brand.whatsapp}
            />
          </div>
        </div>
      )}
    </>
  );
};
