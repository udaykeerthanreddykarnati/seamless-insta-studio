import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { MediaAsset, Project } from '../shared/types';
import { renderExportJob } from '../server/exporter';
import { probeFile, runFfmpeg } from '../server/ffmpegUtils';
import {
  generateGradientBgPng,
  generateRoundedMaskPng,
  generateSolidRoundedRectPng,
  writeDropShadowPng,
} from '../server/roundedMask';

async function main() {
  const testRoot = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'seamless-exporter-test-'));
  const uploadsDir = path.join(testRoot, 'uploads');
  const jpgOutDir = path.join(testRoot, 'exports', 'carousel-jpg');
  const pngOutDir = path.join(testRoot, 'exports', 'carousel-png');
  const reelOutDir = path.join(testRoot, 'exports', 'reel-steady');
  await fs.promises.mkdir(uploadsDir, { recursive: true });
  await fs.promises.mkdir(jpgOutDir, { recursive: true });
  await fs.promises.mkdir(pngOutDir, { recursive: true });
  await fs.promises.mkdir(reelOutDir, { recursive: true });

  let succeeded = false;

  try {
    console.log('1. Testing pure-Node PNG generators (rect/arch/circle/pill, border, shadow, gradient)...');
    const t0 = Date.now();
    const maskRect = generateRoundedMaskPng(1080, 1350, 48, 'rect');
    const maskArch = generateRoundedMaskPng(600, 900, 0, 'arch');
    const maskCircle = generateRoundedMaskPng(600, 600, 0, 'circle');
    const maskPill = generateRoundedMaskPng(600, 300, 0, 'pill');
    const maskMs = Date.now() - t0;
    for (const buf of [maskRect, maskArch, maskCircle, maskPill]) {
      assert.deepEqual(buf.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    }

    const shStart = Date.now();
    const shadowPath = path.join(testRoot, 'shadow_arch.png');
    const shadowMeta = await writeDropShadowPng(shadowPath, 600, 900, 0, 'arch', 24);
    const shMs = Date.now() - shStart;
    const shProbe = await probeFile(shadowPath);
    assert.equal(shProbe.width, shadowMeta.totalW);
    assert.equal(shProbe.height, shadowMeta.totalH);

    const gradStart = Date.now();
    const gradBuf = generateGradientBgPng(3240, 1350, '#2b1420', '#522526', 125, 0, 3240);
    const gradMs = Date.now() - gradStart;

    console.log(
      `   OK: 4 shape masks ${maskMs}ms, shadow ${shMs}ms (${shProbe.width}x${shProbe.height}), gradient3x ${gradMs}ms (${gradBuf.length}B)`,
    );

    console.log('2. Synthesizing test media assets + synthetic PNG text overlay with FFmpeg...');
    const imgFile = 'grid.png';
    const shortVidFile = 'short_2s.mp4';
    const longVidFile = 'long_4s.mp4';

    await runFfmpeg([
      '-hide_banner',
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=1600x1200:rate=1',
      '-frames:v',
      '1',
      '-y',
      path.join(uploadsDir, imgFile),
    ]);

    await runFfmpeg([
      '-hide_banner',
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      'testsrc=size=1280x720:rate=30:duration=2',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:sample_rate=44100:duration=2',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-preset',
      'ultrafast',
      '-c:a',
      'aac',
      '-ar',
      '44100',
      '-ac',
      '2',
      '-shortest',
      '-y',
      path.join(uploadsDir, shortVidFile),
    ]);

    await runFfmpeg([
      '-hide_banner',
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      'smptebars=size=1080x1920:rate=30:duration=4',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=660:sample_rate=44100:duration=4',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-preset',
      'ultrafast',
      '-c:a',
      'aac',
      '-ar',
      '44100',
      '-ac',
      '2',
      '-shortest',
      '-y',
      path.join(uploadsDir, longVidFile),
    ]);

    const textBadgeBuf = generateSolidRoundedRectPng(600, 140, 28, '#ff5533', 'pill');
    const textOverlayDataUrl = `data:image/png;base64,${textBadgeBuf.toString('base64')}`;

    const shortProbe = await probeFile(path.join(uploadsDir, shortVidFile));
    const longProbe = await probeFile(path.join(uploadsDir, longVidFile));

    const now = new Date().toISOString();
    const mediaMap: Record<string, MediaAsset> = {
      'm-img': {
        id: 'm-img',
        originalName: 'grid.png',
        filename: imgFile,
        type: 'image',
        mimeType: 'image/png',
        url: `/uploads/${imgFile}`,
        thumbnailUrl: `/uploads/${imgFile}`,
        width: 1600,
        height: 1200,
        createdAt: now,
      },
      'm-short': {
        id: 'm-short',
        originalName: 'short_2s.mp4',
        filename: shortVidFile,
        type: 'video',
        mimeType: 'video/mp4',
        url: `/uploads/${shortVidFile}`,
        thumbnailUrl: `/uploads/${imgFile}`,
        width: 1280,
        height: 720,
        duration: shortProbe.duration,
        hasAudio: true,
        createdAt: now,
      },
      'm-long': {
        id: 'm-long',
        originalName: 'long_4s.mp4',
        filename: longVidFile,
        type: 'video',
        mimeType: 'video/mp4',
        url: `/uploads/${longVidFile}`,
        thumbnailUrl: `/uploads/${imgFile}`,
        width: 1080,
        height: 1920,
        duration: longProbe.duration,
        hasAudio: true,
        createdAt: now,
      },
    };

    const project: Project = {
      id: 'proj-opt-test',
      name: 'Optimization Exporter Test',
      aspectRatio: '4:5',
      slideCount: 3,
      backgroundColor: '#1a1b26',
      backgroundGradient: { from: '#2b1420', to: '#522526', angle: 125 },
      backgroundGrain: true,
      templateId: 'polaroid-scrapbook',
      mediaIds: ['m-img', 'm-short', 'm-long'],
      createdAt: now,
      updatedAt: now,
      frames: [
        // Slide 1: image with arch, border, shadow, opacity, adjustments, flipX, rotation
        {
          id: 'f-1',
          mediaId: 'm-img',
          x: 0.12,
          y: 0.12,
          width: 0.76,
          height: 0.74,
          zIndex: 1,
          borderRadius: 0,
          shape: 'arch',
          borderWidth: 12,
          borderColor: '#f5f3ee',
          shadow: true,
          opacity: 0.85,
          rotation: -6,
          flipX: true,
          filter: 'film',
          adjustments: { brightness: 12, contrast: 14, saturation: 20 },
          crop: { zoom: 1.15, panX: -0.2, panY: 0.1 },
        },
        // Slide 2 & 3: shared video frame (tests concurrent promise cache safety!)
        {
          id: 'f-2',
          mediaId: 'm-long',
          x: 1.5,
          y: 0.1,
          width: 1.0,
          height: 0.8,
          zIndex: 1,
          borderRadius: 0,
          shape: 'circle',
          shadow: true,
          opacity: 0.9,
          filter: 'warm',
          adjustments: { brightness: 10, contrast: 10, saturation: 15 },
          crop: { zoom: 1, panX: 0, panY: 0 },
          video: { trimStart: 0, trimEnd: 4, muted: false, coverTime: 0, speed: 1.5, volume: 0.6 },
        },
        // Slide 2: short looping video at speed 1.5 + circle shape + shadow
        {
          id: 'f-3',
          mediaId: 'm-short',
          x: 1.05,
          y: 0.25,
          width: 0.45,
          height: 0.5,
          zIndex: 2,
          borderRadius: 0,
          shape: 'circle',
          rotation: 4,
          filter: 'bw',
          shadow: true,
          crop: { zoom: 1.05, panX: 0.2, panY: 0 },
          video: { trimStart: 0, trimEnd: 2, muted: false, coverTime: 0, speed: 1.5, volume: 0.6 },
        },
      ],
      textOverlays: [
        {
          id: 'txt-1',
          text: 'PARALLEL + STATIC GRAIN',
          x: 0.18,
          y: 0.06,
          width: 0.64,
          fontFamily: 'editorial',
          fontSize: 64,
          fontWeight: 'bold',
          color: '#ffffff',
          align: 'center',
          rotation: 3,
          zIndex: 10,
        },
      ],
    };

    const renderedTextOverlays: Record<string, string> = { 'txt-1': textOverlayDataUrl };
    const expectedVidDur = 4 / 1.5;

    console.log('3. Testing Parallel Carousel export (imageFormat: jpg, CONCURRENCY=3, static grain)...');
    const jpgProgress: Array<{ progress: number; currentSlide: number }> = [];
    const jpgStart = Date.now();
    const jpgRes = await renderExportJob({
      project,
      mediaMap,
      uploadsDir,
      outputDir: jpgOutDir,
      exportId: 'carousel-jpg',
      mode: 'carousel',
      imageFormat: 'jpg',
      renderedTextOverlays,
      onProgress: (progress, currentSlide) => jpgProgress.push({ progress, currentSlide }),
    });
    const jpgMs = Date.now() - jpgStart;
    assert.deepEqual(
      jpgRes.slides.map((s) => s.filename),
      ['01_slide.jpg', '02_slide.mp4', '03_slide.mp4'],
      'slides must preserve exact 01..03 order despite parallel rendering',
    );
    assert.equal(jpgRes.zipFilename, 'slides.zip');
    assert.equal(jpgProgress[jpgProgress.length - 1]?.progress, 100);
    assert.ok(!fs.existsSync(path.join(jpgOutDir, '.tmp')));

    const pJpg1 = await probeFile(path.join(jpgOutDir, '01_slide.jpg'));
    const pJpg2 = await probeFile(path.join(jpgOutDir, '02_slide.mp4'));
    const pJpg3 = await probeFile(path.join(jpgOutDir, '03_slide.mp4'));
    assert.equal(pJpg1.width, 1080);
    assert.equal(pJpg1.height, 1350);
    assert.ok(Math.abs(pJpg2.duration - expectedVidDur) <= 0.25);
    assert.ok(Math.abs(pJpg3.duration - expectedVidDur) <= 0.25);
    console.log(
      `   OK: JPG parallel finished in ${jpgMs}ms | 01=${jpgRes.slides[0].sizeBytes}B, 02=${jpgRes.slides[1].sizeBytes}B (${pJpg2.duration.toFixed(3)}s), 03=${jpgRes.slides[2].sizeBytes}B (${pJpg3.duration.toFixed(3)}s)`,
    );

    console.log('4. Testing Parallel Carousel export (imageFormat: png lossless)...');
    const pngStart = Date.now();
    const pngRes = await renderExportJob({
      project,
      mediaMap,
      uploadsDir,
      outputDir: pngOutDir,
      exportId: 'carousel-png',
      mode: 'carousel',
      imageFormat: 'png',
      renderedTextOverlays,
      onProgress: () => {},
    });
    const pngMs = Date.now() - pngStart;
    assert.deepEqual(
      pngRes.slides.map((s) => s.filename),
      ['01_slide.png', '02_slide.mp4', '03_slide.mp4'],
    );
    const pngBytes = await fs.promises.readFile(path.join(pngOutDir, '01_slide.png'));
    assert.deepEqual(
      pngBytes.subarray(0, 8),
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      '01_slide.png must be a valid PNG file',
    );
    const pPng1 = await probeFile(path.join(pngOutDir, '01_slide.png'));
    assert.equal(pPng1.width, 1080);
    assert.equal(pPng1.height, 1350);
    console.log(
      `   OK: PNG parallel finished in ${pngMs}ms | 01_slide.png=${pngRes.slides[0].sizeBytes}B (codec=${pPng1.codecName}, pix=${pPng1.pixFmt})`,
    );

    console.log('5. Testing Panning Reel (reelEasing: steady, static grain, size < 2.5MB)...');
    const rStart = Date.now();
    const rRes = await renderExportJob({
      project,
      mediaMap,
      uploadsDir,
      outputDir: reelOutDir,
      exportId: 'reel-steady',
      mode: 'reel',
      secondsPerSlide: 2,
      reelEasing: 'steady',
      renderedTextOverlays,
      onProgress: () => {},
    });
    const rMs = Date.now() - rStart;
    assert.equal(rRes.reelFilename, 'panning_reel.mp4');
    assert.ok(!fs.existsSync(path.join(reelOutDir, '.tmp')));

    const pr = await probeFile(path.join(reelOutDir, 'panning_reel.mp4'));
    const rAudio = pr.streams.find((s) => s.codec_type === 'audio');
    assert.equal(pr.width, 1080);
    assert.equal(pr.height, 1350);
    assert.equal(pr.codecName, 'h264');
    assert.equal(pr.pixFmt, 'yuv420p');
    assert.ok(pr.hasAudio && rAudio?.codec_name === 'aac');
    assert.ok(Math.abs(pr.duration - 5.0) <= 0.25, `reel dur=${pr.duration}`);
    assert.ok(
      rRes.slides[0].sizeBytes < 2.5 * 1024 * 1024,
      `steady reel with static grain should be < 2.5MB, got ${rRes.slides[0].sizeBytes}B`,
    );
    console.log(
      `   OK: steady reel finished in ${rMs}ms | ${pr.width}x${pr.height} ${pr.codecName}/${pr.pixFmt} ${rAudio?.codec_name} dur=${pr.duration.toFixed(3)}s size=${(rRes.slides[0].sizeBytes / 1024).toFixed(1)}KB`,
    );

    succeeded = true;
    console.log('\nALL OPTIMIZATION + POLISH EXPORTER TESTS PASSED!');
  } finally {
    if (succeeded) {
      await fs.promises.rm(testRoot, { recursive: true, force: true });
    } else {
      console.error(`Test artifacts preserved for inspection at: ${testRoot}`);
    }
  }
}

main().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
