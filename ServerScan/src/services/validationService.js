function isIsoDateFormat(value) {
  return /^\d{2}-\d{2}-\d{4}$/.test(String(value ?? ""));
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isIntegerOrNull(value) {
  return value === null || Number.isInteger(value);
}

function validateDayRows(rows) {
  const errors = [];

  rows.forEach((row, index) => {
    if (!isIsoDateFormat(row.tanggal)) {
      errors.push(`rows[${index}].tanggal harus format DD-MM-YYYY.`);
    }
    if (!isNonEmptyString(row.jam)) {
      errors.push(`rows[${index}].jam wajib diisi.`);
    }
    if (!isIntegerOrNull(row.noKandang)) {
      errors.push(`rows[${index}].noKandang harus integer atau null.`);
    }
    if (!isIntegerOrNull(row.jumlahTelur)) {
      errors.push(`rows[${index}].jumlahTelur harus integer atau null.`);
    }
  });

  return errors;
}

function validateSummaryRows(rows) {
  const errors = [];

  rows.forEach((row, index) => {
    if (!isIsoDateFormat(row.tanggal)) {
      errors.push(`rows[${index}].tanggal harus format DD-MM-YYYY.`);
    }
    if (!isIntegerOrNull(row.totalTelur)) {
      errors.push(`rows[${index}].totalTelur harus integer atau null.`);
    }
  });

  return errors;
}

export function validateScanPayload(payload) {
  const source = String(payload?.source ?? "").trim();
  const fileName = String(payload?.fileName ?? "").trim().toLowerCase();
  const rows = payload?.rows;
  const errors = [];

  if (source !== "ScanEgg") {
    errors.push("source harus bernilai ScanEgg.");
  }

  if (!["day.csv", "week.csv", "month.csv"].includes(fileName)) {
    errors.push("fileName hanya boleh day.csv, week.csv, atau month.csv.");
  }

  if (!Array.isArray(rows)) {
    errors.push("rows harus berupa array.");
  } else if (rows.length === 0) {
    errors.push("rows tidak boleh kosong.");
  }

  if (errors.length > 0 || !Array.isArray(rows)) {
    return { isValid: false, errors };
  }

  if (fileName === "day.csv") {
    errors.push(...validateDayRows(rows));
  } else {
    errors.push(...validateSummaryRows(rows));
  }

  return {
    isValid: errors.length === 0,
    errors,
    normalizedPayload: {
      source: "ScanEgg",
      fileName,
      scannedAt: payload?.scannedAt ?? null,
      rows,
    },
  };
}
