import { AudioTracks } from "@toma.com/audio-tracks";

// Synthetic sources, shared by the listening demo and README figures. No recording or I/O.
export const rate = 16000;
export const cueMs = 600,
  fadeMs = 50,
  musicEndMs = 1000,
  renderMs = 1200;
const tone = (hz, ms, pulseHz) =>
  Int16Array.from({ length: (rate * ms) / 1000 }, (_, i) => {
    const t = i / rate;
    const edge = Math.min(1, i / 160, ((rate * ms) / 1000 - 1 - i) / 160);
    const envelope = 0.4 + 0.6 * Math.sin(Math.PI * t * pulseHz) ** 2;
    return Math.round(14000 * edge * envelope * Math.sin(2 * Math.PI * hz * t));
  });

export function makeSession() {
  const audio = new AudioTracks({
    tracks: ["mic", "music"],
    sampleRate: rate,
    capacityMs: renderMs,
  });
  // The later event arrives first. The event timestamp, not arrival order, sets its position.
  audio.insert("mic", tone(440, 450, 6), cueMs);
  audio.insert("music", tone(220, musicEndMs, 3), 0);
  audio.mark("music", "intro:finished", musicEndMs);
  audio.mark("mic", "mic:open", cueMs);
  const planned = audio.sample("music", 0, renderMs);
  audio.clearAfter("music", cueMs, fadeMs);
  const cancelled = audio.clearMarksAtOrAfter("music", cueMs);
  return { audio, planned, cancelled };
}
