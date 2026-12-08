const RecapService = require('../services/RecapService');
const HttpError = require('../utils/httpError');

class RecapController {
  static getDefaultPeriod() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const lastDay = new Date(year, now.getMonth() + 1, 0).getDate();
    return { from: `${year}-${month}-01`, to: `${year}-${month}-${String(lastDay).padStart(2, '0')}` };
  }

  static async get(req, res) {
    const defaults = RecapController.getDefaultPeriod();
    const from = req.query.from || defaults.from;
    const to = req.query.to || defaults.to;
    const recap = await RecapService.generate(req.user.id, from, to);
    res.json({ success: true, data: { recap } });
  }

  static async export(req, res) {
    const defaults = RecapController.getDefaultPeriod();
    const from = req.query.from || defaults.from;
    const to = req.query.to || defaults.to;
    const format = String(req.query.format || 'xlsx').toLowerCase();
    if (!['csv', 'xlsx', 'pdf', 'docx'].includes(format)) {
      throw new HttpError(400, 'Format rekap yang didukung: csv, xlsx, pdf, docx.');
    }
    const recap = await RecapService.generate(req.user.id, from, to);
    const fileBase = `rekap-arahin-${from}-sampai-${to}`;
    const rows = recap.schedules.map((item) => ({
      Tanggal: item.occurrence_date,
      Kegiatan: item.title,
      'Tipe Kegiatan': item.activity_type_name,
      Prioritas: Number(item.priority) === 1 ? 'Tinggi' : Number(item.priority) === 2 ? 'Sedang' : 'Rendah',
      'Waktu Mulai': String(item.start_time).slice(0, 5),
      'Waktu Selesai': String(item.end_time).slice(0, 5),
      'Durasi (menit)': durationMinutes(item.start_time, item.end_time),
    }));

    if (format === 'csv') {
      const headers = Object.keys(rows[0] || {
        Tanggal: '', Kegiatan: '', 'Tipe Kegiatan': '', Prioritas: '',
        'Waktu Mulai': '', 'Waktu Selesai': '', 'Durasi (menit)': '',
      });
      const csv = [headers, ...rows.map((row) => headers.map((header) => row[header]))]
        .map((line) => line.map(csvCell).join(',')).join('\r\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${fileBase}.csv"`);
      return res.send(`\uFEFF${csv}`);
    }

    if (format === 'xlsx') {
      const ExcelJS = require('exceljs');
      const workbook = new ExcelJS.Workbook();
      workbook.creator = 'JadwalCraft';
      const sheet = workbook.addWorksheet('Rekap Jadwal');
      sheet.addRow([`Rekap Jadwal Craft (${from} - ${to})`]);
      sheet.addRow([`Total kegiatan: ${recap.total_activities}`, `Total durasi: ${recap.total_hours} jam`]);
      sheet.addRow([]);
      const headers = Object.keys(rows[0] || {
        Tanggal: '', Kegiatan: '', 'Tipe Kegiatan': '', Prioritas: '',
        'Waktu Mulai': '', 'Waktu Selesai': '', 'Durasi (menit)': '',
      });
      sheet.addRow(headers);
      rows.forEach((row) => sheet.addRow(headers.map((header) => row[header])));
      sheet.columns = headers.map((header) => ({ header, width: Math.max(14, header.length + 4) }));
      sheet.getRow(4).font = { bold: true };
      sheet.views = [{ state: 'frozen', ySplit: 4 }];
      const buffer = await workbook.xlsx.writeBuffer();
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${fileBase}.xlsx"`);
      return res.send(Buffer.from(buffer));
    }

    if (format === 'pdf') {
      const PDFDocument = require('pdfkit');
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${fileBase}.pdf"`);
      const doc = new PDFDocument({ margin: 40, size: 'A4' });
      doc.pipe(res);
      doc.fontSize(18).text('Rekap Jadwal Craft', { align: 'center' });
      doc.moveDown(0.4).fontSize(10).text(`Periode: ${from} sampai ${to}`);
      doc.text(`Total kegiatan: ${recap.total_activities} | Total durasi: ${recap.total_hours} jam`);
      doc.moveDown();
      rows.forEach((row, index) => {
        if (doc.y > 740) doc.addPage();
        doc.fontSize(10).text(`${index + 1}. ${row.Tanggal} — ${row.Kegiatan}`);
        doc.fontSize(9).fillColor('#555555').text(
          `${row['Tipe Kegiatan']} | ${row['Waktu Mulai']}-${row['Waktu Selesai']} | Prioritas ${row.Prioritas} | ${row['Durasi (menit)']} menit`
        );
        doc.fillColor('#000000').moveDown(0.45);
      });
      if (!rows.length) doc.fontSize(10).text('Tidak ada jadwal pada periode ini.');
      doc.end();
      return;
    }

    if (format === 'docx') {
      const { Document, Packer, Paragraph, HeadingLevel, Table, TableRow, TableCell, WidthType } = require('docx');
      const headerCells = ['Tanggal', 'Kegiatan', 'Tipe', 'Mulai', 'Selesai', 'Durasi'];
      const tableRows = [
        new TableRow({ children: headerCells.map((text) => new TableCell({ children: [new Paragraph({ text })] })) }),
        ...rows.map((row) => new TableRow({ children: [
          row.Tanggal, row.Kegiatan, row['Tipe Kegiatan'], row['Waktu Mulai'], row['Waktu Selesai'], String(row['Durasi (menit)']),
        ].map((text) => new TableCell({ children: [new Paragraph({ text: String(text || '') })] })) })),
      ];
      const doc = new Document({ sections: [{ children: [
        new Paragraph({ text: 'Rekap Jadwal Craft', heading: HeadingLevel.TITLE }),
        new Paragraph({ text: `Periode: ${from} sampai ${to}` }),
        new Paragraph({ text: `Total kegiatan: ${recap.total_activities} | Total durasi: ${recap.total_hours} jam` }),
        new Table({ rows: tableRows, width: { size: 100, type: WidthType.PERCENTAGE } }),
      ] }] });
      const buffer = await Packer.toBuffer(doc);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
      res.setHeader('Content-Disposition', `attachment; filename="${fileBase}.docx"`);
      return res.send(buffer);
    }
  }
}

function durationMinutes(start, end) {
  const [sh, sm] = String(start).split(':').map(Number);
  const [eh, em] = String(end).split(':').map(Number);
  return (eh * 60 + em) - (sh * 60 + sm);
}

function csvCell(value) {
  const text = String(value ?? '');
  return `"${text.replace(/"/g, '""')}"`;
}

module.exports = RecapController;
