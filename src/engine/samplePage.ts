/**
 * Generates a built-in demo study worksheet image on an offscreen canvas
 * so users can test OCR, search highlights, and Quick-Jump without uploading anything.
 */
export async function createSampleStudyFile(): Promise<File> {
  const canvas = document.createElement('canvas');
  canvas.width = 1400;
  canvas.height = 1050;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  // Paper background
  ctx.fillStyle = '#f8f7f3';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle diagonal watermark to demonstrate watermark suppression
  ctx.save();
  ctx.translate(200, 560);
  ctx.rotate(-0.45);
  ctx.font = 'bold 84px sans-serif';
  ctx.fillStyle = 'rgba(180, 60, 60, 0.14)';
  ctx.fillText('SAMPLE WORKSHEET', 0, 0);
  ctx.restore();

  // Crisp heading
  ctx.fillStyle = '#111827';
  ctx.font = 'bold 38px Georgia, serif';
  ctx.fillText('1- Shape and Fluidity', 70, 120);

  ctx.fillRect(70, 134, 340, 3);

  ctx.font = 'bold 29px Georgia, serif';
  ctx.fillText('Fluidity:', 70, 210);

  ctx.font = '25px Georgia, serif';
  ctx.fillText(
    'Is the ability of matter to flow easily (poured from one container to another).',
    70,
    255
  );

  ctx.font = 'bold 30px Georgia, serif';
  ctx.fillText('2- Diffusion in Solids', 70, 355);

  ctx.font = '24px Georgia, serif';
  ctx.fillText(
    'Occurs with very slow speed because the spaces between particles are very small.',
    70,
    405
  );

  ctx.font = 'bold 28px Georgia, serif';
  ctx.fillText('3- Key Takeaways', 70, 505);

  ctx.font = '24px Georgia, serif';
  ctx.fillText(
    'Gases and liquids are fluids because their particles move freely.',
    70,
    555
  );

  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.font = 'bold 36px Arial, sans-serif';
  ctx.fillText('المادة: خواص المواد', canvas.width - 70, 120);
  ctx.font = 'bold 28px Arial, sans-serif';
  ctx.fillText('١- السيولة', canvas.width - 70, 210);
  ctx.font = '25px Arial, sans-serif';
  ctx.fillText('هي قدرة المادة على الانسياب من وعاء إلى آخر.', canvas.width - 70, 255);
  ctx.font = 'bold 28px Arial, sans-serif';
  ctx.fillText('٢- الانتشار في المواد الصلبة', canvas.width - 70, 355);
  ctx.font = '25px Arial, sans-serif';
  ctx.fillText('يحدث ببطء شديد لأن المسافات بين الجسيمات صغيرة.', canvas.width - 70, 405);
  ctx.font = 'bold 28px Arial, sans-serif';
  ctx.fillText('٣- الخلاصة', canvas.width - 70, 505);
  ctx.font = '25px Arial, sans-serif';
  ctx.fillText('الغازات والسوائل موائع لأن جسيماتها تتحرك بحرية.', canvas.width - 70, 555);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to generate sample image'))),
      'image/png'
    );
  });

  return new File([blob], 'Sample_States_of_Matter.png', { type: 'image/png' });
}
