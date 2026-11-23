'use strict';

/**
 * Bonafide Student Certificate.
 * The office uploads the blank certificate once (a PDF). For each student the
 * app writes the details onto that same page, so the logo, borders, colours and
 * printed labels come straight from the uploaded design.
 *
 * Positions below were measured from the supplied template (A4, in points,
 * counted from the top-left corner). If a different template is uploaded later,
 * these positions must be measured again.
 */

const fs = require('fs');
const path = require('path');
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');

let fontkit = null;
try {
  fontkit = require('@pdf-lib/fontkit');
} catch {
  fontkit = null;
}

// The template is set in Georgia. Georgia cannot be bundled (it is a Microsoft font),
// so Gelasio (open licence, same metrics as Georgia) is used instead when installed.
const FONT_DIR = path.join(__dirname, 'assets', 'fonts', 'certificate');
const FONT_FILES = { regular: 'Gelasio-Regular.ttf', bold: 'Gelasio-Bold.ttf' };

const MAROON = rgb(126 / 255, 25 / 255, 56 / 255);
const INK = rgb(31 / 255, 22 / 255, 25 / 255);
const WHITE = rgb(1, 1, 1);

// Text boxes: x = left edge, y = baseline (just above each blank line), w = width, size = font size.
const FIELDS = {
  grNo: { x: 130, y: 342, w: 92, size: 12 },
  srNo: { x: 294, y: 342, w: 100, size: 12 },
  name: { x: 182, y: 384, w: 330, size: 14 },
  parent: { x: 207, y: 428.5, w: 306, size: 14 },
  dob: { x: 145, y: 472.5, w: 136, size: 13 },
  school: { x: 77, y: 502, w: 440, size: 14 },
  roll: { x: 218, y: 544.5, w: 125, size: 13 },
  stream: { x: 77, y: 574, w: 440, size: 14 },
  domicile: { x: 280, y: 618, w: 232, size: 13 },
  issue: { x: 113, y: 705, w: 120, size: 13 },
  contact: { x: 401, y: 779.5, w: 115, size: 12 }
};

// The academic year is printed in the template. It is covered with white and rewritten.
const YEAR = { cover: { x: 325, y: 576, w: 50, h: 18 }, x: 327, y: 591, size: 12.66 };

// Photo box printed on the template (top-right).
const PHOTO = { x: 421.5, y: 222, w: 99, h: 128.25 };

// Keeps only characters the embedded fonts can draw.
function printable(value) {
  return String(value === null || value === undefined ? '' : value)
    .normalize('NFC')
    .replace(/[^\x20-\x7e\u00a0-\u00ff]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function dmy(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

// Indian academic year (April to March): 2026-04-01 gives "2026-27".
function defaultSession(iso) {
  const y = parseInt(String(iso).slice(0, 4), 10);
  const m = parseInt(String(iso).slice(5, 7), 10);
  const start = m >= 4 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

async function assertTemplate(bytes) {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  if (doc.getPageCount() < 1) throw new Error('The PDF has no pages.');
  return true;
}

// Whether the Georgia-compatible fonts are installed on this server.
function fontStatus() {
  return Object.values(FONT_FILES).every(f => fs.existsSync(path.join(FONT_DIR, f)));
}

async function loadFonts(pdfDoc) {
  if (fontkit && fontStatus()) {
    pdfDoc.registerFontkit(fontkit);
    return {
      regular: await pdfDoc.embedFont(fs.readFileSync(path.join(FONT_DIR, FONT_FILES.regular)), { subset: true }),
      bold: await pdfDoc.embedFont(fs.readFileSync(path.join(FONT_DIR, FONT_FILES.bold)), { subset: true })
    };
  }
  console.warn(`Certificate fonts not found in ${FONT_DIR}; using Times instead of Georgia.`);
  return {
    regular: await pdfDoc.embedFont(StandardFonts.TimesRoman),
    bold: await pdfDoc.embedFont(StandardFonts.TimesRomanBold)
  };
}

// Writes text into a box, shrinking it a little if needed and trimming it as a last resort.
function drawFit(page, font, value, field, color = INK) {
  const text = printable(value);
  if (!text) return;
  let size = field.size;
  while (size > 8 && font.widthOfTextAtSize(text, size) > field.w) size -= 0.5;
  let shown = text;
  if (font.widthOfTextAtSize(shown, size) > field.w) {
    while (shown.length > 1 && font.widthOfTextAtSize(`${shown}...`, size) > field.w) shown = shown.slice(0, -1);
    shown = `${shown.trimEnd()}...`;
  }
  page.drawText(shown, { x: field.x, y: page.getHeight() - field.y, size, font, color });
}

async function embedPhoto(pdfDoc, dataUrl) {
  const m = /^data:image\/(jpeg|png);base64,(.+)$/.exec(String(dataUrl || ''));
  if (!m) return null;
  const bytes = Buffer.from(m[2], 'base64');
  return m[1] === 'png' ? pdfDoc.embedPng(bytes) : pdfDoc.embedJpg(bytes);
}

/**
 * Fills the blank certificate for one student.
 * data: { name, parentName, dob, schoolName, std, section, roll, grNo, srNo,
 *         domicile, session, issueDate, phone, photo }
 * Returns the finished PDF as a Buffer.
 */
async function fillBonafide(templateBytes, data) {
  const pdfDoc = await PDFDocument.load(templateBytes, { ignoreEncryption: true });
  const page = pdfDoc.getPage(0);
  const H = page.getHeight();
  const fonts = await loadFonts(pdfDoc);

  drawFit(page, fonts.regular, data.grNo, FIELDS.grNo);
  drawFit(page, fonts.regular, data.srNo, FIELDS.srNo);
  drawFit(page, fonts.regular, data.name, FIELDS.name);
  drawFit(page, fonts.regular, data.parentName, FIELDS.parent);
  drawFit(page, fonts.regular, dmy(data.dob), FIELDS.dob);
  drawFit(page, fonts.regular, data.schoolName, FIELDS.school);
  drawFit(page, fonts.regular, data.roll, FIELDS.roll);
  drawFit(page, fonts.regular, `Class ${data.std} - ${data.section}`, FIELDS.stream);
  drawFit(page, fonts.regular, data.domicile, FIELDS.domicile);
  drawFit(page, fonts.regular, dmy(data.issueDate), FIELDS.issue);
  drawFit(page, fonts.regular, data.phone, FIELDS.contact);

  // Replace the printed academic year with the one requested.
  page.drawRectangle({
    x: YEAR.cover.x,
    y: H - (YEAR.cover.y + YEAR.cover.h),
    width: YEAR.cover.w,
    height: YEAR.cover.h,
    color: WHITE,
    borderWidth: 0
  });
  page.drawText(`${printable(data.session)}.`, { x: YEAR.x, y: H - YEAR.y, size: YEAR.size, font: fonts.bold, color: MAROON });

  // Student photo, fitted inside the frame.
  const image = await embedPhoto(pdfDoc, data.photo).catch(() => null);
  if (image) {
    const dims = image.scale(1);
    const s = Math.min(PHOTO.w / dims.width, PHOTO.h / dims.height);
    const w = dims.width * s;
    const h = dims.height * s;
    page.drawImage(image, {
      x: PHOTO.x + (PHOTO.w - w) / 2,
      y: H - (PHOTO.y + PHOTO.h) + (PHOTO.h - h) / 2,
      width: w,
      height: h
    });
  }

  pdfDoc.setTitle(`Bonafide Student Certificate - ${printable(data.name)}`);
  pdfDoc.setAuthor(printable(data.schoolName));
  return Buffer.from(await pdfDoc.save());
}

module.exports = { fillBonafide, assertTemplate, defaultSession, fontStatus };
