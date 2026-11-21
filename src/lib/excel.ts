/** Build a workbook from plain row objects and trigger a browser download. */
export async function downloadXlsx(
  filename: string,
  sheets: Array<{ name: string; rows: Record<string, unknown>[] }>,
) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  for (const sheet of sheets) {
    const ws = wb.addWorksheet(sheet.name);
    const rows = sheet.rows;
    if (rows.length === 0) {
      ws.addRow(["(empty)"]);
      continue;
    }
    const keys = Object.keys(rows[0]!);
    ws.columns = keys.map((key) => ({ header: key, key, width: 16 }));
    for (const row of rows) ws.addRow(row);
  }
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
