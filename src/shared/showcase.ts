import type { CharacterCard } from './types'

/**
 * Six real pre-seeded showcase cards grounded in live public GitHub profiles,
 * synthesized via google/gemini-helium, and illustrated with Nano Banana.
 */
export const SHOWCASE_CARDS: readonly CharacterCard[] = [
  {
    slug: 'torvalds-dark-high-fantasy',
    serial: '001',
    universe: 'dark-high-fantasy',
    characterName: 'Linus Torvalds',
    epithet: 'Sovereign of the Obsidian Kernel',
    characterClass: 'Level 99 Bare-Metal Archon',
    signatureRelic: {
      name: 'The 1590A Fuzz Box',
      lore: 'Forged in C and OpenSCAD, this AudioNoise relic channels analog thunder from a tiny brass enclosure.',
      repoRef: 'AudioNoise',
    },
    stats: [
      { label: 'Pure C Mastery', value: 99 },
      { label: 'Analog Fuzz Tone', value: 84 },
      { label: 'Subtle Diplomacy', value: 7 },
    ],
    fatalFlaw:
      'Will abandon empire-building to tweak a private uemacs fork or colorize spelling mistakes in less.',
    flavorQuote:
      'Talk is cheap. Show me the schematic and fix your spelling before I read the diff.',
    visualPrompt:
      'Lush oil-painted dark high fantasy collectible card illustration of a stern artificer-king holding an arcane brass stompbox wound with glowing copper filaments inside a candlelit stone workshop.',
    portraitUrl: '/showcase/torvalds-dark-high-fantasy.jpg',
    shareUrl: '/c/torvalds-dark-high-fantasy',
    createdAt: '2026-12-20T02:49:00.000Z',
    provenance: {
      github: 'torvalds',
      xStatus: 'none',
      followers: 334372,
      publicRepos: 13,
      languages: ['C', 'OpenSCAD'],
      topRepos: [
        { name: 'AudioNoise', description: 'Random digital audio effects', language: 'C', stars: 4550 },
        { name: 'GuitarPedal', description: 'Linus learns analog circuits', language: 'C', stars: 2563 },
        { name: 'uemacs', description: 'Random version of microemacs with private modifications', language: 'C', stars: 2223 },
      ],
      recentCommitCount: 4,
      recentCommits: [
        'linux: gpio: mvebu: report the PWM polarity in .get_state()',
        'linux: gpio: mvebu: restore line configuration in the noirq phase',
        'linux: ASoC: Intel: soc-acpi-intel-rpl-match: add rt722 l0 support',
        'linux: ASoC: Intel: sof_sdw: Add quirk for HP OMEN 16 board 8A4D',
      ],
      synthesisModel: 'google/gemini-helium',
      imageModel: 'google/gemini-nano-banana-3',
      cached: true,
      isShowcase: true,
    },
  },
  {
    slug: 'mitchellh-sci-fi-space-opera',
    serial: '002',
    universe: 'sci-fi-space-opera',
    characterName: 'Mitchell Hashimoto',
    epithet: 'Warden of the Vouched Guild',
    characterClass: 'Level 99 Zig-Go Navigator',
    signatureRelic: {
      name: 'The Sovereign Vouch Ledger',
      lore: 'A crystalline Nushell codex forged in vouch that bars unverified drifters from entering the orbital sector.',
      repoRef: 'vouch',
    },
    stats: [
      { label: 'Zig Binding Craft', value: 97 },
      { label: 'Trust Gatekeeping', value: 94 },
      { label: 'Public Commit Noise', value: 12 },
    ],
    fatalFlaw:
      'Refuses to ship anything on the main galactic relay until it is mirrored, bound in Zig, and off-grid.',
    flavorQuote: 'No vouch, no docking clearance. Return with a tangled.org scroll.',
    visualPrompt:
      'Retro-futurist painted sci-fi space opera book cover illustration of a mythic star-navigator in brass-and-ceramic vacuum regalia elevating a glowing crystalline ledger above an orbital shipyard.',
    portraitUrl: '/showcase/mitchellh-sci-fi-space-opera.jpg',
    shareUrl: '/c/mitchellh-sci-fi-space-opera',
    createdAt: '2026-12-20T02:49:00.000Z',
    provenance: {
      github: 'mitchellh',
      x: 'mitchellh',
      xStatus: 'blocked',
      followers: 25880,
      publicRepos: 119,
      languages: ['Nushell', 'Go', 'Zig'],
      topRepos: [
        { name: 'vouch', description: 'A community trust management system based on explicit vouches.', language: 'Nushell', stars: 5248 },
        { name: 'go-libghostty', description: 'Go bindings for libghostty-vt', language: 'Go', stars: 171 },
        { name: 'zig-quickjs-ng', description: 'Zig build and bindings for quickjs-ng', language: 'Zig', stars: 123 },
      ],
      recentCommitCount: 4,
      recentCommits: [
        'ghostty: datastruct: recheck for room when a timed push times out',
        'nixos-config: update mbp',
        'ghostty: input: fixes for win32 key records on non-US layouts',
        'ghostty: terminal: fix crash when cloneRow is used without managed mem space',
      ],
      synthesisModel: 'google/gemini-helium',
      imageModel: 'google/gemini-nano-banana-3',
      cached: true,
      isShowcase: true,
    },
  },
  {
    slug: 'gaearon-silver-age-graphic-novel',
    serial: '003',
    universe: 'silver-age-graphic-novel',
    characterName: 'Dan the Surreal',
    epithet: 'Architect of the Surreal Proofs',
    characterClass: 'Level 99 Lean Mystic',
    signatureRelic: {
      name: "Conway's Refinement Prism",
      lore: 'Forged from pure logic inside conway-refinement, it shatters ambiguous edge cases into indisputable axioms.',
      repoRef: 'conway-refinement',
    },
    stats: [
      { label: 'Formal Proof Power', value: 98 },
      { label: 'Bug Repro Speed', value: 91 },
      { label: 'Bio Word Count', value: 1 },
    ],
    fatalFlaw:
      "Will abandon Earth's front-end crises mid-battle to prove a theorem about surreal number birthdays.",
    flavorQuote:
      'If the universe cannot be type-checked in Lean, perhaps it deserves to be refactored.',
    visualPrompt:
      'Bold 1960s silver-age comic book cover illustration with heavy brush inks and Ben-Day halftone dots of a costumed cosmic scholar hovering amidst geometric polyhedra and floating prisms.',
    portraitUrl: '/showcase/gaearon-silver-age-graphic-novel.jpg',
    shareUrl: '/c/gaearon-silver-age-graphic-novel',
    createdAt: '2026-12-20T02:49:00.000Z',
    provenance: {
      github: 'gaearon',
      x: 'dan_abramov2',
      xStatus: 'blocked',
      followers: 92776,
      publicRepos: 303,
      languages: ['Lean', 'JavaScript'],
      topRepos: [
        { name: 'conway-refinement', description: "A proof of Conway's refinement conjecture in Lean", language: 'Lean', stars: 61 },
        { name: 'gonshor-birthday', description: "A proof of Gonshor's conjecture on birthdays of surreal products in Lean.", language: 'Lean', stars: 8 },
        { name: 'next-cc-activity-problem', description: 'Minimal repro repository', language: 'JavaScript', stars: 3 },
      ],
      recentCommitCount: 4,
      recentCommits: [
        'react: Use test implementations to type dynamic feature flags ( #38754 )',
        'react: Guard ledger creation when Flight ledgers are disabled ( #38755 )',
        'react: Fix: render phase update lost when a skipped update renders later',
        'react: [DOM] Fix onToggle not called on a hydrated dialog ( #37262 )',
      ],
      synthesisModel: 'google/gemini-helium',
      imageModel: 'google/gemini-nano-banana-3',
      cached: true,
      isShowcase: true,
    },
  },
  {
    slug: 'rauchg-cyberpunk-noir',
    serial: '004',
    universe: 'cyberpunk-noir',
    characterName: 'Guillermo Rauch',
    epithet: 'Syndicate Boss of the Edge',
    characterClass: 'Level 99 Deploy Archon',
    signatureRelic: {
      name: 'The Groove-Up Phonograph',
      lore: 'A rain-slicked analog deck spinning vinyl straight from raw groove physics to drown out cold-start whispers.',
      repoRef: 'vinyl',
    },
    stats: [
      { label: 'Post-Quantum Paranoia', value: 97 },
      { label: 'Winamp Nostalgia', value: 92 },
      { label: 'Browser Patience', value: 4 },
    ],
    fatalFlaw:
      'Will rewrite an entire 2003 media player in pure Web Components just to avoid shipping a single byte of bloat.',
    flavorQuote:
      'Quietly plotting off-grid until the whole skyline renders to PNG without a browser.',
    visualPrompt:
      'Moody rain-soaked neo-noir cyberpunk painted illustration of a syndicate architect in a dark trench coat holding an analog cyberdeck fused with a miniature spinning vinyl turntable.',
    portraitUrl: '/showcase/rauchg-cyberpunk-noir.jpg',
    shareUrl: '/c/rauchg-cyberpunk-noir',
    createdAt: '2026-12-20T02:49:00.000Z',
    provenance: {
      github: 'rauchg',
      x: 'rauchg',
      xStatus: 'blocked',
      followers: 17721,
      publicRepos: 149,
      languages: ['TypeScript', 'JavaScript'],
      topRepos: [
        { name: 'gdp-ts', description: 'TypeScript repository', language: 'TypeScript', stars: 870 },
        { name: 'vinyl', description: 'A record player simulated from the groove up', language: 'JavaScript', stars: 170 },
        { name: 'xeet', description: 'X posts rendered to PNG without a browser, in safe Rust and WebAssembly.', language: 'JavaScript', stars: 165 },
      ],
      recentCommitCount: 1,
      recentCommits: ['vinyl: initial commit'],
      synthesisModel: 'google/gemini-helium',
      imageModel: 'google/gemini-nano-banana-3',
      cached: true,
      isShowcase: true,
    },
  },
  {
    slug: 'antirez-dark-high-fantasy',
    serial: '005',
    universe: 'dark-high-fantasy',
    characterName: 'Salvatore Sanfilippo',
    epithet: 'The Sicilian Archon of Bare Metal',
    characterClass: 'Level 99 C-Grimoire Sage',
    signatureRelic: {
      name: 'The C64 Chrono-Loom',
      lore: 'Forged from c64-hw-simulator, this obsidian abacus resurrects ancient silicon ghosts by candlelight.',
      repoRef: 'c64-hw-simulator',
    },
    stats: [
      { label: 'Bare-Metal Sorcery', value: 98 },
      { label: 'Obsidian Retro-Lore', value: 94 },
      { label: 'Puritan Restraint', value: 4 },
    ],
    fatalFlaw:
      'Will abruptly abandon grand empires to hand-carve a face-in-a-circle mirror in Swift.',
    flavorQuote: 'Why summon a bloated golem when a single blade of C cuts cleaner?',
    visualPrompt:
      'Lush oil-painted dark high fantasy collectible card illustration of a Mediterranean archmage in a volcanic-ash cloak holding a glowing obsidian mechanical loom on a stormy basalt cliff.',
    portraitUrl: '/showcase/antirez-dark-high-fantasy.jpg',
    shareUrl: '/c/antirez-dark-high-fantasy',
    createdAt: '2026-12-20T02:49:00.000Z',
    provenance: {
      github: 'antirez',
      x: 'antirez',
      xStatus: 'blocked',
      followers: 33055,
      publicRepos: 117,
      languages: ['C', 'Go', 'Swift'],
      topRepos: [
        { name: 'c64-hw-simulator', description: 'Commodore 64 hardware simulator', language: 'C', stars: 464 },
        { name: 'macchinazero', description: 'Social news code used in macchinazero.com', language: 'Go', stars: 159 },
        { name: 'cohere-asr.c', description: 'Cohere Transcribe 2 and Nano on OpenBLAS, CUDA, ROCm and Metal', language: 'C', stars: 113 },
      ],
      recentCommitCount: 4,
      recentCommits: [
        'ds4: Use terminal defaults and italics for readable thinking text',
        'ds4: Give ds4-agent thinking a visible boundary on any terminal theme',
        'ds4: Metal: run V4.1 SSD experts as soon as gate and up are ready',
        'ds4: Metal: start V4.1 down projections on the resident router prefix',
      ],
      synthesisModel: 'google/gemini-helium',
      imageModel: 'google/gemini-nano-banana-3',
      cached: true,
      isShowcase: true,
    },
  },
  {
    slug: 'sindresorhus-sci-fi-space-opera',
    serial: '006',
    universe: 'sci-fi-space-opera',
    characterName: 'Sindre Sorhus',
    epithet: 'Arch-Sorcerer of a Thousand Packages',
    characterClass: 'Level 99 Open-Source Monarch',
    signatureRelic: {
      name: 'The Cssicorn Linting Staff',
      lore: 'Forged in eslint-cssicorn to vaporize sloppy stylesheets across every quadrant of the known galaxy.',
      repoRef: 'eslint-cssicorn',
    },
    stats: [
      { label: 'Repo Fleet Size', value: 99 },
      { label: 'Zero-Config Sorcery', value: 94 },
      { label: 'Known Star Coordinates', value: 4 },
    ],
    fatalFlaw:
      'Refuses to ship anything larger than a single-purpose micro-module, yet somehow commands 1,149 of them.',
    flavorQuote: 'One small package for npm, one giant lint-free leap for all humankind.',
    visualPrompt:
      'Retro-futurist painted sci-fi space opera book cover illustration of a star-navigator open-sourcerer in ivory-and-brass regalia holding a glowing crystalline staff surrounded by hundreds of tiny gleaming orbital cargo pods.',
    portraitUrl: '/showcase/sindresorhus-sci-fi-space-opera.jpg',
    shareUrl: '/c/sindresorhus-sci-fi-space-opera',
    createdAt: '2026-12-20T02:49:00.000Z',
    provenance: {
      github: 'sindresorhus',
      x: 'sindresorhus',
      xStatus: 'blocked',
      followers: 84874,
      publicRepos: 1149,
      languages: ['JavaScript'],
      topRepos: [
        { name: 'eslint-cssicorn', description: 'Powerful ESLint rules for CSS', language: 'JavaScript', stars: 84 },
        { name: 'nz', description: 'Zero-config type tests for packages with hand-written declaration files', language: 'JavaScript', stars: 8 },
      ],
      recentCommitCount: 3,
      recentCommits: [
        'ts-extras: `objectAssign`: Fix "Type instantiation is excessively deep"',
        'file-type: 22.4.0',
        'camelcase: Fix capitalization after decomposed accents',
      ],
      synthesisModel: 'google/gemini-helium',
      imageModel: 'google/gemini-nano-banana-3',
      cached: true,
      isShowcase: true,
    },
  },
] as const

export const SHOWCASE_BY_SLUG: Record<string, CharacterCard> = Object.fromEntries(
  SHOWCASE_CARDS.map((c) => [c.slug, c]),
)

export function findShowcaseCard(github: string, x: string, universe: string): CharacterCard | undefined {
  const g = github.toLowerCase()
  const xh = x.toLowerCase()
  return SHOWCASE_CARDS.find((card) => {
    if (card.universe !== universe) return false
    const cg = (card.provenance.github || '').toLowerCase()
    const cx = (card.provenance.x || '').toLowerCase()
    if (g && xh) return cg === g && (cx === xh || !cx)
    if (g) return cg === g
    if (xh) return cx === xh || cg === xh
    return false
  })
}
