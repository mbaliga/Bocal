"use client";

import { isPlayerBuild } from "./player-build";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CircleDot,
  Crosshair,
  LockKeyhole,
  Music2,
  Sparkles,
  Wind,
  X,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useModalFocus } from "./useModalFocus";
import "./styles/onboarding.css";
import "./styles/picker-onboarding.css";
import { INSTRUMENTS, type InstrumentId } from "./instruments";

export const BOCAL_ONBOARDING_KEY = "bocal-onboarding-v2";

type GalleryInstrument = {
  id: string;
  name: string;
  family: string;
  pitch: string;
  status: string;
  image?: string;
  imagePosition?: string;
  gradient: string;
  availableId?: InstrumentId;
};

type OtherInstrument = {
  id: string;
  name: string;
  family: string;
  status: string;
  gradient: string;
  art: "bowed" | "fretted" | "brass" | "keys" | "percussion" | "voice" | "electronic";
};

// These are the only profiles that can change Bocal's tuning and notation
// behavior today. The wider discovery gallery below is deliberately kept out
// of InstrumentId until each profile has a validated musical contract.
const WOODWIND_GALLERY_INSTRUMENTS: GalleryInstrument[] = [
  {
    id: "alto-sax",
    name: "Alto saxophone",
    family: "Saxophone family",
    pitch: "E♭",
    status: "Tuner + 3D fingering lab",
    image: "/images/bocal-alto-sax-cinematic.webp",
    imagePosition: "58% center",
    gradient: "linear-gradient(160deg, #4e210d, #121018 72%)",
    availableId: "alto-sax",
  },
  {
    id: "oboe",
    name: "Oboe",
    family: "Double reed",
    pitch: "C",
    status: "Tuner + 3D anatomy model",
    image: "/images/bocal-oboe-cinematic.webp",
    imagePosition: "66% center",
    gradient: "linear-gradient(160deg, #241645, #081716 72%)",
    availableId: "oboe",
  },
  {
    id: "cor-anglais",
    name: "Cor anglais",
    family: "Double reed",
    pitch: "F",
    status: "Tuner + 3D anatomy model · shown on the oboe",
    gradient: "linear-gradient(160deg, #180e30, #04100f 72%)",
    availableId: "cor-anglais",
  },
  { id: "tenor-sax", name: "Tenor saxophone", family: "Saxophone family", pitch: "B♭", status: "Tuner + fingering trainer · shown on an alto", image: "/images/bocal-tenor-sax-cinematic.webp", imagePosition: "57% center", gradient: "linear-gradient(160deg, #672d19, #231116)", availableId: "tenor-sax" },
  { id: "soprano-sax", name: "Soprano saxophone", family: "Saxophone family", pitch: "B♭", status: "Tuner + fingering trainer · shown on an alto", image: "/images/bocal-soprano-sax-cinematic.webp", imagePosition: "55% center", gradient: "linear-gradient(160deg, #153a48, #0d1821)", availableId: "soprano-sax" },
  { id: "bari-sax", name: "Baritone saxophone", family: "Saxophone family", pitch: "E♭", status: "Tuner + fingering trainer · shown on an alto, without low A", gradient: "linear-gradient(160deg, #4a2a12, #1b1410)", availableId: "bari-sax" },
  { id: "flute", name: "Flute", family: "Air reed", pitch: "C", status: "Tuner + fingering chart · no 3D model yet", image: "/images/bocal-flute-cinematic.webp", imagePosition: "54% center", gradient: "linear-gradient(160deg, #5b6573, #181c24)", availableId: "flute" },
  { id: "bassoon", name: "Bassoon", family: "Double reed", pitch: "C", status: "Tuner + fingering chart · no 3D model yet", image: "/images/bocal-bassoon-cinematic.webp", imagePosition: "61% center", gradient: "linear-gradient(160deg, #5b281e, #1d1112)", availableId: "bassoon" },
  { id: "clarinet", name: "Clarinet", family: "Single reed", pitch: "B♭", status: "Tuner + fingering chart · no 3D model yet", image: "/images/bocal-clarinet-cinematic.webp", imagePosition: "55% center", gradient: "linear-gradient(160deg, #293652, #12121c)", availableId: "clarinet" },
];

// Guitar is a different instrument family from the woodwind gallery above
// (fretted strings, not blown), so it gets its own section rather than
// sitting inside "Woodwinds" — see product.md finding on the guitar being
// filed under woodwinds while a "planned" card beneath it lists guitar too.
const STRING_GALLERY_INSTRUMENTS: GalleryInstrument[] = [
  {
    id: "guitar",
    name: "Guitar",
    family: "Frets and strings",
    pitch: "C",
    status: "String tuner + chord player",
    image: "/images/bocal-guitar-cinematic.jpg",
    imagePosition: "62% center",
    gradient: "linear-gradient(160deg, #102b29, #17131f 72%)",
    availableId: "guitar",
  },
];

const VOCAL_GALLERY_INSTRUMENTS: GalleryInstrument[] = [
  {
    id: "vocal",
    name: "Vocal",
    family: "Voice · singing",
    pitch: "C",
    status: "Vocal tuner + practice prompts",
    image: "/images/bocal-vocal-cinematic.jpg",
    imagePosition: "62% center",
    gradient: "linear-gradient(160deg, #553d71, #1c132b 72%)",
    availableId: "vocal",
  },
];

// Free-reed wind instruments: shown with an original, instrument-only image.
const FREE_REED_GALLERY_INSTRUMENTS: GalleryInstrument[] = [
  {
    id: "diatonic-harmonica",
    name: "Diatonic harmonica",
    family: "Free reed",
    pitch: "12 keys",
    status: "Tuner + hole chart · computed, not teacher-reviewed",
    image: "/images/bocal-mouth-organ-cinematic.jpg",
    imagePosition: "60% center",
    gradient: "linear-gradient(160deg, #3d3a1a, #14130c 72%)",
    availableId: "diatonic-harmonica",
  },
  {
    id: "chromatic-harmonica",
    name: "Chromatic harmonica",
    family: "Free reed",
    pitch: "C",
    status: "Tuner + hole chart with slide · computed, not teacher-reviewed",
    image: "/images/bocal-mouth-organ-cinematic.jpg",
    imagePosition: "60% center",
    gradient: "linear-gradient(160deg, #2c3a40, #0e1417 72%)",
    availableId: "chromatic-harmonica",
  },
];

const ALL_GALLERY_INSTRUMENTS: GalleryInstrument[] = [...WOODWIND_GALLERY_INSTRUMENTS, ...FREE_REED_GALLERY_INSTRUMENTS, ...STRING_GALLERY_INSTRUMENTS, ...VOCAL_GALLERY_INSTRUMENTS];

// Discovery only: these cards deliberately have no InstrumentId or action.
// A beautiful gallery must not silently pretend that a string, keyboard, or
// brass profile has a validated transposition, notation, range, or fingering
// model behind it.
const OTHER_INSTRUMENTS: OtherInstrument[] = [
  { id: "bowed-strings", name: "Bowed strings", family: "Violin · viola · cello · bass", status: "Tuner foundations planned", gradient: "linear-gradient(145deg, #7a301f, #24130f 70%)", art: "bowed" },
  { id: "fretted-strings", name: "Fretted & plucked", family: "Bass · harp · ukulele", status: "Tuner foundations planned, beyond the shipped guitar", gradient: "linear-gradient(145deg, #835b1e, #21170e 70%)", art: "fretted" },
  { id: "brass", name: "Brass", family: "Trumpet · horn · trombone · tuba", status: "Instrument profiles in development", gradient: "linear-gradient(145deg, #76500e, #24190b 70%)", art: "brass" },
  { id: "keyboards", name: "Keyboards", family: "Piano · organ · synthesizer", status: "Instrument profiles in development", gradient: "linear-gradient(145deg, #304767, #101a28 70%)", art: "keys" },
  { id: "percussion", name: "Percussion", family: "Mallets · drums · hand percussion", status: "Practice tools planned", gradient: "linear-gradient(145deg, #6c253e, #221018 70%)", art: "percussion" },
  { id: "electronic", name: "Electronic & MIDI", family: "Controllers · wind synths · modular", status: "Profile research in progress", gradient: "linear-gradient(145deg, #0b5555, #0b2025 70%)", art: "electronic" },
];

/**
 * The key as a player reads it: a bare "C" or "E♭" on its own did not say
 * that it was the instrument's key.
 */
function pitchPhrase(pitch: string): string {
  if (pitch === "C") return "Concert pitch";
  if (/keys$/.test(pitch)) return `Comes in ${pitch}`;
  return `In ${pitch}`;
}

function useEscape(open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => event.key === "Escape" && close();
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [close, open]);
}

function InstrumentPanelDeck({
  focusedId,
  selectedId,
  onFocus,
  items = WOODWIND_GALLERY_INSTRUMENTS,
  ariaLabel = "Woodwind instruments",
}: {
  focusedId: string;
  selectedId: InstrumentId;
  onFocus: (id: string) => void;
  items?: GalleryInstrument[];
  ariaLabel?: string;
}) {
  return (
    <div className="instrument-panel-deck" role="listbox" aria-label={ariaLabel}>
      {items.map((item, index) => {
        const focused = item.id === focusedId;
        const selected = item.availableId === selectedId;
        return (
          <button
            key={item.id}
            role="option"
            aria-selected={focused}
            className={`instrument-panel ${focused ? "is-focused" : ""} ${selected ? "is-selected" : ""} ${item.availableId ? "is-available" : "is-upcoming"}`}
            onClick={() => onFocus(item.id)}
            style={{
              backgroundImage: `${item.image ? `linear-gradient(180deg, rgba(4,4,6,.02), rgba(4,4,6,.88)), url("${item.image}")` : item.gradient}`,
              backgroundPosition: item.image ? `center, ${item.imagePosition ?? "center"}` : "center",
              backgroundSize: item.image ? (focused ? "cover, cover" : "cover, auto 94%") : "cover",
              backgroundRepeat: "no-repeat",
            }}
          >
            <span className="instrument-panel-number">{String(index + 1).padStart(2, "0")}</span>
            {!item.image && <span className="instrument-ghost" aria-hidden="true"><i /><b /></span>}
            <span className="instrument-panel-copy">
              <small>{item.family} · {pitchPhrase(item.pitch)}</small>
              <strong>{item.name}</strong>
              <em>{item.status}</em>
            </span>
            {selected && <span className="instrument-selected-mark"><Check size={13} /> Current</span>}
          </button>
        );
      })}
    </div>
  );
}

const GALLERY_SECTIONS: { id: string; label: string; items: GalleryInstrument[]; ariaLabel: string }[] = [
  { id: "woodwind", label: "Woodwinds", items: WOODWIND_GALLERY_INSTRUMENTS, ariaLabel: "Woodwind instruments" },
  { id: "free-reed", label: "Free reed", items: FREE_REED_GALLERY_INSTRUMENTS, ariaLabel: "Free reed instruments" },
  { id: "string", label: "Strings", items: STRING_GALLERY_INSTRUMENTS, ariaLabel: "String instruments" },
  { id: "vocal", label: "Vocal", items: VOCAL_GALLERY_INSTRUMENTS, ariaLabel: "Vocal instruments" },
];

// Matches the .55s flex transition on .instrument-panel in globals.css.
const CARD_WIDEN_MS = 600;

function deckInlinePadding(deck: HTMLElement) {
  const style = getComputedStyle(deck);
  return { start: parseFloat(style.paddingLeft) || 0, end: parseFloat(style.paddingRight) || 0 };
}

function cardFitsInDeck(card: HTMLElement) {
  const deck = card.parentElement;
  if (!deck) return true;
  const deckBox = deck.getBoundingClientRect();
  const cardBox = card.getBoundingClientRect();
  const pad = deckInlinePadding(deck);
  return cardBox.left >= deckBox.left + pad.start - 1 && cardBox.right <= deckBox.right - pad.end + 1;
}

function alignCardToDeckStart(card: HTMLElement) {
  const deck = card.parentElement;
  if (!deck) return;
  const offset = card.getBoundingClientRect().left - deck.getBoundingClientRect().left - deckInlinePadding(deck).start;
  const max = deck.scrollWidth - deck.clientWidth;
  deck.scrollLeft = Math.min(max, Math.max(0, deck.scrollLeft + offset));
}

// Shared by the instrument picker and the first onboarding step so both lay
// the four decks out identically, each under its own heading.
function InstrumentGallerySections({ focusedId, selectedId, onFocus }: { focusedId: string; selectedId: InstrumentId; onFocus: (id: string) => void }) {
  // Bring the current instrument's card fully into view inside its
  // (horizontally scrolling) deck, lined up with the deck's start padding.
  // Only the deck scrolls: scrollIntoView would also move the overlay.
  // It runs before paint, on the next frame (after scroll snapping has
  // settled) and on every resize until the person touches the gallery: an
  // Android WebView can lay the page out wide first and then shrink to the
  // phone width, which re-snapped the deck several cards along.
  const rootRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const alignSelected = () => root.querySelectorAll<HTMLElement>(".instrument-panel.is-selected").forEach(alignCardToDeckStart);
    alignSelected();
    let frame = requestAnimationFrame(alignSelected);
    const onResize = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(alignSelected); };
    const stopFollowing = () => window.removeEventListener("resize", onResize);
    window.addEventListener("resize", onResize);
    root.addEventListener("pointerdown", stopFollowing, { once: true });
    root.addEventListener("touchstart", stopFollowing, { once: true, passive: true });
    root.addEventListener("wheel", stopFollowing, { once: true, passive: true });
    return () => {
      cancelAnimationFrame(frame);
      stopFollowing();
      root.removeEventListener("pointerdown", stopFollowing);
      root.removeEventListener("touchstart", stopFollowing);
      root.removeEventListener("wheel", stopFollowing);
    };
  }, [selectedId]);
  // A tapped card widens over about half a second. Once it has, scroll it
  // fully into view if the widening pushed part of it off the deck.
  const firstFocus = useRef(true);
  useEffect(() => {
    if (firstFocus.current) { firstFocus.current = false; return; }
    const timer = window.setTimeout(() => {
      const card = rootRef.current?.querySelector<HTMLElement>(".instrument-panel.is-focused");
      if (card && !cardFitsInDeck(card)) alignCardToDeckStart(card);
    }, CARD_WIDEN_MS);
    return () => window.clearTimeout(timer);
  }, [focusedId]);
  return (
    <div ref={rootRef} className="instrument-gallery-sections">
      {GALLERY_SECTIONS.map((section) => (
        <section key={section.id} className="instrument-gallery-section" aria-labelledby={`${section.id}-instruments-title`}>
          <div className="instrument-gallery-heading"><span id={`${section.id}-instruments-title`}>{section.label}</span></div>
          <InstrumentPanelDeck focusedId={focusedId} selectedId={selectedId} onFocus={onFocus} items={section.items} ariaLabel={section.ariaLabel} />
        </section>
      ))}
    </div>
  );
}

function OtherInstrumentCollection() {
  return (
    <section className="other-instruments" aria-labelledby="other-instruments-title">
      <header className="other-instruments-heading">
        <div>
          <p className="eyebrow">Beyond woodwinds and vocal</p>
          <h3 id="other-instruments-title">Other Instruments</h3>
        </div>
        <p>These are not in Bocal yet. Each one is added once its tuner and written notes have been checked.</p>
      </header>
      <div className="other-instrument-grid" role="list" aria-label="Planned instrument families">
        {OTHER_INSTRUMENTS.map((item) => (
          <article
            className={`other-instrument-card is-${item.art}`}
            key={item.id}
            role="listitem"
            style={{ backgroundImage: item.gradient }}
          >
            <span className={`other-instrument-art is-${item.art}`} aria-hidden="true"><i /><b /><em /></span>
            <span className="other-instrument-copy">
              <small>{item.family}</small>
              <strong>{item.name}</strong>
              <em>{item.status}</em>
            </span>
          </article>
        ))}
      </div>
    </section>
  );
}

export function InstrumentPickerExperience({
  open,
  selectedId,
  onSelect,
  onClose,
}: {
  open: boolean;
  selectedId: InstrumentId;
  onSelect: (id: InstrumentId) => void;
  onClose: () => void;
}) {
  const [focusedId, setFocusedId] = useState<string>(selectedId);
  useEscape(open, onClose);
  const modalRef = useModalFocus<HTMLDivElement>(open);
  if (!open) return null;
  const focused = ALL_GALLERY_INSTRUMENTS.find((item) => item.id === focusedId) ?? ALL_GALLERY_INSTRUMENTS[0];

  return (
    <div className="experience-overlay" role="presentation" ref={modalRef}>
      <section className="instrument-experience" role="dialog" aria-modal="true" aria-labelledby="instrument-experience-title">
        <header className="experience-header">
          <div><p className="eyebrow">Choose an instrument</p><h2 id="instrument-experience-title">What are you playing today?</h2><p>Every profile below changes Bocal&rsquo;s tuner, lessons and written-pitch display to match what you play.</p></div>
          <button onClick={onClose} aria-label="Close instrument selection"><X size={20} /></button>
        </header>
        <InstrumentGallerySections focusedId={focusedId} selectedId={selectedId} onFocus={setFocusedId} />
        {/* A list of instruments Bocal does not have is a "coming soon" page to a player. */}
        {!isPlayerBuild() && <OtherInstrumentCollection />}
        <footer className="experience-footer">
          <div><small>{focused.family}</small><strong>{focused.name} · {pitchPhrase(focused.pitch)}</strong><span>{focused.status}</span></div>
          {focused.availableId ? (
            <button className="experience-primary" onClick={() => onSelect(focused.availableId!)}>Use this instrument <ArrowRight size={16} /></button>
          ) : (
            <button className="experience-primary" disabled>Coming next</button>
          )}
        </footer>
      </section>
    </div>
  );
}

const ONBOARDING_STEPS = [
  { kicker: "First things first", title: "Pick the instrument you’re playing." },
  { kicker: "Tune", title: "Play one steady note." },
  { kicker: "Lab", title: "See how Bocal teaches your instrument." },
  { kicker: "Your data", title: "Your work stays on your device." },
];

// Step 2 and its proof tile depend on what the chosen instrument actually
// has: a 3D fingering trainer (sax family), a 3D anatomy model (oboe / cor
// anglais), a 2D chart (flute / clarinet / bassoon), a harmonica hole chart, a vocal practice surface,
// or neither (guitar).
// Showing the sax's "rotate the instrument" / "3D key map" copy to a flute
// or guitar player promised a model that instrument doesn't have.
const LEARN_STEP_BY_TIER: Record<
  "fingering" | "anatomy" | "chart" | "vocal" | "harmonica" | "none",
  { title: string; kicker: string; heading: string; body: string; tileLabel: string; tileHeading: string; tileDetail: string }
> = {
  fingering: {
    title: "Watch the right keys light up.",
    kicker: "Key glow",
    heading: "Follow the light.",
    body: "Each note lights only the touch-pieces you need. Rotate the instrument to find the side and thumb keys; nothing sits between you and the keywork.",
    tileLabel: "3D KEY MAP",
    tileHeading: "Lab",
    tileDetail: "Live key glow",
  },
  anatomy: {
    title: "Turn the model and tap a part to learn it.",
    kicker: "Anatomy",
    heading: "Explore the build.",
    body: "Rotate the 3D model and tap a component to see what it's called and what it does. This preview does not yet show fingering.",
    tileLabel: "3D ANATOMY",
    tileHeading: "Lab",
    tileDetail: "Rotate + inspect",
  },
  chart: {
    title: "See exactly which keys to press on a chart.",
    kicker: "Fingering chart",
    heading: "Read the chart.",
    body: "Pick a note and Bocal shows the fingering as a 2D chart, checked against published references. There's no 3D model for this instrument yet.",
    tileLabel: "FINGERING CHART",
    tileHeading: "Lab",
    tileDetail: "Note-by-note",
  },
  harmonica: {
    title: "See which hole to play, and whether to blow or draw.",
    kicker: "Hole chart",
    heading: "Read the comb.",
    body: "Pick a note and Bocal shows the hole, the direction of breath and how far to bend it. The chart is computed from the standard layout and is not teacher-reviewed; bends vary by harp and player.",
    tileLabel: "HOLE CHART",
    tileHeading: "Lab",
    tileDetail: "Hole by hole",
  },
  vocal: {
    title: "Sing a steady note and listen for the centre.",
    kicker: "Vocal practice",
    heading: "Find your pitch.",
    body: "Use Tune for live pitch, then practise sustained vowels, gentle glides and clean note starts. Bocal does not grade vocal technique.",
    tileLabel: "VOCAL PRACTICE",
    tileHeading: "Sing",
    tileDetail: "Pitch-first",
  },
  none: {
    title: "Tune each string, then follow colour-coded chords.",
    kicker: "Chords",
    heading: "Place your fingers.",
    body: "Tune each open string, then use the colour-coded fretboard chart and a patient chord player that waits for your root note.",
    tileLabel: "CHORD CHARTS",
    tileHeading: "Lab",
    tileDetail: "Colour-coded",
  },
};

// The onboarding used to spend its last step on a single "3D key map" proof
// tile that only applied to the sax family. This tile instead lists the
// depth every instrument gets regardless of lab tier -- the things that
// differentiate Bocal from a bare tuner.
const WHATS_INSIDE_ITEMS = [
  { label: "History", detail: "10 s pitch trace, replayed on a staff or line" },
  { label: "Temperaments", detail: "11 built in, plus a custom temperament editor" },
  { label: "Harmonics", detail: "Live partial levels while you hold a note" },
  { label: "Sequences", detail: "Multi-section metronome plans with count-in" },
  { label: "Exercises", detail: "Reference-tone drills and interval practice" },
];

export function OnboardingGuide({
  open,
  selectedId,
  onSelect,
  onComplete,
}: {
  open: boolean;
  selectedId: InstrumentId;
  onSelect: (id: InstrumentId) => void;
  onComplete: () => void;
}) {
  const [step, setStep] = useState(0);
  const [focusedId, setFocusedId] = useState<string>(selectedId);
  // The saved instrument is restored just after the guide first opens, so
  // follow it: otherwise the default alto stays focused (and is what "Use
  // this instrument" picks) while another card wears the "Current" mark.
  const [followedId, setFollowedId] = useState<InstrumentId>(selectedId);
  if (followedId !== selectedId) {
    setFollowedId(selectedId);
    setFocusedId(selectedId);
  }
  const finish = () => { setStep(0); onComplete(); };
  useEscape(open, finish);
  const modalRef = useModalFocus<HTMLDivElement>(open);
  if (!open) return null;
  const focusedInstrument = ALL_GALLERY_INSTRUMENTS.find((item) => item.id === focusedId) ?? ALL_GALLERY_INSTRUMENTS[0];
  const learnStep = LEARN_STEP_BY_TIER[INSTRUMENTS[selectedId].labTier];
  const steps = [ONBOARDING_STEPS[0], ONBOARDING_STEPS[1], { kicker: "Lab", title: learnStep.title }, ONBOARDING_STEPS[3]];

  const chooseFocused = () => {
    const selected = focusedInstrument.availableId;
    if (!selected) return;
    onSelect(selected);
    setStep(1);
  };

  return (
    <div className="experience-overlay onboarding-overlay" role="presentation" ref={modalRef}>
      <section className="onboarding-guide" role="dialog" aria-modal="true" aria-labelledby="onboarding-title">
        <header className="onboarding-topline">
          <span className="onboarding-brand"><Wind size={18} /> bocal</span>
          <div className="onboarding-progress" aria-label={`Step ${step + 1} of ${steps.length}`}>{steps.map((_, index) => <i key={index} className={index <= step ? "is-active" : ""} />)}</div>
          <button onClick={finish}>Skip guide</button>
        </header>

        <div className="onboarding-heading">
          <p className="eyebrow">{steps[step].kicker}</p>
          <h2 id="onboarding-title">{steps[step].title}</h2>
        </div>

        {step === 0 && (
          <div className="onboarding-gallery">
            <InstrumentGallerySections focusedId={focusedId} selectedId={selectedId} onFocus={setFocusedId} />
          </div>
        )}
        {step === 1 && (
          <div className="onboarding-scene tuner-onboarding-scene">
            <div className="onboarding-copy"><span><Crosshair size={17} /> How tuning works</span><h3>No note until you play.</h3><p>Bocal listens for a steady pitch before it shows a note. A short dropout won’t make the display jump.</p><p>It needs your microphone to hear you. It listens live, records only when you press Record, and uploads nothing.</p></div>
            <div className="onboarding-tuner-visual"><small>ACQUIRING</small><strong>A<sup>4</sup></strong><div><i /><b /></div><span>−50</span><span>0</span><span>+50</span></div>
          </div>
        )}
        {step === 2 && (
          <div className="onboarding-scene contact-onboarding-scene">
            <div className="onboarding-copy"><span><CircleDot size={17} /> {learnStep.kicker}</span><h3>{learnStep.heading}</h3><p>{learnStep.body}</p></div>
            <div className="onboarding-contact-visual" aria-hidden="true"><span className="onboarding-key-rail" /><b /><b /><b /><em>{learnStep.tileLabel}</em></div>
          </div>
        )}
        {step === 3 && (
          <div className="onboarding-scene privacy-onboarding-scene">
            <div className="onboarding-copy"><span><LockKeyhole size={17} /> Your data</span><h3>Nothing leaves your device.</h3><p>Pitch readings, practice time and scores stay on this device. You don’t need an account.</p><p><a href="https://asystemofcells.com/bocal/privacy" target="_blank" rel="noreferrer">Read the privacy policy</a></p></div>
            <div className="onboarding-proof-grid">
              <span className="proof-tune"><Crosshair size={18} /><i>LIVE PITCH</i><strong>Tune</strong><small>Settle on the note instead of chasing the needle.</small><b>±5¢ target</b></span>
              <span className="proof-practice"><Music2 size={18} /><i>YOUR SESSION</i><strong>Practice</strong><small>Build a focused set and keep a simple local history.</small><b>15 min plan</b></span>
              <span className="proof-learn"><Sparkles size={18} /><i>{learnStep.tileLabel}</i><strong>{learnStep.tileHeading}</strong><small>Choose a note and see what {focusedInstrument.name.split(" ")[0]}&rsquo;s lab actually shows.</small><b>{learnStep.tileDetail}</b></span>
            </div>
            <div className="onboarding-whats-inside" aria-label="What&rsquo;s inside Bocal" style={{ marginTop: 18 }}>
              <p className="eyebrow">What&rsquo;s inside</p>
              <ul style={{ listStyle: "none", margin: "8px 0 0", padding: 0, display: "grid", gap: 6 }}>
                {WHATS_INSIDE_ITEMS.map((item) => (
                  <li key={item.label} style={{ display: "flex", gap: 8, alignItems: "baseline", fontSize: 12, color: "var(--muted)" }}>
                    <strong style={{ color: "var(--ink)", minWidth: 96 }}>{item.label}</strong>
                    <span>{item.detail}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        <footer className="onboarding-actions">
          <button className="onboarding-back" disabled={step === 0} onClick={() => setStep((value) => Math.max(0, value - 1))}><ArrowLeft size={16} /> Back</button>
          {step === 0 ? (
            <button className="experience-primary" disabled={!focusedInstrument.availableId} onClick={chooseFocused}>{focusedInstrument.availableId ? "Use this instrument" : "Coming next"} {focusedInstrument.availableId && <ArrowRight size={16} />}</button>
          ) : step < steps.length - 1 ? (
            <button className="experience-primary" onClick={() => setStep((value) => value + 1)}>Continue <ArrowRight size={16} /></button>
          ) : (
            <button className="experience-primary" onClick={finish}>Enter Bocal <ArrowRight size={16} /></button>
          )}
        </footer>
      </section>
    </div>
  );
}
