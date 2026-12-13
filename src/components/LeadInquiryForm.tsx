import React, { useEffect, useState } from 'react';
import { CheckCircle2, Phone, User, Mail, Calendar, Home, MessageCircle } from 'lucide-react';

export interface LeadSubmission {
  id: string;
  name: string;
  phone: string;
  email: string;
  interest: string;
  timeline: string;
  notes: string;
  submittedAt: string;
}

interface LeadInquiryFormProps {
  compact?: boolean;
  submitLabel?: string;
  inquiryOptions?: string[];
  timelineOptions?: string[];
  storageKey?: string;
  refPrefix?: string;
  phone?: string;
  whatsapp?: string;
}

const DEFAULT_INQUIRY_OPTIONS = [
  'Second Floor · 3 BHK Flat',
  'Schedule Site Visit',
  'Floor Plans & Brochure',
];

const DEFAULT_TIMELINE_OPTIONS = [
  'Immediate / Ready to Move',
  'Within 3 Months',
  'Within 6 Months',
  'Investment Inquiry',
];

function formatWhatsAppUrl(raw: string) {
  const digits = raw.replace(/\D/g, '');
  const intl = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${intl}`;
}

const INPUT_CLASS =
  'w-full bg-[#0C0B0A]/85 border border-[#DFC7A7]/20 px-3 py-2.5 text-xs text-[#F5EFE6] placeholder:text-[#B8B0A4]/55 focus:outline-none focus:border-[#C8A87A] focus:bg-[#141210] transition duration-200';

export const LeadInquiryForm: React.FC<LeadInquiryFormProps> = ({
  compact = false,
  submitLabel = 'REQUEST PRIVATE VIEWING',
  inquiryOptions = DEFAULT_INQUIRY_OPTIONS,
  timelineOptions = DEFAULT_TIMELINE_OPTIONS,
  storageKey = 'client_leads',
  refPrefix = 'REF',
  phone: contactPhone,
  whatsapp: contactWhatsapp,
}) => {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [interest, setInterest] = useState(inquiryOptions[0] ?? '');
  const [timeline, setTimeline] = useState(timelineOptions[0] ?? '');
  const [notes, setNotes] = useState('');
  const [confirmedLead, setConfirmedLead] = useState<LeadSubmission | null>(null);

  useEffect(() => {
    setInterest(inquiryOptions[0] ?? '');
  }, [inquiryOptions]);

  useEffect(() => {
    setTimeline(timelineOptions[0] ?? '');
  }, [timelineOptions]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const entry: LeadSubmission = {
      id: `${refPrefix}-${Math.floor(1000 + Math.random() * 9000)}`,
      name: name.trim(),
      phone: phone.trim(),
      email: email.trim(),
      interest,
      timeline,
      notes: notes.trim(),
      submittedAt: new Date().toISOString(),
    };

    try {
      const prev = JSON.parse(localStorage.getItem(storageKey) || '[]');
      localStorage.setItem(storageKey, JSON.stringify([entry, ...prev]));
    } catch {
      // Ignore storage errors in restricted contexts
    }

    setConfirmedLead(entry);
  };

  const renderDirectLinks = () => {
    if (!contactPhone && !contactWhatsapp) return null;
    return (
      <div className="grid grid-cols-2 gap-2 pt-1">
        {contactPhone && (
          <a
            href={`tel:${contactPhone.replace(/\s+/g, '')}`}
            className="glass-panel hover:border-[#C8A87A]/65 flex items-center justify-center gap-1.5 min-h-[38px] px-2.5 font-mono-spec text-[10px] tracking-[0.14em] uppercase text-[#F5EFE6] hover:text-[#DFC7A7] transition duration-200"
          >
            <Phone className="w-3 h-3 text-[#C8A87A]" />
            <span>{contactPhone}</span>
          </a>
        )}
        {contactWhatsapp && (
          <a
            href={formatWhatsAppUrl(contactWhatsapp)}
            target="_blank"
            rel="noopener noreferrer"
            className="glass-panel hover:border-[#C8A87A]/65 flex items-center justify-center gap-1.5 min-h-[38px] px-2.5 font-mono-spec text-[10px] tracking-[0.14em] uppercase text-[#F5EFE6] hover:text-[#DFC7A7] transition duration-200"
          >
            <MessageCircle className="w-3 h-3 text-[#C8A87A]" />
            <span>WhatsApp</span>
          </a>
        )}
      </div>
    );
  };

  if (confirmedLead) {
    return (
      <div className="py-4 text-center space-y-3">
        <CheckCircle2 className="w-8 h-8 text-[#C8A87A] mx-auto" />
        <div className="font-mono-spec text-[10px] tracking-[0.24em] uppercase text-[#C8A87A]">
          REF · {confirmedLead.id}
        </div>
        <div className="font-editorial font-normal text-3xl text-[#F5EFE6]">Inquiry Received</div>
        <p className="text-xs text-[#B8B0A4] leading-relaxed">
          Thank you, <span className="text-[#F5EFE6] font-medium">{confirmedLead.name}</span>. Our
          senior advisor will reach out on{' '}
          <span className="text-[#DFC7A7]">{confirmedLead.phone}</span> shortly.
        </p>
        {renderDirectLinks()}
        <button
          type="button"
          onClick={() => {
            setConfirmedLead(null);
            setName('');
            setPhone('');
            setEmail('');
            setNotes('');
          }}
          className="font-mono-spec text-[10px] tracking-[0.18em] uppercase text-[#B8B0A4] hover:text-[#DFC7A7] underline pt-1 cursor-pointer transition"
        >
          Submit Another Inquiry
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className={compact ? 'space-y-2' : 'space-y-2.5'}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div className="relative">
          <User className="w-3.5 h-3.5 text-[#C8A87A]/75 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            required
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Full Name *"
            className={`${INPUT_CLASS} pl-8`}
          />
        </div>
        <div className="relative">
          <Phone className="w-3.5 h-3.5 text-[#C8A87A]/75 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            required
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Phone / WhatsApp *"
            className={`${INPUT_CLASS} pl-8`}
          />
        </div>
      </div>

      <div className="relative">
        <Mail className="w-3.5 h-3.5 text-[#C8A87A]/75 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Email Address (Optional)"
          className={`${INPUT_CLASS} pl-8`}
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="relative">
          <Home className="w-3.5 h-3.5 text-[#C8A87A]/75 absolute left-2.5 sm:left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <select
            value={interest}
            onChange={(e) => setInterest(e.target.value)}
            className={`${INPUT_CLASS} h-[36px] sm:h-[38px] pl-7 sm:pl-8 pr-4 bg-[#0C0B0A] text-[11px] sm:text-xs truncate`}
          >
            {inquiryOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        <div className="relative">
          <Calendar className="w-3.5 h-3.5 text-[#C8A87A]/75 absolute left-2.5 sm:left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <select
            value={timeline}
            onChange={(e) => setTimeline(e.target.value)}
            className={`${INPUT_CLASS} h-[36px] sm:h-[38px] pl-7 sm:pl-8 pr-4 bg-[#0C0B0A] text-[11px] sm:text-xs truncate`}
          >
            {timelineOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>
      </div>

      <textarea
        rows={compact ? 1 : 2}
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="Preferred visit date or questions..."
        className={`${INPUT_CLASS} resize-none ${compact ? 'hidden sm:block' : ''}`}
      />

      <button
        type="submit"
        className="btn-bronze font-semibold text-[11px] tracking-[0.2em] uppercase py-3 w-full transition duration-200 cursor-pointer"
      >
        {submitLabel}
      </button>

      {renderDirectLinks()}
    </form>
  );
};
