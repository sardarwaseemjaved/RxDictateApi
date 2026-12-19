import { qrSvg } from '../utils/qr';
import { PRINT_COPY, type Printout } from './printout.service';

/**
 * The printed prescription as an HTML document: the web app's A4 page
 * (clinic-web/src/components/printout, and the print sizes in its theme.css),
 * part for part and measure for measure. Whether a prescription is printed
 * from the web app or from this file, which is what the phone opens, it is the
 * same page and takes the same pages. Change one and change the other.
 *
 * A long prescription carries on to more pages the way the web app's does: a
 * script in the page measures every line, fills each sheet's two columns on
 * their own, never splits a line, and repeats the letterhead, the patient and
 * the footer on every sheet. Without scripts the page still prints everything,
 * flowing on to the next sheet with the footer at the end.
 */

const escape = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Urdu letters, which keep the font's own spacing. */
const URDU = /[؀-ۿ]/;

/** A line of text, marked as Urdu when it is. */
const text = (tag: string, className: string, value: string, attributes = ''): string =>
  `<${tag} class="${className}"${URDU.test(value) ? ' lang="ur"' : ''}${attributes}>${escape(value)}</${tag}>`;

const heading = (title: string) => `<h3 class="t-label accent">${escape(title)}</h3>`;

const lines = (items: string[], className = 't-small') =>
  items.map((item) => text('p', className, item, ' data-print-line')).join('');

const block = (part: string, title: string, body: string) =>
  `<section class="block" data-print-part="${part}">${heading(title)}${body}</section>`;

const sidebar = (printout: Printout): string => {
  const { sections } = PRINT_COPY;
  return [
    printout.vitals.length > 0 ? block('vitals', sections.vitals, lines(printout.vitals)) : '',
    printout.diagnosis.length > 0
      ? block(
          'diagnosis',
          sections.diagnosis,
          printout.diagnosis
            .map((line, index) => text('p', index === 0 ? 't-strong' : 't-small', line, ' data-print-line'))
            .join(''),
        )
      : '',
    printout.complaints.length > 0 ? block('complaints', sections.complaints, lines(printout.complaints)) : '',
    printout.investigations.length > 0
      ? block(
          'investigations',
          sections.investigations,
          printout.investigations
            .map(
              (line) =>
                `<p class="t-small check" data-print-line${URDU.test(line) ? ' lang="ur"' : ''}><span class="box"></span>${escape(line)}</p>`,
            )
            .join(''),
        )
      : '',
    printout.followUp
      ? block(
          'followUp',
          sections.followUp,
          `<div data-print-line>${text('p', 't-strong', printout.followUp.date)}${
            printout.followUp.note ? text('p', 't-small', printout.followUp.note) : ''
          }</div>`,
        )
      : '',
  ].join('');
};

const rx = (printout: Printout): string => {
  const { sections } = PRINT_COPY;
  const medicines =
    printout.medicines.length > 0
      ? `<ol data-print-part="medicines">${printout.medicines
          .map(
            (medicine, index) => `<li class="medicine" data-print-line>
          <div class="row">${text('p', 'grow t-strong', `${index + 1}. ${medicine.title}`)}${text('p', 't-strong dose', medicine.dose)}${text(
            'p',
            't-strong duration',
            medicine.duration,
          )}</div>
          ${text('p', 't-small muted', medicine.en)}
          ${printout.showUrdu && medicine.ur ? `<p dir="rtl" lang="ur" class="t-urdu">${escape(medicine.ur)}</p>` : ''}
        </li>`,
          )
          .join('')}</ol>`
      : '';
  const list = (part: string, title: string, items: string[], body: string) =>
    items.length > 0 ? `<section class="list" data-print-part="${part}">${heading(title)}${body}</section>` : '';

  return [
    `<p class="t-rx accent rx-mark">${escape(PRINT_COPY.rx)}</p>`,
    medicines,
    list('avoid', sections.avoid, printout.avoid, lines(printout.avoid)),
    list('eatMore', sections.eatMore, printout.eatMore, lines(printout.eatMore)),
    list(
      'advice',
      sections.advice,
      printout.advice,
      `<ul>${printout.advice.map((line) => text('li', 't-small', `• ${line}`, ' data-print-line')).join('')}</ul>`,
    ),
  ].join('');
};

const sheet = (printout: Printout): string => {
  const { patient, doctor, clinic } = printout;
  const status = printout.isDraft ? PRINT_COPY.notYetValid : PRINT_COPY.approvedElectronically;
  const cells = [
    [PRINT_COPY.patient, patient.name],
    [PRINT_COPY.ageSex, patient.ageSex],
    [PRINT_COPY.mrNo, patient.mrNo],
    [PRINT_COPY.date, patient.date],
  ];

  return `<article class="sheet">
      <div class="bar"></div>
      <header class="letterhead">
        <div>
          ${text('p', 't-name accent', doctor.name)}
          ${doctor.qualifications ? text('p', 't-strong', doctor.qualifications) : ''}
          ${doctor.speciality ? text('p', 't-small', doctor.speciality) : ''}
          ${doctor.pmdc ? text('p', 't-small muted', doctor.pmdc) : ''}
        </div>
        <div class="right">
          ${text('p', 't-strong', clinic.name)}
          ${[clinic.address, clinic.schedule, clinic.phone]
            .filter(Boolean)
            .map((line) => text('p', 't-small muted', line))
            .join('')}
        </div>
      </header>
      <div class="patient">${cells
        .map(
          ([label, value], index) =>
            `<div${index === 3 ? ' class="right"' : ''}><p class="t-label muted">${escape(label)}</p>${text('p', 't-strong', value)}</div>`,
        )
        .join('')}</div>
      ${printout.allergy ? text('p', 'allergy t-label danger', printout.allergy) : ''}
      <div class="body">
        <aside class="sidebar" data-print-column>${sidebar(printout)}</aside>
        <div class="rx" data-print-column>${rx(printout)}</div>
      </div>
      <footer class="footer">
        <div class="issued">
          ${
            printout.verifyUrl
              ? `<span class="qr" role="img" aria-label="${escape(PRINT_COPY.qrLabel)}">${qrSvg(printout.verifyUrl)}</span>`
              : ''
          }
          <div>
            ${printout.rxNumber ? text('p', 't-strong', PRINT_COPY.rxId(printout.rxNumber)) : ''}
            <p class="t-small muted" data-print-status>${escape(status)}</p>
          </div>
        </div>
        <div class="signature">
          ${text('p', 't-name sig accent', printout.signature)}
          ${text('p', 't-small b signed', printout.signedBy)}
        </div>
      </footer>
      ${printout.isDraft ? `<p class="watermark">${escape(PRINT_COPY.draftMark)}</p>` : ''}
    </article>`;
};

/** The web app's fonts, then what a phone or a server has instead. */
const SANS = `'Albert Sans Variable', 'Albert Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif`;

/**
 * The web app's print classes, with the web's own numbers: pt for type, mm for
 * the sheet, and CSS pixels where the web uses its spacing scale.
 */
const STYLE = `
  @page { size: A4; margin: 0; }
  html { -webkit-print-color-adjust: exact; print-color-adjust: exact; -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  ol, ul { list-style: none; }
  body { background: #dfe7e6; color: #040707; font-family: ${SANS}; }
  #pages { display: flex; flex-direction: column; align-items: center; gap: 16px; padding: 16px 0; }
  #measure { position: absolute; top: 0; left: -10000px; visibility: hidden; }
  .sheet { position: relative; display: flex; flex-direction: column; width: 210mm; min-height: 297mm; background: #fff; padding: 10mm 14mm 14mm; font-size: 9pt; line-height: 1.4; }
  .sheet.fixed { height: 297mm; overflow: hidden; }
  .bar { position: absolute; top: 0; left: 0; right: 0; border-top: 6px solid #07a996; }
  .t-name { font-size: 17pt; line-height: 1.2; font-weight: 700; letter-spacing: var(--fit-name, 0px); }
  .t-rx { font-size: 22pt; line-height: 1; font-weight: 700; font-style: italic; }
  .t-strong { font-size: 9.5pt; line-height: 1.35; font-weight: 700; letter-spacing: var(--fit-strong, 0px); }
  .t-small { font-size: 8.5pt; line-height: 1.35; letter-spacing: var(--fit-small, 0px); }
  .t-small.b { font-weight: 700; letter-spacing: var(--fit-small-bold, 0px); }
  .t-label { font-size: 7pt; line-height: 1.3; font-weight: 700; text-transform: uppercase; letter-spacing: calc(0.08em + var(--fit-label, 0px)); }
  /* Right-aligned in so many words: Safari puts it on the left. */
  .t-urdu { font-family: 'Noto Nastaliq Urdu', serif; font-size: 10pt; line-height: 1.9; text-align: right; }
  [lang='ur'] { letter-spacing: 0; }
  .accent { color: #07a996; }
  .muted { color: #5b5b5b; }
  .danger { color: #a32f2f; }
  .right { text-align: right; }
  .letterhead { display: flex; justify-content: space-between; gap: 24px; border-bottom: 2px solid #07a996; padding: 24px 0 12px; }
  .patient { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); margin-top: 12px; padding: 8px 0; border-top: 1px solid #d9e6e4; border-bottom: 1px solid #d9e6e4; }
  .allergy { align-self: flex-end; margin-top: 8px; padding: 2px 8px; border: 1px solid #a32f2f; border-radius: 8px; }
  .body { display: flex; flex: 1; min-height: 0; margin-top: 8px; border-top: 1px solid #d9e6e4; }
  .sidebar { width: 52mm; flex-shrink: 0; padding: 16px 16px 16px 0; border-right: 1px solid #d9e6e4; }
  .block { margin-bottom: 16px; }
  .block > h3 { margin-bottom: 4px; }
  .check { display: flex; gap: 6px; }
  .box { display: inline-block; flex-shrink: 0; width: 8px; height: 8px; margin-top: 2px; border: 1px solid #040707; }
  .rx { flex: 1; padding: 16px 0 16px 20px; }
  .rx-mark { margin-bottom: 12px; }
  .medicine { padding: 8px 0; border-bottom: 1px solid #d9e6e4; }
  .row { display: flex; gap: 16px; }
  .grow { flex: 1; }
  /* A set width, so a name has the same room in any font: the phone's and the
     server's draw figures wider or narrower. */
  .dose { min-width: 44px; }
  .duration { min-width: 64px; text-align: right; }
  .list { margin-top: 12px; }
  .list > h3 { margin-bottom: 2px; }
  .footer { display: flex; align-items: flex-end; justify-content: space-between; padding-top: 12px; border-top: 1px solid #d9e6e4; }
  .issued { display: flex; align-items: center; gap: 12px; }
  .qr, .qr svg { display: block; width: 18mm; height: 18mm; }
  .signature { min-width: 192px; text-align: center; }
  .sig { padding-bottom: 4px; border-bottom: 1px solid #040707; font-weight: 400; font-style: italic; letter-spacing: 0; }
  .signed { padding-top: 4px; }
  .watermark { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; transform: rotate(-30deg); font-size: 40px; line-height: 48px; font-weight: 700; opacity: 0.05; pointer-events: none; }
  @media print {
    body { background: none; }
    #pages { display: block; padding: 0; }
    .sheet { break-after: page; }
    .sheet:last-child { break-after: auto; }
  }
`;

/**
 * Text widths in the web app's own font, Albert Sans, in CSS pixels: what the
 * page measures the font it has against. A phone or a server without Albert
 * Sans draws the page in another font, wider or narrower, and its lines would
 * wrap elsewhere; letter spacing takes the difference back, so they wrap where
 * the web's do. With Albert Sans there is nothing to take back.
 */
const FIT_TEXT = 'Headache and morning heaviness, 1 tablet in the morning after meal. Tab. Amlodipine 5 mg (30 days)';
const FIT_WIDTHS = { name: 1064.34, strong: 594.75, small: 525.86, 'small-bold': 532.05, label: 599.17 };

/**
 * Splits the printout into sheets, as the web app's `splitPrintout` does
 * (clinic-web/src/components/printout/paginate.ts and measurePage.ts).
 */
const SCRIPT = `(function () {
  var FIT_TEXT = ${JSON.stringify(FIT_TEXT)};
  var FIT_WIDTHS = ${JSON.stringify(FIT_WIDTHS)};
  var PAGE_OF = ${JSON.stringify(PRINT_COPY.pageOf('{status}', 0, 0).replace(' 0 of 0', ' {page} of {count}'))};
  var FIT_CLASS = { name: 't-name', strong: 't-strong', small: 't-small', 'small-bold': 't-small b', label: 't-label' };
  var pages = document.getElementById('pages');
  var measure = document.getElementById('measure');
  var pristine = pages.firstElementChild.cloneNode(true);
  var each = function (list, fn) { return Array.prototype.map.call(list, fn); };

  function fit() {
    var root = document.documentElement;
    Object.keys(FIT_WIDTHS).forEach(function (role) { root.style.removeProperty('--fit-' + role); });
    var probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;top:0;left:-10000px;white-space:nowrap;visibility:hidden';
    document.body.appendChild(probe);
    var spans = Object.keys(FIT_WIDTHS).map(function (role) {
      var span = document.createElement('span');
      span.className = FIT_CLASS[role];
      span.textContent = FIT_TEXT;
      probe.appendChild(span);
      return [role, span];
    });
    spans.forEach(function (entry) {
      var gap = (FIT_WIDTHS[entry[0]] - entry[1].getBoundingClientRect().width) / FIT_TEXT.length;
      if (FIT_WIDTHS[entry[0]] && Math.abs(gap) > 0.005) root.style.setProperty('--fit-' + entry[0], gap.toFixed(3) + 'px');
    });
    probe.remove();
  }

  function columnsOf(sheet) {
    var scale = sheet.getBoundingClientRect().width / sheet.offsetWidth;
    return each(sheet.querySelectorAll('[data-print-column]'), function (column) {
      var box = column.getBoundingClientRect();
      var parts = column.querySelectorAll('[data-print-part]');
      var start = parts.length ? parts[0].getBoundingClientRect().top : box.top;
      var padding = parseFloat(getComputedStyle(column).paddingBottom);
      var above = start;
      return {
        room: (box.bottom - start) / scale - padding,
        parts: each(parts, function (part) {
          var lines = each(part.querySelectorAll('[data-print-line]'), function (line) { return line.getBoundingClientRect(); });
          var top = lines.length ? lines[0].top : above;
          var lead = (top - above) / scale;
          above = top;
          return {
            part: part.getAttribute('data-print-part'),
            lead: lead,
            lines: lines.map(function (line) { var height = (line.bottom - above) / scale; above = line.bottom; return height; })
          };
        })
      };
    });
  }

  function splitColumn(column) {
    var page = {};
    var used = 0;
    var sheets = [page];
    column.parts.forEach(function (part) {
      part.lines.forEach(function (height, index) {
        var needed = page[part.part] ? height : part.lead + height;
        if (used > 0 && used + needed > column.room) {
          page = {};
          sheets.push(page);
          used = 0;
          needed = part.lead + height;
        }
        page[part.part] = { from: page[part.part] ? page[part.part].from : index, to: index + 1 };
        used += needed;
      });
    });
    return sheets;
  }

  function paginate() {
    fit();
    var whole = pristine.cloneNode(true);
    whole.classList.add('fixed');
    measure.textContent = '';
    measure.appendChild(whole);
    var split = columnsOf(whole).map(splitColumn);
    measure.textContent = '';
    var count = Math.max.apply(null, [1].concat(split.map(function (sheets) { return sheets.length; })));
    pages.textContent = '';
    for (var index = 0; index < count; index += 1) {
      var runs = {};
      split.forEach(function (sheets) { var page = sheets[index] || {}; Object.keys(page).forEach(function (key) { runs[key] = page[key]; }); });
      var sheet = pristine.cloneNode(true);
      sheet.classList.add('fixed');
      each(sheet.querySelectorAll('[data-print-part]'), function (part) {
        var run = runs[part.getAttribute('data-print-part')];
        if (!run) { part.remove(); return; }
        each(part.querySelectorAll('[data-print-line]'), function (line, at) { if (at < run.from || at >= run.to) line.remove(); });
      });
      if (count > 1) {
        var status = sheet.querySelector('[data-print-status]');
        status.textContent = PAGE_OF.replace('{status}', status.textContent)
          .replace('{page}', String(index + 1)).replace('{count}', String(count));
      }
      pages.appendChild(sheet);
    }
  }

  paginate();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(paginate);
})();`;

export const printPageHtml = (printout: Printout, title: string): string => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=840" />
    <meta name="format-detection" content="telephone=no" />
    <title>${escape(title)}</title>
    <style>${STYLE}</style>
  </head>
  <body>
    <main id="pages">${sheet(printout)}</main>
    <div id="measure" aria-hidden="true"></div>
    <script>${SCRIPT}</script>
  </body>
</html>`;
