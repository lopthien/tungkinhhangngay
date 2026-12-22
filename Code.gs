/**
 * NHẬT TỤNG & THIỀN TẬP — Google Apps Script Web App
 * Backend: Code.gs
 *
 * Cấu trúc Google Sheet (cùng 1 file Spreadsheet):
 *  - YoutubeUrl      (đã có): Ma | TieuDe | Buoi | GhiChu | YouTubeURL [TacGia]...
 *  - LichSuTungKinh  (tự động tạo nếu thiếu): ThoiGian | NgayDuong | NgayAm | MaBai | TieuDe | Buoi | TacGia | ChuKy
 *  - NhatKyThien     (tự động tạo nếu thiếu): ThoiGian | Ngay | SoPhut | GhiChu
 *  - DanhMucKinh     (tự động tạo nếu thiếu): MaKinh | TieuDe | MoTa | DriveFileId | TrangThai | ThuTu
 */

const CONFIG = {
  SPREADSHEET_ID: '1toQvhL_0Hj32Ia8XW628sb3NLaQ7xa3rfiBfpNMjJR0',
  TIMEZONE: 'Asia/Ho_Chi_Minh',
  DEFAULT_SUTRA_FILE_ID: '1LAQYif7koSnNlVBMTjIiCDg7Q-9CAtVD',
  SHEETS: {
    YOUTUBE: 'YoutubeUrl',
    CHANT_LOG: 'LichSuTungKinh',
    MEDITATION_LOG: 'NhatKyThien',
    SUTRAS: 'DanhMucKinh'
  },
  CYCLE_CODES: [
    'TOI_01', 'TOI_02', 'TOI_03', 'TOI_04', 'TOI_05',
    'TOI_06', 'TOI_07', 'TOI_08', 'TOI_09', 'TOI_10',
    'TOI_11', 'TOI_12', 'TOI_13'
  ],
  FULL_NEW_MOON_CODE: 'TOI_14',
  INSOMNIA_CODE: 'TOI_15',
  MORNING_CODE: 'SANG'
};

/**
 * Phục vụ giao diện web (không cần đăng nhập khi deploy ở chế độ Anyone).
 */
function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * REST API GET cho GitHub Pages:
 *   ?action=init               -> dữ liệu khởi tạo (mặc định)
 *   ?action=sutra&fileId=...   -> nội dung HTML của 1 bài kinh
 */
function doGet(e) {
  try {
    const params = (e && e.parameter) ? e.parameter : {};
    const action = String(params.action || 'init');

    if (action === 'sutra') {
      return jsonResponse_(getSutraHtml(params.fileId));
    }
    return jsonResponse_(getInitialData());
  } catch (err) {
    return jsonResponse_({ ok: false, error: err && err.message ? err.message : String(err) });
  }
}

/**
 * REST API POST cho GitHub Pages (client gửi Content-Type: text/plain để tránh CORS preflight):
 *   { action: 'logChanting',   maBai, tacGia }
 *   { action: 'logMeditation', soPhut, ghiChu }
 */
function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const body = JSON.parse(raw);
    const action = String(body.action || '');

    if (action === 'logChanting') {
      return jsonResponse_(logChanting({ maBai: body.maBai, tacGia: body.tacGia }));
    }
    if (action === 'logMeditation') {
      return jsonResponse_(logMeditation({ soPhut: body.soPhut, ghiChu: body.ghiChu }));
    }
    return jsonResponse_({ ok: false, error: 'Hành động không hợp lệ: ' + action });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err && err.message ? err.message : String(err) });
  }
}

/**
 * Tải toàn bộ dữ liệu khởi tạo cho trang web (lazy-load nội dung HTML kinh khi bấm đọc).
 */
function getInitialData() {
  const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  ensureRequiredSheets_(ss);

  const now = new Date();
  const dateInfo = buildDateInfo_(now);
  const chanting = readYoutubeUrlSheet_(ss);
  const chantState = readChantingState_(ss, dateInfo, chanting.items);
  const meditation = readMeditationState_(ss);
  const sutras = readSutraCatalog_(ss);

  return {
    appTitle: 'Nhật Tụng & Thiền Tập',
    dateInfo: dateInfo,
    authors: chanting.authors,
    items: chanting.items,
    chantState: chantState,
    meditation: meditation,
    sutras: sutras
  };
}

/**
 * Ghi nhận một lần tụng kinh xong vào tab LichSuTungKinh.
 * @param {{maBai: string, tacGia: string}} payload
 */
function logChanting(payload) {
  if (!payload || !payload.maBai) {
    throw new Error('Thiếu mã bài tụng.');
  }

  const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  ensureRequiredSheets_(ss);

  const chanting = readYoutubeUrlSheet_(ss);
  const item = chanting.items.find(function(x) { return x.ma === payload.maBai; });
  if (!item) {
    throw new Error('Không tìm thấy mã bài: ' + payload.maBai);
  }

  const now = new Date();
  const dateInfo = buildDateInfo_(now);
  const stateBefore = readChantingState_(ss, dateInfo, chanting.items);

  let cycleToLog = stateBefore.currentCycle;
  if (CONFIG.CYCLE_CODES.indexOf(item.ma) !== -1) {
    // Nếu chu kỳ hiện tại đã đủ 13/13 bài thì sang chu kỳ mới
    if (stateBefore.completedInCycle.length >= CONFIG.CYCLE_CODES.length) {
      cycleToLog = stateBefore.currentCycle + 1;
    }
  }

  const sheet = ss.getSheetByName(CONFIG.SHEETS.CHANT_LOG);
  const timestampStr = Utilities.formatDate(now, CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
  sheet.appendRow([
    timestampStr,
    dateInfo.solarText,
    dateInfo.lunarShort,
    item.ma,
    item.tieuDe,
    item.buoi,
    String(payload.tacGia || ''),
    cycleToLog
  ]);

  const chantState = readChantingState_(ss, dateInfo, chanting.items);
  return {
    ok: true,
    message: 'Đã ghi nhận: ' + item.tieuDe,
    chantState: chantState
  };
}

/**
 * Ghi nhận một buổi hành thiền vào tab NhatKyThien.
 * @param {{soPhut: number, ghiChu: string}} payload
 */
function logMeditation(payload) {
  const soPhut = Number(payload && payload.soPhut);
  if (!soPhut || soPhut <= 0 || soPhut > 1440) {
    throw new Error('Số phút thiền không hợp lệ.');
  }

  const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  ensureRequiredSheets_(ss);

  const now = new Date();
  const timestampStr = Utilities.formatDate(now, CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
  const dayStr = Utilities.formatDate(now, CONFIG.TIMEZONE, 'dd/MM/yyyy');
  const ghiChu = String((payload && payload.ghiChu) || '').trim();

  const sheet = ss.getSheetByName(CONFIG.SHEETS.MEDITATION_LOG);
  sheet.appendRow([timestampStr, dayStr, Math.round(soPhut), ghiChu]);

  return {
    ok: true,
    message: 'Đã lưu nhật ký thiền (' + Math.round(soPhut) + ' phút).',
    meditation: readMeditationState_(ss)
  };
}

/**
 * Đọc nội dung file HTML kinh tĩnh từ Google Drive (chỉ tải khi người dùng bấm đọc).
 * @param {string} fileId
 */
function getSutraHtml(fileId) {
  const cleanId = String(fileId || '').trim();
  if (!cleanId) {
    throw new Error('Thiếu mã file kinh.');
  }

  const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  ensureRequiredSheets_(ss);

  const catalog = readSutraCatalog_(ss);
  const allowed = catalog.some(function(s) { return s.driveFileId === cleanId; });
  if (!allowed) {
    throw new Error('File kinh này chưa có trong tab DanhMucKinh.');
  }

  const file = DriveApp.getFileById(cleanId);
  const html = file.getBlob().getDataAsString('UTF-8');
  return {
    ok: true,
    title: file.getName(),
    html: html
  };
}

/* ==================== CÁC HÀM NỘI BỘ ==================== */

function ensureRequiredSheets_(ss) {
  if (!ss.getSheetByName(CONFIG.SHEETS.CHANT_LOG)) {
    const s = ss.insertSheet(CONFIG.SHEETS.CHANT_LOG);
    s.appendRow(['ThoiGian', 'NgayDuong', 'NgayAm', 'MaBai', 'TieuDe', 'Buoi', 'TacGia', 'ChuKy']);
  }

  if (!ss.getSheetByName(CONFIG.SHEETS.MEDITATION_LOG)) {
    const s = ss.insertSheet(CONFIG.SHEETS.MEDITATION_LOG);
    s.appendRow(['ThoiGian', 'Ngay', 'SoPhut', 'GhiChu']);
  }

  if (!ss.getSheetByName(CONFIG.SHEETS.SUTRAS)) {
    const s = ss.insertSheet(CONFIG.SHEETS.SUTRAS);
    s.appendRow(['MaKinh', 'TieuDe', 'MoTa', 'DriveFileId', 'TrangThai', 'ThuTu']);
    s.appendRow([
      'DU_LUU_PHAN',
      'Dự Lưu Phần',
      'Văn bản kinh đọc tĩnh (DuLuuPhan.html)',
      CONFIG.DEFAULT_SUTRA_FILE_ID,
      'HIEN',
      1
    ]);
  }
}

function readYoutubeUrlSheet_(ss) {
  const sheet = ss.getSheetByName(CONFIG.SHEETS.YOUTUBE);
  if (!sheet) {
    throw new Error('Không tìm thấy tab "' + CONFIG.SHEETS.YOUTUBE + '" trong Google Sheet.');
  }

  const values = sheet.getDataRange().getValues();
  if (values.length < 2) {
    return { authors: [], items: [] };
  }

  const headers = values[0].map(function(h) { return String(h || '').trim(); });
  const authors = [];
  const authorCols = [];

  // Tự động nhận diện mọi cột có dạng: YouTubeURL [Tên Tác Giả]
  headers.forEach(function(h, idx) {
    if (idx < 4) return;
    if (!h) return;
    const match = h.match(/\[([^\]]+)\]/);
    const name = match ? match[1].trim() : h.replace(/^YouTubeURL\s*/i, '').trim() || ('Tác giả ' + (idx - 3));
    authors.push(name);
    authorCols.push({ name: name, colIdx: idx });
  });

  const items = [];
  for (let r = 1; r < values.length; r++) {
    const row = values[r];
    const ma = String(row[0] || '').trim();
    if (!ma) continue;

    const links = {};
    authorCols.forEach(function(ac) {
      links[ac.name] = String(row[ac.colIdx] || '').trim();
    });

    items.push({
      ma: ma,
      tieuDe: String(row[1] || ma).trim(),
      buoi: String(row[2] || '').trim(),
      ghiChu: String(row[3] || '').trim(),
      links: links
    });
  }

  return { authors: authors, items: items };
}

function readChantingState_(ss, dateInfo, items) {
  const sheet = ss.getSheetByName(CONFIG.SHEETS.CHANT_LOG);
  const values = sheet ? sheet.getDataRange().getValues() : [];

  let maxCycle = 1;
  const completedByCycle = {};
  const recentLogs = [];

  for (let r = 1; r < values.length; r++) {
    const row = values[r];
    const ma = String(row[3] || '').trim();
    if (!ma) continue;
    const cycle = parseInt(row[7], 10) || 1;
    if (cycle > maxCycle) maxCycle = cycle;

    if (CONFIG.CYCLE_CODES.indexOf(ma) !== -1) {
      if (!completedByCycle[cycle]) completedByCycle[cycle] = {};
      completedByCycle[cycle][ma] = true;
    }

    recentLogs.push({
      thoiGian: formatCellDate_(row[0]),
      ngayDuong: String(row[1] || ''),
      ngayAm: String(row[2] || ''),
      maBai: ma,
      tieuDe: String(row[4] || ma),
      buoi: String(row[5] || ''),
      tacGia: String(row[6] || ''),
      chuKy: cycle
    });
  }

  // Xác định chu kỳ đang chạy
  let currentCycle = maxCycle;
  let completedMap = completedByCycle[currentCycle] || {};
  let completedList = Object.keys(completedMap);

  if (completedList.length >= CONFIG.CYCLE_CODES.length) {
    currentCycle = maxCycle + 1;
    completedList = [];
    completedMap = {};
  }

  // Tìm bài tiếp theo chưa tụng trong nhóm TOI_01..TOI_13
  let nextCycleCode = CONFIG.CYCLE_CODES[0];
  for (let i = 0; i < CONFIG.CYCLE_CODES.length; i++) {
    if (!completedMap[CONFIG.CYCLE_CODES[i]]) {
      nextCycleCode = CONFIG.CYCLE_CODES[i];
      break;
    }
  }

  const isSpecialLunarDay = dateInfo.isUposatha; // Mùng 1 hoặc Rằm (15 âm lịch)
  const recommendedEveningCode = isSpecialLunarDay ? CONFIG.FULL_NEW_MOON_CODE : nextCycleCode;

  // Kiểm tra hôm nay đã tụng chưa
  const todayLogs = recentLogs.filter(function(l) {
    return l.ngayDuong === dateInfo.solarText;
  });

  // Đảo ngược để mới nhất lên đầu
  recentLogs.reverse();

  return {
    currentCycle: currentCycle,
    cycleTotal: CONFIG.CYCLE_CODES.length,
    completedInCycle: completedList,
    nextCycleCode: nextCycleCode,
    recommendedEveningCode: recommendedEveningCode,
    isSpecialLunarDay: isSpecialLunarDay,
    todayMorningDone: todayLogs.some(function(l) { return l.maBai === CONFIG.MORNING_CODE; }),
    todayEveningDone: todayLogs.some(function(l) { return l.maBai !== CONFIG.MORNING_CODE; }),
    recentLogs: recentLogs.slice(0, 15)
  };
}

function readMeditationState_(ss) {
  const sheet = ss.getSheetByName(CONFIG.SHEETS.MEDITATION_LOG);
  const values = sheet ? sheet.getDataRange().getValues() : [];

  const logs = [];
  let totalMinutes = 0;

  for (let r = 1; r < values.length; r++) {
    const row = values[r];
    const minutes = Number(row[2]) || 0;
    if (minutes <= 0) continue;
    totalMinutes += minutes;
    logs.push({
      thoiGian: formatCellDate_(row[0]),
      ngay: String(row[1] || ''),
      soPhut: minutes,
      ghiChu: String(row[3] || '')
    });
  }

  logs.reverse();
  return {
    totalSessions: logs.length,
    totalMinutes: totalMinutes,
    recentLogs: logs.slice(0, 30)
  };
}

function readSutraCatalog_(ss) {
  const sheet = ss.getSheetByName(CONFIG.SHEETS.SUTRAS);
  const values = sheet ? sheet.getDataRange().getValues() : [];

  const list = [];
  for (let r = 1; r < values.length; r++) {
    const row = values[r];
    const maKinh = String(row[0] || '').trim();
    const driveFileId = String(row[3] || '').trim();
    const trangThai = String(row[4] || 'HIEN').trim().toUpperCase();
    if (!maKinh || !driveFileId || trangThai === 'AN') continue;

    list.push({
      maKinh: maKinh,
      tieuDe: String(row[1] || maKinh).trim(),
      moTa: String(row[2] || '').trim(),
      driveFileId: driveFileId,
      thuTu: Number(row[5]) || 999
    });
  }

  list.sort(function(a, b) { return a.thuTu - b.thuTu; });
  return list;
}

function formatCellDate_(val) {
  if (val instanceof Date) {
    return Utilities.formatDate(val, CONFIG.TIMEZONE, 'dd/MM/yyyy HH:mm');
  }
  return String(val || '');
}

/* ==================== ÂM LỊCH VIỆT NAM (UTC+7) ==================== */
// Thuật toán thiên văn chuẩn của Hồ Ngọc Đức

function buildDateInfo_(now) {
  const d = parseInt(Utilities.formatDate(now, CONFIG.TIMEZONE, 'dd'), 10);
  const m = parseInt(Utilities.formatDate(now, CONFIG.TIMEZONE, 'MM'), 10);
  const y = parseInt(Utilities.formatDate(now, CONFIG.TIMEZONE, 'yyyy'), 10);
  const dow = Utilities.formatDate(now, CONFIG.TIMEZONE, 'u'); // 1=Mon..7=Sun
  const dayNames = {
    '1': 'Thứ Hai', '2': 'Thứ Ba', '3': 'Thứ Tư',
    '4': 'Thứ Năm', '5': 'Thứ Sáu', '6': 'Thứ Bảy', '7': 'Chủ Nhật'
  };

  const lunar = convertSolar2Lunar_(d, m, y, 7.0);
  const lunarDay = lunar[0];
  const lunarMonth = lunar[1];
  const lunarYear = lunar[2];
  const lunarLeap = lunar[3];

  const isUposatha = (lunarDay === 1 || lunarDay === 15);
  let specialLabel = '';
  if (lunarDay === 1) specialLabel = 'Mùng 1 âm lịch';
  else if (lunarDay === 15) specialLabel = 'Ngày Rằm (15 âm lịch)';

  const pad = function(n) { return (n < 10 ? '0' : '') + n; };
  const leapSuffix = lunarLeap ? ' (nhuận)' : '';

  return {
    solarDay: d,
    solarMonth: m,
    solarYear: y,
    solarText: pad(d) + '/' + pad(m) + '/' + y,
    solarFull: dayNames[dow] + ', ' + pad(d) + '/' + pad(m) + '/' + y,
    lunarDay: lunarDay,
    lunarMonth: lunarMonth,
    lunarYear: lunarYear,
    lunarLeap: lunarLeap,
    lunarShort: pad(lunarDay) + '/' + pad(lunarMonth) + leapSuffix,
    lunarFull: 'Ngày ' + lunarDay + ' tháng ' + lunarMonth + leapSuffix + ' âm lịch',
    isUposatha: isUposatha,
    specialLabel: specialLabel
  };
}

function jdFromDate_(dd, mm, yy) {
  const a = Math.floor((14 - mm) / 12);
  const y = yy + 4800 - a;
  const m = mm + 12 * a - 3;
  let jd = dd + Math.floor((153 * m + 2) / 5) + 365 * y + Math.floor(y / 4) - Math.floor(y / 100) + Math.floor(y / 400) - 32045;
  if (jd < 2299161) {
    jd = dd + Math.floor((153 * m + 2) / 5) + 365 * y + Math.floor(y / 4) - 32083;
  }
  return jd;
}

function getNewMoonDay_(k, timeZone) {
  const T = k / 1236.85;
  const T2 = T * T;
  const T3 = T2 * T;
  const dr = Math.PI / 180;
  let Jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3;
  Jd1 += 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * dr);
  const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3;
  const Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3;
  const F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
  let C1 = (0.1734 - 0.000393 * T) * Math.sin(M * dr) + 0.0021 * Math.sin(2 * dr * M);
  C1 = C1 - 0.4068 * Math.sin(Mpr * dr) + 0.0161 * Math.sin(dr * 2 * Mpr);
  C1 = C1 - 0.0004 * Math.sin(dr * 3 * Mpr);
  C1 = C1 + 0.0104 * Math.sin(dr * 2 * F) - 0.0051 * Math.sin(dr * (M + Mpr));
  C1 = C1 - 0.0074 * Math.sin(dr * (M - Mpr)) + 0.0004 * Math.sin(dr * (2 * F + M));
  C1 = C1 - 0.0004 * Math.sin(dr * (2 * F - M)) - 0.0006 * Math.sin(dr * (2 * F + Mpr));
  C1 = C1 + 0.0010 * Math.sin(dr * (2 * F - Mpr)) + 0.0005 * Math.sin(dr * (2 * Mpr + M));
  let deltat;
  if (T < -11) {
    deltat = 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3;
  } else {
    deltat = -0.000278 + 0.000265 * T + 0.000262 * T2;
  }
  const JdNew = Jd1 + C1 - deltat;
  return Math.floor(JdNew + 0.5 + timeZone / 24);
}

function getSunLongitude_(jdn, timeZone) {
  const T = (jdn - 2451545.5 - timeZone / 24) / 36525;
  const T2 = T * T;
  const dr = Math.PI / 180;
  const M = 357.52910 + 35999.05030 * T - 0.0001559 * T2 - 0.00000048 * T * T2;
  const L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
  let DL = (1.914600 - 0.004817 * T - 0.000014 * T2) * Math.sin(dr * M);
  DL += (0.019993 - 0.000101 * T) * Math.sin(dr * 2 * M) + 0.000290 * Math.sin(dr * 3 * M);
  let L = L0 + DL;
  L = L * dr;
  L = L - Math.PI * 2 * Math.floor(L / (Math.PI * 2));
  return Math.floor(L / Math.PI * 6);
}

function getLunarMonth11_(yy, timeZone) {
  const off = jdFromDate_(31, 12, yy) - 2415021;
  const k = Math.floor(off / 29.530588853);
  let nm = getNewMoonDay_(k, timeZone);
  const sunLong = getSunLongitude_(nm, timeZone);
  if (sunLong >= 9) {
    nm = getNewMoonDay_(k - 1, timeZone);
  }
  return nm;
}

function getLeapMonthOffset_(a11, timeZone) {
  const k = Math.floor((a11 - 2415021.076998695) / 29.530588853 + 0.5);
  let last = 0;
  let i = 1;
  let arc = getSunLongitude_(getNewMoonDay_(k + i, timeZone), timeZone);
  do {
    last = arc;
    i++;
    arc = getSunLongitude_(getNewMoonDay_(k + i, timeZone), timeZone);
  } while (arc !== last && i < 14);
  return i - 1;
}

function convertSolar2Lunar_(dd, mm, yy, timeZone) {
  const dayNumber = jdFromDate_(dd, mm, yy);
  const k = Math.floor((dayNumber - 2415021.076998695) / 29.530588853);
  let monthStart = getNewMoonDay_(k + 1, timeZone);
  if (monthStart > dayNumber) {
    monthStart = getNewMoonDay_(k, timeZone);
  }
  let a11 = getLunarMonth11_(yy, timeZone);
  let b11 = a11;
  let lunarYear;
  if (a11 >= monthStart) {
    lunarYear = yy;
    a11 = getLunarMonth11_(yy - 1, timeZone);
  } else {
    lunarYear = yy + 1;
    b11 = getLunarMonth11_(yy + 1, timeZone);
  }
  const lunarDay = dayNumber - monthStart + 1;
  const diff = Math.floor((monthStart - a11) / 29);
  let lunarLeap = 0;
  let lunarMonth = diff + 11;
  if (b11 - a11 > 365) {
    const leapMonthDiff = getLeapMonthOffset_(a11, timeZone);
    if (diff >= leapMonthDiff) {
      lunarMonth = diff + 10;
      if (diff === leapMonthDiff) {
        lunarLeap = 1;
      }
    }
  }
  if (lunarMonth > 12) {
    lunarMonth = lunarMonth - 12;
  }
  if (lunarMonth >= 11 && diff < 4) {
    lunarYear -= 1;
  }
  return [lunarDay, lunarMonth, lunarYear, lunarLeap];
}
