import type { Group } from './data';
import { APP } from './appConfig';
import { Expense, memberStats, netBalances, simplify, totalSpent } from './balances';
import { diff, LogEntry } from './changes';
import { curOf, fmt, symbolOf } from './money';
import { fmtDate, fmtDateTime, fmtWhen, toISODate } from './dates';

export type BillsPerPage = 1 | 2 | 4;

export interface PdfOptions {
  group: Group;
  /** Every entry in the group: used for the balances section. */
  allExpenses: Expense[];
  /** The (possibly filtered) entries listed in the expense table. */
  expenses: Expense[];
  /** Human-readable active filters, empty when none. */
  filters: string[];
  includeBills: boolean;
  /** How many bill photos share one page (default 4). */
  billsPerPage?: BillsPerPage;
  /** Change history to append; leave undefined to omit the section. */
  history?: LogEntry[];
  getBill: (billId: string) => Promise<string | null>;
}

type RGB = [number, number, number];
const C = {
  teal: [15, 118, 110] as RGB, tealTint: [236, 253, 250] as RGB,
  indigo: [67, 56, 202] as RGB, indigoTint: [238, 242, 255] as RGB,
  sky: [2, 132, 199] as RGB, skyTint: [240, 249, 255] as RGB,
  violet: [124, 58, 237] as RGB, violetTint: [245, 243, 255] as RGB,
  amber: [217, 119, 6] as RGB, amberTint: [254, 243, 199] as RGB,
  green: [21, 128, 61] as RGB, rose: [190, 18, 60] as RGB,
  ink: [15, 23, 42] as RGB, grey: [100, 116, 139] as RGB, line: [226, 232, 240] as RGB,
};

// The built-in PDF fonts lack the rupee sign (and many others) and arrows, so use plain-text stand-ins.
const t = (s: string) => s.replace(/₹/g, 'Rs. ').replace(/→/g, '->');

/** Oldest first, so the report reads like a ledger. */
const chronological = (list: Expense[]) =>
  [...list].sort((a, b) => a.date - b.date || (a.createdAt ?? 0) - (b.createdAt ?? 0));

export async function buildPdf(o: PdfOptions) {
  // Loaded on demand so the PDF libraries don't slow down normal page loads.
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 40;
  // Other currencies print as their code ("EUR 12.00").
  const cur = curOf(o.group.currency);
  const plain = (s: string) => t(cur === 'INR' ? s : s.split(symbolOf(cur)).join(`${cur} `));
  const money = (minor: number) => plain(fmt(minor, cur));
  const nm = (u: string) => {
    const m = o.group.members[u];
    return m ? (m.left ? `${m.name} (left)` : m.name) : 'Unknown';
  };
  // Current members plus anyone who left but still appears in the entries.
  const people = [...new Set([...o.group.memberIds, ...o.allExpenses.flatMap((e) => [e.paidBy, ...Object.keys(e.splits)])])];
  const finalY = () => (doc as any).lastAutoTable.finalY as number;

  // ---- Banner ----
  doc.setFillColor(...C.teal).rect(0, 0, W, 96, 'F');
  doc.setFillColor(...C.amber).rect(0, 96, W, 4, 'F');
  doc.setTextColor(255).setFont('helvetica', 'bold').setFontSize(24);
  doc.text(doc.splitTextToSize(o.group.name, W - 2 * M)[0], M, 48);
  doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(204, 251, 241);
  doc.text(`Generated ${fmtDate(Date.now())}`, M, 68);
  doc.text(`Members: ${o.group.memberIds.map(nm).join(', ')}`, M, 82, { maxWidth: W - 2 * M });
  doc.setTextColor(...C.ink);

  let y = 130;
  const section = (title: string, color: RGB, sub?: string) => {
    if (y > H - 110) { doc.addPage(); y = M + 12; }
    doc.setFillColor(...color).roundedRect(M, y - 13, 5, 18, 2, 2, 'F');
    doc.setFont('helvetica', 'bold').setFontSize(14).setTextColor(...color).text(title, M + 12, y);
    doc.setTextColor(...C.ink);
    if (sub) {
      doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(...C.grey);
      doc.text(sub, M + 12, y + 13, { maxWidth: W - 2 * M - 12 });
      doc.setTextColor(...C.ink);
      return y + 20;
    }
    return y + 8;
  };
  const table = (color: RGB, tint: RGB) => ({
    margin: { left: M, right: M },
    headStyles: { fillColor: color, textColor: 255 as const },
    alternateRowStyles: { fillColor: tint },
    styles: { fontSize: 9, lineColor: C.line, lineWidth: 0.4, textColor: C.ink },
  });

  // ---- Balances (always the whole group) ----
  const net = netBalances(o.allExpenses, people);
  const stats = memberStats(o.allExpenses, people);
  autoTable(doc, {
    ...table(C.teal, C.tealTint),
    startY: section(`Balances (Total: ${money(totalSpent(o.allExpenses))})`, C.teal, 'Whole group. Settle-up payments count toward balance, not toward amount spent or share.'),
    head: [['User', 'Amount spent', 'User share', 'Balance']],
    body: people.map((u) => [
      nm(u), money(stats[u].spent), money(stats[u].share),
      net[u] > 0 ? `gets back ${money(net[u])}` : net[u] < 0 ? `owes ${money(-net[u])}` : 'settled up',
    ]),
    columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' } },
    didParseCell: (d) => {
      if (d.section !== 'body' || d.column.index !== 3) return;
      const v = net[people[d.row.index]];
      d.cell.styles.textColor = v > 0 ? C.green : v < 0 ? C.rose : C.grey;
      d.cell.styles.fontStyle = 'bold';
    },
  });
  y = finalY() + 22;

  // ---- Suggested payments ----
  const transfers = simplify(net);
  if (transfers.length) {
    autoTable(doc, {
      ...table(C.indigo, C.indigoTint), startY: section('Suggested payments', C.indigo),
      head: [['From', 'To', 'Amount']],
      body: transfers.map((x) => [nm(x.from), nm(x.to), money(x.amount)]),
      columnStyles: { 2: { fontStyle: 'bold', textColor: C.indigo, halign: 'right' } },
    });
    y = finalY() + 22;
  }

  // ---- Expenses ----
  const rows = chronological(o.expenses);
  const spent = rows.filter((e) => e.type === 'expense').reduce((s, e) => s + e.amount, 0);
  autoTable(doc, {
    ...table(C.sky, C.skyTint),
    startY: section('Expenses', C.sky, o.filters.length ? `Filters: ${o.filters.join('; ')}` : 'All entries'),
    head: [['Date', 'Description', 'Paid by', 'Amount', 'Split']],
    body: rows.map((e) => [
      fmtWhen(e),
      `${e.description}${e.type === 'settlement' ? ' (payment)' : ''}${e.billIds?.length ? ` [${e.billIds.length} bill${e.billIds.length > 1 ? 's' : ''}]` : ''}`,
      nm(e.paidBy),
      money(e.amount),
      Object.entries(e.splits).map(([u, v]) => `${nm(u)} ${money(v)}`).join(', '),
    ]),
    foot: [['', 'Total spent (excl. payments)', '', money(spent), '']],
    footStyles: { fillColor: C.amberTint, textColor: C.amber, fontStyle: 'bold' },
    columnStyles: { 3: { halign: 'right', cellWidth: 70, fontStyle: 'bold' }, 0: { cellWidth: 62 } },
    didParseCell: (d) => {
      if (d.section !== 'body') return;
      if (rows[d.row.index]?.type === 'settlement') {
        d.cell.styles.fillColor = C.amberTint;
        if (d.column.index === 3) d.cell.styles.textColor = C.amber;
      } else if (d.column.index === 3) d.cell.styles.textColor = C.sky;
    },
  });
  y = finalY() + 22;

  // ---- Change history (optional) ----
  if (o.history) {
    const hist = o.history;
    const label = { add: 'Added', edit: 'Edited', delete: 'Deleted', restore: 'Restored' } as const;
    const color = { add: C.green, edit: C.amber, delete: C.rose, restore: C.green } as const;
    const detail = (l: LogEntry) => {
      if (l.action === 'add' || l.action === 'restore') return `"${l.description}" ${money(l.amount)}`;
      if (l.action === 'delete') return `"${l.description}" (${money(l.amount)})`;
      const ch = l.before && l.after ? diff(l.before, l.after, nm, cur) : [];
      return plain(`"${l.description}"${ch.length ? ': ' + ch.join('; ') : ''}`);
    };
    const start = section('Change history', C.violet, `Whole group, most recent first (${hist.length} entr${hist.length === 1 ? 'y' : 'ies'})`);
    if (hist.length === 0) {
      doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(...C.grey).text('No changes recorded.', M, start + 4);
      doc.setTextColor(...C.ink);
    } else {
      autoTable(doc, {
        ...table(C.violet, C.violetTint), startY: start,
        head: [['When', 'By', 'Action', 'Details']],
        body: hist.map((l) => [fmtDateTime(l.at), l.byName || 'Someone', label[l.action], detail(l)]),
        columnStyles: { 0: { cellWidth: 82 }, 1: { cellWidth: 70 }, 2: { cellWidth: 48 } },
        didParseCell: (d) => {
          if (d.section === 'body' && d.column.index === 2) {
            d.cell.styles.textColor = color[hist[d.row.index].action];
            d.cell.styles.fontStyle = 'bold';
          }
        },
      });
    }
  }

  // ---- Bills, several per page ----
  if (o.includeBills) {
    const per = o.billsPerPage ?? 4;
    const cols = per === 1 ? 1 : 2;
    const rowsPerPage = per === 4 ? 2 : 1;
    const loaded: { e: Expense; i: number; total: number; img: string }[] = [];
    for (const e of rows) {
      for (const [i, id] of (e.billIds ?? []).entries()) {
        const img = await o.getBill(id);
        if (img) loaded.push({ e, i, total: e.billIds!.length, img });
      }
    }
    const gap = 14;
    const top = 70;
    const cw = (W - 2 * M - gap * (cols - 1)) / cols;
    const ch = (H - top - 44 - gap * (rowsPerPage - 1)) / rowsPerPage;
    for (let n = 0; n < loaded.length; n += per) {
      doc.addPage();
      doc.setFillColor(...C.amber).rect(0, 0, W, 44, 'F');
      doc.setTextColor(255).setFont('helvetica', 'bold').setFontSize(16).text('Bills', M, 29);
      doc.setTextColor(...C.ink);
      loaded.slice(n, n + per).forEach((b, k) => {
        const x = M + (k % cols) * (cw + gap);
        const yy = top + Math.floor(k / cols) * (ch + gap);
        doc.setDrawColor(...C.amber).setLineWidth(0.8).roundedRect(x, yy, cw, ch, 4, 4, 'S');
        doc.setFillColor(...C.amberTint).roundedRect(x, yy, cw, 32, 4, 4, 'F');
        doc.setFont('helvetica', 'bold').setFontSize(9).setTextColor(...C.ink);
        doc.text(doc.splitTextToSize(b.e.description, cw - 12)[0], x + 6, yy + 13);
        doc.setFont('helvetica', 'normal').setFontSize(7.5).setTextColor(...C.grey);
        doc.text(`${fmtWhen(b.e)} | ${nm(b.e.paidBy)} paid ${money(b.e.amount)} | bill ${b.i + 1}/${b.total}`, x + 6, yy + 25, { maxWidth: cw - 12 });
        doc.setTextColor(...C.ink);
        const props = doc.getImageProperties(b.img);
        const boxW = cw - 12, boxH = ch - 32 - 12;
        const s = Math.min(boxW / props.width, boxH / props.height);
        const iw = props.width * s, ih = props.height * s;
        doc.addImage(b.img, props.fileType, x + 6 + (boxW - iw) / 2, yy + 38, iw, ih);
      });
    }
  }

  // ---- Footer on every page ----
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...C.line).setLineWidth(0.5).line(M, H - 32, W - M, H - 32);
    doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(...C.grey);
    const site = (APP.canonicalOrigin || 'https://splitezy.in').replace(/^https?:\/\//, '');
    const credit = `Made with ${APP.name}  ·  ${site}`;
    doc.text(credit, M, H - 20);
    doc.link(M, H - 28, doc.getTextWidth(credit), 10, { url: `https://${site}` });
    doc.text(`Page ${p} of ${pages}`, W - M, H - 20, { align: 'right' });
  }
  return doc;
}

export async function downloadPdf(o: PdfOptions) {
  const doc = await buildPdf(o);
  const safe = o.group.name.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'group';
  doc.save(`${safe}-${toISODate(Date.now())}.pdf`);
}
