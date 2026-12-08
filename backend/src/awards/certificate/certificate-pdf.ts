import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import type { CertificateView } from './certificate-view.js';

// The award confirmation PDF (BE-33): one A4 landscape page, built in memory, never stored.
// DejaVu Sans covers Cyrillic and the Kazakh letters (ә ғ қ ң ө ұ ү һ і); license in assets/fonts.
// The path works from src/awards/certificate and from dist/awards/certificate alike.
const FONT_REGULAR = fileURLToPath(
  new URL('../../../assets/fonts/DejaVuSans.ttf', import.meta.url),
);
const FONT_BOLD = fileURLToPath(
  new URL('../../../assets/fonts/DejaVuSans-Bold.ttf', import.meta.url),
);

// Project colors (tailwind theme): ink, primary, page background.
const INK = '#14212B';
const PRIMARY = '#1B5E9E';
const PAPER = '#F5F6F3';
const MUTED = '#5B6670';

// A4 landscape in points.
const PAGE_WIDTH = 841.89;
const PAGE_HEIGHT = 595.28;
const MARGIN = 48;
const BAND_HEIGHT = 72;
const PANEL_WIDTH = 210;
const PANEL_X = PAGE_WIDTH - MARGIN - PANEL_WIDTH;
const CONTENT_WIDTH = PANEL_X - MARGIN - 32;
const COLUMN_GAP = 24;
const COLUMN_WIDTH = (CONTENT_WIDTH - COLUMN_GAP) / 2;
const QR_SIZE = 160;

/** Renders the confirmation PDF and resolves with its bytes. */
export async function renderAwardCertificate(view: CertificateView): Promise<Buffer> {
  const qr = await QRCode.toBuffer(view.verifyUrl, {
    type: 'png',
    margin: 1,
    width: QR_SIZE * 2,
    errorCorrectionLevel: 'M',
    color: { dark: INK, light: '#FFFFFF' },
  });

  // Zero margins: every text gets an explicit position and box, so pdfkit never adds a page.
  const doc = new PDFDocument({
    size: 'A4',
    layout: 'landscape',
    margin: 0,
    info: { Title: view.title, Producer: 'EduPortfolio KZ', Creator: 'EduPortfolio KZ' },
  });
  const done = collect(doc);

  doc.registerFont('regular', FONT_REGULAR);
  doc.registerFont('bold', FONT_BOLD);

  drawBackground(doc, view.title);
  drawStudent(doc, view);
  drawVerifyPanel(doc, view, qr);
  drawFooter(doc, view.disclaimer);

  doc.end();
  return done;
}

function collect(doc: PDFKit.PDFDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
}

function drawBackground(doc: PDFKit.PDFDocument, title: string): void {
  doc.rect(0, 0, PAGE_WIDTH, PAGE_HEIGHT).fill(PAPER);
  doc.rect(0, 0, PAGE_WIDTH, BAND_HEIGHT).fill(INK);
  doc.rect(0, BAND_HEIGHT, PAGE_WIDTH, 4).fill(PRIMARY);
  doc
    .font('bold')
    .fontSize(18)
    .fillColor('#FFFFFF')
    .text(title, MARGIN, 26, {
      width: PAGE_WIDTH - 2 * MARGIN,
      height: 24,
      ellipsis: true,
      lineBreak: false,
    });
}

function drawStudent(doc: PDFKit.PDFDocument, view: CertificateView): void {
  let y = BAND_HEIGHT + 36;
  doc
    .font('regular')
    .fontSize(11)
    .fillColor(MUTED)
    .text(view.studentLabel, MARGIN, y, { width: CONTENT_WIDTH });
  y += 18;
  // Large full name; at most two lines.
  doc.font('bold').fontSize(30).fillColor(INK);
  const nameHeight = Math.min(doc.heightOfString(view.studentName, { width: CONTENT_WIDTH }), 76);
  doc.text(view.studentName, MARGIN, y, { width: CONTENT_WIDTH, height: 76, ellipsis: true });
  y += nameHeight + 8;
  doc
    .font('bold')
    .fontSize(18)
    .fillColor(PRIMARY)
    .text(view.awardTitle, MARGIN, y, {
      width: CONTENT_WIDTH,
      height: 24,
      ellipsis: true,
      lineBreak: false,
    });
  y += 40;

  // Details in two columns: label above value, each value at most two lines.
  const rowHeight = 56;
  view.fields.forEach((field, index) => {
    const x = MARGIN + (index % 2) * (COLUMN_WIDTH + COLUMN_GAP);
    const top = y + Math.floor(index / 2) * rowHeight;
    doc
      .font('regular')
      .fontSize(9)
      .fillColor(MUTED)
      .text(field.label, x, top, { width: COLUMN_WIDTH });
    doc
      .font('bold')
      .fontSize(12)
      .fillColor(INK)
      .text(field.value, x, top + 13, { width: COLUMN_WIDTH, height: 32, ellipsis: true });
  });
}

function drawVerifyPanel(doc: PDFKit.PDFDocument, view: CertificateView, qr: Buffer): void {
  const top = BAND_HEIGHT + 36;
  const inner = PANEL_WIDTH - 32;
  doc.roundedRect(PANEL_X, top, PANEL_WIDTH, 316, 12).fill('#FFFFFF');
  doc
    .font('bold')
    .fontSize(12)
    .fillColor(INK)
    .text(view.verifyTitle, PANEL_X + 16, top + 18, { width: inner, align: 'center' });
  const qrX = PANEL_X + (PANEL_WIDTH - QR_SIZE) / 2;
  doc.image(qr, qrX, top + 48, { width: QR_SIZE, height: QR_SIZE });
  doc.link(qrX, top + 48, QR_SIZE, QR_SIZE, view.verifyUrl);
  doc
    .font('regular')
    .fontSize(9)
    .fillColor(MUTED)
    .text(view.verifyHint, PANEL_X + 16, top + 220, { width: inner, align: 'center' });
  doc
    .font('regular')
    .fontSize(7.5)
    .fillColor(PRIMARY)
    .text(view.verifyUrl, PANEL_X + 16, top + 252, {
      width: inner,
      height: 54,
      align: 'center',
      link: view.verifyUrl,
    });
}

function drawFooter(doc: PDFKit.PDFDocument, disclaimer: string): void {
  doc.rect(MARGIN, PAGE_HEIGHT - 64, PAGE_WIDTH - 2 * MARGIN, 0.75).fill(PRIMARY);
  doc
    .font('regular')
    .fontSize(10)
    .fillColor(INK)
    .text(disclaimer, MARGIN, PAGE_HEIGHT - 50, {
      width: PAGE_WIDTH - 2 * MARGIN,
      height: 16,
      ellipsis: true,
      lineBreak: false,
    });
}
