#!/usr/bin/env node
// Converts text into Tomte's number code (A=1, B=2, … Z=26).
// Words are separated by " / ", letters by "-".
// German umlauts are spelled out (Ä→AE, Ö→OE, Ü→UE, ß→SS).
//
//   node scripts/secret-code.mjs "Unter dem Sofa"
//   → 21-14-20-5-18 / 4-5-13 / 19-15-6-1

const text = process.argv.slice(2).join(" ");
if (!text) {
  console.error('Usage: node scripts/secret-code.mjs "text"');
  process.exit(1);
}

const encoded = text
  .toUpperCase()
  .replace(/Ä/g, "AE").replace(/Ö/g, "OE").replace(/Ü/g, "UE").replace(/ß/g, "SS")
  .split(/\s+/)
  .filter(Boolean)
  .map((word) => [...word].filter((c) => /[A-Z]/.test(c)).map((c) => c.charCodeAt(0) - 64).join("-"))
  .join(" / ");

console.log(encoded);
