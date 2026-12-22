// Writes a steady tone, or click pattern, as a 16-bit mono WAV.
//   node tone.mjs <file> <hz> <seconds>
import { writeFileSync } from "node:fs";

export function toneWav(hz, seconds, rate = 48000) {
  // A whole number of cycles, so a player that loops the file adds no click.
  const samples = Math.round(Math.round(hz * seconds) * rate / hz);
  const bytes = Buffer.alloc(44 + samples * 2);
  bytes.write("RIFF", 0); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write("WAVEfmt ", 8);
  bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(rate, 24); bytes.writeUInt32LE(rate * 2, 28);
  bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34); bytes.write("data", 36); bytes.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i += 1) {
    // A fundamental with two overtones, like a real instrument, not a pure test tone.
    const phase = 2 * Math.PI * hz * i / rate;
    bytes.writeInt16LE(Math.round(9000 * (Math.sin(phase) + 0.4 * Math.sin(2 * phase) + 0.2 * Math.sin(3 * phase))), 44 + i * 2);
  }
  return bytes;
}

const [file, hz, seconds] = process.argv.slice(2);
if (process.argv[1]?.endsWith("tone.mjs")) writeFileSync(file, toneWav(Number(hz), Number(seconds)));
