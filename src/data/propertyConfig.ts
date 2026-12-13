export interface ScrollChapter {
  id: string;
  range: [number, number];
  railCode: string;
  railLabel: string;
  floorTitle: string;
  floorSubtitle: string;
  leftTag: string;
  leftSpec: string;
}

export interface HotspotItem {
  id: string;
  title: string;
  subtitle?: string;
  positionClass: string;
  inRange: [number, number];
  outRange: [number, number];
  goldBorder?: boolean;
  pulsePin?: boolean;
}

export interface MobileLookbookSection {
  id: string;
  code: string;
  tag: string;
  title: string;
  desc: string;
  highlights: string[];
  poster: string;
  video: string;
}

export interface MobileLookbookConfig {
  heroImage: string;
  landmarks: string[];
  sections: MobileLookbookSection[];
}

export interface PropertyProfile {
  id: 'sitara' | 'aurelia';
  framesDir: string;
  mobileFramesDir?: string;
  frameExt: 'webp' | 'jpg';
  totalFrames: number;
  anchorFrames: number[];
  finaleRange: [number, number];
  formRange: [number, number];
  mobileLookbook?: MobileLookbookConfig;
  brand: {
    name: string;
    subtitle: string;
    district: string;
    heroLine1: string;
    heroLine2Italic: string;
    heroCta: string;
    heroExploreTarget: number;
    finaleSubtitle: string;
    finaleLine1: string;
    finaleLine2Italic: string;
    finaleCtaLabel: string;
    finaleExploreTarget: number;
    priceBadge?: string;
    phone?: string;
    whatsapp?: string;
  };
  navLinks: { label: string; target: number; chapterId: string }[];
  chapters: ScrollChapter[];
  hotspots: HotspotItem[];
  inquiryOptions: string[];
  timelineOptions: string[];
  timeModes: { id: string; label: string; filter: string }[];
}

export const SITARA_PROFILE: PropertyProfile = {
  id: 'sitara',
  framesDir: '/frames_sitara',
  mobileFramesDir: '/frames_sitara_mobile',
  frameExt: 'webp',
  totalFrames: 354,
  anchorFrames: [1, 71, 142, 212, 283, 354],
  finaleRange: [0.89, 0.96],
  formRange: [0.92, 0.98],
  brand: {
    name: 'SITARA',
    subtitle: 'Residences · Haldwani',
    district: 'Civil Lines · Haldwani · NH-87',
    heroLine1: 'Quiet Luxury,',
    heroLine2Italic: 'reimagined.',
    heroCta: 'Explore 2nd Floor',
    heroExploreTarget: 0.40,
    finaleSubtitle: 'Ready to Move · Second Floor 3 BHK',
    finaleLine1: 'Home Awaits',
    finaleLine2Italic: 'at Sitara.',
    finaleCtaLabel: 'Tour Inside Again',
    finaleExploreTarget: 0.40,
    priceBadge: '3 BHK · 2nd Floor · ₹1.30 Cr',
    phone: '7417741603',
    whatsapp: '8899160436',
  },
  navLinks: [
    { label: 'Exterior', target: 0.0, chapterId: 'hero' },
    { label: 'Parking', target: 0.20, chapterId: 'parking' },
    { label: 'Living', target: 0.40, chapterId: 'living' },
    { label: 'Suite', target: 0.60, chapterId: 'bedroom' },
    { label: 'Dining', target: 0.80, chapterId: 'dining' },
    { label: 'Facade', target: 1.0, chapterId: 'finale' },
  ],
  chapters: [
    {
      id: 'hero',
      range: [0, 0.12],
      railCode: '00',
      railLabel: 'Exterior',
      floorTitle: 'Street Level',
      floorSubtitle: 'Civil Lines · Haldwani',
      leftTag: 'Ready to Move · ₹1.30 Cr',
      leftSpec: '3 BHK Second Floor Residence',
    },
    {
      id: 'parking',
      range: [0.12, 0.30],
      railCode: 'GF',
      railLabel: 'Parking',
      floorTitle: 'Ground Floor',
      floorSubtitle: 'Covered Stilt Bays',
      leftTag: 'Private Parking',
      leftSpec: 'Dedicated Covered Stilt Bays',
    },
    {
      id: 'living',
      range: [0.30, 0.50],
      railCode: '02',
      railLabel: 'Living',
      floorTitle: 'Living Lounge',
      floorSubtitle: 'Level 02 · For Sale',
      leftTag: '2nd Floor · ₹1.30 Cr',
      leftSpec: 'LED Cove Ceiling · L-Sofa Salon',
    },
    {
      id: 'bedroom',
      range: [0.50, 0.70],
      railCode: '02B',
      railLabel: 'Suite',
      floorTitle: 'Master Suite',
      floorSubtitle: 'Second Floor · 3 BHK',
      leftTag: 'Private Quarters',
      leftSpec: 'Tufted King Bed · Teal Drapes',
    },
    {
      id: 'dining',
      range: [0.70, 0.89],
      railCode: '02D',
      railLabel: 'Dining',
      floorTitle: 'Dining Salon',
      floorSubtitle: 'Second Floor · 3 BHK',
      leftTag: 'Family Dining',
      leftSpec: 'Carved Timber Set · Warm Downlights',
    },
    {
      id: 'finale',
      range: [0.89, 1.01],
      railCode: 'EXT',
      railLabel: 'Return',
      floorTitle: 'Sitara Facade',
      floorSubtitle: 'Civil Lines · NH-87',
      leftTag: 'Book Private Tour',
      leftSpec: '29°14\'36.9"N 79°32\'06.3"E',
    },
  ],
  hotspots: [
    {
      id: 'sitara-parking',
      title: 'Stilt Parking',
      subtitle: 'Covered Ground Floor Bays',
      positionClass: 'left-1/2 top-[73%] sm:top-[44%] -translate-x-1/2',
      inRange: [0.16, 0.20],
      outRange: [0.26, 0.30],
    },
    {
      id: 'sitara-living',
      title: '2nd Floor · ₹1.30 Cr',
      subtitle: 'LED Cove Ceiling · L-Sectional Salon',
      positionClass: 'left-1/2 sm:left-[36%] top-[73%] sm:top-[34%] -translate-x-1/2',
      inRange: [0.35, 0.39],
      outRange: [0.46, 0.50],
      goldBorder: true,
    },
    {
      id: 'sitara-suite',
      title: 'Master Bedroom Suite',
      subtitle: 'Tufted Headboard · Ready to Move',
      positionClass: 'left-1/2 sm:left-[48%] top-[73%] sm:top-[38%] -translate-x-1/2',
      inRange: [0.55, 0.59],
      outRange: [0.66, 0.70],
      goldBorder: true,
    },
    {
      id: 'sitara-dining',
      title: 'Dining Room',
      subtitle: 'Carved Wood Dining · Evening Lighting',
      positionClass: 'left-1/2 sm:left-[52%] top-[73%] sm:top-[36%] -translate-x-1/2',
      inRange: [0.75, 0.78],
      outRange: [0.84, 0.88],
      goldBorder: true,
    },
  ],
  inquiryOptions: [
    '3 BHK · ₹1.30 Cr',
    'Site Visit · Haldwani',
    'Plan & Pricing PDF',
    'Callback Request',
  ],
  timelineOptions: [
    'Ready to Move',
    'In 1–3 Months',
    'Home Loan Needed',
    'Investment',
  ],
  timeModes: [
    { id: '16:00', label: '16:00', filter: 'contrast(1.04) saturate(1.06) brightness(1.05) sepia(0.05)' },
    { id: '18:30', label: '18:30', filter: 'contrast(1.03) saturate(1.02) brightness(1.0)' },
    { id: '20:00', label: '20:00', filter: 'contrast(1.10) saturate(0.90) brightness(0.84)' },
  ],
  mobileLookbook: {
    heroImage: '/images/sitara_mobile/hero_portrait.webp',
    landmarks: [
      'Walkway Mall',
      'Brij Lal Hospital',
      'Sparsh Hospital',
      'Inspiration Sr. Sec. School',
    ],
    sections: [
      {
        id: 'parking',
        code: '01',
        tag: 'Ground Floor',
        title: 'Covered Stilt Parking',
        desc: 'Protected driveway entry with dedicated covered ground-floor stilt bays and warm architectural lighting.',
        highlights: ['Covered Stilt Bays', 'Step-Free Lobby', 'Evening Lighting'],
        poster: '/images/sitara_mobile/parking.webp',
        video: '/videos/sitara_mobile/clip_1.mp4',
      },
      {
        id: 'living',
        code: '02',
        tag: '2nd Floor · ₹1.30 Cr',
        title: 'Living Lounge',
        desc: 'Spacious 3 BHK main living salon featuring layered LED cove ceiling lighting and an L-shaped lounge.',
        highlights: ['₹1.30 Cr · Ready to Move', 'LED Cove Ceiling', 'L-Sofa Salon'],
        poster: '/images/sitara_mobile/living.webp',
        video: '/videos/sitara_mobile/clip_2.mp4',
      },
      {
        id: 'bedroom',
        code: '03',
        tag: 'Private Quarters',
        title: 'Master Bedroom Suite',
        desc: 'Quiet corner suite anchored by a tufted wood-trimmed king bed, warm bedside lamps, and tall curtains.',
        highlights: ['Tufted King Suite', 'Full Teal Drapes', 'Natural Light'],
        poster: '/images/sitara_mobile/bedroom.webp',
        video: '/videos/sitara_mobile/clip_3.mp4',
      },
      {
        id: 'dining',
        code: '04',
        tag: '3 BHK Entertaining',
        title: 'Family Dining Salon',
        desc: 'Warm evening-lit dining area with carved wood seating opening softly toward the front balcony.',
        highlights: ['Carved Timber Set', 'Warm Downlights', 'Balcony Light'],
        poster: '/images/sitara_mobile/dining.webp',
        video: '/videos/sitara_mobile/clip_4.mp4',
      },
      {
        id: 'facade',
        code: '05',
        tag: 'Civil Lines · NH-87',
        title: 'Architectural Exterior',
        desc: 'Finished with terracotta balcony soffits, stainless steel railings, and rooftop pergola right off NH-87.',
        highlights: ['NH-87 Highway Access', 'Terracotta Soffits', '2nd Floor Available'],
        poster: '/images/sitara_mobile/facade.webp',
        video: '/videos/sitara_mobile/clip_5.mp4',
      },
    ],
  },
};

export const AURELIA_PROFILE: PropertyProfile = {
  id: 'aurelia',
  framesDir: '/frames_video',
  frameExt: 'jpg',
  totalFrames: 203,
  anchorFrames: [1, 50, 102, 150, 203],
  finaleRange: [0.80, 0.89],
  formRange: [0.84, 0.92],
  brand: {
    name: 'AURELIA',
    subtitle: 'Residences',
    district: 'Central District',
    heroLine1: 'Your Life,',
    heroLine2Italic: 'elevated.',
    heroCta: 'Explore the Residences',
    heroExploreTarget: 0.28,
    finaleSubtitle: 'Book a Private Viewing',
    finaleLine1: 'Live Above',
    finaleLine2Italic: 'the ordinary.',
    finaleCtaLabel: 'Explore Residences',
    finaleExploreTarget: 0.74,
  },
  navLinks: [
    { label: 'Residences', target: 0.74, chapterId: 'residence' },
    { label: 'Amenities', target: 0.50, chapterId: 'lobby' },
    { label: 'Architecture', target: 0.0, chapterId: 'hero' },
    { label: 'Location', target: 0.25, chapterId: 'arrival' },
    { label: 'Gallery', target: 1.0, chapterId: 'sky' },
  ],
  chapters: [
    {
      id: 'hero',
      range: [0, 0.17],
      railCode: '01',
      railLabel: 'Street',
      floorTitle: 'Street Level',
      floorSubtitle: 'Central District',
      leftTag: 'Architecture',
      leftSpec: '48-Story Glass Tower',
    },
    {
      id: 'arrival',
      range: [0.17, 0.40],
      railCode: 'ARR',
      railLabel: 'Arrival',
      floorTitle: 'Ground Floor',
      floorSubtitle: 'Porte-Cochère',
      leftTag: 'Arrival Experience',
      leftSpec: '24/7 Valet · Private Drop-Off',
    },
    {
      id: 'lobby',
      range: [0.40, 0.62],
      railCode: '03',
      railLabel: 'Lobby',
      floorTitle: 'Level 03',
      floorSubtitle: 'Grand Lobby',
      leftTag: 'Amenities',
      leftSpec: 'Concierge · Residents’ Lounge',
    },
    {
      id: 'residence',
      range: [0.62, 0.85],
      railCode: '32',
      railLabel: 'Residence',
      floorTitle: 'Level 32',
      floorSubtitle: '34 Residence',
      leftTag: 'Three Bedroom Residence',
      leftSpec: '2255 m² · Panoramic Corner Glass',
    },
    {
      id: 'sky',
      range: [0.85, 1.01],
      railCode: '48',
      railLabel: 'Sky Level',
      floorTitle: 'Level 48',
      floorSubtitle: 'Sky Level',
      leftTag: 'Penthouse Collection',
      leftSpec: 'Private Sky Terrace & Pool',
    },
  ],
  hotspots: [
    {
      id: 'aur-arrival',
      title: 'Arrival · 24/7 Valet',
      positionClass: 'left-[49%] top-[44%] -translate-x-1/2',
      inRange: [0.19, 0.23],
      outRange: [0.32, 0.37],
    },
    {
      id: 'aur-concierge',
      title: 'Concierge',
      positionClass: 'right-[20%] bottom-[34%]',
      inRange: [0.42, 0.46],
      outRange: [0.54, 0.59],
    },
    {
      id: 'aur-lounge',
      title: `Residents' Lounge`,
      positionClass: 'left-[26%] bottom-[30%]',
      inRange: [0.42, 0.46],
      outRange: [0.54, 0.59],
    },
    {
      id: 'aur-res',
      title: '34 Residence · 2255 m²',
      subtitle: 'Three Bedroom Residence',
      positionClass: 'left-[49%] top-[36%] -translate-x-1/2',
      inRange: [0.66, 0.70],
      outRange: [0.78, 0.83],
      goldBorder: true,
    },
  ],
  inquiryOptions: [
    'Level 32 · 3 BHK (2255 m²)',
    'Level 48 · Sky Penthouse',
    'Lobby & Amenities Tour',
    'Floor Plans & Brochure',
  ],
  timelineOptions: [
    'Immediate / Ready to Move',
    'Within 3 Months',
    'Within 6 Months',
    'Investment Inquiry',
  ],
  timeModes: SITARA_PROFILE.timeModes,
};

export function getActivePropertyProfile(): PropertyProfile {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    if (params.get('demo') === 'aurelia') {
      return AURELIA_PROFILE;
    }
  }
  return SITARA_PROFILE;
}
