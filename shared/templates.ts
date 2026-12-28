import { defaultVideoSettings } from './cropMath';
import type {
  AspectRatio,
  CanvasFrame,
  CarouselTemplate,
  FrameCrop,
  MediaAsset,
  PhotoCountBucket,
  Project,
  TemplateSlot,
} from './types';

const DEFAULT_CROP: FrameCrop = { zoom: 1, panX: 0, panY: 0 };
const MIN_VISIBLE_SLOT_WIDTH = 0.08;

export const TEMPLATES: CarouselTemplate[] = [
  {
    id: 'seamless-panorama',
    name: 'Seamless Panorama',
    description: 'Signature cross-slide overlapping wide & portrait frames.',
    defaultSlideCount: 4,
    defaultAspectRatio: '4:5',
    supportedRatios: ['4:5', '3:4', '1:1'],
    category: 'carousel',
    backgroundColor: '#0e0e10',
    defaultBorderRadius: 0,
    slots: [
      { id: 'pano-hero', x: 0.0, y: 0.0, width: 1.48, height: 1.0, zIndex: 1 },
      { id: 'pano-inset-1', x: 1.08, y: 0.6, width: 0.62, height: 0.32, zIndex: 4 },
      { id: 'pano-tall-2', x: 1.65, y: 0.08, width: 1.05, height: 0.62, zIndex: 2 },
      { id: 'pano-bridge-3', x: 2.36, y: 0.56, width: 0.9, height: 0.36, zIndex: 5 },
      { id: 'pano-mid-3', x: 2.78, y: 0.08, width: 0.56, height: 0.42, zIndex: 3 },
      { id: 'pano-outro', x: 3.18, y: 0.08, width: 0.74, height: 0.84, zIndex: 2 },
    ],
  },
  {
    id: 'clean-showcase',
    name: 'Clean Showcase',
    description: 'Generous editorial margins with a crisp bridging frame across slides 2–3.',
    defaultSlideCount: 4,
    defaultAspectRatio: '4:5',
    supportedRatios: ['4:5', '3:4', '1:1'],
    category: 'carousel',
    backgroundColor: '#f5f3ee',
    defaultBorderRadius: 12,
    slots: [
      { id: 'cs-1', x: 0.08, y: 0.08, width: 0.84, height: 0.84, zIndex: 1 },
      { id: 'cs-2', x: 1.08, y: 0.08, width: 0.78, height: 0.36, zIndex: 1 },
      { id: 'cs-3', x: 2.14, y: 0.08, width: 0.78, height: 0.36, zIndex: 1 },
      { id: 'cs-bridge', x: 1.24, y: 0.48, width: 1.52, height: 0.44, zIndex: 3 },
      { id: 'cs-4', x: 3.08, y: 0.08, width: 0.84, height: 0.84, zIndex: 1 },
    ],
  },
  {
    id: 'editorial-collage',
    name: 'Editorial Collage',
    description: 'Asymmetric primary frames with overlapping insets crossing slide seams.',
    defaultSlideCount: 4,
    defaultAspectRatio: '4:5',
    supportedRatios: ['4:5', '3:4'],
    category: 'collage',
    backgroundColor: '#121214',
    defaultBorderRadius: 8,
    slots: [
      { id: 'ec-1', x: 0.06, y: 0.06, width: 0.88, height: 0.62, zIndex: 1 },
      { id: 'ec-inset-1', x: 0.56, y: 0.58, width: 0.88, height: 0.36, zIndex: 4 },
      { id: 'ec-2', x: 1.08, y: 0.08, width: 0.84, height: 0.54, zIndex: 2 },
      { id: 'ec-inset-2', x: 1.64, y: 0.28, width: 0.72, height: 0.48, zIndex: 5 },
      { id: 'ec-3', x: 2.14, y: 0.52, width: 0.78, height: 0.42, zIndex: 2 },
      { id: 'ec-inset-3', x: 2.6, y: 0.08, width: 0.76, height: 0.38, zIndex: 4 },
      { id: 'ec-4', x: 3.1, y: 0.34, width: 0.84, height: 0.6, zIndex: 1 },
    ],
  },
  {
    id: 'film-strip',
    name: 'Film Strip',
    description: 'Continuous horizontal cinema strip centered vertically with uniform tight gutters.',
    defaultSlideCount: 4,
    defaultAspectRatio: '4:5',
    supportedRatios: ['4:5', '3:4', '1:1'],
    category: 'carousel',
    backgroundColor: '#09090b',
    defaultBorderRadius: 6,
    slots: [
      { id: 'fs-1', x: 0.04, y: 0.19, width: 0.764, height: 0.62, zIndex: 1 },
      { id: 'fs-2', x: 0.829, y: 0.19, width: 0.764, height: 0.62, zIndex: 1 },
      { id: 'fs-3', x: 1.618, y: 0.19, width: 0.764, height: 0.62, zIndex: 1 },
      { id: 'fs-4', x: 2.407, y: 0.19, width: 0.764, height: 0.62, zIndex: 1 },
      { id: 'fs-5', x: 3.196, y: 0.19, width: 0.764, height: 0.62, zIndex: 1 },
    ],
  },
  {
    id: 'split-duo',
    name: 'Split Duo',
    description: 'Clean 2-up vertical, horizontal, and offset balanced pairs.',
    defaultSlideCount: 3,
    defaultAspectRatio: '4:5',
    supportedRatios: ['4:5', '3:4', '1:1'],
    category: 'duo',
    backgroundColor: '#f4f4f5',
    defaultBorderRadius: 10,
    slots: [
      { id: 'sd-1a', x: 0.06, y: 0.06, width: 0.425, height: 0.88, zIndex: 1 },
      { id: 'sd-1b', x: 0.515, y: 0.06, width: 0.425, height: 0.88, zIndex: 1 },
      { id: 'sd-2a', x: 1.06, y: 0.06, width: 0.88, height: 0.425, zIndex: 1 },
      { id: 'sd-2b', x: 1.06, y: 0.515, width: 0.88, height: 0.425, zIndex: 1 },
      { id: 'sd-3a', x: 2.06, y: 0.06, width: 0.425, height: 0.74, zIndex: 1 },
      { id: 'sd-3b', x: 2.515, y: 0.2, width: 0.425, height: 0.74, zIndex: 1 },
    ],
  },
  {
    id: 'gallery-wall',
    name: 'Gallery Wall',
    description: 'Staggered museum-wall frames floating across seamless slides.',
    defaultSlideCount: 5,
    defaultAspectRatio: '4:5',
    supportedRatios: ['4:5', '3:4'],
    category: 'collage',
    backgroundColor: '#eae6df',
    defaultBorderRadius: 4,
    slots: [
      { id: 'gw-1', x: 0.12, y: 0.14, width: 0.74, height: 0.62, zIndex: 1 },
      { id: 'gw-2', x: 0.96, y: 0.3, width: 0.58, height: 0.56, zIndex: 2 },
      { id: 'gw-3', x: 1.66, y: 0.09, width: 0.78, height: 0.44, zIndex: 1 },
      { id: 'gw-4', x: 1.84, y: 0.6, width: 0.54, height: 0.31, zIndex: 2 },
      { id: 'gw-5', x: 2.56, y: 0.18, width: 0.68, height: 0.64, zIndex: 1 },
      { id: 'gw-6', x: 3.36, y: 0.09, width: 0.52, height: 0.42, zIndex: 1 },
      { id: 'gw-7', x: 3.62, y: 0.56, width: 0.66, height: 0.35, zIndex: 2 },
      { id: 'gw-8', x: 4.18, y: 0.14, width: 0.68, height: 0.72, zIndex: 1 },
    ],
  },
  {
    id: 'minimal-single',
    name: 'Minimal Single',
    description: 'Clean single full-frame slot per slide.',
    defaultSlideCount: 3,
    defaultAspectRatio: '4:5',
    supportedRatios: ['4:5', '3:4', '1:1', '9:16'],
    category: 'single',
    backgroundColor: '#111113',
    defaultBorderRadius: 0,
    slots: [
      { id: 'ms-1', x: 0.0, y: 0.0, width: 1.0, height: 1.0, zIndex: 1 },
      { id: 'ms-2', x: 1.0, y: 0.0, width: 1.0, height: 1.0, zIndex: 1 },
      { id: 'ms-3', x: 2.0, y: 0.0, width: 1.0, height: 1.0, zIndex: 1 },
    ],
  },
  {
    id: 'polaroid-scrapbook',
    name: 'Polaroid Scrapbook',
    description: 'Tilted white-bordered prints overlapping gently across slide seams.',
    defaultSlideCount: 4,
    defaultAspectRatio: '4:5',
    supportedRatios: ['4:5', '3:4', '1:1'],
    category: 'collage',
    backgroundColor: '#f2ede4',
    backgroundGrain: true,
    defaultBorderRadius: 4,
    slots: [
      { id: 'pol-1', x: 0.08, y: 0.1, width: 0.84, height: 0.68, zIndex: 1, rotation: -3, borderWidth: 18, borderColor: '#ffffff' },
      { id: 'pol-2', x: 0.72, y: 0.42, width: 0.72, height: 0.48, zIndex: 3, rotation: 2.5, borderWidth: 18, borderColor: '#ffffff' },
      { id: 'pol-3', x: 1.38, y: 0.08, width: 0.82, height: 0.56, zIndex: 2, rotation: -2, borderWidth: 18, borderColor: '#ffffff' },
      { id: 'pol-4', x: 2.08, y: 0.4, width: 0.78, height: 0.5, zIndex: 4, rotation: 3.5, borderWidth: 18, borderColor: '#ffffff' },
      { id: 'pol-5', x: 2.66, y: 0.1, width: 0.7, height: 0.54, zIndex: 2, rotation: -2.5, borderWidth: 18, borderColor: '#ffffff' },
      { id: 'pol-6', x: 3.16, y: 0.24, width: 0.74, height: 0.64, zIndex: 3, rotation: 2, borderWidth: 18, borderColor: '#ffffff' },
    ],
  },
  {
    id: 'magazine-cover',
    name: 'Magazine Cover',
    description: 'Full-bleed hero cover flowing into editorial split and inset spreads.',
    defaultSlideCount: 4,
    defaultAspectRatio: '4:5',
    supportedRatios: ['4:5', '3:4', '9:16'],
    category: 'carousel',
    backgroundColor: '#0c0c0e',
    defaultBorderRadius: 0,
    slots: [
      { id: 'mag-cover', x: 0.0, y: 0.0, width: 1.0, height: 1.0, zIndex: 1 },
      { id: 'mag-spread-1', x: 1.08, y: 0.08, width: 0.84, height: 0.52, zIndex: 1 },
      { id: 'mag-inset-1', x: 1.46, y: 0.52, width: 0.88, height: 0.4, zIndex: 3 },
      { id: 'mag-spread-2', x: 2.12, y: 0.08, width: 0.8, height: 0.4, zIndex: 2 },
      { id: 'mag-spread-3', x: 2.68, y: 0.42, width: 0.66, height: 0.48, zIndex: 4 },
      { id: 'mag-outro', x: 3.12, y: 0.06, width: 0.82, height: 0.88, zIndex: 1 },
    ],
  },
  {
    id: 'story-flow',
    name: 'Story Flow',
    description: 'Clean vertical 9:16 story layouts with a framed hero & paired cards.',
    defaultSlideCount: 3,
    defaultAspectRatio: '9:16',
    supportedRatios: ['9:16'],
    category: 'story',
    backgroundColor: '#111114',
    defaultBorderRadius: 16,
    slots: [
      { id: 'sf-hero', x: 0.06, y: 0.06, width: 0.88, height: 0.88, zIndex: 1 },
      { id: 'sf-pair-a', x: 1.06, y: 0.08, width: 0.88, height: 0.4, zIndex: 1 },
      { id: 'sf-pair-b', x: 1.06, y: 0.52, width: 0.88, height: 0.4, zIndex: 1 },
      { id: 'sf-bridge', x: 1.72, y: 0.28, width: 0.56, height: 0.44, zIndex: 3 },
      { id: 'sf-outro-a', x: 2.06, y: 0.06, width: 0.425, height: 0.62, zIndex: 1 },
      { id: 'sf-outro-b', x: 2.515, y: 0.32, width: 0.425, height: 0.62, zIndex: 2 },
    ],
  },
  // ── 18 New Curated Ratio & Photo-Count Templates ──
  {
    id: 'hero-solo-4x5',
    name: 'Solo Print',
    description: 'Single framed photograph with generous art-book margins.',
    defaultSlideCount: 1,
    defaultAspectRatio: '4:5',
    supportedRatios: ['4:5', '3:4'],
    category: 'single',
    backgroundColor: '#f4f1ea',
    defaultBorderRadius: 8,
    slots: [
      { id: 'hs-1', x: 0.1, y: 0.09, width: 0.8, height: 0.82, zIndex: 1 },
    ],
  },
  {
    id: 'hero-duo-4x5',
    name: 'Diptych Frame',
    description: 'Crisp 2-up vertical split on a single 4:5 frame.',
    defaultSlideCount: 1,
    defaultAspectRatio: '4:5',
    supportedRatios: ['4:5', '3:4'],
    category: 'duo',
    backgroundColor: '#0e0e10',
    defaultBorderRadius: 10,
    slots: [
      { id: 'hd-1', x: 0.05, y: 0.06, width: 0.435, height: 0.88, zIndex: 1 },
      { id: 'hd-2', x: 0.515, y: 0.06, width: 0.435, height: 0.88, zIndex: 1 },
    ],
  },
  {
    id: 'panorama-two-4x5',
    name: 'Seamless Two',
    description: 'Panoramic cross-seam hero paired with an inset detail on slide 2.',
    defaultSlideCount: 2,
    defaultAspectRatio: '4:5',
    supportedRatios: ['4:5', '3:4', '1:1'],
    category: 'duo',
    backgroundColor: '#111113',
    defaultBorderRadius: 0,
    slots: [
      { id: 'pt-hero', x: 0.0, y: 0.0, width: 1.44, height: 1.0, zIndex: 1 },
      { id: 'pt-inset', x: 1.14, y: 0.56, width: 0.76, height: 0.36, zIndex: 3 },
    ],
  },
  {
    id: 'square-duo-1x1',
    name: 'Square Diptych',
    description: 'Twin balanced vertical columns on a crisp white square canvas.',
    defaultSlideCount: 1,
    defaultAspectRatio: '1:1',
    supportedRatios: ['1:1'],
    category: 'duo',
    backgroundColor: '#ffffff',
    defaultBorderRadius: 6,
    slots: [
      { id: 'sqd-1', x: 0.05, y: 0.08, width: 0.435, height: 0.84, zIndex: 1 },
      { id: 'sqd-2', x: 0.515, y: 0.08, width: 0.435, height: 0.84, zIndex: 1 },
    ],
  },
  {
    id: 'story-duo-9x16',
    name: 'Story Split 2',
    description: 'Upper and lower stacked story cards for a 2-photo 9:16 drop.',
    defaultSlideCount: 1,
    defaultAspectRatio: '9:16',
    supportedRatios: ['9:16'],
    category: 'story',
    backgroundColor: '#0b0b0e',
    defaultBorderRadius: 14,
    slots: [
      { id: 'std-1', x: 0.05, y: 0.05, width: 0.9, height: 0.435, zIndex: 1 },
      { id: 'std-2', x: 0.05, y: 0.515, width: 0.9, height: 0.435, zIndex: 1 },
    ],
  },
  {
    id: 'trio-grid-4x5',
    name: 'Editorial Trio',
    description: 'Wide top hero balanced by two paired bottom frames.',
    defaultSlideCount: 1,
    defaultAspectRatio: '4:5',
    supportedRatios: ['4:5', '3:4'],
    category: 'grid',
    backgroundColor: '#f5f3ee',
    defaultBorderRadius: 10,
    slots: [
      { id: 'tg-1', x: 0.05, y: 0.05, width: 0.9, height: 0.48, zIndex: 1 },
      { id: 'tg-2', x: 0.05, y: 0.56, width: 0.435, height: 0.39, zIndex: 1 },
      { id: 'tg-3', x: 0.515, y: 0.56, width: 0.435, height: 0.39, zIndex: 1 },
    ],
  },
  {
    id: 'trio-sweep-3x4',
    name: '3:4 Trio Sweep',
    description: 'Tall 3:4 hero, overlapping cross-seam bridge, and portrait finale.',
    defaultSlideCount: 2,
    defaultAspectRatio: '3:4',
    supportedRatios: ['3:4', '4:5'],
    category: 'carousel',
    backgroundColor: '#0f1014',
    defaultBorderRadius: 8,
    slots: [
      { id: 'ts-1', x: 0.0, y: 0.0, width: 0.92, height: 1.0, zIndex: 1 },
      { id: 'ts-bridge', x: 0.62, y: 0.56, width: 0.78, height: 0.36, zIndex: 3 },
      { id: 'ts-3', x: 1.12, y: 0.08, width: 0.8, height: 0.62, zIndex: 2 },
    ],
  },
  {
    id: 'square-trio-1x1',
    name: 'Square Mosaic 3',
    description: 'Tall left column paired with two stacked right squares.',
    defaultSlideCount: 1,
    defaultAspectRatio: '1:1',
    supportedRatios: ['1:1'],
    category: 'grid',
    backgroundColor: '#141416',
    defaultBorderRadius: 8,
    slots: [
      { id: 'sqm-1', x: 0.05, y: 0.05, width: 0.5, height: 0.9, zIndex: 1 },
      { id: 'sqm-2', x: 0.58, y: 0.05, width: 0.37, height: 0.435, zIndex: 1 },
      { id: 'sqm-3', x: 0.58, y: 0.515, width: 0.37, height: 0.435, zIndex: 1 },
    ],
  },
  {
    id: 'story-trio-9x16',
    name: 'Story Stack 3',
    description: 'Staggered 3-photo vertical collage designed for 9:16 stories.',
    defaultSlideCount: 1,
    defaultAspectRatio: '9:16',
    supportedRatios: ['9:16'],
    category: 'story',
    backgroundColor: '#f6f3ee',
    defaultBorderRadius: 12,
    slots: [
      { id: 'stt-1', x: 0.06, y: 0.05, width: 0.88, height: 0.34, zIndex: 1 },
      { id: 'stt-2', x: 0.06, y: 0.415, width: 0.54, height: 0.25, zIndex: 2 },
      { id: 'stt-3', x: 0.32, y: 0.61, width: 0.62, height: 0.34, zIndex: 3 },
    ],
  },
  {
    id: 'quad-grid-1x1',
    name: 'Clean Quad 2×2',
    description: 'Symmetrical 2×2 square grid with crisp uniform gutters.',
    defaultSlideCount: 1,
    defaultAspectRatio: '1:1',
    supportedRatios: ['1:1', '4:5'],
    category: 'grid',
    backgroundColor: '#f4f4f5',
    defaultBorderRadius: 10,
    slots: [
      { id: 'qg-1', x: 0.05, y: 0.05, width: 0.435, height: 0.435, zIndex: 1 },
      { id: 'qg-2', x: 0.515, y: 0.05, width: 0.435, height: 0.435, zIndex: 1 },
      { id: 'qg-3', x: 0.05, y: 0.515, width: 0.435, height: 0.435, zIndex: 1 },
      { id: 'qg-4', x: 0.515, y: 0.515, width: 0.435, height: 0.435, zIndex: 1 },
    ],
  },
  {
    id: 'quad-carousel-3x4',
    name: '3:4 Lookbook 4',
    description: 'Clean tall 3:4 lookbook with a seamless cross-slide anchor.',
    defaultSlideCount: 3,
    defaultAspectRatio: '3:4',
    supportedRatios: ['3:4', '4:5'],
    category: 'carousel',
    backgroundColor: '#eae6df',
    defaultBorderRadius: 6,
    slots: [
      { id: 'qc-1', x: 0.08, y: 0.08, width: 0.84, height: 0.84, zIndex: 1 },
      { id: 'qc-2', x: 1.08, y: 0.06, width: 0.78, height: 0.52, zIndex: 1 },
      { id: 'qc-anchor', x: 1.48, y: 0.46, width: 0.96, height: 0.46, zIndex: 3 },
      { id: 'qc-4', x: 2.16, y: 0.08, width: 0.76, height: 0.5, zIndex: 1 },
    ],
  },
  {
    id: 'story-quad-9x16',
    name: 'Story Reel 4',
    description: 'Rhythmic 2-slide 9:16 story sequence with an overlapping bridge.',
    defaultSlideCount: 2,
    defaultAspectRatio: '9:16',
    supportedRatios: ['9:16'],
    category: 'story',
    backgroundColor: '#0c0c10',
    defaultBorderRadius: 14,
    slots: [
      { id: 'sr-1', x: 0.06, y: 0.05, width: 0.88, height: 0.52, zIndex: 1 },
      { id: 'sr-2', x: 0.06, y: 0.6, width: 0.82, height: 0.34, zIndex: 1 },
      { id: 'sr-bridge', x: 0.74, y: 0.34, width: 0.54, height: 0.3, zIndex: 3 },
      { id: 'sr-4', x: 1.12, y: 0.06, width: 0.82, height: 0.88, zIndex: 1 },
    ],
  },
  {
    id: 'square-pano-1x1',
    name: 'Square Panorama',
    description: 'Wide cinematic frames straddling seamless 1:1 slide seams.',
    defaultSlideCount: 4,
    defaultAspectRatio: '1:1',
    supportedRatios: ['1:1'],
    category: 'carousel',
    backgroundColor: '#0e0e10',
    defaultBorderRadius: 0,
    slots: [
      { id: 'sqp-1', x: 0.0, y: 0.06, width: 1.46, height: 0.88, zIndex: 1 },
      { id: 'sqp-2', x: 1.24, y: 0.54, width: 0.68, height: 0.42, zIndex: 3 },
      { id: 'sqp-3', x: 1.72, y: 0.08, width: 1.18, height: 0.62, zIndex: 2 },
      { id: 'sqp-4', x: 2.52, y: 0.46, width: 0.92, height: 0.48, zIndex: 4 },
      { id: 'sqp-5', x: 3.16, y: 0.08, width: 0.78, height: 0.84, zIndex: 1 },
    ],
  },
  {
    id: 'lookbook-3x4',
    name: '3:4 Editorial 6',
    description: 'Tall 3:4 asymmetric overlapping frames across 4 editorial slides.',
    defaultSlideCount: 4,
    defaultAspectRatio: '3:4',
    supportedRatios: ['3:4', '4:5'],
    category: 'collage',
    backgroundColor: '#121215',
    defaultBorderRadius: 8,
    slots: [
      { id: 'lb-1', x: 0.06, y: 0.05, width: 0.88, height: 0.64, zIndex: 1 },
      { id: 'lb-2', x: 0.66, y: 0.58, width: 0.76, height: 0.36, zIndex: 3 },
      { id: 'lb-3', x: 1.12, y: 0.07, width: 0.8, height: 0.48, zIndex: 2 },
      { id: 'lb-4', x: 1.72, y: 0.34, width: 0.72, height: 0.54, zIndex: 4 },
      { id: 'lb-5', x: 2.34, y: 0.06, width: 0.84, height: 0.42, zIndex: 2 },
      { id: 'lb-6', x: 3.06, y: 0.24, width: 0.88, height: 0.68, zIndex: 1 },
    ],
  },
  {
    id: 'contact-sheet-1x1',
    name: 'Contact Sheet 6',
    description: '3×2 film contact sheet spanning two seamless square slides.',
    defaultSlideCount: 2,
    defaultAspectRatio: '1:1',
    supportedRatios: ['1:1'],
    category: 'grid',
    backgroundColor: '#0a0a0c',
    defaultBorderRadius: 4,
    slots: [
      { id: 'cs6-1', x: 0.05, y: 0.05, width: 0.6133, height: 0.435, zIndex: 1 },
      { id: 'cs6-2', x: 0.6933, y: 0.05, width: 0.6133, height: 0.435, zIndex: 1 },
      { id: 'cs6-3', x: 1.3367, y: 0.05, width: 0.6133, height: 0.435, zIndex: 1 },
      { id: 'cs6-4', x: 0.05, y: 0.515, width: 0.6133, height: 0.435, zIndex: 1 },
      { id: 'cs6-5', x: 0.6933, y: 0.515, width: 0.6133, height: 0.435, zIndex: 1 },
      { id: 'cs6-6', x: 1.3367, y: 0.515, width: 0.6133, height: 0.435, zIndex: 1 },
    ],
  },
  {
    id: 'story-dump-9x16',
    name: 'Story Dump 8',
    description: 'High-energy 9:16 multi-story sequence across 4 seamless frames.',
    defaultSlideCount: 4,
    defaultAspectRatio: '9:16',
    supportedRatios: ['9:16'],
    category: 'story',
    backgroundColor: '#131216',
    defaultBorderRadius: 12,
    slots: [
      { id: 'sd8-1', x: 0.06, y: 0.05, width: 0.88, height: 0.44, zIndex: 1 },
      { id: 'sd8-2', x: 0.06, y: 0.52, width: 0.72, height: 0.42, zIndex: 2 },
      { id: 'sd8-3', x: 0.82, y: 0.14, width: 0.68, height: 0.34, zIndex: 3 },
      { id: 'sd8-4', x: 1.18, y: 0.54, width: 0.76, height: 0.4, zIndex: 1 },
      { id: 'sd8-5', x: 1.84, y: 0.08, width: 0.84, height: 0.42, zIndex: 2 },
      { id: 'sd8-6', x: 2.12, y: 0.55, width: 0.82, height: 0.38, zIndex: 1 },
      { id: 'sd8-7', x: 2.8, y: 0.12, width: 0.64, height: 0.4, zIndex: 3 },
      { id: 'sd8-8', x: 3.08, y: 0.42, width: 0.86, height: 0.52, zIndex: 2 },
    ],
  },
  {
    id: 'photo-dump-4x5',
    name: 'Photo Dump 9',
    description: 'Playful SCRL photo dump with tilted overlapping white borders.',
    defaultSlideCount: 5,
    defaultAspectRatio: '4:5',
    supportedRatios: ['4:5', '3:4'],
    category: 'collage',
    backgroundColor: '#f3efe8',
    backgroundGrain: true,
    defaultBorderRadius: 6,
    slots: [
      { id: 'pd9-1', x: 0.06, y: 0.06, width: 0.76, height: 0.58, zIndex: 1, rotation: -2, borderWidth: 14, borderColor: '#ffffff' },
      { id: 'pd9-2', x: 0.58, y: 0.5, width: 0.68, height: 0.44, zIndex: 3, rotation: 2.5, borderWidth: 14, borderColor: '#ffffff' },
      { id: 'pd9-3', x: 1.08, y: 0.07, width: 0.74, height: 0.48, zIndex: 2, rotation: 1.5, borderWidth: 14, borderColor: '#ffffff' },
      { id: 'pd9-4', x: 1.66, y: 0.42, width: 0.66, height: 0.48, zIndex: 4, rotation: -2.5, borderWidth: 14, borderColor: '#ffffff' },
      { id: 'pd9-5', x: 2.1, y: 0.06, width: 0.78, height: 0.44, zIndex: 2, rotation: 2, borderWidth: 14, borderColor: '#ffffff' },
      { id: 'pd9-6', x: 2.66, y: 0.48, width: 0.72, height: 0.46, zIndex: 3, rotation: -1.5, borderWidth: 14, borderColor: '#ffffff' },
      { id: 'pd9-7', x: 3.12, y: 0.08, width: 0.72, height: 0.5, zIndex: 1, rotation: 2, borderWidth: 14, borderColor: '#ffffff' },
      { id: 'pd9-8', x: 3.68, y: 0.34, width: 0.64, height: 0.56, zIndex: 4, rotation: -2, borderWidth: 14, borderColor: '#ffffff' },
      { id: 'pd9-9', x: 4.18, y: 0.08, width: 0.74, height: 0.62, zIndex: 2, rotation: 1.5, borderWidth: 14, borderColor: '#ffffff' },
    ],
  },
  {
    id: 'mega-gallery-3x4',
    name: '3:4 Mega Strip 10',
    description: 'Seamless 6-slide tall carousel built for large photo dumps.',
    defaultSlideCount: 6,
    defaultAspectRatio: '3:4',
    supportedRatios: ['3:4', '4:5'],
    category: 'carousel',
    backgroundColor: '#0e0e11',
    defaultBorderRadius: 6,
    slots: [
      { id: 'mg10-1', x: 0.05, y: 0.08, width: 0.86, height: 0.84, zIndex: 1 },
      { id: 'mg10-2', x: 1.0, y: 0.06, width: 0.62, height: 0.46, zIndex: 2 },
      { id: 'mg10-3', x: 1.24, y: 0.56, width: 0.72, height: 0.38, zIndex: 3 },
      { id: 'mg10-4', x: 1.78, y: 0.12, width: 0.78, height: 0.46, zIndex: 1 },
      { id: 'mg10-5', x: 2.26, y: 0.56, width: 0.68, height: 0.36, zIndex: 3 },
      { id: 'mg10-6', x: 2.74, y: 0.06, width: 0.76, height: 0.54, zIndex: 2 },
      { id: 'mg10-7', x: 3.24, y: 0.54, width: 0.72, height: 0.4, zIndex: 3 },
      { id: 'mg10-8', x: 3.78, y: 0.08, width: 0.74, height: 0.5, zIndex: 1 },
      { id: 'mg10-9', x: 4.32, y: 0.48, width: 0.82, height: 0.46, zIndex: 3 },
      { id: 'mg10-10', x: 5.08, y: 0.08, width: 0.86, height: 0.84, zIndex: 1 },
    ],
  },
];

function roundCoord(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function readingOrderCompare(
  a: { x: number; y: number; zIndex: number },
  b: { x: number; y: number; zIndex: number },
): number {
  if (Math.abs(a.x - b.x) > 0.001) return a.x - b.x;
  if (Math.abs(a.y - b.y) > 0.001) return a.y - b.y;
  return a.zIndex - b.zIndex;
}

function buildSmartSeamlessSlots(n: number, aspectRatio: AspectRatio, slideCount: number): TemplateSlot[] {
  if (n === 1) {
    const pad = aspectRatio === '9:16' || aspectRatio === '1:1' ? 0.06 : 0;
    return [
      {
        id: 'ss-1',
        x: pad,
        y: pad,
        width: roundCoord(1 - pad * 2),
        height: roundCoord(1 - pad * 2),
        zIndex: 1,
      },
    ];
  }

  if (n === 2) {
    if (aspectRatio === '9:16') {
      return [
        { id: 'ss-1', x: 0.0, y: 0.04, width: 1.32, height: 0.62, zIndex: 1 },
        { id: 'ss-2', x: 0.88, y: 0.48, width: 1.04, height: 0.46, zIndex: 3 },
      ];
    }
    return [
      { id: 'ss-1', x: 0.0, y: 0.0, width: 1.44, height: 1.0, zIndex: 1 },
      { id: 'ss-2', x: 1.12, y: 0.52, width: 0.8, height: 0.4, zIndex: 3 },
    ];
  }

  const slots: TemplateSlot[] = [];
  const edgePad = 0.05;
  const usableSpan = slideCount - edgePad * 2;
  const widthPattern =
    aspectRatio === '9:16'
      ? [0.84, 0.72, 0.78, 0.68]
      : aspectRatio === '1:1'
        ? [0.92, 0.74, 0.84, 0.68]
        : [0.86, 0.68, 0.8, 0.64];
  const heightPattern =
    aspectRatio === '9:16'
      ? [0.54, 0.4, 0.48, 0.42]
      : aspectRatio === '1:1'
        ? [0.76, 0.54, 0.66, 0.5]
        : [0.68, 0.44, 0.58, 0.42];
  const yPattern =
    aspectRatio === '9:16'
      ? [0.06, 0.52, 0.14, 0.48]
      : aspectRatio === '1:1'
        ? [0.08, 0.38, 0.14, 0.42]
        : [0.07, 0.48, 0.16, 0.46];

  const baseAnchorWidth = Math.min(0.84, Math.max(0.46, usableSpan / Math.max(1.5, n * 0.62)));
  const stride = (usableSpan - baseAnchorWidth) / (n - 1);

  for (let i = 0; i < n; i++) {
    const rawW = widthPattern[i % widthPattern.length];
    const width = roundCoord(clamp(Math.min(rawW, baseAnchorWidth * 1.15), 0.14, slideCount));
    const maxStart = slideCount - edgePad - width;
    const targetStart = edgePad + i * stride;
    const x = roundCoord(
      clamp(
        i === n - 1 ? slideCount - edgePad - width : i === 0 ? edgePad : targetStart,
        0,
        Math.max(0, maxStart + edgePad),
      ),
    );
    const safeX = roundCoord(clamp(x, 0, slideCount - width));
    const height = roundCoord(clamp(heightPattern[i % heightPattern.length], 0.14, 0.94));
    const rawY = yPattern[i % yPattern.length];
    const y = roundCoord(clamp(rawY, 0, 1 - height));
    const zIndex = (i % 4) + 1;

    slots.push({
      id: `ss-${i + 1}`,
      x: safeX,
      y,
      width,
      height,
      zIndex,
    });
  }

  return slots;
}

function buildSmartGridSlots(n: number, aspectRatio: AspectRatio, slideCount: number): TemplateSlot[] {
  const slots: TemplateSlot[] = [];
  const basePerSlide = Math.floor(n / slideCount);
  const remainder = n % slideCount;
  let slotIndex = 1;

  for (let s = 0; s < slideCount; s++) {
    const count = basePerSlide + (s < remainder ? 1 : 0);
    if (count === 0) continue;

    if (count === 1) {
      slots.push({
        id: `sg-${slotIndex++}`,
        x: roundCoord(s + 0.06),
        y: 0.06,
        width: 0.88,
        height: 0.88,
        zIndex: 1,
      });
    } else if (count === 2) {
      if (aspectRatio === '9:16') {
        slots.push(
          { id: `sg-${slotIndex++}`, x: roundCoord(s + 0.05), y: 0.05, width: 0.9, height: 0.435, zIndex: 1 },
          { id: `sg-${slotIndex++}`, x: roundCoord(s + 0.05), y: 0.515, width: 0.9, height: 0.435, zIndex: 1 },
        );
      } else {
        slots.push(
          { id: `sg-${slotIndex++}`, x: roundCoord(s + 0.05), y: 0.06, width: 0.435, height: 0.88, zIndex: 1 },
          { id: `sg-${slotIndex++}`, x: roundCoord(s + 0.515), y: 0.06, width: 0.435, height: 0.88, zIndex: 1 },
        );
      }
    } else if (count === 3) {
      if (aspectRatio === '9:16') {
        slots.push(
          { id: `sg-${slotIndex++}`, x: roundCoord(s + 0.05), y: 0.05, width: 0.9, height: 0.28, zIndex: 1 },
          { id: `sg-${slotIndex++}`, x: roundCoord(s + 0.05), y: 0.36, width: 0.9, height: 0.28, zIndex: 1 },
          { id: `sg-${slotIndex++}`, x: roundCoord(s + 0.05), y: 0.67, width: 0.9, height: 0.28, zIndex: 1 },
        );
      } else if (aspectRatio === '1:1') {
        slots.push(
          { id: `sg-${slotIndex++}`, x: roundCoord(s + 0.05), y: 0.05, width: 0.5, height: 0.9, zIndex: 1 },
          { id: `sg-${slotIndex++}`, x: roundCoord(s + 0.58), y: 0.05, width: 0.37, height: 0.435, zIndex: 1 },
          { id: `sg-${slotIndex++}`, x: roundCoord(s + 0.58), y: 0.515, width: 0.37, height: 0.435, zIndex: 1 },
        );
      } else {
        slots.push(
          { id: `sg-${slotIndex++}`, x: roundCoord(s + 0.05), y: 0.05, width: 0.9, height: 0.48, zIndex: 1 },
          { id: `sg-${slotIndex++}`, x: roundCoord(s + 0.05), y: 0.56, width: 0.435, height: 0.39, zIndex: 1 },
          { id: `sg-${slotIndex++}`, x: roundCoord(s + 0.515), y: 0.56, width: 0.435, height: 0.39, zIndex: 1 },
        );
      }
    } else {
      // 4 cards (2x2 clean grid); covers up to n=20 across 5+ slides cleanly
      slots.push(
        { id: `sg-${slotIndex++}`, x: roundCoord(s + 0.05), y: 0.05, width: 0.435, height: 0.435, zIndex: 1 },
        { id: `sg-${slotIndex++}`, x: roundCoord(s + 0.515), y: 0.05, width: 0.435, height: 0.435, zIndex: 1 },
        { id: `sg-${slotIndex++}`, x: roundCoord(s + 0.05), y: 0.515, width: 0.435, height: 0.435, zIndex: 1 },
        { id: `sg-${slotIndex++}`, x: roundCoord(s + 0.515), y: 0.515, width: 0.435, height: 0.435, zIndex: 1 },
      );
    }
  }

  return slots;
}

function buildSmartPolaroidSlots(n: number, aspectRatio: AspectRatio, slideCount: number): TemplateSlot[] {
  const rotations = [-3.2, 2.5, -2.1, 3.4, -1.8, 2.8];
  const padX = 0.07;

  if (n === 1) {
    const h = aspectRatio === '9:16' ? 0.62 : 0.78;
    const y = roundCoord((1 - h) / 2);
    return [
      {
        id: 'sp-1',
        x: 0.1,
        y,
        width: 0.8,
        height: h,
        zIndex: 1,
        rotation: -2.2,
        borderWidth: 16,
        borderColor: '#ffffff',
      },
    ];
  }

  const width = roundCoord(
    clamp(
      aspectRatio === '9:16' ? 0.74 : 0.72,
      0.14,
      Math.max(0.46, (slideCount - padX * 2) / Math.max(1.2, n * 0.55)),
    ),
  );
  const safeWidth = roundCoord(clamp(width, 0.46, Math.min(0.82, slideCount - padX * 2)));
  const usableSpan = slideCount - padX * 2 - safeWidth;
  const stride = n > 1 ? usableSpan / (n - 1) : 0;

  const heightPattern =
    aspectRatio === '9:16' ? [0.46, 0.42, 0.5, 0.44] : [0.58, 0.48, 0.54, 0.46];
  const yPattern =
    aspectRatio === '9:16' ? [0.09, 0.44, 0.14, 0.42] : [0.09, 0.4, 0.12, 0.38];

  const slots: TemplateSlot[] = [];
  for (let i = 0; i < n; i++) {
    const height = roundCoord(clamp(heightPattern[i % heightPattern.length], 0.14, 0.86));
    const x = roundCoord(clamp(padX + i * stride, 0, slideCount - safeWidth));
    const y = roundCoord(clamp(yPattern[i % yPattern.length], 0.04, 0.96 - height));
    slots.push({
      id: `sp-${i + 1}`,
      x,
      y,
      width: safeWidth,
      height,
      zIndex: (i % 4) + 1,
      rotation: rotations[i % rotations.length],
      borderWidth: 16,
      borderColor: '#ffffff',
    });
  }

  return slots;
}

export function generateSmartTemplates(
  photoCount: number,
  aspectRatio: AspectRatio,
): CarouselTemplate[] {
  const n = Math.max(1, Math.min(20, Math.round(photoCount)));
  const seamlessSlides =
    n === 1 ? 1 : n === 2 ? 2 : Math.min(10, Math.max(2, Math.ceil(n * 0.65)));
  const gridSlides = Math.min(10, Math.max(1, Math.ceil(n / 4)));
  const polaroidSlides =
    n === 1 ? 1 : n === 2 ? 2 : Math.min(10, Math.max(2, Math.ceil(n * 0.6)));

  const seamless: CarouselTemplate = {
    id: `smart-seamless-${aspectRatio}-${n}`,
    name: 'Smart Seamless',
    description: `Auto-fitted cross-slide layout for ${n} ${n === 1 ? 'item' : 'items'} at ${aspectRatio}.`,
    defaultSlideCount: seamlessSlides,
    defaultAspectRatio: aspectRatio,
    supportedRatios: [aspectRatio],
    category: n === 1 ? 'single' : n === 2 ? 'duo' : 'carousel',
    backgroundColor: '#0e0e11',
    defaultBorderRadius: aspectRatio === '9:16' ? 14 : 4,
    isSmart: true,
    slots: buildSmartSeamlessSlots(n, aspectRatio, seamlessSlides),
  };

  const grid: CarouselTemplate = {
    id: `smart-grid-${aspectRatio}-${n}`,
    name: 'Smart Clean Grid',
    description: `Balanced non-overlapping grid for ${n} ${n === 1 ? 'item' : 'items'} at ${aspectRatio}.`,
    defaultSlideCount: gridSlides,
    defaultAspectRatio: aspectRatio,
    supportedRatios: [aspectRatio],
    category: n === 1 ? 'single' : n === 2 ? 'duo' : 'grid',
    backgroundColor: '#f5f3ee',
    defaultBorderRadius: aspectRatio === '9:16' ? 12 : 8,
    isSmart: true,
    slots: buildSmartGridSlots(n, aspectRatio, gridSlides),
  };

  const polaroid: CarouselTemplate = {
    id: `smart-polaroid-${aspectRatio}-${n}`,
    name: 'Smart Polaroids',
    description: `Tilted white-bordered prints for ${n} ${n === 1 ? 'item' : 'items'} at ${aspectRatio}.`,
    defaultSlideCount: polaroidSlides,
    defaultAspectRatio: aspectRatio,
    supportedRatios: [aspectRatio],
    category: 'collage',
    backgroundColor: '#f2ede4',
    backgroundGrain: true,
    defaultBorderRadius: 4,
    isSmart: true,
    slots: buildSmartPolaroidSlots(n, aspectRatio, polaroidSlides),
  };

  return [seamless, grid, polaroid];
}

export function filterAndRankTemplates(
  templates: CarouselTemplate[],
  options: {
    ratio?: AspectRatio | 'all';
    photoBucket?: PhotoCountBucket;
    uploadedCount?: number;
    activeRatio?: AspectRatio;
  } = {},
): CarouselTemplate[] {
  const { ratio = 'all', photoBucket = 'any', uploadedCount = 0, activeRatio } = options;

  let filtered = templates.filter((template) => {
    if (ratio !== 'all') {
      const supported = template.supportedRatios;
      if (supported && supported.length > 0) {
        if (!supported.includes(ratio)) return false;
      } else if ((template.defaultAspectRatio ?? '4:5') !== ratio) {
        return false;
      }
    }
    return true;
  });

  if (photoBucket === '1-2') {
    filtered = filtered.filter((t) => t.slots.length >= 1 && t.slots.length <= 2);
  } else if (photoBucket === '3-4') {
    filtered = filtered.filter((t) => t.slots.length >= 3 && t.slots.length <= 4);
  } else if (photoBucket === '5-6') {
    filtered = filtered.filter((t) => t.slots.length >= 5 && t.slots.length <= 6);
  } else if (photoBucket === '7+') {
    filtered = filtered.filter((t) => t.slots.length >= 7);
  } else if (photoBucket === 'match' && uploadedCount > 0 && filtered.length > 0) {
    const exactOrClose = filtered.filter(
      (t) => Math.abs(t.slots.length - uploadedCount) <= 1,
    );
    if (exactOrClose.length > 0) {
      filtered = exactOrClose;
    } else {
      const minDist = Math.min(
        ...filtered.map((t) => Math.abs(t.slots.length - uploadedCount)),
      );
      filtered = filtered.filter(
        (t) => Math.abs(t.slots.length - uploadedCount) <= minDist + 1,
      );
    }
  }

  const indexMap = new Map(filtered.map((template, idx) => [template.id, idx]));

  return filtered.slice().sort((a, b) => {
    if (uploadedCount > 0) {
      const distA = Math.abs(a.slots.length - uploadedCount);
      const distB = Math.abs(b.slots.length - uploadedCount);
      if (distA !== distB) return distA - distB;
    }

    if (activeRatio) {
      const score = (t: CarouselTemplate): number => {
        if ((t.defaultAspectRatio ?? '4:5') === activeRatio) return 0;
        if (t.supportedRatios?.includes(activeRatio)) return 1;
        return 2;
      };
      const ratioDiff = score(a) - score(b);
      if (ratioDiff !== 0) return ratioDiff;
    }

    return (indexMap.get(a.id) ?? 0) - (indexMap.get(b.id) ?? 0);
  });
}

function generateSlotsForSlideCount(template: CarouselTemplate, slideCount: number): TemplateSlot[] {
  if (template.id === 'film-strip') {
    const outerPad = 0.04;
    const gutter = 0.025;
    const count = Math.max(1, Math.round(slideCount * 1.25));
    const totalInnerWidth = Math.max(0.2, slideCount - outerPad * 2 - gutter * (count - 1));
    const slotWidth = totalInnerWidth / count;
    const slots: TemplateSlot[] = [];
    for (let i = 0; i < count; i++) {
      slots.push({
        id: `fs-${i + 1}`,
        x: roundCoord(outerPad + i * (slotWidth + gutter)),
        y: 0.19,
        width: roundCoord(slotWidth),
        height: 0.62,
        zIndex: 1,
      });
    }
    return slots;
  }

  const baseCount = Math.max(1, template.defaultSlideCount);
  const cycles = Math.ceil(slideCount / baseCount);
  const adapted: TemplateSlot[] = [];

  for (let cycle = 0; cycle < cycles; cycle++) {
    const offsetX = cycle * baseCount;
    for (const slot of template.slots) {
      const startX = slot.x + offsetX;
      const endX = startX + slot.width;
      const clippedStart = Math.max(0, startX);
      const clippedEnd = Math.min(slideCount, endX);
      const clippedWidth = clippedEnd - clippedStart;

      if (clippedWidth < MIN_VISIBLE_SLOT_WIDTH) continue;

      const adaptedSlot: TemplateSlot = {
        id: cycle === 0 ? slot.id : `${slot.id}__c${cycle}`,
        x: roundCoord(clippedStart),
        y: roundCoord(slot.y),
        width: roundCoord(clippedWidth),
        height: roundCoord(slot.height),
        zIndex: slot.zIndex,
      };
      if (slot.borderRadius !== undefined) adaptedSlot.borderRadius = slot.borderRadius;
      if (slot.rotation !== undefined) adaptedSlot.rotation = slot.rotation;
      if (slot.borderWidth !== undefined) adaptedSlot.borderWidth = slot.borderWidth;
      if (slot.borderColor !== undefined) adaptedSlot.borderColor = slot.borderColor;
      adapted.push(adaptedSlot);
    }
  }

  return adapted;
}

export function buildFramesForTemplate(
  templateId: string,
  slideCount: number,
  existingFrames: CanvasFrame[],
  mediaAssets: Record<string, MediaAsset>,
  options?: {
    autoFillIds?: string[];
    preserveBackground?: boolean;
    customTemplates?: CarouselTemplate[];
    templateOverride?: CarouselTemplate;
  },
): CanvasFrame[] {
  const clampedSlides = Math.max(1, Math.min(10, Math.round(slideCount)));
  const template =
    options?.templateOverride ??
    options?.customTemplates?.find((t) => t.id === templateId) ??
    TEMPLATES.find((t) => t.id === templateId) ??
    TEMPLATES[0];
  const slots = generateSlotsForSlideCount(template, clampedSlides).sort(readingOrderCompare);

  const preservedMedia = existingFrames
    .filter((frame) => frame.mediaId !== null)
    .slice()
    .sort(readingOrderCompare);

  const autoFillIds = options?.autoFillIds ?? [];
  let preservedIndex = 0;
  let autoFillIndex = 0;

  return slots.map((slot) => {
    let mediaId: string | null = null;
    let crop: FrameCrop = { ...DEFAULT_CROP };
    let video = undefined;
    let filter = undefined;
    let flipX = undefined;
    let adjustments = undefined;
    let opacity = undefined;

    if (preservedIndex < preservedMedia.length) {
      const prev = preservedMedia[preservedIndex++];
      mediaId = prev.mediaId;
      crop = {
        zoom: Number.isFinite(prev.crop.zoom) ? Math.max(1, prev.crop.zoom) : 1,
        panX: Number.isFinite(prev.crop.panX) ? Math.max(-1, Math.min(1, prev.crop.panX)) : 0,
        panY: Number.isFinite(prev.crop.panY) ? Math.max(-1, Math.min(1, prev.crop.panY)) : 0,
      };
      if (prev.filter) filter = prev.filter;
      if (prev.flipX !== undefined) flipX = prev.flipX;
      if (prev.adjustments) adjustments = { ...prev.adjustments };
      if (prev.opacity !== undefined) opacity = prev.opacity;
      const asset = mediaId ? mediaAssets[mediaId] : undefined;
      if (asset?.type === 'video') {
        video = prev.video ? { ...prev.video } : defaultVideoSettings(asset.duration);
      } else if (prev.video && !asset) {
        video = { ...prev.video };
      }
    } else if (autoFillIndex < autoFillIds.length) {
      mediaId = autoFillIds[autoFillIndex++];
      const asset = mediaAssets[mediaId];
      if (asset?.type === 'video') {
        video = defaultVideoSettings(asset.duration);
      }
    }

    const frame: CanvasFrame = {
      id: `frame-${slot.id}`,
      slotId: slot.id,
      mediaId,
      x: slot.x,
      y: slot.y,
      width: slot.width,
      height: slot.height,
      zIndex: slot.zIndex,
      borderRadius: slot.borderRadius ?? template.defaultBorderRadius,
      crop,
    };

    if (slot.rotation !== undefined) frame.rotation = slot.rotation;
    if (slot.borderWidth !== undefined) frame.borderWidth = slot.borderWidth;
    if (slot.borderColor !== undefined) frame.borderColor = slot.borderColor;
    if (filter !== undefined) frame.filter = filter;
    if (flipX !== undefined) frame.flipX = flipX;
    if (adjustments !== undefined) frame.adjustments = adjustments;
    if (opacity !== undefined) frame.opacity = opacity;
    if (video) frame.video = video;

    return frame;
  });
}

export function createCustomTemplateFromProject(
  project: Project,
  name: string,
  id: string,
): CarouselTemplate {
  const defaultBorderRadius =
    project.frames.length > 0 ? project.frames[0].borderRadius : 0;

  const slots: TemplateSlot[] = project.frames
    .slice()
    .sort(readingOrderCompare)
    .map((frame, index) => {
      const slot: TemplateSlot = {
        id: frame.slotId ?? `slot-${index + 1}`,
        x: roundCoord(frame.x),
        y: roundCoord(frame.y),
        width: roundCoord(frame.width),
        height: roundCoord(frame.height),
        zIndex: frame.zIndex,
        borderRadius: frame.borderRadius,
      };
      if (frame.rotation !== undefined) slot.rotation = frame.rotation;
      if (frame.borderWidth !== undefined) slot.borderWidth = frame.borderWidth;
      if (frame.borderColor !== undefined) slot.borderColor = frame.borderColor;
      return slot;
    });

  return {
    id,
    name: name.trim() || 'Custom Template',
    description: `Custom template · ${project.slideCount} ${project.slideCount === 1 ? 'slide' : 'slides'}`,
    defaultSlideCount: project.slideCount,
    defaultAspectRatio: project.aspectRatio,
    supportedRatios: [project.aspectRatio],
    backgroundColor: project.backgroundColor,
    backgroundGradient: project.backgroundGradient ? { ...project.backgroundGradient } : null,
    backgroundGrain: Boolean(project.backgroundGrain),
    defaultBorderRadius,
    isCustom: true,
    slots,
  };
}

export function autoFillProjectFrames(
  frames: CanvasFrame[],
  mediaIds: string[],
  mediaMap: Record<string, MediaAsset>,
): CanvasFrame[] {
  if (frames.length === 0 || mediaIds.length === 0) {
    return frames.map((f) => ({ ...f, crop: { ...f.crop }, ...(f.video ? { video: { ...f.video } } : {}) }));
  }

  const orderedIndices = frames
    .map((_, index) => index)
    .sort((a, b) => readingOrderCompare(frames[a], frames[b]));

  const hasEmptySlot = frames.some((frame) => frame.mediaId === null);
  const next = frames.map((f) => ({
    ...f,
    crop: { ...f.crop },
    ...(f.video ? { video: { ...f.video } } : {}),
  }));

  let mediaCursor = 0;

  for (const idx of orderedIndices) {
    const frame = next[idx];
    if (hasEmptySlot && frame.mediaId !== null) {
      continue;
    }

    if (mediaCursor >= mediaIds.length) {
      if (!hasEmptySlot) {
        frame.mediaId = null;
        frame.crop = { ...DEFAULT_CROP };
        delete frame.video;
      }
      continue;
    }

    const mediaId = mediaIds[mediaCursor++];
    const asset = mediaMap[mediaId];
    frame.mediaId = mediaId;
    frame.crop = { ...DEFAULT_CROP };
    if (asset?.type === 'video') {
      frame.video = defaultVideoSettings(asset.duration);
    } else {
      delete frame.video;
    }
  }

  return next;
}
